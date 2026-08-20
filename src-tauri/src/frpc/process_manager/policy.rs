use std::time::Duration;

use super::types::{CRASH_WINDOW, MAX_BACKOFF};

pub fn reconnect_delay(attempt: u32) -> Duration {
    // attempt 1 => 1s, 2 => 2s, 3 => 4s ... capped at 60s
    let shift = attempt.saturating_sub(1).min(6);
    let secs = 1u64
        .checked_shl(shift)
        .unwrap_or(60)
        .min(MAX_BACKOFF.as_secs());
    Duration::from_secs(secs)
}

pub fn should_count_as_crash(lived: Duration) -> bool {
    lived < CRASH_WINDOW
}

pub fn is_permanent_failure_message(message: &str) -> bool {
    let lower = message.to_ascii_lowercase();
    lower.contains("login to server failed")
        || lower.contains("authorization failed")
        || lower.contains("authentication failed")
        || lower.contains("token rejected")
        || lower.contains("invalid token")
        || lower.contains("auth failed")
        || lower.contains("config verify")
        || lower.contains("no such file")
        || lower.contains("permission denied")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    #[test]
    fn backoff_grows_and_caps_at_60s() {
        assert_eq!(reconnect_delay(1), Duration::from_secs(1));
        assert_eq!(reconnect_delay(2), Duration::from_secs(2));
        assert_eq!(reconnect_delay(3), Duration::from_secs(4));
        assert_eq!(reconnect_delay(7), Duration::from_secs(60));
        assert_eq!(reconnect_delay(20), Duration::from_secs(60));
    }

    #[test]
    fn classifies_auth_failures_as_permanent() {
        assert!(is_permanent_failure_message(
            "login to server failed: token rejected"
        ));
        assert!(is_permanent_failure_message("authorization failed"));
        assert!(!is_permanent_failure_message("connection refused"));
    }

    #[test]
    fn short_runtime_counts_as_crash() {
        assert!(should_count_as_crash(Duration::from_secs(3)));
        assert!(!should_count_as_crash(Duration::from_secs(20)));
    }
}
