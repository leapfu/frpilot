use std::io::{BufRead, BufReader};
use std::sync::Arc;
use std::thread;

use tauri::{AppHandle, Emitter};

use crate::domain::connection::LogLineEvent;
use crate::domain::connection::ProcessState;
use crate::frpc::log_writer;
use crate::infrastructure::time::now_rfc3339;

use super::events::emit_state;
use super::policy::is_permanent_failure_message;
use super::types::{ManagedProcess, MAX_LOG_LINES};
use super::ProcessRegistry;

pub(crate) fn spawn_log_reader<R: std::io::Read + Send + 'static>(
    registry: Arc<ProcessRegistry>,
    app: AppHandle,
    profile_id: String,
    stream: String,
    reader: R,
) {
    thread::spawn(move || {
        let buffered = BufReader::new(reader);
        for line in buffered.lines() {
            match line {
                Ok(raw) => {
                    let message = redact_log_line(&raw);
                    let level = infer_level(&message);
                    registry.push_log(
                        &app,
                        LogLineEvent {
                            profile_id: profile_id.clone(),
                            stream: stream.clone(),
                            level,
                            message,
                            timestamp: now_rfc3339(),
                        },
                    );
                }
                Err(_) => break,
            }
        }
    });
}

impl ProcessRegistry {
    pub(crate) fn push_log(&self, app: &AppHandle, event: LogLineEvent) {
        {
            let mut guard = self.logs.lock().unwrap_or_else(|error| error.into_inner());
            let buffer = guard.entry(event.profile_id.clone()).or_default();
            buffer.push_back(event.clone());
            while buffer.len() > MAX_LOG_LINES {
                buffer.pop_front();
            }
        }

        if let Ok(settings) = self.log_settings.lock() {
            log_writer::append_line(
                &self.app_data_dir,
                &settings,
                &event.profile_id,
                &event.timestamp,
                &event.stream,
                &event.level,
                &event.message,
            );
        }

        let mut state_changed = false;
        {
            let mut guard = self.inner.lock().unwrap_or_else(|error| error.into_inner());
            if let Some(process) = guard.get_mut(&event.profile_id) {
                let before = process.tunnel_states.clone();
                apply_tunnel_state_from_log(process, &event.message);
                if process.tunnel_states != before {
                    state_changed = true;
                }
                if is_permanent_failure_message(&event.message) {
                    process.permanent_failure = true;
                    process.cancel_reconnect = true;
                    process.state = ProcessState::Failed;
                    process.last_error = Some(event.message.clone());
                    if let Some(mut child) = process.child.take() {
                        let _ = child.kill();
                    }
                    state_changed = true;
                }
                if state_changed {
                    let snapshot = process.to_snapshot();
                    drop(guard);
                    emit_state(app, &snapshot);
                }
            }
        }

        let _ = app.emit("connection://log", event);
    }
}

fn infer_level(message: &str) -> String {
    let lower = message.to_ascii_lowercase();
    if lower.contains("error") || lower.contains("failed") {
        "ERROR".into()
    } else if lower.contains("warn") {
        "WARN".into()
    } else {
        "INFO".into()
    }
}

fn apply_tunnel_state_from_log(process: &mut ManagedProcess, message: &str) {
    let lower = message.to_ascii_lowercase();
    let Some(name) = extract_proxy_name(message) else {
        return;
    };
    if lower.contains("start error")
        || lower.contains("start proxy error")
        || (lower.contains("proxy") && lower.contains("error") && lower.contains("failed"))
    {
        process.tunnel_states.insert(name, "error".into());
    } else if lower.contains("start proxy success")
        || lower.contains("proxy added")
        || lower.contains("start success")
    {
        process.tunnel_states.insert(name, "online".into());
    }
}

fn extract_proxy_name(message: &str) -> Option<String> {
    let start = message.find('[')?;
    let end = message[start + 1..].find(']')?;
    let name = message[start + 1..start + 1 + end].trim();
    if name.is_empty() || name.contains(' ') && name.len() > 64 {
        return None;
    }
    let lower = name.to_ascii_lowercase();
    if lower == "frpc" || lower.starts_with("i ") || lower.contains('/') {
        return None;
    }
    Some(name.to_string())
}

pub fn redact_log_line(line: &str) -> String {
    let mut output = strip_ansi(line);
    for key in ["auth.token", "token", "password", "secret"] {
        if let Some(redacted) = redact_key_value(&output, key) {
            output = redacted;
        }
    }
    output
}

/// Remove terminal color / style escape sequences so the UI shows plain text.
fn strip_ansi(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = String::with_capacity(input.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] != 0x1b {
            let ch = input[i..].chars().next().expect("valid UTF-8 slice");
            out.push(ch);
            i += ch.len_utf8();
            continue;
        }
        i += 1;
        if i >= bytes.len() {
            break;
        }
        match bytes[i] {
            b'[' => {
                // CSI: ESC [ ... final (@-~)
                i += 1;
                while i < bytes.len() {
                    let b = bytes[i];
                    i += 1;
                    if (0x40..=0x7e).contains(&b) {
                        break;
                    }
                }
            }
            b']' => {
                // OSC: ESC ] ... BEL or ST (ESC \)
                i += 1;
                while i < bytes.len() {
                    if bytes[i] == 0x07 {
                        i += 1;
                        break;
                    }
                    if bytes[i] == 0x1b && i + 1 < bytes.len() && bytes[i + 1] == b'\\' {
                        i += 2;
                        break;
                    }
                    i += 1;
                }
            }
            b'(' | b')' => {
                i += 1;
                if i < bytes.len() {
                    i += 1;
                }
            }
            _ => {
                i += 1;
            }
        }
    }
    out
}

fn redact_key_value(input: &str, key: &str) -> Option<String> {
    let lower = input.to_ascii_lowercase();
    let key_lower = key.to_ascii_lowercase();
    let idx = lower.find(&key_lower)?;
    let after_key = &input[idx + key.len()..];
    let eq_offset = after_key.find('=')?;
    let value_start = idx + key.len() + eq_offset + 1;
    let rest = input[value_start..].trim_start();
    let (prefix, _) = input.split_at(value_start);
    let trimmed_prefix = prefix.trim_end();

    if let Some(rest) = rest.strip_prefix('"') {
        if let Some(end) = rest.find('"') {
            return Some(format!("{trimmed_prefix}=\"***\"{}", &rest[(end + 1)..]));
        }
    }

    let mut chars = rest.chars();
    let mut consumed = 0;
    for ch in chars.by_ref() {
        if ch.is_whitespace() || ch == ',' || ch == '}' || ch == ']' {
            break;
        }
        consumed += ch.len_utf8();
    }
    Some(format!("{trimmed_prefix}=***{}", &rest[consumed..]))
}

#[cfg(test)]
mod tests {
    use super::{redact_log_line, strip_ansi};

    #[test]
    fn redacts_token_assignments() {
        let line = r#"auth.token = "super-secret" login ok"#;
        let redacted = redact_log_line(line);
        assert!(redacted.contains("***"));
        assert!(!redacted.contains("super-secret"));
    }

    #[test]
    fn strips_ansi_color_codes() {
        let colored = "\u{1b}[1;34mINFO\u{1b}[0m [sub/root.go:194] start frpc service";
        assert_eq!(
            strip_ansi(colored),
            "INFO [sub/root.go:194] start frpc service"
        );
        let via_redact = redact_log_line(colored);
        assert!(!via_redact.contains('\u{1b}'));
        assert!(!via_redact.contains("[1;34m"));
        assert!(via_redact.starts_with("INFO"));
    }
}
