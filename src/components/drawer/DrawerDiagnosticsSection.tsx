import { DiagnosticsCheckList } from "../DiagnosticsCheckList";
import { DiagnosticsSummary } from "../DiagnosticsSummary";
import { useT } from "../../i18n";
import type { DiagnosticsReport } from "../../types/domain";

interface DrawerDiagnosticsSectionProps {
  busy: boolean;
  diagnostics: DiagnosticsReport | null;
  profileName: string;
  onDiagnose: () => void;
  onOpenProfile: () => void;
  onOpenRuntimes?: () => void;
  onOpenLogs: () => void;
}

export function DrawerDiagnosticsSection({
  busy,
  diagnostics,
  profileName,
  onDiagnose,
  onOpenProfile,
  onOpenRuntimes,
  onOpenLogs,
}: DrawerDiagnosticsSectionProps) {
  const t = useT();

  return (
    <div className="drawer-section">
      <div className="section-heading compact-heading">
        <h3>{t("drawer.diagnostics")}</h3>
        <button
          className="filter-button compact"
          type="button"
          disabled={busy}
          onClick={onDiagnose}
        >
          {diagnostics ? t("common.rediagnose") : t("common.startDiagnose")}
        </button>
      </div>
      {!diagnostics && <p className="form-hint">{t("drawer.diagnosticsHint")}</p>}
      {diagnostics && (
        <DiagnosticsSummary
          report={diagnostics}
          profileName={profileName}
          onOpenProfile={onOpenProfile}
          onOpenRuntimes={onOpenRuntimes}
          onOpenLogs={onOpenLogs}
        />
      )}
      {diagnostics && <DiagnosticsCheckList checks={diagnostics.checks} />}
    </div>
  );
}
