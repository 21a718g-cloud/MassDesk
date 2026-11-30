use crate::contracts::Change;
use serde::Serialize;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};

pub const EVENT_JOB_CHANGED: &str = "jobChanged";
pub const EVENT_OPERATION_CHANGED: &str = "operationChanged";
pub const EVENT_INVENTORY_CHANGED: &str = "inventoryChanged";
pub const EVENT_SOURCE_CHANGED: &str = "sourceChanged";

const DEFAULT_PROGRESS_INTERVAL: Duration = Duration::from_millis(250);

/// Rate-limits noisy progress updates to at most four emissions per second.
#[derive(Debug, Clone)]
pub struct ProgressLimiter {
    min_interval: Duration,
    last_emitted: Option<Instant>,
}

impl Default for ProgressLimiter {
    fn default() -> Self {
        Self::new(DEFAULT_PROGRESS_INTERVAL)
    }
}

impl ProgressLimiter {
    pub fn new(min_interval: Duration) -> Self {
        Self {
            min_interval,
            last_emitted: None,
        }
    }

    /// Returns `true` when enough time has elapsed since the previous emission.
    pub fn admit(&mut self, now: Instant) -> bool {
        match self.last_emitted {
            Some(previous) if now.saturating_duration_since(previous) < self.min_interval => false,
            _ => {
                self.last_emitted = Some(now);
                true
            }
        }
    }

    pub fn reset(&mut self) {
        self.last_emitted = None;
    }
}

/// Monotonic revision tracker for typed desktop events emitted to the main window.
#[derive(Default)]
pub struct EventBus {
    revision: AtomicU64,
}

impl EventBus {
    pub fn emit_main<T: Serialize + Clone>(&self, app: &AppHandle, event: &str, data: T) {
        let revision = self.revision.fetch_add(1, Ordering::AcqRel) + 1;
        let timestamp = unix_timestamp_secs();
        let payload = Change {
            revision,
            timestamp,
            data,
        };
        let _ = app.emit_to("main", event, payload);
    }
}

pub fn unix_timestamp_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or(0)
}
