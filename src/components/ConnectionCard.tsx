import { memo } from "react";
import { CircleStop, Copy, LoaderCircle, Play, RotateCcw } from "lucide-react";
import { useT } from "../i18n";
import { formatUptime } from "../lib/format";
import { useNow } from "../lib/useNow";
import type { ServerProfileSummary } from "../types/domain";
import { StatusPill } from "./StatusPill";

export type ConnectionCardVariant = "overview" | "server";

/** Text arrow inherits muted color — Lucide stroke stayed black. */
function RouteArrow() {
  return (
    <span className="route-arrow" aria-hidden="true">
      →
    </span>
  );
}

/** Isolates the 1Hz clock so the parent card does not re-render every second. */
function LiveUptime({
  startedAt,
  enabled,
  fallback = "—",
}: {
  startedAt?: string;
  enabled: boolean;
  fallback?: string;
}) {
  const now = useNow(enabled && Boolean(startedAt));
  if (!enabled || !startedAt) {
    return <>{fallback}</>;
  }
  return <>{formatUptime(startedAt, now) ?? startedAt}</>;
}

interface ConnectionCardProps {
  profile: ServerProfileSummary;
  variant: ConnectionCardVariant;
  busy?: boolean;
  onSelect: (profile: ServerProfileSummary) => void;
  onToggleConnection?: (profile: ServerProfileSummary) => void;
  onRetry?: (profile: ServerProfileSummary) => void;
}

function ConnectionTunnelList({
  profile,
  variant,
  onSelect,
}: {
  profile: ServerProfileSummary;
  variant: ConnectionCardVariant;
  onSelect: (profile: ServerProfileSummary) => void;
}) {
  const t = useT();

  if (variant === "overview") {
    return (
      <div
        className="overview-conn-tunnels"
        aria-label={t("servers.tunnelsAria", { name: profile.name })}
      >
        {profile.tunnels.length === 0 ? (
          <div className="overview-conn-tunnel overview-conn-tunnel-empty">
            {t("common.noTunnels")}
          </div>
        ) : (
          profile.tunnels.map((tunnel) => (
            <button
              className="overview-conn-tunnel"
              type="button"
              key={tunnel.id}
              onClick={() => onSelect(profile)}
            >
              <span
                className={`tunnel-state tunnel-${tunnel.state}`}
                aria-hidden="true"
              />
              <span className="overview-conn-tunnel-name">{tunnel.name}</span>
              <span className="overview-conn-tunnel-type">{tunnel.type}</span>
              <span className="overview-conn-tunnel-route">
                {tunnel.localAddress}
                <RouteArrow />
                {tunnel.publicAddress}
              </span>
            </button>
          ))
        )}
      </div>
    );
  }

  return (
    <div
      className="tunnel-list"
      aria-label={t("servers.tunnelsAria", { name: profile.name })}
    >
      {profile.tunnels.length === 0 && (
        <div className="tunnel-row tunnel-row-empty">
          <span className="tunnel-name">{t("common.noTunnels")}</span>
        </div>
      )}
      {profile.tunnels.map((tunnel) => (
        <div className="tunnel-row" key={tunnel.id}>
          <span className={`tunnel-state tunnel-${tunnel.state}`} aria-hidden="true" />
          <span className="tunnel-name">{tunnel.name}</span>
          <span className={`protocol-chip protocol-${tunnel.type.toLowerCase()}`}>
            {tunnel.type}
          </span>
          <span className="tunnel-route">
            {tunnel.localAddress}
            <RouteArrow />
            {tunnel.publicAddress}
          </span>
        </div>
      ))}
    </div>
  );
}

