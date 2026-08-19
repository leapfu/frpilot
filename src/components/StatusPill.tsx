import type { ConnectionState } from "../types/domain";
import { useT, type MessageKey } from "../i18n";

const stateKeys: Record<ConnectionState, MessageKey> = {
  running: "status.running",
  reconnecting: "status.reconnecting",
  starting: "status.starting",
  stopping: "status.stopping",
  stopped: "status.stopped",
  failed: "status.failed",
};

export function StatusPill({ state }: { state: ConnectionState }) {
  const t = useT();
  return (
    <span className={`status-pill status-${state}`}>
      <span className="status-dot" aria-hidden="true" />
      {t(stateKeys[state])}
    </span>
  );
}
