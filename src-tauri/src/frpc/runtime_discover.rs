use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

use sha2::{Digest, Sha256};

use crate::domain::runtime::{
    DiscoveredSystemRuntime, RuntimeProbeRequest, RuntimeRecord,
};
use crate::frpc::runtime_probe;

pub fn discover_system_runtimes(
    installed: &[RuntimeRecord],
) -> Vec<DiscoveredSystemRuntime> {
    let binary_name = if cfg!(windows) {
        "frpc.exe"
    } else {
        "frpc"
    };

    let mut seen = HashSet::<String>::new();
    let mut discovered = Vec::new();

    for candidate in candidate_paths(binary_name) {
        let Some(resolved) = resolve_existing_file(&candidate) else {
            continue;
        };
        let key = normalized_key(&resolved);
        if !seen.insert(key) {
            continue;
        }

        let path_string = resolved.to_string_lossy().to_string();
        let probe = runtime_probe::probe(RuntimeProbeRequest {
            path: path_string.clone(),
        });
        if !probe.valid {
            continue;
        }

        let sha256 = file_sha256(&resolved);
        let already_imported = match sha256.as_ref() {
            Some(hash) => installed.iter().any(|runtime| {
                runtime.sha256.as_ref().is_some_and(|value| value == hash)
            }),
            None => false,
        };

        discovered.push(DiscoveredSystemRuntime {
            path: path_string,
            version: probe.version,
            platform: normalize_platform(&probe.platform),
            architecture: probe.architecture,
            source_hint: classify_source_hint(&resolved),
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

fn candidate_paths(binary_name: &str) -> Vec<PathBuf> {
    let mut paths = Vec::new();

    if let Ok(path_var) = std::env::var("PATH") {
        for dir in std::env::split_paths(&path_var) {
            if dir.as_os_str().is_empty() {
                continue;
            }
            paths.push(dir.join(binary_name));
        }
    }

    for path in common_install_paths(binary_name) {
        paths.push(path);
    }

    paths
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
        }

        // Homebrew Cellar layouts (versioned directories).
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

fn resolve_existing_file(path: &Path) -> Option<PathBuf> {
    if !path.is_file() {
        return None;
    }
    fs::canonicalize(path).ok().or_else(|| Some(path.to_path_buf()))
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
    "system".into()
}

#[cfg(test)]
mod tests {
    use super::classify_source_hint;
    use std::path::Path;

    #[test]
    fn classifies_common_hints() {
        assert_eq!(
            classify_source_hint(Path::new("/opt/homebrew/bin/frpc")),
            "homebrew"
        );
        assert_eq!(
            classify_source_hint(Path::new(
                r"C:\Users\demo\scoop\apps\frp\current\frpc.exe"
            )),
            "scoop"
        );
        assert_eq!(
            classify_source_hint(Path::new(
                r"C:\ProgramData\chocolatey\bin\frpc.exe"
            )),
            "chocolatey"
        );
    }
}
