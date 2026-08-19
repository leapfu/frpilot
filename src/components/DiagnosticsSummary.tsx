import type { DiagnosticsReport } from "../types/domain";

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
  const steps = nextStepHints(report);

  return (
    <>
      <div className="diagnostics-summary">
        <div>
          <strong>
            {profileName ?? "服务器"} ·{" "}
            {failCount === 0 && warnCount === 0
              ? "全部通过"
              : `${failCount} 项失败 · ${warnCount} 项警告`}
          </strong>
          <span>完成于 {new Date(report.finishedAt).toLocaleString()}</span>
        </div>
      </div>
      {steps.length > 0 && (
        <div className="diagnostics-next-steps" role="region" aria-label="建议下一步">
          <strong>建议下一步</strong>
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
                  编辑服务器
                </button>
              )}
              {onOpenRuntimes && (
                <button
                  type="button"
                  className="secondary-button compact"
                  onClick={onOpenRuntimes}
                >
                  去运行时
                </button>
              )}
              {onOpenLogs && (
                <button
                  type="button"
                  className="secondary-button compact"
                  onClick={onOpenLogs}
                >
                  查看日志
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}

