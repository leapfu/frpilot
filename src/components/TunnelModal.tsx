import { FormEvent, useEffect, useState } from "react";
import { X } from "lucide-react";
import { checkLocalPort, isTauri } from "../lib/tauri";
import { useEscapeKey } from "../lib/useEscapeKey";
import type { ProxyType } from "../types/domain";
import { useT } from "../i18n";

export interface TunnelFormInput {
  name: string;
  type: ProxyType;
  localIp: string;
  localPort: number;
  remotePort?: number;
  customDomains?: string[];
  subdomain?: string;
  locations?: string[];
  secretKey?: string;
  role?: "server" | "visitor";
  serverName?: string;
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
  const t = useT();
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
  const [secretKey, setSecretKey] = useState(initial?.secretKey ?? "");
  const [role, setRole] = useState<"server" | "visitor">(
    initial?.role ?? "server",
  );
  const [serverName, setServerName] = useState(initial?.serverName ?? "");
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
    setSecretKey(initial?.secretKey ?? "");
    setRole(initial?.role ?? "server");
    setServerName(initial?.serverName ?? "");
    setEnabled(initial?.enabled ?? true);
    setProfileId(initialProfileId ?? profiles?.[0]?.id ?? "");
    setConfirmDelete(false);
    setPortHint(null);
  }, [initial, initialProfileId, profiles]);

  const needsRemotePort = proxyType === "tcp" || proxyType === "udp";
  const needsDomains = proxyType === "http" || proxyType === "https";
  const needsSecret = proxyType === "stcp" || proxyType === "xtcp";
  const isVisitor = needsSecret && role === "visitor";

  async function handleCheckPort() {
    if (!isTauri()) {
      setPortHint(t("common.desktopOnly.checkPort"));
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
    if (needsSecret && !secretKey.trim()) {
      return;
    }
    if (isVisitor && !serverName.trim()) {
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
      secretKey: needsSecret ? secretKey.trim() : undefined,
      role: needsSecret ? role : undefined,
      serverName: needsSecret && isVisitor ? serverName.trim() : undefined,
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
        aria-label={t("modal.tunnel.closeAria")}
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
              {mode === "create"
                ? t("modal.tunnel.addTitle", { type: typeLabel })
                : t("modal.tunnel.editTitle", { type: typeLabel })}
            </h2>
            <p>{t("modal.tunnel.bindTo", { name: titleProfile })}</p>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label={t("common.close")}
          >
            <X size={18} />
          </button>
        </div>

        <div className="form-grid">
          {showProfilePicker && (
            <label>
              <span>{t("common.server")}</span>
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
            <span>{t("modal.tunnel.type")}</span>
            <select
              value={proxyType}
              disabled={mode === "edit"}
              onChange={(event) => setProxyType(event.target.value as ProxyType)}
            >
              <option value="tcp">TCP</option>
              <option value="udp">UDP</option>
              <option value="http">HTTP</option>
              <option value="https">HTTPS</option>
              <option value="stcp">STCP</option>
              <option value="xtcp">XTCP</option>
            </select>
          </label>
          <label>
            <span>{t("common.name")}</span>
            <input
              required
              maxLength={64}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={needsDomains ? "web" : "ssh"}
            />
          </label>
          <label>
            <span>{isVisitor ? t("modal.tunnel.bindAddr") : t("modal.tunnel.localAddr")}</span>
            <input
              required
              value={localIp}
              onChange={(event) => setLocalIp(event.target.value)}
            />
          </label>
          <label>
            <span>{isVisitor ? t("modal.tunnel.bindPort") : t("modal.tunnel.localPort")}</span>
            <input
              required
              type="number"
              min={1}
              max={65535}
              value={localPort}
              onChange={(event) => setLocalPort(event.target.value)}
            />
          </label>
          {proxyType !== "udp" && !isVisitor && (
            <div className="full-span port-check-row">
              <button
                className="secondary-button"
                type="button"
                disabled={busy || portBusy}
                onClick={() => void handleCheckPort()}
              >
                {portBusy ? t("modal.tunnel.checkingPort") : t("modal.tunnel.checkPort")}
              </button>
              {portHint && <p className="form-hint">{portHint}</p>}
            </div>
          )}
          {needsRemotePort && (
            <label>
              <span>{t("modal.tunnel.remotePort")}</span>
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
                <span>{t("modal.tunnel.customDomains")}</span>
                <input
                  value={customDomains}
                  onChange={(event) => setCustomDomains(event.target.value)}
                  placeholder="app.example.com, www.example.com"
                />
              </label>
              <label>
                <span>{t("modal.tunnel.subdomain")}</span>
                <input
                  value={subdomain}
                  onChange={(event) => setSubdomain(event.target.value)}
                  placeholder={t("modal.tunnel.subdomainPlaceholder")}
                />
              </label>
              <label className="full-span">
                <span>{t("modal.tunnel.locations")}</span>
                <input
                  value={locations}
                  onChange={(event) => setLocations(event.target.value)}
                  placeholder="/api, /admin"
                />
              </label>
              <p className="form-hint full-span">
                {t("modal.tunnel.httpNeedDomain")}
              </p>
            </>
          )}
          {needsSecret && (
            <>
              <label>
                <span>{t("modal.tunnel.role")}</span>
                <select
                  value={role}
                  onChange={(event) =>
                    setRole(event.target.value as "server" | "visitor")
                  }
                  aria-label={t("modal.tunnel.roleAria")}
                >
                  <option value="server">{t("modal.tunnel.roleServer")}</option>
                  <option value="visitor">{t("modal.tunnel.roleVisitor")}</option>
                </select>
              </label>
              <label>
                <span>secretKey</span>
                <input
                  required
                  type="password"
                  autoComplete="off"
                  value={secretKey}
                  onChange={(event) => setSecretKey(event.target.value)}
                  placeholder={t("modal.tunnel.secretPlaceholder")}
                />
              </label>
              {isVisitor && (
                <label>
                  <span>{t("modal.tunnel.peerServerName")}</span>
                  <input
                    required
                    value={serverName}
                    onChange={(event) => setServerName(event.target.value)}
                    placeholder={t("modal.tunnel.peerNamePlaceholder")}
                  />
                </label>
              )}
              <p className="form-hint full-span">
                {isVisitor
                  ? t("modal.tunnel.visitorHint")
                  : t("modal.tunnel.serverHint")}
              </p>
            </>
          )}
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(event) => setEnabled(event.target.checked)}
            />
            <span>{t("modal.tunnel.enabled")}</span>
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
                    {t("modal.tunnel.delete")}
                  </button>
                ) : (
                  <button
                    className="secondary-button danger-text"
                    type="button"
                    disabled={busy}
                    onClick={() => void onDelete()}
                  >
                    {t("common.confirmDelete")}
                  </button>
                )}
              </>
            )}
          </div>
          <div className="footer-actions">
            <button className="secondary-button" type="button" onClick={onClose}>
              {t("common.cancel")}
            </button>
            <button className="primary-button" type="submit" disabled={busy}>
              {busy ? t("common.saving") : mode === "create" ? t("modal.tunnel.create") : t("common.save")}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
