use std::net::TcpStream;
use std::time::Duration;

const CONNECT_TIMEOUT: Duration = Duration::from_secs(3);

/// Probe whether the frps control endpoint accepts TCP connections.
pub fn frps_reachable(endpoint: &str) -> bool {
    let endpoint = endpoint.trim();
    if endpoint.is_empty() {
        return false;
    }
    TcpStream::connect_timeout_addr(endpoint, CONNECT_TIMEOUT).is_ok()
}

trait ConnectTimeoutAddr {
    fn connect_timeout_addr(addr: &str, timeout: Duration) -> std::io::Result<TcpStream>;
}

impl ConnectTimeoutAddr for TcpStream {
    fn connect_timeout_addr(addr: &str, timeout: Duration) -> std::io::Result<TcpStream> {
        use std::net::ToSocketAddrs;
        let mut last_error = None;
        for socket in addr.to_socket_addrs()? {
            match TcpStream::connect_timeout(&socket, timeout) {
                Ok(stream) => return Ok(stream),
                Err(error) => last_error = Some(error),
            }
        }
        Err(last_error.unwrap_or_else(|| {
            std::io::Error::new(std::io::ErrorKind::AddrNotAvailable, "no addresses")
        }))
    }
}

#[cfg(test)]
mod tests {
    use super::frps_reachable;

    #[test]
    fn empty_endpoint_is_unreachable() {
        assert!(!frps_reachable(""));
        assert!(!frps_reachable("   "));
    }
}
