import { useEffect, useMemo, useState } from "react";
import { Play, Stethoscope } from "lucide-react";
import { CapabilityMatrix } from "./CapabilityMatrix";
import { DiagnosticsCheckList } from "./DiagnosticsCheckList";
import { isTauri, runDiagnostics } from "../lib/tauri";
import type {
  DiagnosticsReport,
  RuntimeSummary,
  ServerProfileSummary,
} from "../types/domain";

interface DiagnosticsPanelProps {
  profiles: ServerProfileSummary[];
  runtimes: RuntimeSummary[];
  liveMode: boolean;
  onOpenProfile: (profile: ServerProfileSummary) => void;
  onOpenRuntimes?: () => void;
  onOpenLogs?: () => void;
  onError: (message: string) => void;
}

export function DiagnosticsPanel({
  profiles,
  runtimes,
  liveMode,
  onOpenProfile,
  onOpenRuntimes,
  onOpenLogs,
  onError,
}: DiagnosticsPanelProps) {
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

  const failCount = report?.checks.filter((check) => check.status === "fail").length ?? 0;
  const warnCount = report?.checks.filter((check) => check.status === "warn").length ?? 0;

  const nextSteps = useMemo(() => {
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
  }, [report]);

  async function handleRun() {
    if (!profileId || !isTauri()) {
      onError("请在桌面应用中选择服务器并运行诊断");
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
            <h2>连接诊断</h2>
            <p>检查运行时、Token、DNS、frps 端口与本地隧道服务，无需先启动连接。</p>
          </div>
        </div>

        {!liveMode && (
          <p className="form-hint">浏览器预览模式下无法运行诊断，请使用桌面客户端。</p>
        )}

        {liveMode && profiles.length === 0 && (
          <p className="form-hint">请先添加服务器，再运行诊断。</p>
        )}

        {liveMode && profiles.length > 0 && (
          <>
            <div className="diagnostics-toolbar">
              <label className="diagnostics-select">
                <span>目标服务器</span>
                <select
                  value={profileId}
                  onChange={(event) => {
                    setProfileId(event.target.value);
                    setReport(null);
                  }}
                  aria-label="选择要诊断的服务器"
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
                {busy ? "诊断中…" : report ? "重新诊断" : "开始诊断"}
              </button>
              {selectedProfile && (
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => onOpenProfile(selectedProfile)}
                >
                  打开详情
                </button>
              )}
            </div>

            {report && (
              <div className="diagnostics-summary">
                <Stethoscope size={18} aria-hidden="true" />
                <div>
                  <strong>
                    {selectedProfile?.name ?? "服务器"} ·{" "}
                    {failCount === 0 && warnCount === 0
                      ? "全部通过"
                      : `${failCount} 项失败 · ${warnCount} 项警告`}
                  </strong>
                  <span>
                    完成于 {new Date(report.finishedAt).toLocaleString()}
                  </span>
                </div>
              </div>
            )}

            {report && nextSteps.length > 0 && (
              <div className="diagnostics-next-steps" role="region" aria-label="建议下一步">
                <strong>建议下一步</strong>
                <ol>
                  {nextSteps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
                <div className="heading-actions">
                  {selectedProfile && (
                    <button
                      type="button"
                      className="secondary-button compact"
                      onClick={() => onOpenProfile(selectedProfile)}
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
              </div>
            )}

            {report && <DiagnosticsCheckList checks={report.checks} />}
          </>
        )}
      </section>

      <section className="diagnostics-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">CAPABILITY MATRIX</span>
            <h2>运行时能力矩阵</h2>
            <p>对比已安装 frpc 版本对各类代理的支持情况。</p>
          </div>
        </div>
        <CapabilityMatrix runtimes={runtimes} />
      </section>
    </div>
  );
}
