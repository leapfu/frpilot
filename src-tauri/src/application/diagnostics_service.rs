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

pub fn check_local_port(host: &str, port: u16) -> AppResult<PortCheckResult> {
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
            detail: format!("{target} 可连接"),
        }),
        Err(error) => {
            let bind_free = can_bind_locally(host, port);
            Ok(PortCheckResult {
                host: host.to_string(),
                port,
                status: CheckStatus::Warn,
                listening: false,
                detail: format!(
                    "{target} 无法连接（{error}）{}",
                    if bind_free {
                        "；本机该端口当前空闲"
                    } else {
                        "；本机该端口可能被占用"
                    }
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
) -> AppResult<DiagnosticsReport> {
    let profile = profile_service::get_profile(db, profile_id)?;
    let proxies = proxy_repo::list_by_profile(db.connection(), profile_id)?;
    let mut checks = Vec::new();

    let connection = processes.snapshot(profile_id);
    checks.push(match connection.state {
        ProcessState::Running => DiagnosticsCheck {
            id: "process".into(),
            status: CheckStatus::Pass,
            title: "进程状态".into(),
            detail: format!(
                "运行中{}",
                connection
                    .pid
                    .map(|pid| format!(" (pid {pid})"))
                    .unwrap_or_default()
            ),
            fix_hint: None,
        },
        ProcessState::Reconnecting => DiagnosticsCheck {
            id: "process".into(),
            status: CheckStatus::Warn,
            title: "进程状态".into(),
            detail: "正在重连".into(),
            fix_hint: Some("等待连接稳定，或查看实时日志".into()),
        },
        ProcessState::Starting => DiagnosticsCheck {
            id: "process".into(),
            status: CheckStatus::Warn,
            title: "进程状态".into(),
            detail: "正在启动".into(),
            fix_hint: Some("等待连接稳定，或查看实时日志".into()),
        },
        ProcessState::Failed => DiagnosticsCheck {
            id: "process".into(),
            status: CheckStatus::Fail,
            title: "进程状态".into(),
            detail: connection
                .last_error
                .unwrap_or_else(|| "连接失败".into()),
            fix_hint: Some("检查 Token、运行时和 frps 连通性后重试".into()),
        },
        ProcessState::Stopping | ProcessState::Stopped => DiagnosticsCheck {
            id: "process".into(),
            status: CheckStatus::Warn,
            title: "进程状态".into(),
            detail: "当前未连接".into(),
            fix_hint: Some("可在概览或服务器页启动连接".into()),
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
                title: "运行时".into(),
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
                    Some("当前运行时平台/架构与本机不一致，建议重新下载或导入".into())
                },
            });
        }
        Err(error) => checks.push(DiagnosticsCheck {
            id: "runtime".into(),
            status: CheckStatus::Fail,
            title: "运行时".into(),
            detail: error.to_string(),
            fix_hint: Some("在运行时页导入或下载可用的 frpc".into()),
        }),
    }

    match &profile.credential_id {
        Some(id) => match credentials.get(id) {
            Ok(secret) if !secret.expose_secret().is_empty() => {
                checks.push(DiagnosticsCheck {
                    id: "credential".into(),
                    status: CheckStatus::Pass,
                    title: "认证令牌".into(),
                    detail: "系统凭据库中已保存 Token".into(),
                    fix_hint: None,
                });
            }
            Ok(_) => checks.push(DiagnosticsCheck {
                id: "credential".into(),
                status: CheckStatus::Fail,
                title: "认证令牌".into(),
                detail: "Token 为空".into(),
                fix_hint: Some("编辑服务器并重新填写 Token".into()),
            }),
            Err(error) => checks.push(DiagnosticsCheck {
                id: "credential".into(),
                status: CheckStatus::Fail,
                title: "认证令牌".into(),
                detail: error.to_string(),
                fix_hint: Some("编辑服务器并重新填写 Token".into()),
            }),
        },
        None => checks.push(DiagnosticsCheck {
            id: "credential".into(),
            status: CheckStatus::Fail,
            title: "认证令牌".into(),
            detail: "未配置 Token".into(),
            fix_hint: Some("编辑服务器并填写 Token".into()),
        }),
    }

    let endpoint = format!("{}:{}", profile.server_addr, profile.server_port);
    match resolve_addrs(&endpoint) {
        Ok(addrs) if !addrs.is_empty() => {
            checks.push(DiagnosticsCheck {
                id: "dns".into(),
                status: CheckStatus::Pass,
                title: "DNS 解析".into(),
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
                    title: "frps 端口".into(),
                    detail: format!("{endpoint} 可连接"),
                    fix_hint: None,
                });
            } else {
                checks.push(DiagnosticsCheck {
                    id: "frpsPort".into(),
                    status: CheckStatus::Fail,
                    title: "frps 端口".into(),
                    detail: format!("{endpoint} 无法连接：{last_error}"),
                    fix_hint: Some("检查服务器地址、端口和网络连通性".into()),
                });
            }
        }
        Ok(_) => checks.push(DiagnosticsCheck {
            id: "dns".into(),
            status: CheckStatus::Fail,
            title: "DNS 解析".into(),
            detail: format!("未解析到地址：{endpoint}"),
            fix_hint: Some("检查 serverAddr 是否正确".into()),
        }),
        Err(error) => checks.push(DiagnosticsCheck {
            id: "dns".into(),
            status: CheckStatus::Fail,
            title: "DNS 解析".into(),
            detail: error,
            fix_hint: Some("检查 serverAddr 是否正确".into()),
        }),
    }

    let enabled = proxies.iter().filter(|proxy| proxy.enabled).collect::<Vec<_>>();
    if enabled.is_empty() {
        checks.push(DiagnosticsCheck {
            id: "localPorts".into(),
            status: CheckStatus::Warn,
            title: "本地端口".into(),
            detail: "没有启用的隧道".into(),
            fix_hint: Some("添加并启用至少一条隧道".into()),
        });
    } else {
        for proxy in enabled {
            if matches!(proxy.proxy_type, ProxyType::Udp) {
                checks.push(DiagnosticsCheck {
                    id: format!("localPort:{}", proxy.name),
                    status: CheckStatus::Skip,
                    title: format!("本地端口 · {}", proxy.name),
                    detail: "UDP 隧道跳过 TCP 连通性检查".into(),
                    fix_hint: None,
                });
                continue;
            }
            let result = check_local_port(&proxy.local_ip, proxy.local_port)?;
            checks.push(DiagnosticsCheck {
                id: format!("localPort:{}", proxy.name),
                status: result.status,
                title: format!("本地端口 · {}", proxy.name),
                detail: result.detail,
                fix_hint: if result.listening {
                    None
                } else {
                    Some("确认本地服务已启动，或检查 IP/端口配置".into())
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
                    title: "配置验证".into(),
                    detail: verify.message,
                    fix_hint: if verify.valid {
                        None
                    } else {
                        Some("根据 frpc verify 输出修正隧道或服务器配置".into())
                    },
                }),
                Err(error) => checks.push(DiagnosticsCheck {
                    id: "configVerify".into(),
                    status: CheckStatus::Fail,
                    title: "配置验证".into(),
                    detail: error.to_string(),
                    fix_hint: Some("确认运行时可执行，并检查配置文件权限".into()),
                }),
            }
            drop(draft);
        }
        Err(error) => checks.push(DiagnosticsCheck {
            id: "configVerify".into(),
            status: CheckStatus::Fail,
            title: "配置验证".into(),
            detail: error.to_string(),
            fix_hint: Some("补全 Token 与隧道后重试验证".into()),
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
            title: "鉴权结果".into(),
            detail: "最近日志显示登录/鉴权失败".into(),
            fix_hint: Some("检查 Token 是否与 frps 一致".into()),
        }
    } else if auth_ok {
        DiagnosticsCheck {
            id: "authHint".into(),
            status: CheckStatus::Pass,
            title: "鉴权结果".into(),
            detail: "最近日志显示已成功登录 frps".into(),
            fix_hint: None,
        }
    } else {
        DiagnosticsCheck {
            id: "authHint".into(),
            status: CheckStatus::Skip,
            title: "鉴权结果".into(),
            detail: "尚无足够日志判断 Token 是否被接受".into(),
            fix_hint: Some("启动连接后查看实时日志中的 login 结果".into()),
        }
    });

    Ok(DiagnosticsReport {
        profile_id: profile_id.to_string(),
        checks,
        finished_at: now_rfc3339(),
    })
}

fn resolve_addrs(endpoint: &str) -> Result<Vec<SocketAddr>, String> {
    endpoint
        .to_socket_addrs()
        .map(|iter| iter.collect())
        .map_err(|error| format!("DNS 解析失败：{error}"))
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
        let result = check_local_port("127.0.0.1", port).unwrap();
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
        let result = check_local_port("127.0.0.1", port).unwrap();
        assert_eq!(result.status, CheckStatus::Warn);
        assert!(!result.listening);
    }
}
