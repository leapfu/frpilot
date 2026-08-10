use std::path::Path;
use std::process::Command;

use crate::error::{AppError, AppResult};

#[derive(Debug, Clone)]
pub struct VerifyOutput {
    pub valid: bool,
    pub message: String,
    pub raw_output: String,
}

pub fn verify_config(runtime_path: &Path, config_path: &Path) -> AppResult<VerifyOutput> {
    if !runtime_path.is_file() {
        return Err(AppError::NotFound(format!(
            "frpc runtime not found: {}",
            runtime_path.display()
        )));
    }
    if !config_path.is_file() {
        return Err(AppError::NotFound(format!(
            "config file not found: {}",
            config_path.display()
        )));
    }

    let output = Command::new(runtime_path)
        .arg("verify")
        .arg("-c")
        .arg(config_path)
        .output()
        .map_err(|error| AppError::Internal(format!("failed to execute frpc verify: {error}")))?;

    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    let raw_output = match (stdout.is_empty(), stderr.is_empty()) {
        (false, false) => format!("{stdout}\n{stderr}"),
        (false, true) => stdout,
        (true, false) => stderr,
        (true, true) => String::new(),
    };

    if output.status.success() {
        Ok(VerifyOutput {
            valid: true,
            message: if raw_output.is_empty() {
                "configuration is valid".into()
            } else {
                raw_output.clone()
            },
            raw_output,
        })
    } else {
        Ok(VerifyOutput {
            valid: false,
            message: if raw_output.is_empty() {
                format!(
                    "frpc verify failed with exit code {:?}",
                    output.status.code()
                )
            } else {
                raw_output.clone()
            },
            raw_output,
        })
    }
}
