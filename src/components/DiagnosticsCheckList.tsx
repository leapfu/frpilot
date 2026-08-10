import type { DiagnosticsCheck } from "../types/domain";

export function DiagnosticsCheckList({ checks }: { checks: DiagnosticsCheck[] }) {
  return (
    <div className="diagnostics-list">
      {checks.map((check) => (
        <div className="diagnostics-row" key={check.id}>
          <span className={`diag-status diag-${check.status}`}>
            {check.status.toUpperCase()}
          </span>
          <div>
            <strong>{check.title}</strong>
            <span>{check.detail}</span>
            {check.fixHint && <em className="diag-hint">{check.fixHint}</em>}
          </div>
        </div>
      ))}
    </div>
  );
}
