use std::net::{SocketAddr, TcpListener, TcpStream, ToSocketAddrs};
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::application::{profile_service, runtime_service};
use crate::domain::proxy::ProxyType;
use crate::error::AppResult;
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
    profile_id: &str,
) -> AppResult<DiagnosticsReport> {
    let profile = profile_service::get_profile(db, profile_id)?;
    let proxies = proxy_repo::list_by_profile(db.connection(), profile_id)?;
    let mut checks = Vec::new();

    match runtime_service::resolve_runtime_for_profile(
        db,
        &profile.runtime_policy,
        &profile.runtime_id,
    ) {
        Ok(runtime) => checks.push(DiagnosticsCheck {
            id: "runtime".into(),
            status: CheckStatus::Pass,
            title: "运行时".into(),
            detail: format!("frpc {} ({})", runtime.version, runtime.source.as_str()),
            fix_hint: None,
        }),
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

    checks.push(DiagnosticsCheck {
        id: "authHint".into(),
        status: CheckStatus::Skip,
        title: "鉴权结果".into(),
        detail: "需实际连接 frps 后才能确认 Token 是否被接受".into(),
        fix_hint: Some("启动连接后查看日志中的 login 结果".into()),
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
