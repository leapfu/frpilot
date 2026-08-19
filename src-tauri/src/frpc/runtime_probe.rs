use std::{path::Path, process::Command};

use crate::domain::runtime::{RuntimeProbeRequest, RuntimeProbeResult};
use crate::i18n::{t, tf, Locale};

pub fn probe(request: RuntimeProbeRequest, locale: Locale) -> RuntimeProbeResult {
    let path = Path::new(&request.path);
    if !path.is_file() {
        return RuntimeProbeResult::failure(request.path, t(locale, "probe.missing"));
    }

    let output = match Command::new(path).arg("--version").output() {
        Ok(output) => output,
        Err(error) => {
            return RuntimeProbeResult::failure(
                request.path,
                tf(locale, "probe.exec_fail", &[("error", &error.to_string())]),
            )
        }
    };

    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    let raw_output = if stdout.is_empty() { stderr } else { stdout };

    if !output.status.success() {
        return RuntimeProbeResult::failure(
            request.path,
            if raw_output.is_empty() {
                tf(
                    locale,
                    "probe.version_fail",
                    &[(
                        "code",
                        &output
                            .status
                            .code()
                            .map(|code| code.to_string())
                            .unwrap_or_else(|| "?".into()),
                    )],
                )
            } else {
                raw_output
            },
        );
    }

    let lowercase = raw_output.to_ascii_lowercase();
    let version = parse_version(&raw_output);
    let looks_like_frpc =
        lowercase.contains("frpc") || lowercase.contains("frp") || version.is_some();

    if !looks_like_frpc {
        return RuntimeProbeResult::failure(request.path, t(locale, "probe.not_frpc"));
    }

    let version = version.unwrap_or_else(|| "unknown".to_string());

    RuntimeProbeResult {
        path: request.path,
        version,
        raw_version_output: raw_output,
        platform: std::env::consts::OS.to_string(),
        architecture: std::env::consts::ARCH.to_string(),
        valid: true,
        error: None,
    }
}

fn parse_version(output: &str) -> Option<String> {
    output
        .split_whitespace()
        .map(|part| {
            part.trim_matches(|character: char| {
                !(character.is_ascii_alphanumeric() || matches!(character, '.' | '-' | '+' | '_'))
            })
        })
        .find(|part| {
            let trimmed = part.strip_prefix('v').unwrap_or(part);
            let mut chunks = trimmed.split('.');
            chunks
                .next()
                .is_some_and(|chunk| !chunk.is_empty() && chunk.chars().all(|c| c.is_ascii_digit()))
                && chunks.next().is_some_and(|chunk| {
                    !chunk.is_empty() && chunk.chars().all(|c| c.is_ascii_digit())
                })
        })
        .map(|part| part.trim_start_matches('v').to_string())
}

#[cfg(test)]
mod tests {
    use super::parse_version;

    #[test]
    fn parses_common_version_output() {
        assert_eq!(parse_version("frpc version 0.69.0"), Some("0.69.0".into()));
        assert_eq!(
            parse_version("v0.68.1-custom"),
            Some("0.68.1-custom".into())
        );
        assert_eq!(parse_version("0.70.1"), Some("0.70.1".into()));
    }

    #[test]
    fn rejects_text_without_version() {
        assert_eq!(parse_version("frpc development build"), None);
    }

    #[test]
    fn missing_file_uses_locale() {
        use crate::domain::runtime::RuntimeProbeRequest;
        use crate::i18n::Locale;

        let zh = super::probe(
            RuntimeProbeRequest {
                path: "/definitely/missing/frpc".into(),
            },
            Locale::ZhCn,
        );
        assert!(!zh.valid);
        assert_eq!(zh.error.as_deref(), Some("选择的 frpc 文件不存在"));

        let en = super::probe(
            RuntimeProbeRequest {
                path: "/definitely/missing/frpc".into(),
            },
            Locale::EnUs,
        );
        assert!(!en.valid);
        assert_eq!(
            en.error.as_deref(),
            Some("The selected frpc file does not exist")
        );
    }
}
