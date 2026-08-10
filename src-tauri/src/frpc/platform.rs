use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HostTarget {
    pub platform: String,
    pub architecture: String,
    pub asset_suffix: String,
    pub archive_extension: String,
    pub binary_name: String,
}

pub fn detect_host_target() -> HostTarget {
    let platform = match std::env::consts::OS {
        "macos" => "darwin",
        "windows" => "windows",
        "linux" => "linux",
        other => other,
    }
    .to_string();

    let architecture = match std::env::consts::ARCH {
        "x86_64" => "amd64",
        "aarch64" => "arm64",
        other => other,
    }
    .to_string();

    let archive_extension = if platform == "windows" {
        "zip".to_string()
    } else {
        "tar.gz".to_string()
    };

    let binary_name = if platform == "windows" {
        "frpc.exe".to_string()
    } else {
        "frpc".to_string()
    };

    let asset_suffix = format!("{platform}_{architecture}");

    HostTarget {
        platform,
        architecture,
        asset_suffix,
        archive_extension,
        binary_name,
    }
}

pub fn official_runtime_id(version: &str, target: &HostTarget) -> String {
    format!(
        "official-{}-{}-{}",
        version.trim_start_matches('v'),
        target.platform,
        target.architecture
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_stable_runtime_id() {
        let target = HostTarget {
            platform: "darwin".into(),
            architecture: "arm64".into(),
            asset_suffix: "darwin_arm64".into(),
            archive_extension: "tar.gz".into(),
            binary_name: "frpc".into(),
        };
        assert_eq!(
            official_runtime_id("v0.70.1", &target),
            "official-0.70.1-darwin-arm64"
        );
    }
}
