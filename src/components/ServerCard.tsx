import { useEffect, useState } from "react";
import {
  Activity,
  ArrowRight,
  CircleStop,
  Clock3,
  Copy,
  LoaderCircle,
  Play,
  RotateCcw,
  Server,
} from "lucide-react";
import { useT } from "../i18n";
import { formatUptime } from "../lib/format";
import type { ServerProfileSummary } from "../types/domain";
import { StatusPill } from "./StatusPill";

function useNow(enabled: boolean, intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) {
      return;
    }
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [enabled, intervalMs]);
  return now;
}

interface ServerCardProps {
  profile: ServerProfileSummary;
  busy?: boolean;
  onSelect: (profile: ServerProfileSummary) => void;
  onToggleConnection?: (profile: ServerProfileSummary) => void;
  onRetry?: (profile: ServerProfileSummary) => void;
}

export function ServerCard({
  profile,
  busy = false,
  onSelect,
  onToggleConnection,
  onRetry,
}: ServerCardProps) {
  const t = useT();
  const isRunning =
    profile.state === "running" || profile.state === "reconnecting";
  const isTransient =
    profile.state === "starting" ||
    profile.state === "stopping" ||
    profile.state === "reconnecting";
  const hasError = profile.state === "failed";
  const now = useNow(isRunning);

  return (
    <article className={`server-card ${hasError ? "server-card-error" : ""}`}>
      <div className="server-card-header">
        <div className="server-title-block">
          <span className="server-icon" aria-hidden="true">
            <Server size={18} strokeWidth={1.8} />
          </span>
          <div>
            <div className="server-title-row">
              <h3>{profile.name}</h3>
              <StatusPill state={profile.state} />
            </div>
            <p className="server-address">{profile.address}</p>
          </div>
        </div>
        <button
          className="icon-button"
          type="button"
          aria-label={t("servers.copyAddressAria", { name: profile.name })}
          title={t("servers.copyAddressTitle")}
          onClick={() => navigator.clipboard?.writeText(profile.address).catch(() => undefined)}
        >
          <Copy size={16} />
        </button>
      </div>

      <div className="server-meta-strip">
        <span>
          <span className="meta-label">frpc</span>
          <strong>v{profile.runtimeVersion}</strong>
          <small>{profile.runtimeSource}</small>
        </span>
        {isRunning && profile.uptime && (
          <span>
            <Clock3 size={14} />
            <strong>{formatUptime(profile.uptime, now) ?? profile.uptime}</strong>
            <small>{t("servers.uptime")}</small>
          </span>
        )}
        {isRunning && typeof profile.latency === "number" && (
          <span>
            <Activity size={14} />
            <strong>{profile.latency} ms</strong>
            <small>{t("servers.latency")}</small>
          </span>
        )}
      </div>

      {hasError && (
        <div className="error-callout">
          <div>
            <strong>{t("servers.connectFailed")}</strong>
            <p>{profile.lastError ?? t("servers.connectFailedFallback")}</p>
          </div>
          <button
            type="button"
            className="text-button danger-text"
            onClick={() => onRetry?.(profile)}
          >
            {t("servers.retryConnect")}
            <ArrowRight size={14} />
          </button>
        </div>
      )}

      <div className="tunnel-list" aria-label={t("servers.tunnelsAria", { name: profile.name })}>
        {profile.tunnels.length === 0 && (
          <div className="tunnel-row">
            <span className="tunnel-state tunnel-offline" aria-hidden="true" />
            <span className="tunnel-name">{t("common.noTunnels")}</span>
          </div>
        )}
        {profile.tunnels.map((tunnel) => (
          <div className="tunnel-row" key={tunnel.id}>
            <span className={`tunnel-state tunnel-${tunnel.state}`} aria-hidden="true" />
            <span className="tunnel-name">{tunnel.name}</span>
            <span className="protocol-chip">{tunnel.type}</span>
            <span className="tunnel-route">
              {tunnel.localAddress}
              <ArrowRight size={13} />
              {tunnel.publicAddress}
            </span>
          </div>
        ))}
      </div>

      <div className="server-card-footer">
        <span className="tunnel-count">
          {t("servers.tunnelsOnlineCount", {
            online: profile.tunnels.filter((tunnel) => tunnel.state === "online").length,
            total: profile.tunnels.length,
          })}
        </span>
        <div className="server-actions">
          <button
            className="secondary-button compact"
            type="button"
            disabled={busy || isTransient}
            onClick={() => onToggleConnection?.(profile)}
          >
            {busy || isTransient ? (
              <LoaderCircle size={15} className="icon-spin" />
            ) : isRunning ? (
              <CircleStop size={15} />
            ) : (
              <Play size={15} />
            )}
            {isRunning || profile.state === "stopping"
              ? t("servers.stop")
              : t("servers.connect")}
          </button>
          {hasError && (
            <button
              className="secondary-button compact"
              type="button"
              disabled={busy}
              onClick={() => onRetry?.(profile)}
            >
              <RotateCcw size={15} />
              {t("servers.retry")}
            </button>
          )}
          <button
            className="detail-button"
            type="button"
            onClick={() => onSelect(profile)}
          >
            {t("servers.viewDetails")}
            <ArrowRight size={15} />
          </button>
        </div>
      </div>
    </article>
  );
}
