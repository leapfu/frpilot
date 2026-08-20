import { useEffect, useState } from "react";
import { Play } from "lucide-react";
import { CapabilityMatrix } from "./CapabilityMatrix";
import { DiagnosticsCheckList } from "./DiagnosticsCheckList";
import { DiagnosticsSummary } from "./DiagnosticsSummary";
import { RuntimeMissingCallout } from "./RuntimeMissingCallout";
import { isTauri, runDiagnostics } from "../lib/tauri";
import { formatError } from "../lib/errors";
import type {
  DiagnosticsReport,
  RuntimeSummary,
  ServerProfileSummary,
} from "../types/domain";
import { desktopOnlyMessage, useT } from "../i18n";

interface DiagnosticsPanelProps {
  profiles: ServerProfileSummary[];
  runtimes: RuntimeSummary[];
  liveMode: boolean;
  footnote?: string;
  onOpenProfile: (profile: ServerProfileSummary) => void;
  onOpenRuntimes: () => void;
  onOpenLogs?: () => void;
  onError: (message: string) => void;
}

export function DiagnosticsPanel({
  profiles,
  runtimes,
  liveMode,
  footnote,
  onOpenProfile,
  onOpenRuntimes,
  onOpenLogs,
  onError,
}: DiagnosticsPanelProps) {
  const t = useT();
  const [profileId, setProfileId] = useState(profiles[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<DiagnosticsReport | null>(null);

  const selectedProfile = profiles.find((item) => item.id === profileId) ?? null;

  useEffect(() => {
    if (profiles.length === 0) {
      setProfileId("");
      setReport(null);
      return;
    }
    if (!profiles.some((item) => item.id === profileId)) {
      setProfileId(profiles[0].id);
      setReport(null);
    }
  }, [profiles, profileId]);

  async function handleRun() {
    if (!profileId || !isTauri()) {
      onError(desktopOnlyMessage(t, "runDiagnosticsSelect"));
      return;
    }
    setBusy(true);
    try {
      const next = await runDiagnostics(profileId);
      setReport(next);
    } catch (error) {
      onError(formatError(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="diagnostics-page">
      <div className="surface-panel diagnostics-run">
        <div className="page-toolbar">
          <p className="page-toolbar-hint">{t("diagnostics.subtitle")}</p>
        </div>

        {!liveMode && (
          <p className="form-hint diagnostics-inline-hint">
            {t("diagnostics.previewHint")}
          </p>
        )}

        {liveMode && profiles.length === 0 && (
          <p className="form-hint diagnostics-inline-hint">
            {t("diagnostics.needServer")}
          </p>
        )}

        {liveMode && profiles.length > 0 && (
          <>
            <div className="diagnostics-run-bar">
              <label className="diagnostics-select">
                <span>{t("diagnostics.targetServer")}</span>
                <select
                  value={profileId}
                  onChange={(event) => {
                    setProfileId(event.target.value);
                    setReport(null);
                  }}
                  aria-label={t("diagnostics.selectServerAria")}
                >
                  {profiles.map((profile) => (
                    <option key={profile.id} value={profile.id}>
                      {profile.name} · {profile.address}
                    </option>
                  ))}
                </select>
              </label>
              <div className="heading-actions">
                <button
                  className="primary-button compact"
                  type="button"
                  disabled={busy || !profileId}
                  onClick={() => void handleRun()}
                >
                  <Play size={14} fill="currentColor" />
                  {busy
                    ? t("diagnostics.running")
                    : report
                      ? t("common.rediagnose")
                      : t("common.startDiagnose")}
                </button>
                {selectedProfile && (
                  <button
                    className="secondary-button compact"
                    type="button"
                    onClick={() => onOpenProfile(selectedProfile)}
                  >
                    {t("diagnostics.openDetails")}
                  </button>
                )}
              </div>
            </div>

            {report ? (
              <div className="diagnostics-results">
                <DiagnosticsSummary
                  report={report}
                  profileName={selectedProfile?.name}
                  onOpenProfile={
                    selectedProfile ? () => onOpenProfile(selectedProfile) : undefined
                  }
                  onOpenRuntimes={onOpenRuntimes}
                  onOpenLogs={onOpenLogs}
                />
                <DiagnosticsCheckList checks={report.checks} />
              </div>
            ) : (
              <div className="diagnostics-idle">
                <strong>{t("diagnostics.idleTitle")}</strong>
                <p>{t("diagnostics.idleHint")}</p>
              </div>
            )}
          </>
        )}
      </div>

      {runtimes.length === 0 ? (
        <RuntimeMissingCallout onOpenRuntimes={onOpenRuntimes} />
      ) : (
        <div className="diagnostics-matrix">
          <div className="diagnostics-matrix-bar">
            <strong>{t("diagnostics.matrixHeading")}</strong>
            <span>{t("diagnostics.matrixSubtitle")}</span>
          </div>
          <div className="diagnostics-matrix-body">
            <CapabilityMatrix runtimes={runtimes} footnote={footnote} />
          </div>
        </div>
      )}
    </div>
  );
}
