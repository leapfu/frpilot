import type { DiagnosticsReport } from "../types/domain";
import { useLocale, useT } from "../i18n";

export function nextStepHints(report: DiagnosticsReport | null): string[] {
  if (!report) {
    return [];
  }
  const seen = new Set<string>();
  const steps: string[] = [];
  for (const check of report.checks) {
    if (check.status !== "fail" && check.status !== "warn") {
      continue;
    }
    const hint = check.fixHint?.trim();
    if (!hint || seen.has(hint)) {
      continue;
    }
    seen.add(hint);
    steps.push(hint);
  }
  return steps;
}

export function DiagnosticsSummary({
  report,
  profileName,
  onOpenProfile,
  onOpenRuntimes,
  onOpenLogs,
}: {
  report: DiagnosticsReport;
  profileName?: string;
  onOpenProfile?: () => void;
  onOpenRuntimes?: () => void;
  onOpenLogs?: () => void;
}) {
  const failCount = report.checks.filter((check) => check.status === "fail").length;
  const warnCount = report.checks.filter((check) => check.status === "warn").length;
  const t = useT();
  const locale = useLocale();
  const steps = nextStepHints(report);

  return (
    <>
      <div className="diagnostics-summary">
        <div>
          <strong>
            {profileName ?? t("common.server")} ·{" "}
            {failCount === 0 && warnCount === 0
              ? t("diagnostics.allPassed")
              : t("diagnostics.failWarnCount", { fail: failCount, warn: warnCount })}
          </strong>
          <span>{t("diagnostics.finishedAt", { datetime: new Date(report.finishedAt).toLocaleString(locale) })}</span>
        </div>
      </div>
      {steps.length > 0 && (
        <div className="diagnostics-next-steps" role="region" aria-label={t("diagnostics.nextStepsAria")}>
          <strong>{t("diagnostics.nextSteps")}</strong>
          <ol>
            {steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          {(onOpenProfile || onOpenRuntimes || onOpenLogs) && (
            <div className="heading-actions">
              {onOpenProfile && (
                <button
                  type="button"
                  className="secondary-button compact"
                  onClick={onOpenProfile}
                >
                  {t("common.editServer")}
                </button>
              )}
              {onOpenRuntimes && (
                <button
                  type="button"
                  className="secondary-button compact"
                  onClick={onOpenRuntimes}
                >
                  {t("diagnostics.goRuntimes")}
                </button>
              )}
              {onOpenLogs && (
                <button
                  type="button"
                  className="secondary-button compact"
                  onClick={onOpenLogs}
                >
                  {t("common.viewLogs")}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}

