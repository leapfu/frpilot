import { useEffect, useRef, useState } from "react";
import { Plus, ShieldCheck, X } from "lucide-react";
import { DiagnosticsCheckList } from "./DiagnosticsCheckList";
import { DiagnosticsSummary } from "./DiagnosticsSummary";
import {
  isTauri,
  listConfigBackups,
  listProxies,
  exportProfileConfig,
  previewProfileConfig,
  restoreConfigBackup,
  deleteConfigBackup,
  runDiagnostics,
  verifyAndSaveProfileConfig,
} from "../lib/tauri";
import { runtimeSourceLabels } from "../lib/format";
import { useEscapeKey } from "../lib/useEscapeKey";
import type {
  ConfigBackupInfo,
  ConfigPreview,
  ConfigVerifyResult,
  DiagnosticsReport,
  ProxyRecord,
  ServerProfileSummary,
} from "../types/domain";

interface ProfileDetailDrawerProps {
  profile: ServerProfileSummary;
  liveMode: boolean;
  onClose: () => void;
  onEdit: () => void;
  onAddTunnel: () => void;
  onEditTunnel: (proxy: ProxyRecord) => void;
  onViewLogs: () => void;
  onOpenRuntimes?: () => void;
}

export function ProfileDetailDrawer({
  profile,
  liveMode,
  onClose,
  onEdit,
  onAddTunnel,
  onEditTunnel,
  onViewLogs,
  onOpenRuntimes,
}: ProfileDetailDrawerProps) {
  useEscapeKey(true, onClose);
  const [proxies, setProxies] = useState<ProxyRecord[]>([]);
  const [preview, setPreview] = useState<ConfigPreview | null>(null);
  const [verifyResult, setVerifyResult] = useState<ConfigVerifyResult | null>(
    null,
  );
  const [backups, setBackups] = useState<ConfigBackupInfo[]>([]);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [restoreMessage, setRestoreMessage] = useState<string | null>(null);
  const verifyResultRef = useRef<HTMLParagraphElement | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      if (!isTauri()) {
        setProxies([]);
        setPreview(null);
        setBackups([]);
        setDiagnostics(null);
        return;
      }
      try {
        const [proxyList, backupList] = await Promise.all([
          listProxies(profile.id),
          listConfigBackups(profile.id).catch(() => [] as ConfigBackupInfo[]),
        ]);
        if (!cancelled) {
          setProxies(proxyList);
          setBackups(backupList);
          setError(null);
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(
            loadError instanceof Error ? loadError.message : String(loadError),
          );
        }
      }
    }

    load().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [profile.id, profile.tunnels]);

  useEffect(() => {
    if (!liveMode || !isTauri()) {
      return;
    }
    const shouldAutoDiagnose =
      profile.state === "failed" || profile.state === "reconnecting";
    if (!shouldAutoDiagnose) {
      return;
    }
    let cancelled = false;
    runDiagnostics(profile.id)
      .then((report) => {
        if (!cancelled) {
          setDiagnostics(report);
        }
      })
      .catch((diagError) => {
        if (!cancelled) {
          setError(
            diagError instanceof Error ? diagError.message : String(diagError),
          );
        }
      });
    return () => {
      cancelled = true;
    };
    // 仅在打开某台服务器时自动诊断一次，避免连接态抖动反复跑。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.id, liveMode]);

  async function handlePreview() {
    if (!isTauri()) {
      setError("请在桌面应用中预览配置");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const next = await previewProfileConfig(profile.id);
      setPreview(next);
    } catch (previewError) {
      setError(
        previewError instanceof Error ? previewError.message : String(previewError),
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleExport() {
    if (!isTauri()) {
      setError("请在桌面应用中导出配置");
      return;
    }
    setBusy(true);
    setError(null);
    setRestoreMessage(null);
    try {
      const exported = await exportProfileConfig(profile.id);
      const blob = new Blob([exported.content], {
        type: "text/plain;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = exported.fileName;
      anchor.click();
      URL.revokeObjectURL(url);
      setPreview({
        profileId: exported.profileId,
        content: exported.content,
        redacted: exported.redacted,
        proxyCount: exported.proxyCount,
      });
      setRestoreMessage(`已导出 ${exported.fileName}`);
    } catch (exportError) {
      setError(
        exportError instanceof Error ? exportError.message : String(exportError),
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleVerify() {
    if (!isTauri()) {
      setError("请在桌面应用中验证配置");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await verifyAndSaveProfileConfig(profile.id);
      setVerifyResult(result);
      if (!result.valid) {
        setError(result.message);
      } else {
        const backupList = await listConfigBackups(profile.id).catch(
          () => [] as ConfigBackupInfo[],
        );
        setBackups(backupList);
        window.requestAnimationFrame(() => {
          verifyResultRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "nearest",
          });
        });
      }
    } catch (verifyError) {
      setError(
        verifyError instanceof Error ? verifyError.message : String(verifyError),
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleDiagnostics() {
    if (!isTauri()) {
      setError("请在桌面应用中运行诊断");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const report = await runDiagnostics(profile.id);
      setDiagnostics(report);
    } catch (diagError) {
      setError(
        diagError instanceof Error ? diagError.message : String(diagError),
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleRestoreBackup(fileName: string) {
    if (!isTauri()) {
      setError("请在桌面应用中恢复配置");
      return;
    }
    setBusy(true);
    setError(null);
    setRestoreMessage(null);
    try {
      const result = await restoreConfigBackup(profile.id, fileName);
      setRestoreMessage(result.message);
      const backupList = await listConfigBackups(profile.id).catch(
        () => [] as ConfigBackupInfo[],
      );
      setBackups(backupList);
      const next = await previewProfileConfig(profile.id).catch(() => null);
      if (next) {
        setPreview(next);
      }
    } catch (restoreError) {
      setError(
        restoreError instanceof Error
          ? restoreError.message
          : String(restoreError),
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteBackup(fileName: string) {
    if (!isTauri()) {
      setError("请在桌面应用中删除备份");
      return;
    }
    setBusy(true);
    setError(null);
    setRestoreMessage(null);
    try {
      const result = await deleteConfigBackup(profile.id, fileName);
      setRestoreMessage(result.message);
      const backupList = await listConfigBackups(profile.id).catch(
        () => [] as ConfigBackupInfo[],
      );
      setBackups(backupList);
    } catch (deleteError) {
      setError(
        deleteError instanceof Error ? deleteError.message : String(deleteError),
      );
    } finally {
      setBusy(false);
    }
  }

  function publicTargetOf(proxy: ProxyRecord) {
    if (proxy.type === "http" || proxy.type === "https") {
      const domains = proxy.options.customDomains;
      if (Array.isArray(domains)) {
        const first = domains.find((item): item is string => typeof item === "string");
        if (first) {
          return first;
        }
      }
      return "—";
    }
    const value = proxy.options.remotePort;
    const port = typeof value === "number" ? value : Number(value ?? 0);
    return port > 0 ? `:${port}` : "—";
  }

  return (
    <div className="drawer-layer drawer-panel-layer" role="presentation">
      <button
        type="button"
        className="drawer-backdrop"
        aria-label="关闭服务器详情"
        onClick={onClose}
      />
      <aside
        className="detail-drawer"
        aria-label={`${profile.name} 详情`}
        onMouseDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="drawer-header">
          <div>
            <span className="eyebrow">PROFILE DETAIL</span>
            <h2>{profile.name}</h2>
            <p className="drawer-meta">
              <span className="mono-cell">{profile.address}</span>
              <span className="drawer-meta-sep">·</span>
              <span>
                frpc v{profile.runtimeVersion}
                {" · "}
                {runtimeSourceLabels[
                  profile.runtimeSource as keyof typeof runtimeSourceLabels
                ] ?? profile.runtimeSource}
              </span>
            </p>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="关闭"
          >
            <X size={18} />
          </button>
        </div>

        <div className="detail-drawer-body">
        <div className="drawer-section drawer-section-first">
          <div className="section-heading compact-heading">
            <h3>隧道</h3>
            <button
              className="filter-button compact"
              type="button"
              onClick={onAddTunnel}
            >
              <Plus size={14} />
              添加
            </button>
          </div>
          {proxies.length === 0 && profile.tunnels.length === 0 && (
            <p>暂无隧道</p>
          )}
          {proxies.map((proxy) => (
            <button
              type="button"
              className="drawer-tunnel drawer-tunnel-button"
              key={proxy.id}
              onClick={() => onEditTunnel(proxy)}
            >
              <span
                className={`tunnel-state tunnel-${
                  profile.tunnels.find((item) => item.id === proxy.id)?.state ??
                  (profile.state === "running" && proxy.enabled
                    ? "online"
                    : profile.state === "failed"
                      ? "error"
                      : "offline")
                }`}
              />
              <div>
                <strong>{proxy.name}</strong>
                <span>
                  {proxy.localIp}:{proxy.localPort} → {publicTargetOf(proxy)}
                </span>
              </div>
              <span className="protocol-chip">{proxy.type.toUpperCase()}</span>
            </button>
          ))}
          {proxies.length === 0 &&
            profile.tunnels.map((tunnel) => (
              <div className="drawer-tunnel" key={tunnel.id}>
                <span className={`tunnel-state tunnel-${tunnel.state}`} />
                <div>
                  <strong>{tunnel.name}</strong>
                  <span>{tunnel.localAddress}</span>
                </div>
                <span className="protocol-chip">{tunnel.type}</span>
              </div>
            ))}
        </div>

        <div className="drawer-section">
          <div className="section-heading compact-heading">
            <h3>配置</h3>
            <div className="heading-actions">
              <button
                className="filter-button compact"
                type="button"
                disabled={busy || !liveMode}
                onClick={() => void handlePreview()}
              >
                预览 TOML
              </button>
              <button
                className="filter-button compact"
                type="button"
                disabled={busy || !liveMode}
                onClick={() => void handleExport()}
              >
                导出脱敏
              </button>
            </div>
          </div>
          {preview && (
            <pre className="config-preview" aria-label="脱敏配置预览">
              {preview.content}
            </pre>
          )}
          {verifyResult && (
            <p
              ref={verifyResultRef}
              className={verifyResult.valid ? "verify-ok" : "form-error"}
            >
              {verifyResult.valid
                ? verifyResult.backupCreated
                  ? `验证通过并已保存 · 上一份配置已备份 · frpc ${verifyResult.runtimeVersion}`
                  : `验证通过 · 当前配置无需更新 · frpc ${verifyResult.runtimeVersion}`
                : verifyResult.message}
            </p>
          )}
          {restoreMessage && <p className="verify-ok">{restoreMessage}</p>}
        </div>

        {liveMode && (
          <div className="drawer-section">
            <div className="section-heading compact-heading">
              <h3>诊断</h3>
              <button
                className="filter-button compact"
                type="button"
                disabled={busy}
                onClick={() => void handleDiagnostics()}
              >
                {diagnostics ? "重新诊断" : "开始诊断"}
              </button>
            </div>
            {!diagnostics && (
              <p className="form-hint">检查运行时、Token、DNS、frps 端口和本地服务。连接失败时会自动运行。</p>
            )}
            {diagnostics && (
              <DiagnosticsSummary
                report={diagnostics}
                profileName={profile.name}
                onOpenProfile={onEdit}
                onOpenRuntimes={onOpenRuntimes}
                onOpenLogs={onViewLogs}
              />
            )}
            {diagnostics && <DiagnosticsCheckList checks={diagnostics.checks} />}
          </div>
        )}

        {liveMode && (
          <div className="drawer-section">
            <div className="section-heading compact-heading">
              <h3>配置备份</h3>
            </div>
            {backups.length === 0 ? (
              <p className="form-hint">暂无备份。保存新配置时才会自动生成上一份快照。</p>
            ) : (
              <div className="backup-list">
                {backups.map((backup) => (
                  <div className="backup-row" key={backup.fileName}>
                    <div>
                      <strong className="mono-cell">{backup.fileName}</strong>
                      <span>
                        {(backup.sizeBytes / 1024).toFixed(1)} KB
                        {backup.modifiedAt
                          ? ` · ${new Date(backup.modifiedAt).toLocaleString()}`
                          : ""}
                      </span>
                    </div>
                    <div className="backup-actions">
                      <button
                        className="secondary-button"
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRestoreBackup(backup.fileName)}
                      >
                        恢复
                      </button>
                      <button
                        className="text-button"
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDeleteBackup(backup.fileName)}
                      >
                        删除
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="drawer-section drawer-note">
          <h3>数据来源</h3>
          <p>
            {liveMode
              ? "详情来自本地数据库；认证令牌存放在系统凭据库。"
              : "当前为浏览器样例数据。使用 npm run tauri dev 可读写真实本地数据。"}
          </p>
        </div>

        {error && <p className="form-error">{error}</p>}
        </div>

        <div className="drawer-footer drawer-footer-wrap">
          <button className="secondary-button" type="button" onClick={onViewLogs}>
            查看日志
          </button>
          <button
            className="secondary-button"
            type="button"
            disabled={busy || !liveMode}
            onClick={() => void handleVerify()}
          >
            <ShieldCheck size={15} />
            验证配置
          </button>
          <button className="primary-button" type="button" onClick={onEdit}>
            编辑服务器
          </button>
        </div>
      </aside>
    </div>
  );
}
