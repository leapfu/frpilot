use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
#[cfg(unix)]
use std::thread;
#[cfg(unix)]
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};
use crate::infrastructure::paths;

const PID_FILE_NAME: &str = "frpc.pid.json";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PidRecord {
    pub profile_id: String,
    pub pid: u32,
    pub config_path: String,
    pub runtime_path: String,
}

#[derive(Debug, Clone, Default)]
pub struct CleanupReport {
    pub scanned: usize,
    pub terminated: Vec<(String, u32)>,
    pub stale_removed: usize,
    /// Profiles that had a pid record at startup (crash / force-quit leftovers).
    pub recovered_profile_ids: Vec<String>,
}

pub fn pid_file_path(work_dir: &Path) -> PathBuf {
    work_dir.join(PID_FILE_NAME)
}

pub fn write_pid_record(work_dir: &Path, record: &PidRecord) -> AppResult<()> {
    fs::create_dir_all(work_dir)
        .map_err(|error| AppError::Internal(format!("failed to create profile dir: {error}")))?;
    let path = pid_file_path(work_dir);
    let payload = serde_json::to_vec_pretty(record)
        .map_err(|error| AppError::Internal(format!("failed to encode pid record: {error}")))?;
    fs::write(&path, payload)
        .map_err(|error| AppError::Internal(format!("failed to write pid record: {error}")))
}

pub fn clear_pid_record(work_dir: &Path) {
    let path = pid_file_path(work_dir);
    let _ = fs::remove_file(path);
}

pub fn read_pid_record(work_dir: &Path) -> Option<PidRecord> {
    let path = pid_file_path(work_dir);
    let bytes = fs::read(path).ok()?;
    serde_json::from_slice(&bytes).ok()
}

pub fn cleanup_orphaned_processes(app_data_dir: &Path) -> CleanupReport {
    let mut report = CleanupReport::default();
    let profiles_root = app_data_dir.join("profiles");
    let entries = match fs::read_dir(&profiles_root) {
        Ok(entries) => entries,
        Err(_) => return report,
    };

    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let Some(record) = read_pid_record(&path) else {
            continue;
        };
        report.scanned += 1;
        if !report.recovered_profile_ids.contains(&record.profile_id) {
            report.recovered_profile_ids.push(record.profile_id.clone());
        }

        if !is_process_alive(record.pid) {
            clear_pid_record(&path);
            report.stale_removed += 1;
            continue;
        }

        let cmdline = process_command_line(record.pid).unwrap_or_default();
        if !looks_like_managed_frpc(&cmdline, &record.config_path, &record.runtime_path) {
            // PID reused by unrelated process — drop stale marker only.
            clear_pid_record(&path);
            report.stale_removed += 1;
            continue;
        }

        if terminate_pid(record.pid) {
            report
                .terminated
                .push((record.profile_id.clone(), record.pid));
        }
        clear_pid_record(&path);
    }

    report
}

pub fn terminate_recorded_orphan(app_data_dir: &Path, profile_id: &str) -> bool {
    let work_dir = paths::profile_dir(app_data_dir, profile_id);
    let Some(record) = read_pid_record(&work_dir) else {
        return false;
    };
    let mut killed = false;
    if is_process_alive(record.pid) {
        let cmdline = process_command_line(record.pid).unwrap_or_default();
        if looks_like_managed_frpc(&cmdline, &record.config_path, &record.runtime_path) {
            killed = terminate_pid(record.pid);
        }
    }
    clear_pid_record(&work_dir);
    killed
}

pub fn looks_like_managed_frpc(cmdline: &str, config_path: &str, runtime_path: &str) -> bool {
    if cmdline.trim().is_empty() {
        return false;
    }
    let lower = cmdline.to_ascii_lowercase();
    let runtime_name = Path::new(runtime_path)
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("frpc")
        .to_ascii_lowercase();
    let has_runtime = lower.contains(&runtime_name) || lower.contains("frpc");
    let has_config = cmdline.contains(config_path)
        || cmdline.contains(&config_path.replace('\\', "/"))
        || Path::new(config_path)
            .file_name()
            .and_then(|name| name.to_str())
            .map(|name| cmdline.contains(name))
            .unwrap_or(false);
    has_runtime && has_config
}

