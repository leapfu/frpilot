import { useEffect, useState } from "react";
import { Play } from "lucide-react";
import { CapabilityMatrix } from "./CapabilityMatrix";
import { DiagnosticsCheckList } from "./DiagnosticsCheckList";
import { DiagnosticsSummary } from "./DiagnosticsSummary";
import { isTauri, runDiagnostics } from "../lib/tauri";
import type {
  DiagnosticsReport,
  RuntimeSummary,
  ServerProfileSummary,
} from "../types/domain";
import { useT } from "../i18n";

interface DiagnosticsPanelProps {
  profiles: ServerProfileSummary[];
  runtimes: RuntimeSummary[];
  liveMode: boolean;
  footnote?: string;
  onOpenProfile: (profile: ServerProfileSummary) => void;
  onOpenRuntimes?: () => void;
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
      onError(t("common.desktopOnly.runDiagnosticsSelect"));
      return;
    }
    setBusy(true);
    try {
      const next = await runDiagnostics(profileId);
      setReport(next);
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="diagnostics-page">
      <section className="diagnostics-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">SERVER DIAGNOSTICS</span>
            <h2>{t("diagnostics.heading")}</h2>
            <p>{t("diagnostics.subtitle")}</p>
          </div>
        </div>

        {!liveMode && (
          <p className="form-hint">{t("diagnostics.previewHint")}</p>
        )}

        {liveMode && profiles.length === 0 && (
          <p className="form-hint">{t("diagnostics.needServer")}</p>
        )}

        {liveMode && profiles.length > 0 && (
          <>
            <div className="diagnostics-toolbar">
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
              <button
                className="primary-button"
                type="button"
                disabled={busy || !profileId}
                onClick={() => void handleRun()}
              >
                <Play size={16} fill="currentColor" />
                {busy ? t("diagnostics.running") : report ? t("common.rediagnose") : t("common.startDiagnose")}
              </button>
              {selectedProfile && (
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => onOpenProfile(selectedProfile)}
                >
                  {t("diagnostics.openDetails")}
                </button>
              )}
            </div>

            {report && (
              <DiagnosticsSummary
                report={report}
                profileName={selectedProfile?.name}
                onOpenProfile={
                  selectedProfile
                    ? () => onOpenProfile(selectedProfile)
                    : undefined
                }
                onOpenRuntimes={onOpenRuntimes}
                onOpenLogs={onOpenLogs}
              />
            )}

            {report && <DiagnosticsCheckList checks={report.checks} />}
          </>
        )}
      </section>

      <section className="diagnostics-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">CAPABILITY MATRIX</span>
            <h2>{t("diagnostics.matrixHeading")}</h2>
            <p>{t("diagnostics.matrixSubtitle")}</p>
          </div>
        </div>
        <CapabilityMatrix runtimes={runtimes} footnote={footnote} />
      </section>
    </div>
  );
}
