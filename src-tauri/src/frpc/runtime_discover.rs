use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

use sha2::{Digest, Sha256};

use crate::domain::runtime::{DiscoveredSystemRuntime, RuntimeProbeRequest, RuntimeRecord};
use crate::frpc::runtime_probe;

const DEEP_SCAN_MAX_DEPTH: usize = 7;
const DEEP_SCAN_MAX_HITS: usize = 24;
const FOLDER_SCAN_MAX_DEPTH: usize = 10;
const FOLDER_SCAN_MAX_HITS: usize = 16;

pub fn discover_system_runtimes(
    installed: &[RuntimeRecord],
    deep: bool,
) -> Vec<DiscoveredSystemRuntime> {
    let binary_name = binary_file_name();
    let mut candidates = quick_candidate_paths(binary_name);
    if deep {
        candidates.extend(deep_home_candidate_paths(binary_name));
    }
    probe_candidates(installed, candidates, false)
}

pub fn discover_runtimes_in_folder(
    installed: &[RuntimeRecord],
    folder: &Path,
) -> Vec<DiscoveredSystemRuntime> {
    if !folder.is_dir() {
        return Vec::new();
    }
    let candidates = folder_candidate_paths(folder, binary_file_name());
    probe_candidates(installed, candidates, true)
}

fn binary_file_name() -> &'static str {
    if cfg!(windows) {
        "frpc.exe"
    } else {
        "frpc"
    }
}

fn probe_candidates(
    installed: &[RuntimeRecord],
    candidates: Vec<PathBuf>,
    from_folder_scan: bool,
) -> Vec<DiscoveredSystemRuntime> {
    let mut seen = HashSet::<String>::new();
    let mut discovered = Vec::new();

    for candidate in candidates {
        let Some(resolved) = resolve_existing_file(&candidate) else {
            continue;
        };
        let key = normalized_key(&resolved);
        if !seen.insert(key) {
            continue;
        }

        let path_string = resolved.to_string_lossy().to_string();
        let probe = runtime_probe::probe(
            RuntimeProbeRequest {
                path: path_string.clone(),
            },
            crate::i18n::Locale::default(),
        );
        if !probe.valid {
            continue;
        }

        let sha256 = file_sha256(&resolved);
        let already_imported = match sha256.as_ref() {
            Some(hash) => installed
                .iter()
                .any(|runtime| runtime.sha256.as_ref().is_some_and(|value| value == hash)),
            None => false,
        };

        discovered.push(DiscoveredSystemRuntime {
            path: path_string,
            version: probe.version,
            platform: normalize_platform(&probe.platform),
            architecture: probe.architecture,
            source_hint: if from_folder_scan {
                "folder-scan".into()
            } else {
                classify_source_hint(&resolved)
            },
            already_imported,
            sha256,
        });
    }

    discovered.sort_by(|left, right| {
        right
            .version
            .cmp(&left.version)
            .then_with(|| left.path.cmp(&right.path))
    });
    discovered
}

fn quick_candidate_paths(binary_name: &str) -> Vec<PathBuf> {
    let mut paths = Vec::new();

    if let Ok(path_var) = std::env::var("PATH") {
        for dir in std::env::split_paths(&path_var) {
            if dir.as_os_str().is_empty() {
                continue;
            }
            paths.push(dir.join(binary_name));
        }
    }

    paths.extend(common_install_paths(binary_name));
    paths
}

fn deep_home_candidate_paths(binary_name: &str) -> Vec<PathBuf> {
    home_root()
        .map(|home| walk_for_binary(&home, binary_name, DEEP_SCAN_MAX_DEPTH, DEEP_SCAN_MAX_HITS))
        .unwrap_or_default()
}

fn folder_candidate_paths(root: &Path, binary_name: &str) -> Vec<PathBuf> {
    let mut paths = walk_for_binary(
        root,
        binary_name,
        FOLDER_SCAN_MAX_DEPTH,
        FOLDER_SCAN_MAX_HITS,
    );
    paths.push(root.join(binary_name));
    paths
}

