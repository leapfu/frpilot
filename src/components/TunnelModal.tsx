import { FormEvent, useEffect, useState } from "react";
import { X } from "lucide-react";
import { checkLocalPort, isTauri } from "../lib/tauri";
import { useEscapeKey } from "../lib/useEscapeKey";
import type { ProxyType } from "../types/domain";

export interface TunnelFormInput {
  name: string;
  type: ProxyType;
  localIp: string;
  localPort: number;
  remotePort?: number;
  customDomains?: string[];
  subdomain?: string;
  locations?: string[];
  enabled: boolean;
}

interface TunnelModalProps {
  mode: "create" | "edit";
  profileName: string;
  profiles?: Array<{ id: string; name: string }>;
  profileId?: string;
  initial?: Partial<TunnelFormInput>;
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit: (input: TunnelFormInput & { profileId?: string }) => Promise<void> | void;
  onDelete?: () => Promise<void> | void;
}

export function TunnelModal({
  mode,
  profileName,
  profiles,
  profileId: initialProfileId,
  initial,
  busy = false,
  error,
  onClose,
  onSubmit,
  onDelete,
}: TunnelModalProps) {
  useEscapeKey(!busy, onClose);
  const [name, setName] = useState(initial?.name ?? "");
  const [proxyType, setProxyType] = useState<ProxyType>(initial?.type ?? "tcp");
  const [localIp, setLocalIp] = useState(initial?.localIp ?? "127.0.0.1");
  const [localPort, setLocalPort] = useState(String(initial?.localPort ?? 22));
  const [remotePort, setRemotePort] = useState(
    String(initial?.remotePort ?? 6000),
  );
  const [customDomains, setCustomDomains] = useState(
    (initial?.customDomains ?? []).join(", "),
  );
  const [subdomain, setSubdomain] = useState(initial?.subdomain ?? "");
  const [locations, setLocations] = useState(
    (initial?.locations ?? []).join(", "),
  );
  const [enabled, setEnabled] = useState(initial?.enabled ?? true);
  const [profileId, setProfileId] = useState(
    initialProfileId ?? profiles?.[0]?.id ?? "",
  );
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [portHint, setPortHint] = useState<string | null>(null);
  const [portBusy, setPortBusy] = useState(false);

  useEffect(() => {
    setName(initial?.name ?? "");
    setProxyType(initial?.type ?? "tcp");
    setLocalIp(initial?.localIp ?? "127.0.0.1");
    setLocalPort(String(initial?.localPort ?? 22));
    setRemotePort(String(initial?.remotePort ?? 6000));
    setCustomDomains((initial?.customDomains ?? []).join(", "));
    setSubdomain(initial?.subdomain ?? "");
    setLocations((initial?.locations ?? []).join(", "));
    setEnabled(initial?.enabled ?? true);
    setProfileId(initialProfileId ?? profiles?.[0]?.id ?? "");
    setConfirmDelete(false);
    setPortHint(null);
  }, [initial, initialProfileId, profiles]);

  const needsRemotePort = proxyType === "tcp" || proxyType === "udp";
  const needsDomains = proxyType === "http" || proxyType === "https";

  async function handleCheckPort() {
    if (!isTauri()) {
      setPortHint("请在桌面应用中检查端口");
      return;
    }
    setPortBusy(true);
    setPortHint(null);
    try {
      const result = await checkLocalPort(localIp.trim(), Number(localPort));
      setPortHint(result.detail);
    } catch (err) {
      setPortHint(err instanceof Error ? err.message : String(err));
    } finally {
      setPortBusy(false);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const domains = customDomains
      .split(/[,\n]/)
      .map((item) => item.trim())
      .filter(Boolean);
    const locationList = locations
      .split(/[,\n]/)
      .map((item) => item.trim())
      .filter(Boolean);
    if (needsDomains && domains.length === 0 && !subdomain.trim()) {
      return;
    }
    await onSubmit({
      name: name.trim(),
      type: proxyType,
      localIp: localIp.trim(),
      localPort: Number(localPort),
      remotePort: needsRemotePort ? Number(remotePort) : undefined,
      customDomains: needsDomains ? domains : undefined,
      subdomain: needsDomains ? subdomain.trim() || undefined : undefined,
      locations: needsDomains ? locationList : undefined,
      enabled,
      profileId: mode === "create" ? profileId : undefined,
    });
  }

  const showProfilePicker = mode === "create" && (profiles?.length ?? 0) > 1;
  const titleProfile =
    profiles?.find((item) => item.id === profileId)?.name ?? profileName;
  const typeLabel = proxyType.toUpperCase();

  return (
    <div className="drawer-layer modal-layer" role="presentation">
      <button
        type="button"
        className="drawer-backdrop"
        aria-label="关闭隧道编辑"
        onClick={onClose}
      />
      <form
        className="modal-card"
        onSubmit={handleSubmit}
        onMouseDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="drawer-header">
          <div>
            <span className="eyebrow">
              {mode === "create" ? "NEW TUNNEL" : "EDIT TUNNEL"}
            </span>
            <h2>
              {mode === "create" ? `添加 ${typeLabel} 隧道` : `编辑 ${typeLabel} 隧道`}
            </h2>
            <p>绑定到服务器「{titleProfile}」。</p>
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

        <div className="form-grid">
          {showProfilePicker && (
            <label>
              <span>服务器</span>
              <select
                required
                value={profileId}
                onChange={(event) => setProfileId(event.target.value)}
              >
                {profiles?.map((profile) => (
                  <option key={profile.id} value={profile.id}>
                    {profile.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            <span>类型</span>
            <select
              value={proxyType}
              disabled={mode === "edit"}
              onChange={(event) => setProxyType(event.target.value as ProxyType)}
            >
              <option value="tcp">TCP</option>
              <option value="udp">UDP</option>
              <option value="http">HTTP</option>
              <option value="https">HTTPS</option>
            </select>
          </label>
          <label>
            <span>名称</span>
            <input
              required
              maxLength={64}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={needsDomains ? "web" : "ssh"}
            />
          </label>
          <label>
            <span>本地地址</span>
            <input
              required
              value={localIp}
              onChange={(event) => setLocalIp(event.target.value)}
            />
          </label>
          <label>
            <span>本地端口</span>
            <input
              required
              type="number"
              min={1}
              max={65535}
              value={localPort}
              onChange={(event) => setLocalPort(event.target.value)}
            />
          </label>
          {proxyType !== "udp" && (
            <div className="full-span port-check-row">
              <button
                className="secondary-button"
                type="button"
                disabled={busy || portBusy}
                onClick={() => void handleCheckPort()}
              >
                {portBusy ? "检查中…" : "检查本地端口"}
              </button>
              {portHint && <p className="form-hint">{portHint}</p>}
            </div>
          )}
          {needsRemotePort && (
            <label>
              <span>远程端口</span>
              <input
                required
                type="number"
                min={1}
                max={65535}
                value={remotePort}
                onChange={(event) => setRemotePort(event.target.value)}
              />
            </label>
          )}
          {needsDomains && (
            <>
              <label>
                <span>自定义域名</span>
                <input
                  value={customDomains}
                  onChange={(event) => setCustomDomains(event.target.value)}
                  placeholder="app.example.com, www.example.com"
                />
              </label>
              <label>
                <span>子域名</span>
                <input
                  value={subdomain}
                  onChange={(event) => setSubdomain(event.target.value)}
                  placeholder="web（与自定义域名二选一或同时填写）"
                />
              </label>
              <label className="full-span">
                <span>路径 locations（可选）</span>
                <input
                  value={locations}
                  onChange={(event) => setLocations(event.target.value)}
                  placeholder="/api, /admin"
                />
              </label>
              <p className="form-hint full-span">
                HTTP/HTTPS 需至少填写自定义域名或子域名之一。
              </p>
            </>
          )}
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(event) => setEnabled(event.target.checked)}
            />
            <span>启用此隧道</span>
          </label>
        </div>

        {error && <p className="form-error">{error}</p>}

        <div className="drawer-footer drawer-footer-split">
          <div className="danger-actions">
            {mode === "edit" && onDelete && (
              <>
                {!confirmDelete ? (
                  <button
                    className="ghost-button danger-text"
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmDelete(true)}
                  >
                    删除隧道
                  </button>
                ) : (
                  <button
                    className="secondary-button danger-text"
                    type="button"
                    disabled={busy}
                    onClick={() => void onDelete()}
                  >
                    确认删除
                  </button>
                )}
              </>
            )}
          </div>
          <div className="footer-actions">
            <button className="secondary-button" type="button" onClick={onClose}>
              取消
            </button>
            <button className="primary-button" type="submit" disabled={busy}>
              {busy ? "保存中…" : mode === "create" ? "创建隧道" : "保存更改"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