pub fn is_process_alive(pid: u32) -> bool {
    if pid == 0 {
        return false;
    }
    #[cfg(unix)]
    {
        Command::new("kill")
            .args(["-0", &pid.to_string()])
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .status()
            .map(|status| status.success())
            .unwrap_or(false)
    }
    #[cfg(windows)]
    {
        Command::new("tasklist")
            .args(["/FI", &format!("PID eq {pid}"), "/NH"])
            .output()
            .map(|output| {
                let text = String::from_utf8_lossy(&output.stdout);
                text.contains(&pid.to_string())
            })
            .unwrap_or(false)
    }
}

pub fn process_command_line(pid: u32) -> Option<String> {
    #[cfg(any(target_os = "macos", target_os = "linux"))]
    {
        let output = Command::new("ps")
            .args(["-p", &pid.to_string(), "-o", "args="])
            .output()
            .ok()?;
        if !output.status.success() {
            return None;
        }
        let text = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if text.is_empty() {
            None
        } else {
            Some(text)
        }
    }
    #[cfg(windows)]
    {
        let output = Command::new("wmic")
            .args([
                "process",
                "where",
                &format!("ProcessId={pid}"),
                "get",
                "CommandLine",
                "/VALUE",
            ])
            .output()
            .ok()?;
        if !output.status.success() {
            return None;
        }
        let text = String::from_utf8_lossy(&output.stdout);
        text.lines()
            .find_map(|line| {
                line.strip_prefix("CommandLine=")
                    .map(|value| value.trim().to_string())
            })
            .filter(|value| !value.is_empty())
    }
    #[cfg(not(any(target_os = "macos", target_os = "linux", windows)))]
    {
        let _ = pid;
        None
    }
}

pub fn terminate_pid(pid: u32) -> bool {
    if pid == 0 {
        return false;
    }

    #[cfg(unix)]
    {
        let _ = Command::new("kill")
            .args(["-TERM", &pid.to_string()])
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .status();
        let deadline = std::time::Instant::now() + Duration::from_secs(3);
        while std::time::Instant::now() < deadline {
            if !is_process_alive(pid) {
                return true;
            }
            thread::sleep(Duration::from_millis(100));
        }
        let _ = Command::new("kill")
            .args(["-KILL", &pid.to_string()])
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .status();
        thread::sleep(Duration::from_millis(100));
        !is_process_alive(pid)
    }

    #[cfg(windows)]
    {
        Command::new("taskkill")
            .args(["/PID", &pid.to_string(), "/T", "/F"])
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .status()
            .map(|status| status.success())
            .unwrap_or(false)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn roundtrips_pid_record() {
        let dir = tempdir().unwrap();
        let record = PidRecord {
            profile_id: "p1".into(),
            pid: 4242,
            config_path: "/tmp/profiles/p1/frpc.toml".into(),
            runtime_path: "/tmp/runtimes/frpc".into(),
        };
        write_pid_record(dir.path(), &record).unwrap();
        assert_eq!(read_pid_record(dir.path()).as_ref(), Some(&record));
        clear_pid_record(dir.path());
        assert!(read_pid_record(dir.path()).is_none());
    }

    #[test]
    fn matches_managed_frpc_command_lines() {
        assert!(looks_like_managed_frpc(
            "/Users/me/runtimes/frpc -c /Users/me/profiles/abc/frpc.toml",
            "/Users/me/profiles/abc/frpc.toml",
            "/Users/me/runtimes/frpc",
        ));
        assert!(!looks_like_managed_frpc(
            "/usr/bin/zsh",
            "/Users/me/profiles/abc/frpc.toml",
            "/Users/me/runtimes/frpc",
        ));
        assert!(!looks_like_managed_frpc(
            "",
            "/Users/me/profiles/abc/frpc.toml",
            "/Users/me/runtimes/frpc",
        ));
    }

    #[test]
    fn cleanup_removes_stale_records_without_live_process() {
        let root = tempdir().unwrap();
        let profile_dir = root.path().join("profiles").join("dead");
        fs::create_dir_all(&profile_dir).unwrap();
        write_pid_record(
            &profile_dir,
            &PidRecord {
                profile_id: "dead".into(),
                pid: 1_u32.wrapping_mul(999_999_999), // almost certainly dead
                config_path: profile_dir.join("frpc.toml").to_string_lossy().into(),
                runtime_path: "/usr/bin/frpc".into(),
            },
        )
        .unwrap();

        let report = cleanup_orphaned_processes(root.path());
        assert_eq!(report.scanned, 1);
        assert_eq!(report.stale_removed, 1);
        assert_eq!(report.recovered_profile_ids, vec!["dead".to_string()]);
        assert!(report.terminated.is_empty());
        assert!(read_pid_record(&profile_dir).is_none());
    }
}
