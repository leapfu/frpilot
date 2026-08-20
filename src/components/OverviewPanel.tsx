import { Activity, CircleAlert, CircleStop, Play } from "lucide-react";
import { useT } from "../i18n";
import type { RuntimeSummary, ServerProfileSummary } from "../types/domain";
import { ConnectionCard } from "./ConnectionCard";
import { EmptyState } from "./EmptyState";
import { RuntimeMissingCallout } from "./RuntimeMissingCallout";

interface OverviewPanelProps {
  profiles: ServerProfileSummary[];
  runtimes: RuntimeSummary[];
  busyProfileId: string | null;
  bulkBusy: boolean;
  onStartAll: () => void;
  onStopAll: () => void;
  onToggleConnection: (profile: ServerProfileSummary) => void;
  onRetry: (profile: ServerProfileSummary) => void;
  onSelect: (profile: ServerProfileSummary) => void;
  onOpenServers: () => void;
  onOpenRuntimes: () => void;
}

function OverviewStatChips({
  connected,
  profileTotal,
  tunnelsOnline,
  tunnelTotal,
  failedCount,
  runtimeVersion,
}: {
  connected: number;
  profileTotal: number;
  tunnelsOnline: number;
  tunnelTotal: number;
  failedCount: number;
  runtimeVersion: string | null;
}) {
  const t = useT();

  return (
    <div className="overview-stat-chips" aria-label={t("overview.statusAria")}>
      <div className="overview-stat-chip">
        <strong>
          {connected}/{profileTotal}
        </strong>
        <span>{t("overview.statConnected")}</span>
      </div>
      <div className="overview-stat-chip">
        <strong>
          {tunnelsOnline}/{tunnelTotal}
        </strong>
        <span>{t("overview.statTunnels")}</span>
      </div>
      <div
        className={`overview-stat-chip${failedCount > 0 ? " overview-stat-chip-warn" : ""}`}
      >
        <strong>{failedCount}</strong>
        <span>{t("overview.statErrors")}</span>
      </div>
      <div className="overview-stat-chip">
        <strong>{runtimeVersion ?? "—"}</strong>
        <span>{t("overview.statRuntime")}</span>
      </div>
    </div>
  );
}

export function OverviewPanel({
  profiles,
  runtimes,
  busyProfileId,
  bulkBusy,
  onStartAll,
  onStopAll,
  onToggleConnection,
  onRetry,
  onSelect,
  onOpenServers,
  onOpenRuntimes,
}: OverviewPanelProps) {
  const t = useT();
  const connected = profiles.filter((p) => p.state === "running").length;
  const tunnelTotal = profiles.reduce((n, p) => n + p.tunnels.length, 0);
  const tunnelsOnline = profiles.reduce(
    (n, p) => n + p.tunnels.filter((tunnel) => tunnel.state === "online").length,
    0,
  );
  const failed = profiles.filter((p) => p.state === "failed");
  const active = profiles.filter(
    (p) => p.state === "running" || p.state === "reconnecting" || p.state === "starting",
  );
  const recommended = runtimes.find((r) => r.recommended) ?? runtimes[0];
  const hasRuntime = runtimes.length > 0;
  const runtimeVersion = recommended ? `v${recommended.version}` : null;
  const visibleProfiles = active.length > 0 ? active : profiles;
  const showingIdleProfiles = active.length === 0 && profiles.length > 0;

  if (!hasRuntime) {
    return (
      <div className="overview-page">
        <RuntimeMissingCallout onOpenRuntimes={onOpenRuntimes} />
      </div>
    );
  }

  return (
    <div className="overview-page">
      <section className="surface-panel overview-hero">
        <div className="overview-hero-main">
          <div className="overview-hero-copy">
            <p className="overview-hero-eyebrow">{t("overview.heroEyebrow")}</p>
            <p className="overview-hero-lead">{t("overview.consoleHint")}</p>
          </div>
          <div className="heading-actions">
            <button
              className="primary-button compact"
              type="button"
              disabled={bulkBusy || profiles.length === 0}
              onClick={onStartAll}
            >
              <Play size={13} fill="currentColor" />
              {bulkBusy ? t("overview.processing") : t("overview.startAll")}
            </button>
            <button
              className="secondary-button compact"
              type="button"
              disabled={bulkBusy || active.length === 0}
              onClick={onStopAll}
            >
              <CircleStop size={13} />
              {t("overview.stopAll")}
            </button>
          </div>
        </div>

        <OverviewStatChips
          connected={connected}
          profileTotal={profiles.length}
          tunnelsOnline={tunnelsOnline}
          tunnelTotal={tunnelTotal}
          failedCount={failed.length}
          runtimeVersion={runtimeVersion}
        />
      </section>

      {failed.length > 0 && (
        <section className="overview-alert" aria-label={t("overview.attentionHeading")}>
          {failed.map((profile) => (
            <div className="overview-alert-row" key={profile.id}>
              <button
                className="overview-alert-main"
                type="button"
                onClick={() => onSelect(profile)}
              >
                <CircleAlert size={15} />
                <span className="overview-alert-title">{profile.name}</span>
                <span className="overview-alert-error">
                  {profile.lastError ?? t("servers.connectFailedFallback")}
                </span>
              </button>
              <button
                className="secondary-button compact"
                type="button"
                disabled={busyProfileId === profile.id}
                onClick={() => onRetry(profile)}
              >
                {t("servers.retry")}
              </button>
            </div>
          ))}
        </section>
      )}

      <section className="surface-panel overview-connections">
        <div className="page-toolbar">
          <div>
            <p className="page-toolbar-title">
              {showingIdleProfiles
                ? t("overview.serversGlance")
                : t("overview.activeHeading")}
            </p>
            <p className="page-toolbar-hint">
              {showingIdleProfiles
                ? t("overview.serversGlanceHint")
                : t("overview.activeHint")}
            </p>
          </div>
          {profiles.length > 0 && (
            <button
              className="ghost-button compact"
              type="button"
              onClick={onOpenServers}
            >
              <Activity size={14} />
              {t("overview.viewAllServers")}
            </button>
          )}
        </div>

        {profiles.length === 0 ? (
          <div className="surface-well">
            <EmptyState
              title={t("servers.emptyTitle")}
              description={t("servers.emptyDesc")}
              actionLabel={t("common.addServer")}
              onAction={onOpenServers}
            />
          </div>
        ) : (
          <div className="overview-conn-grid">
            {visibleProfiles.map((profile) => (
              <ConnectionCard
                key={profile.id}
                profile={profile}
                variant="overview"
                busy={busyProfileId === profile.id}
                onSelect={onSelect}
                onToggleConnection={onToggleConnection}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
