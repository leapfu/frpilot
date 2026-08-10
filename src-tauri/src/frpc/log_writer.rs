use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};

use chrono::{DateTime, Utc};

use crate::domain::settings::LogSettings;
use crate::infrastructure::paths;

pub fn append_line(
    app_data_dir: &Path,
    settings: &LogSettings,
    profile_id: &str,
    timestamp: &str,
    stream: &str,
    level: &str,
    message: &str,
) {
    let log_dir = paths::profile_log_dir(app_data_dir, profile_id);
    if fs::create_dir_all(&log_dir).is_err() {
        return;
    }

    let active = active_log_path(&log_dir);
    if rotate_if_needed(&log_dir, &active, settings) {
        prune_logs(app_data_dir, settings, Some(profile_id));
    }

    let Ok(mut file) = OpenOptions::new().create(true).append(true).open(&active) else {
        return;
    };
    let line = format!("{timestamp} [{stream}/{level}] {message}\n");
    let _ = file.write_all(line.as_bytes());
    let _ = file.flush();
}

pub fn prune_logs(
    app_data_dir: &Path,
    settings: &LogSettings,
    profile_id: Option<&str>,
) -> u64 {
    let roots = match profile_id {
        Some(id) => vec![paths::profile_log_dir(app_data_dir, id)],
        None => list_profile_log_dirs(app_data_dir),
    };

    let mut removed_bytes = 0u64;
    let retention = chrono::Duration::days(i64::from(settings.retention_days.max(1)));
    let now = Utc::now();

    for dir in roots {
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        let mut files = entries
            .flatten()
            .filter_map(|entry| {
                let path = entry.path();
                if !is_log_file(&path) {
                    return None;
                }
                let meta = entry.metadata().ok()?;
                let modified = meta.modified().ok()?;
                Some((path, meta.len(), modified))
            })
            .collect::<Vec<_>>();

        files.sort_by(|left, right| right.2.cmp(&left.2).then_with(|| right.0.cmp(&left.0)));

        let keep = settings.max_files_per_profile.max(1) as usize;
        for (index, (path, size, modified)) in files.into_iter().enumerate() {
            let too_old = DateTime::<Utc>::from(modified) < now - retention;
            let over_count = index >= keep;
            if too_old || over_count {
                if fs::remove_file(&path).is_ok() {
                    removed_bytes = removed_bytes.saturating_add(size);
                }
            }
        }
    }

    removed_bytes
}

fn list_profile_log_dirs(app_data_dir: &Path) -> Vec<PathBuf> {
    let root = paths::logs_dir(app_data_dir);
    let Ok(entries) = fs::read_dir(root) else {
        return Vec::new();
    };
    entries
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| path.is_dir())
        .collect()
}

fn active_log_path(log_dir: &Path) -> PathBuf {
    let day = Utc::now().format("%Y%m%d");
    log_dir.join(format!("frpc.{day}.log"))
}

fn rotate_if_needed(log_dir: &Path, active: &Path, settings: &LogSettings) -> bool {
    let Ok(meta) = fs::metadata(active) else {
        return false;
    };
    let max_bytes = u64::from(settings.max_file_size_mb.max(1)) * 1024 * 1024;
    if meta.len() < max_bytes {
        return false;
    }

    let stamp = Utc::now().format("%Y%m%d%H%M%S");
    let rotated = log_dir.join(format!(
        "frpc.{}.part.{}.log",
        Utc::now().format("%Y%m%d"),
        stamp
    ));
    let _ = fs::rename(active, rotated);
    let _ = File::create(active);
    true
}

fn is_log_file(path: &Path) -> bool {
    path.is_file()
        && path
            .file_name()
            .and_then(|name| name.to_str())
            .is_some_and(|name| name.starts_with("frpc.") && name.ends_with(".log"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn rotates_when_file_exceeds_size() {
        let dir = tempdir().unwrap();
        let settings = LogSettings {
            level: "info".into(),
            retention_days: 7,
            max_file_size_mb: 1,
            max_files_per_profile: 5,
        };
        let profile_id = "p1";
        let log_dir = paths::profile_log_dir(dir.path(), profile_id);
        fs::create_dir_all(&log_dir).unwrap();
        let active = active_log_path(&log_dir);
        let big = vec![b'x'; (1024 * 1024 + 10)];
        fs::write(&active, &big).unwrap();

        append_line(
            dir.path(),
            &settings,
            profile_id,
            "2026-01-01T00:00:00Z",
            "stdout",
            "info",
            "hello",
        );

        let files = fs::read_dir(&log_dir)
            .unwrap()
            .flatten()
            .map(|entry| entry.file_name().to_string_lossy().to_string())
            .collect::<Vec<_>>();
        assert!(files.iter().any(|name| name.contains(".part.")));
        let current = fs::read_to_string(active_log_path(&log_dir)).unwrap();
        assert!(current.contains("hello"));
    }

    #[test]
    fn prunes_excess_files() {
        let dir = tempdir().unwrap();
        let settings = LogSettings {
            level: "info".into(),
            retention_days: 30,
            max_file_size_mb: 20,
            max_files_per_profile: 2,
        };
        let profile_id = "p1";
        let log_dir = paths::profile_log_dir(dir.path(), profile_id);
        fs::create_dir_all(&log_dir).unwrap();
        for index in 0..5 {
            fs::write(log_dir.join(format!("frpc.2026010{index}.log")), b"log").unwrap();
        }
        let removed = prune_logs(dir.path(), &settings, Some(profile_id));
        assert!(removed > 0);
        let remaining = fs::read_dir(&log_dir).unwrap().flatten().count();
        assert_eq!(remaining, 2);
    }
}
