use std::path::Path;
use std::process::{Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

use crate::error::{AppError, AppResult};

const VERIFY_TIMEOUT: Duration = Duration::from_secs(20);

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

    let mut child = Command::new(runtime_path)
        .arg("verify")
        .arg("-c")
        .arg(config_path)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|error| AppError::Internal(format!("failed to execute frpc verify: {error}")))?;

    let deadline = Instant::now() + VERIFY_TIMEOUT;
    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) if Instant::now() < deadline => {
                thread::sleep(Duration::from_millis(50));
            }
            Ok(None) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(AppError::Internal(format!(
                    "frpc verify timed out after {}s",
                    VERIFY_TIMEOUT.as_secs()
                )));
            }
            Err(error) => {
                return Err(AppError::Internal(format!(
                    "failed to wait for frpc verify: {error}"
                )));
            }
        }
    }

    let output = child
        .wait_with_output()
        .map_err(|error| AppError::Internal(format!("failed to read frpc verify output: {error}")))?;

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