fn home_root() -> Option<PathBuf> {
    #[cfg(windows)]
    {
        std::env::var_os("USERPROFILE").map(PathBuf::from)
    }
    #[cfg(not(windows))]
    {
        std::env::var_os("HOME").map(PathBuf::from)
    }
}

fn walk_for_binary(
    root: &Path,
    binary_name: &str,
    max_depth: usize,
    max_hits: usize,
) -> Vec<PathBuf> {
    let mut found = Vec::new();
    let mut stack = vec![(root.to_path_buf(), 0usize)];

    while let Some((dir, depth)) = stack.pop() {
        if found.len() >= max_hits || depth > max_depth {
            continue;
        }
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            if found.len() >= max_hits {
                break;
            }
            let path = entry.path();
            let name = entry.file_name();
            let name_str = name.to_string_lossy();
            if path.is_dir() {
                if should_skip_dir(&name_str) {
                    continue;
                }
                stack.push((path, depth + 1));
            } else if name_str == binary_name {
                found.push(path);
            }
        }
    }

    found
}

fn should_skip_dir(name: &str) -> bool {
    matches!(
        name,
        "node_modules"
            | ".git"
            | "target"
            | "build"
            | "dist"
            | "__pycache__"
            | ".npm"
            | ".cargo"
            | "vendor"
            | "Pods"
            | "DerivedData"
            | "Library"
            | ".Trash"
            | "Applications"
            | "Movies"
            | "Music"
            | "Pictures"
            | "Public"
            | "Volumes"
    ) || name.starts_with('.')
}

fn common_install_paths(binary_name: &str) -> Vec<PathBuf> {
    let mut paths = Vec::new();

    #[cfg(windows)]
    {
        let home = std::env::var_os("USERPROFILE").map(PathBuf::from);
        let local_app_data = std::env::var_os("LOCALAPPDATA").map(PathBuf::from);
        let program_files = std::env::var_os("ProgramFiles").map(PathBuf::from);
        let program_files_x86 = std::env::var_os("ProgramFiles(x86)").map(PathBuf::from);
        let program_data = std::env::var_os("ProgramData").map(PathBuf::from);

        if let Some(local) = local_app_data {
            paths.push(local.join("frp").join(binary_name));
            paths.push(local.join("Programs").join("frp").join(binary_name));
        }
        if let Some(pf) = program_files {
            paths.push(pf.join("frp").join(binary_name));
            paths.push(pf.join("frpc").join(binary_name));
        }
        if let Some(pf86) = program_files_x86 {
            paths.push(pf86.join("frp").join(binary_name));
            paths.push(pf86.join("frpc").join(binary_name));
        }
        if let Some(data) = program_data {
            paths.push(data.join("chocolatey").join("bin").join(binary_name));
        }
        if let Some(home) = home {
            paths.push(
                home.join("scoop")
                    .join("apps")
                    .join("frp")
                    .join("current")
                    .join(binary_name),
            );
            paths.push(home.join("scoop").join("shims").join(binary_name));
            paths.push(home.join(".local").join("bin").join(binary_name));
            paths.push(home.join("bin").join(binary_name));
            append_frp_install_candidates(&mut paths, home.join("frp"), binary_name);
            append_frp_install_candidates(
                &mut paths,
                home.join("Downloads").join("frp"),
                binary_name,
            );
        }
    }

    #[cfg(not(windows))]
    {
        let home = std::env::var_os("HOME").map(PathBuf::from);
        paths.push(PathBuf::from("/usr/local/bin").join(binary_name));
        paths.push(PathBuf::from("/opt/homebrew/bin").join(binary_name));
        paths.push(PathBuf::from("/usr/bin").join(binary_name));
        paths.push(PathBuf::from("/opt/local/bin").join(binary_name));

        if let Some(home) = home {
            paths.push(home.join(".local").join("bin").join(binary_name));
            paths.push(home.join("bin").join(binary_name));
            paths.push(home.join("go").join("bin").join(binary_name));
            append_frp_install_candidates(&mut paths, home.join("frp"), binary_name);
            append_frp_install_candidates(
                &mut paths,
                home.join("Downloads").join("frp"),
                binary_name,
            );
        }

        for cellar_root in [
            PathBuf::from("/opt/homebrew/Cellar/frp"),
            PathBuf::from("/usr/local/Cellar/frp"),
        ] {
            if let Ok(entries) = fs::read_dir(cellar_root) {
                for entry in entries.flatten() {
                    let bin = entry.path().join("bin").join(binary_name);
                    paths.push(bin);
                }
            }
        }
    }

    paths
}

