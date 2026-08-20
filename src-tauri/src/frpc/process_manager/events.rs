use tauri::{AppHandle, Emitter};

use crate::domain::connection::{ConnectionSnapshot, ConnectionStateChangedEvent};

pub(crate) fn emit_state(app: &AppHandle, snapshot: &ConnectionSnapshot) {
    emit_metrics(app, snapshot);
    crate::desktop::refresh_tray(app);
    crate::desktop::notify_connection_change(app, snapshot);
}

pub(crate) fn emit_metrics(app: &AppHandle, snapshot: &ConnectionSnapshot) {
    let _ = app.emit(
        "connection://state-changed",
        ConnectionStateChangedEvent {
            snapshot: snapshot.clone(),
        },
    );
}