function ConnectionCardComponent({
  profile,
  variant,
  busy = false,
  onSelect,
  onToggleConnection,
  onRetry,
}: ConnectionCardProps) {
  const t = useT();
  const isRunning = profile.state === "running" || profile.state === "reconnecting";
  const isTransient =
    profile.state === "starting" ||
    profile.state === "stopping" ||
    profile.state === "reconnecting";
  const hasError = profile.state === "failed";
  const latencyLabel =
    isRunning && typeof profile.latency === "number" ? `${profile.latency} ms` : null;
  const onlineTunnels = profile.tunnels.filter(
    (tunnel) => tunnel.state === "online",
  ).length;

  const toggleButton = (
    <button
      className={`${isRunning ? "secondary-button" : "primary-button"} compact`}
      type="button"
      disabled={busy || isTransient}
      onClick={() => onToggleConnection?.(profile)}
    >
      {variant === "server" && (busy || isTransient) ? (
        <LoaderCircle size={14} className="icon-spin" />
      ) : isRunning || profile.state === "stopping" ? (
        <>
          <CircleStop size={variant === "overview" ? 13 : 14} />
          {t("servers.stop")}
        </>
      ) : (
        <>
          <Play
            size={variant === "overview" ? 13 : 14}
            fill="currentColor"
            aria-hidden="true"
          />
          {t("servers.connect")}
        </>
      )}
    </button>
  );

  if (variant === "overview") {
    return (
      <article className={`overview-conn-card overview-conn-card-${profile.state}`}>
        <div className="overview-conn-header">
          <button
            className="overview-conn-title"
            type="button"
            onClick={() => onSelect(profile)}
          >
            <div className="overview-conn-top">
              <h3>{profile.name}</h3>
              <StatusPill state={profile.state} />
            </div>
            <p className="overview-conn-address">{profile.address}</p>
            <p className="overview-conn-meta">
              frpc v{profile.runtimeVersion}
              <span className="overview-conn-meta-sep">·</span>
              {t("overview.connTunnelCount", {
                online: String(onlineTunnels),
                total: String(profile.tunnels.length),
              })}
            </p>
          </button>
          {toggleButton}
        </div>

        <div className="overview-conn-metrics">
          <div>
            <span>{t("servers.uptime")}</span>
            <strong>
              <LiveUptime startedAt={profile.uptime} enabled={isRunning} />
            </strong>
          </div>
          <div>
            <span>{t("servers.latency")}</span>
            <strong>{latencyLabel ?? "—"}</strong>
          </div>
        </div>

        <ConnectionTunnelList profile={profile} variant="overview" onSelect={onSelect} />
      </article>
    );
  }

  return (
    <article
      className={`server-card server-card-${profile.state}${hasError ? " server-card-error" : ""}`}
    >
      <div className="server-card-header">
        <button
          className="server-title-block"
          type="button"
          onClick={() => onSelect(profile)}
        >
          <div className="server-title-row">
            <h3>{profile.name}</h3>
            <StatusPill state={profile.state} />
          </div>
          <p className="server-meta-line">
            <span className="server-address-text">{profile.address}</span>
            <span className="server-meta-sep" aria-hidden="true">
              ·
            </span>
            <span>frpc v{profile.runtimeVersion}</span>
            {isRunning && profile.uptime && (
              <>
                <span className="server-meta-sep" aria-hidden="true">
                  ·
                </span>
                <span>
                  <LiveUptime startedAt={profile.uptime} enabled fallback="" />
                </span>
              </>
            )}
            {latencyLabel && (
              <>
                <span className="server-meta-sep" aria-hidden="true">
                  ·
                </span>
                <span>{latencyLabel}</span>
              </>
            )}
            <span className="server-meta-sep" aria-hidden="true">
              ·
            </span>
            <span>
              {t("servers.tunnelsOnlineCount", {
                online: onlineTunnels,
                total: profile.tunnels.length,
              })}
            </span>
          </p>
        </button>
        <div className="server-actions">
          <button
            className="icon-button"
            type="button"
            aria-label={t("servers.copyAddressAria", { name: profile.name })}
            title={t("servers.copyAddressTitle")}
            onClick={() =>
              navigator.clipboard?.writeText(profile.address).catch(() => undefined)
            }
          >
            <Copy size={14} />
          </button>
          {toggleButton}
          {hasError && (
            <button
              className="icon-button"
              type="button"
              disabled={busy}
              aria-label={t("servers.retry")}
              title={t("servers.retry")}
              onClick={() => onRetry?.(profile)}
            >
              <RotateCcw size={14} />
            </button>
          )}
        </div>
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
            <span className="route-arrow" aria-hidden="true">
              →
            </span>
          </button>
        </div>
      )}

      <ConnectionTunnelList profile={profile} variant="server" onSelect={onSelect} />
    </article>
  );
}

export const ConnectionCard = memo(ConnectionCardComponent);
