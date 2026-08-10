import type { ConnectionState } from "../types/domain";

const stateLabels: Record<ConnectionState, string> = {
  running: "已连接",
  reconnecting: "正在重连",
  starting: "正在连接",
  stopping: "正在停止",
  stopped: "已停止",
  failed: "需要处理",
};

export function StatusPill({ state }: { state: ConnectionState }) {
  return (
    <span className={`status-pill status-${state}`}>
      <span className="status-dot" aria-hidden="true" />
      {stateLabels[state]}
    </span>
  );
}
