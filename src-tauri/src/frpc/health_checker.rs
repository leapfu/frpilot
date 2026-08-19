use std::net::TcpStream;
use std::time::Duration;

const CONNECT_TIMEOUT: Duration = Duration::from_secs(3);
/// Wall-clock gap large enough to treat as sleep / network interruption.
pub const SUSPEND_GAP: Duration = Duration::from_secs(30);

/// True when monotonic health loops likely missed real time (lid close, sleep).
pub fn wall_clock_suggests_suspend(gap: Duration) -> bool {
    gap >= SUSPEND_GAP
}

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
    use super::{probe_latency_ms, wall_clock_suggests_suspend, SUSPEND_GAP};
    use std::time::Duration;

    #[test]
    fn empty_endpoint_is_unreachable() {
        assert!(probe_latency_ms("").is_none());
        assert!(probe_latency_ms("   ").is_none());
    }

    #[test]
    fn suspend_gap_ignores_short_pauses() {
        assert!(!wall_clock_suggests_suspend(Duration::from_secs(2)));
        assert!(!wall_clock_suggests_suspend(Duration::from_secs(29)));
        assert!(wall_clock_suggests_suspend(SUSPEND_GAP));
        assert!(wall_clock_suggests_suspend(Duration::from_secs(120)));
    }
}
