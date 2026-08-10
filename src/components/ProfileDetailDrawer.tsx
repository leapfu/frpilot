import { useEffect, useState } from "react";
import { Plus, ShieldCheck, X } from "lucide-react";
import {
  getProfile,
  isTauri,
  listProxies,
  previewProfileConfig,
  verifyAndSaveProfileConfig,
} from "../lib/tauri";
import type {
  ConfigPreview,
  ConfigVerifyResult,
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
}

export function ProfileDetailDrawer({
  profile,
  liveMode,
  onClose,
  onEdit,
  onAddTunnel,
  onEditTunnel,
  onViewLogs,
}: ProfileDetailDrawerProps) {
  const [proxies, setProxies] = useState<ProxyRecord[]>([]);
  const [preview, setPreview] = useState<ConfigPreview | null>(null);
  const [verifyResult, setVerifyResult] = useState<ConfigVerifyResult | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      if (!isTauri()) {
        setProxies([]);
        setPreview(null);
        return;
      }
      try {
        const [proxyList] = await Promise.all([listProxies(profile.id)]);
        if (!cancelled) {
          setProxies(proxyList);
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

  async function handlePreview() {
    if (!isTauri()) {
      setError("请在桌面应用中预览配置");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await previewProfileConfig(profile.id);
      setPreview(result);
      setVerifyResult(null);
    } catch (previewError) {
      setError(
        previewError instanceof Error
          ? previewError.message
          : String(previewError),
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
      await getProfile(profile.id);
      const result = await verifyAndSaveProfileConfig(profile.id);
      setVerifyResult(result);
      if (!result.valid) {
        setError(result.message);
      }
    } catch (verifyError) {
      setError(
        verifyError instanceof Error ? verifyError.message : String(verifyError),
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
    <div className="drawer-layer" role="presentation">
      <button
        type="button"
        className="drawer-backdrop"
        aria-label="关闭服务器详情"
        onClick={onClose}
      />
      <aside className="detail-drawer" aria-label={`${profile.name} 详情`}>
        <div className="drawer-header">
          <div>
            <span className="eyebrow">PROFILE DETAIL</span>
            <h2>{profile.name}</h2>
            <p>{profile.address}</p>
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

        <div className="drawer-runtime">
          <span>当前运行时</span>
          <strong>frpc v{profile.runtimeVersion}</strong>
          <small>{profile.runtimeSource}</small>
        </div>

        <div className="drawer-section">
          <div className="section-heading compact-heading">
            <h3>隧道</h3>
            <button className="filter-button compact" type="button" onClick={onAddTunnel}>
              <Plus size={14} />
              添加
            </button>
          </div>
          {proxies.length === 0 && profile.tunnels.length === 0 && (
            <p>暂无隧道</p>
          )}
          {(proxies.length > 0 ? proxies : []).map((proxy) => (
            <button
              type="button"
              className="drawer-tunnel drawer-tunnel-button"
              key={proxy.id}
              onClick={() => onEditTunnel(proxy)}
            >
              <span
                className={`tunnel-state tunnel-${proxy.enabled ? "online" : "offline"}`}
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
            <button
              className="filter-button compact"
              type="button"
              disabled={busy || !liveMode}
              onClick={() => void handlePreview()}
            >
              预览 TOML
            </button>
          </div>
          {preview && (
            <pre className="config-preview" aria-label="脱敏配置预览">
              {preview.content}
            </pre>
          )}
          {verifyResult && (
            <p className={verifyResult.valid ? "verify-ok" : "form-error"}>
              {verifyResult.valid
                ? `验证通过 · frpc ${verifyResult.runtimeVersion}`
                : verifyResult.message}
            </p>
          )}
        </div>

        <div className="drawer-section drawer-note">
          <h3>数据来源</h3>
          <p>
            {liveMode
              ? "详情来自本地数据库；认证令牌存放在系统凭据库。"
              : "当前为浏览器样例数据。使用 npm run tauri dev 可读写真实本地数据。"}
          </p>
        </div>

        {error && <p className="form-error">{error}</p>}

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
