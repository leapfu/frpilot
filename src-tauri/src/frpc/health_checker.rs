use std::net::TcpStream;
use std::time::Duration;

const CONNECT_TIMEOUT: Duration = Duration::from_secs(3);

/// TCP handshake time to the frps control port.
/// DNS is resolved first and excluded so the number tracks live RTT.
pub fn probe_latency_ms(endpoint: &str) -> Option<u32> {
    let endpoint = endpoint.trim();
    if endpoint.is_empty() {
        return None;
    }
    use std::net::ToSocketAddrs;
    let addrs = endpoint.to_socket_addrs().ok()?;
    for socket in addrs {
        let started = std::time::Instant::now();
        if TcpStream::connect_timeout(&socket, CONNECT_TIMEOUT).is_ok() {
            return Some(started.elapsed().as_millis().min(u128::from(u32::MAX)) as u32);
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::probe_latency_ms;

    #[test]
    fn empty_endpoint_is_unreachable() {
        assert!(probe_latency_ms("").is_none());
        assert!(probe_latency_ms("   ").is_none());
    }
}
