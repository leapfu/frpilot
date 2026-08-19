import { FileClock, Network, ServerCog, TriangleAlert } from "lucide-react";
import { useT } from "../i18n";

export interface WorkspaceMetrics {
  connected: number;
  tunnelCount: number;
  onlineTunnels: number;
  errors: number;
  profileCount: number;
  runtimeCount: number;
}

export function MetricsGrid({ metrics }: { metrics: WorkspaceMetrics }) {
  const t = useT();
  return (
    <section className="metric-grid" aria-label={t("overview.metricsAria")}>
      <article className="metric-card">
        <span className="metric-icon metric-green">
          <ServerCog size={18} />
        </span>
        <div>
          <strong>{metrics.connected}</strong>
          <span>{t("overview.connectedServers")}</span>
        </div>
        <small>{t("overview.totalProfiles", { n: metrics.profileCount })}</small>
      </article>
      <article className="metric-card">
        <span className="metric-icon metric-blue">
          <Network size={18} />
        </span>
        <div>
          <strong>{metrics.onlineTunnels}</strong>
          <span>{t("overview.onlineTunnels")}</span>
        </div>
        <small>{t("overview.totalTunnels", { n: metrics.tunnelCount })}</small>
      </article>
      <article className="metric-card metric-warning-card">
        <span className="metric-icon metric-orange">
          <TriangleAlert size={18} />
        </span>
        <div>
          <strong>{metrics.errors}</strong>
          <span>{t("overview.needsAttention")}</span>
        </div>
        <small>{t("overview.authOrConnError")}</small>
      </article>
      <article className="metric-card">
        <span className="metric-icon metric-violet">
          <FileClock size={18} />
        </span>
        <div>
          <strong>{metrics.runtimeCount}</strong>
          <span>{t("overview.installedVersions")}</span>
        </div>
        <small>{t("overview.bindSeparately")}</small>
      </article>
    </section>
  );
}
