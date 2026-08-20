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