fn append_frp_install_candidates(paths: &mut Vec<PathBuf>, root: PathBuf, binary_name: &str) {
    paths.push(root.join(binary_name));
    let Ok(entries) = fs::read_dir(&root) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            paths.push(path.join(binary_name));
        }
    }
}

fn resolve_existing_file(path: &Path) -> Option<PathBuf> {
    if !path.is_file() {
        return None;
    }
    fs::canonicalize(path)
        .ok()
        .or_else(|| Some(path.to_path_buf()))
}

fn normalized_key(path: &Path) -> String {
    let raw = path.to_string_lossy().to_string();
    if cfg!(windows) {
        raw.to_ascii_lowercase()
    } else {
        raw
    }
}

fn file_sha256(path: &Path) -> Option<String> {
    let bytes = fs::read(path).ok()?;
    Some(hex::encode(Sha256::digest(&bytes)))
}

fn normalize_platform(platform: &str) -> String {
    match platform {
        "macos" => "darwin".into(),
        other => other.to_string(),
    }
}

fn classify_source_hint(path: &Path) -> String {
    let text = path.to_string_lossy();
    let lower = text.to_ascii_lowercase();

    if lower.contains("/frp/") || lower.ends_with("/frp") {
        return "manual".into();
    }
    if lower.contains("homebrew") || lower.contains("/cellar/frp") {
        return "homebrew".into();
    }
    if lower.contains("scoop") {
        return "scoop".into();
    }
    if lower.contains("chocolatey") {
        return "chocolatey".into();
    }
    if lower.contains("program files") {
        return "program-files".into();
    }
    if lower.contains("/usr/local/bin")
        || lower.contains("/usr/bin")
        || lower.contains("/opt/homebrew/bin")
        || lower.contains("\\shims\\")
        || lower.contains("/shims/")
    {
        return "path".into();
    }
    "deep-scan".into()
}

#[cfg(test)]
mod tests {
    use super::classify_source_hint;
    use std::path::{Path, PathBuf};

    #[test]
    fn classifies_common_hints() {
        assert_eq!(
            classify_source_hint(Path::new("/opt/homebrew/bin/frpc")),
            "homebrew"
        );
        assert_eq!(
            classify_source_hint(Path::new("/Users/demo/frp/frpc")),
            "manual"
        );
        assert_eq!(
            classify_source_hint(Path::new("/Users/demo/Desktop/tools/frpc")),
            "deep-scan"
        );
        assert_eq!(
            classify_source_hint(Path::new(r"C:\Users\demo\scoop\apps\frp\current\frpc.exe")),
            "scoop"
        );
        assert_eq!(
            classify_source_hint(Path::new(r"C:\ProgramData\chocolatey\bin\frpc.exe")),
            "chocolatey"
        );
    }

    #[test]
    fn discovers_home_frp_when_present() {
        let Ok(home) = std::env::var("HOME") else {
            return;
        };
        let candidate = PathBuf::from(home).join("frp").join("frpc");
        if !candidate.is_file() {
            return;
        }

        let found = super::discover_system_runtimes(&[], true);
        assert!(
            found
                .iter()
                .any(|item| item.path == candidate.to_string_lossy()),
            "expected {:?} in {:?}",
            candidate,
            found
        );
    }

    #[test]
    fn discovers_in_specific_folder_when_present() {
        let Ok(home) = std::env::var("HOME") else {
            return;
        };
        let folder = PathBuf::from(home).join("frp");
        if !folder.is_dir() {
            return;
        }

        let found = super::discover_runtimes_in_folder(&[], &folder);
        assert!(!found.is_empty(), "expected frpc under {:?}", folder);
        assert!(found.iter().all(|item| item.source_hint == "folder-scan"));
    }
}
