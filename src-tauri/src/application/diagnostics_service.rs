use std::net::{SocketAddr, TcpListener, TcpStream, ToSocketAddrs};
use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::application::{config_service, profile_service, runtime_service};
use crate::domain::connection::ProcessState;
use crate::domain::proxy::ProxyType;
use crate::error::AppResult;
use crate::frpc::process_manager::ProcessRegistry;
use crate::i18n::{t, tf, Locale};
use crate::infrastructure::credentials::CredentialStore;
use crate::infrastructure::database::{proxy_repo, Database};
use crate::infrastructure::time::now_rfc3339;

const CONNECT_TIMEOUT: Duration = Duration::from_secs(2);

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum CheckStatus {
    Pass,
    Warn,
    Fail,
    Skip,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticsCheck {
    pub id: String,
    pub status: CheckStatus,
    pub title: String,
    pub detail: String,
    pub fix_hint: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticsReport {
    pub profile_id: String,
    pub checks: Vec<DiagnosticsCheck>,
    pub finished_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PortCheckResult {
    pub host: String,
    pub port: u16,
    pub status: CheckStatus,
    pub listening: bool,
    pub detail: String,
}

pub fn check_local_port(host: &str, port: u16, locale: Locale) -> AppResult<PortCheckResult> {
    let host = host.trim();
    if host.is_empty() {
        return Ok(PortCheckResult {
            host: host.to_string(),
            port,
            status: CheckStatus::Fail,
            listening: false,
            detail: "host is empty".into(),
        });
    }
    if port == 0 {
        return Ok(PortCheckResult {
            host: host.to_string(),
            port,
            status: CheckStatus::Fail,
            listening: false,
            detail: "port must be 1-65535".into(),
        });
    }

    let target = format!("{host}:{port}");
    match TcpStream::connect_timeout_addr(&target, CONNECT_TIMEOUT) {
        Ok(_) => Ok(PortCheckResult {
            host: host.to_string(),
            port,
            status: CheckStatus::Pass,
            listening: true,
            detail: tf(locale, "diag.port_ok", &[("target", &target)]),
        }),
        Err(error) => {
            let bind_free = can_bind_locally(host, port);
            Ok(PortCheckResult {
                host: host.to_string(),
                port,
                status: CheckStatus::Warn,
                listening: false,
                detail: tf(
                    locale,
                    if bind_free {
                        "diag.port_fail_free"
                    } else {
                        "diag.port_fail_busy"
                    },
                    &[("target", &target), ("error", &error.to_string())],
                ),
            })
        }
    }
}

pub fn run_diagnostics(
    db: &Database,
    credentials: &dyn CredentialStore,
    app_data_dir: &Path,
    processes: &Arc<ProcessRegistry>,
    profile_id: &str,
    locale: Locale,
) -> AppResult<DiagnosticsReport> {
    let profile = profile_service::get_profile(db, profile_id)?;
    let proxies = proxy_repo::list_by_profile(db.connection(), profile_id)?;
    let mut checks = Vec::new();

    let connection = processes.snapshot(profile_id);
    checks.push(match connection.state {
        ProcessState::Running => DiagnosticsCheck {
            id: "process".into(),
            status: CheckStatus::Pass,
            title: t(locale, "diag.process").into(),
            detail: tf(
                locale,
                "diag.process_running",
                &[(
                    "pid",
                    &connection
                        .pid
                        .map(|pid| format!(" (pid {pid})"))
                        .unwrap_or_default(),
                )],
            ),
            fix_hint: None,
        },
        ProcessState::Reconnecting => DiagnosticsCheck {
            id: "process".into(),
            status: CheckStatus::Warn,
            title: t(locale, "diag.process").into(),
            detail: t(locale, "diag.process_reconnecting").into(),
            fix_hint: Some(t(locale, "diag.fix_wait_logs").into()),
        },
        ProcessState::Starting => DiagnosticsCheck {
            id: "process".into(),
            status: CheckStatus::Warn,
            title: t(locale, "diag.process").into(),
            detail: t(locale, "diag.process_starting").into(),
            fix_hint: Some(t(locale, "diag.fix_wait_logs").into()),
        },
        ProcessState::Failed => DiagnosticsCheck {
            id: "process".into(),
            status: CheckStatus::Fail,
            title: t(locale, "diag.process").into(),
            detail: connection
                .last_error
                .unwrap_or_else(|| t(locale, "diag.process_failed").into()),
            fix_hint: Some(t(locale, "diag.fix_retry_conn").into()),
        },
        ProcessState::Stopping | ProcessState::Stopped => DiagnosticsCheck {
            id: "process".into(),
            status: CheckStatus::Warn,
            title: t(locale, "diag.process").into(),
            detail: t(locale, "diag.process_stopped").into(),
            fix_hint: Some(t(locale, "diag.fix_start_conn").into()),
        },
    });

    match runtime_service::resolve_runtime_for_profile(
        db,
        &profile.runtime_policy,
        &profile.runtime_id,
    ) {
        Ok(runtime) => {
            let arch_ok = runtime.platform == std::env::consts::OS
                && runtime.architecture == std::env::consts::ARCH;
            checks.push(DiagnosticsCheck {
                id: "runtime".into(),
                status: if arch_ok {
                    CheckStatus::Pass
                } else {
                    CheckStatus::Warn
                },
                title: t(locale, "diag.runtime").into(),
                detail: format!(
                    "frpc {} ({}/{}) · {}",
                    runtime.version,
                    runtime.platform,
                    runtime.architecture,
                    runtime.source.as_str()
                ),
                fix_hint: if arch_ok {
                    None
                } else {
                    Some(t(locale, "diag.fix_runtime_arch").into())
                },
            });
        }
        Err(error) => checks.push(DiagnosticsCheck {
            id: "runtime".into(),
            status: CheckStatus::Fail,
            title: t(locale, "diag.runtime").into(),
            detail: error.to_string(),
            fix_hint: Some(t(locale, "diag.fix_import_runtime").into()),
        }),
    }

    match &profile.credential_id {
        Some(id) => match credentials.get(id) {
            Ok(secret) if !secret.expose_secret().is_empty() => {
                checks.push(DiagnosticsCheck {
                    id: "credential".into(),
                    status: CheckStatus::Pass,
                    title: t(locale, "diag.credential").into(),
                    detail: t(locale, "diag.cred_ok").into(),
                    fix_hint: None,
                });
            }
            Ok(_) => checks.push(DiagnosticsCheck {
                id: "credential".into(),
                status: CheckStatus::Fail,
                title: t(locale, "diag.credential").into(),
                detail: t(locale, "diag.cred_empty").into(),
                fix_hint: Some(t(locale, "diag.fix_edit_token").into()),
            }),
            Err(error) => checks.push(DiagnosticsCheck {
                id: "credential".into(),
                status: CheckStatus::Fail,
                title: t(locale, "diag.credential").into(),
                detail: error.to_string(),
                fix_hint: Some(t(locale, "diag.fix_edit_token").into()),
            }),
        },
        None => checks.push(DiagnosticsCheck {
            id: "credential".into(),
            status: CheckStatus::Fail,
            title: t(locale, "diag.credential").into(),
            detail: t(locale, "diag.cred_missing").into(),
            fix_hint: Some(t(locale, "diag.fix_add_token").into()),
        }),
    }

    let endpoint = format!("{}:{}", profile.server_addr, profile.server_port);
    match resolve_addrs(&endpoint, locale) {
        Ok(addrs) if !addrs.is_empty() => {
            checks.push(DiagnosticsCheck {
                id: "dns".into(),
                status: CheckStatus::Pass,
                title: t(locale, "diag.dns").into(),
                detail: format!(
                    "{} → {}",
                    endpoint,
                    addrs
                        .iter()
                        .take(2)
                        .map(|addr| addr.to_string())
                        .collect::<Vec<_>>()
                        .join(", ")
                ),
                fix_hint: None,
            });

            let mut connected = false;
            let mut last_error = String::new();
            for addr in addrs.iter().take(3) {
                match TcpStream::connect_timeout(addr, CONNECT_TIMEOUT) {
                    Ok(_) => {
                        connected = true;
                        break;
                    }
                    Err(error) => last_error = error.to_string(),
                }
            }
            if connected {
                checks.push(DiagnosticsCheck {
                    id: "frpsPort".into(),
                    status: CheckStatus::Pass,
                    title: t(locale, "diag.frps_port").into(),
                    detail: tf(locale, "diag.reachable", &[("target", &endpoint)]),
                    fix_hint: None,
                });
            } else {
                checks.push(DiagnosticsCheck {
                    id: "frpsPort".into(),
                    status: CheckStatus::Fail,
                    title: t(locale, "diag.frps_port").into(),
                    detail: tf(
                        locale,
                        "diag.unreachable",
                        &[("target", &endpoint), ("error", &last_error)],
                    ),
                    fix_hint: Some(t(locale, "diag.fix_network").into()),
                });
            }
        }
        Ok(_) => checks.push(DiagnosticsCheck {
            id: "dns".into(),
            status: CheckStatus::Fail,
            title: t(locale, "diag.dns").into(),
            detail: tf(locale, "diag.dns_empty", &[("endpoint", &endpoint)]),
            fix_hint: Some(t(locale, "diag.fix_server_addr").into()),
        }),
        Err(error) => checks.push(DiagnosticsCheck {
            id: "dns".into(),
            status: CheckStatus::Fail,
            title: t(locale, "diag.dns").into(),
            detail: error,
            fix_hint: Some(t(locale, "diag.fix_server_addr").into()),
        }),
    }

    let enabled = proxies
        .iter()
        .filter(|proxy| proxy.enabled)
        .collect::<Vec<_>>();
    if enabled.is_empty() {
        checks.push(DiagnosticsCheck {
            id: "localPorts".into(),
            status: CheckStatus::Warn,
            title: t(locale, "diag.local_port").into(),
            detail: t(locale, "diag.no_tunnels").into(),
            fix_hint: Some(t(locale, "diag.fix_add_tunnel").into()),
        });
    } else {
        for proxy in enabled {
            let is_visitor = proxy
                .options
                .get("role")
                .and_then(|value| value.as_str())
                .is_some_and(|role| role.eq_ignore_ascii_case("visitor"));
            let named_title = tf(locale, "diag.local_port_named", &[("name", &proxy.name)]);
            if matches!(proxy.proxy_type, ProxyType::Udp) || is_visitor {
                checks.push(DiagnosticsCheck {
                    id: format!("localPort:{}", proxy.name),
                    status: CheckStatus::Skip,
                    title: named_title,
                    detail: if is_visitor {
                        t(locale, "diag.skip_visitor").into()
                    } else {
                        t(locale, "diag.skip_udp").into()
                    },
                    fix_hint: None,
                });
                continue;
            }
            let result = check_local_port(&proxy.local_ip, proxy.local_port, locale)?;
            checks.push(DiagnosticsCheck {
                id: format!("localPort:{}", proxy.name),
                status: result.status,
                title: named_title,
                detail: result.detail,
                fix_hint: if result.listening {
                    None
                } else {
                    Some(t(locale, "diag.fix_local_service").into())
                },
            });
        }
    }

    match config_service::prepare_verify_config(db, credentials, app_data_dir, profile_id) {
        Ok(draft) => {
            let runtime_path = draft.runtime_path.clone();
            let temp_path = draft.temp_path.clone();
            match crate::frpc::config_validator::verify_config(&runtime_path, &temp_path) {
                Ok(verify) => checks.push(DiagnosticsCheck {
                    id: "configVerify".into(),
                    status: if verify.valid {
                        CheckStatus::Pass
                    } else {
                        CheckStatus::Fail
                    },
                    title: t(locale, "diag.config_verify").into(),
                    detail: verify.message,
                    fix_hint: if verify.valid {
                        None
                    } else {
                        Some(t(locale, "diag.fix_verify_output").into())
                    },
                }),
                Err(error) => checks.push(DiagnosticsCheck {
                    id: "configVerify".into(),
                    status: CheckStatus::Fail,
                    title: t(locale, "diag.config_verify").into(),
                    detail: error.to_string(),
                    fix_hint: Some(t(locale, "diag.fix_runtime_exec").into()),
                }),
            }
            drop(draft);
        }
        Err(error) => checks.push(DiagnosticsCheck {
            id: "configVerify".into(),
            status: CheckStatus::Fail,
            title: t(locale, "diag.config_verify").into(),
            detail: error.to_string(),
            fix_hint: Some(t(locale, "diag.fix_prepare_verify").into()),
        }),
    }

    let recent = processes.recent_logs(profile_id, 80);
    let auth_fail = recent.iter().any(|line| {
        let lower = line.message.to_ascii_lowercase();
        lower.contains("login to server failed")
            || lower.contains("authorization failed")
            || lower.contains("authentication failed")
            || lower.contains("invalid token")
            || lower.contains("auth failed")
    });
    let auth_ok = recent.iter().any(|line| {
        let lower = line.message.to_ascii_lowercase();
        lower.contains("login to server success") || lower.contains("login success")
    });
    checks.push(if auth_fail {
        DiagnosticsCheck {
            id: "authHint".into(),
            status: CheckStatus::Fail,
            title: t(locale, "diag.auth_hint").into(),
            detail: t(locale, "diag.auth_fail").into(),
            fix_hint: Some(t(locale, "diag.fix_auth_token").into()),
        }
    } else if auth_ok {
        DiagnosticsCheck {
            id: "authHint".into(),
            status: CheckStatus::Pass,
            title: t(locale, "diag.auth_hint").into(),
            detail: t(locale, "diag.auth_ok").into(),
            fix_hint: None,
        }
    } else {
        DiagnosticsCheck {
            id: "authHint".into(),
            status: CheckStatus::Skip,
            title: t(locale, "diag.auth_hint").into(),
            detail: t(locale, "diag.auth_unknown").into(),
            fix_hint: Some(t(locale, "diag.fix_auth_logs").into()),
        }
    });

    Ok(DiagnosticsReport {
        profile_id: profile_id.to_string(),
        checks,
        finished_at: now_rfc3339(),
    })
}

fn resolve_addrs(endpoint: &str, locale: Locale) -> Result<Vec<SocketAddr>, String> {
    endpoint
        .to_socket_addrs()
        .map(|iter| iter.collect())
        .map_err(|error| tf(locale, "diag.dns_failed", &[("error", &error.to_string())]))
}

fn can_bind_locally(host: &str, port: u16) -> bool {
    let candidates = if host == "127.0.0.1" || host == "localhost" || host == "::1" {
        vec![format!("127.0.0.1:{port}"), format!("[::1]:{port}")]
    } else if host == "0.0.0.0" || host == "::" {
        vec![format!("127.0.0.1:{port}")]
    } else {
        vec![format!("{host}:{port}")]
    };
    for candidate in candidates {
        if TcpListener::bind(candidate).is_ok() {
            return true;
        }
    }
    false
}

trait ConnectTimeoutAddr {
    fn connect_timeout_addr(addr: &str, timeout: Duration) -> std::io::Result<TcpStream>;
}

impl ConnectTimeoutAddr for TcpStream {
    fn connect_timeout_addr(addr: &str, timeout: Duration) -> std::io::Result<TcpStream> {
        let mut last_error = None;
        for socket in addr.to_socket_addrs()? {
            match TcpStream::connect_timeout(&socket, timeout) {
                Ok(stream) => return Ok(stream),
                Err(error) => last_error = Some(error),
            }
        }
        Err(last_error.unwrap_or_else(|| {
            std::io::Error::new(std::io::ErrorKind::NotFound, "no addresses to connect")
        }))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;
    use std::thread;

    #[test]
    fn detects_listening_local_port() {
        let listener = match TcpListener::bind("127.0.0.1:0") {
            Ok(listener) => listener,
            Err(error) if error.kind() == std::io::ErrorKind::PermissionDenied => {
                return;
            }
            Err(error) => panic!("{error}"),
        };
        let port = listener.local_addr().unwrap().port();
        let _keep = thread::spawn(move || {
            let _ = listener.accept();
        });
        let result = check_local_port("127.0.0.1", port, Locale::ZhCn).unwrap();
        assert_eq!(result.status, CheckStatus::Pass);
        assert!(result.listening);
    }

    #[test]
    fn warns_when_nothing_listens() {
        let listener = match TcpListener::bind("127.0.0.1:0") {
            Ok(listener) => listener,
            Err(error) if error.kind() == std::io::ErrorKind::PermissionDenied => {
                return;
            }
            Err(error) => panic!("{error}"),
        };
        let port = listener.local_addr().unwrap().port();
        drop(listener);
        let result = check_local_port("127.0.0.1", port, Locale::ZhCn).unwrap();
        assert_eq!(result.status, CheckStatus::Warn);
        assert!(!result.listening);
    }
}
