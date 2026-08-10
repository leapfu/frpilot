import { FileClock, Network, ServerCog, TriangleAlert } from "lucide-react";

export interface WorkspaceMetrics {
  connected: number;
  tunnelCount: number;
  onlineTunnels: number;
  errors: number;
  profileCount: number;
  runtimeCount: number;
}

export function MetricsGrid({ metrics }: { metrics: WorkspaceMetrics }) {
  return (
    <section className="metric-grid" aria-label="连接概览">
      <article className="metric-card">
        <span className="metric-icon metric-green">
          <ServerCog size={18} />
        </span>
        <div>
          <strong>{metrics.connected}</strong>
          <span>已连接服务器</span>
        </div>
        <small>共 {metrics.profileCount} 台</small>
      </article>
      <article className="metric-card">
        <span className="metric-icon metric-blue">
          <Network size={18} />
        </span>
        <div>
          <strong>{metrics.onlineTunnels}</strong>
          <span>在线隧道</span>
        </div>
        <small>共 {metrics.tunnelCount} 条</small>
      </article>
      <article className="metric-card metric-warning-card">
        <span className="metric-icon metric-orange">
          <TriangleAlert size={18} />
        </span>
        <div>
          <strong>{metrics.errors}</strong>
          <span>需要处理</span>
        </div>
        <small>认证或连接异常</small>
      </article>
      <article className="metric-card">
        <span className="metric-icon metric-violet">
          <FileClock size={18} />
        </span>
        <div>
          <strong>{metrics.runtimeCount}</strong>
          <span>已安装版本</span>
        </div>
        <small>可分别绑定</small>
      </article>
    </section>
  );
}
