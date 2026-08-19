import { FormEvent, useState } from "react";
import { X } from "lucide-react";
import { useT } from "../i18n";
import type { RuntimePolicy, RuntimeSummary } from "../types/domain";
import { useEscapeKey } from "../lib/useEscapeKey";

interface AddServerModalProps {
  busy?: boolean;
  error?: string | null;
  runtimes?: RuntimeSummary[];
  onClose: () => void;
  onSubmit: (input: {
    name: string;
    serverAddr: string;
    serverPort: number;
    token: string;
    runtimePolicy: RuntimePolicy;
    runtimeId: string | null;
  }) => Promise<void> | void;
}

export function AddServerModal({
  busy = false,
  error,
  runtimes = [],
  onClose,
  onSubmit,
}: AddServerModalProps) {
  const t = useT();
  useEscapeKey(!busy, onClose);
  const [name, setName] = useState("");
  const [serverAddr, setServerAddr] = useState("");
  const [serverPort, setServerPort] = useState("7000");
  const [token, setToken] = useState("");
  const [runtimePolicy, setRuntimePolicy] =
    useState<RuntimePolicy>("recommended");
  const [runtimeId, setRuntimeId] = useState("");

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (runtimePolicy === "pinned" && !runtimeId) {
      return;
    }
    await onSubmit({
      name: name.trim(),
      serverAddr: serverAddr.trim(),
      serverPort: Number(serverPort),
      token: token.trim(),
      runtimePolicy,
      runtimeId: runtimePolicy === "pinned" ? runtimeId : null,
    });
  }

  return (
    <div className="drawer-layer modal-layer" role="presentation">
      <button
        type="button"
        className="drawer-backdrop"
        aria-label={t("modal.addServer.closeAria")}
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
            <span className="eyebrow">NEW PROFILE</span>
            <h2>{t("modal.addServer.title")}</h2>
            <p>{t("modal.addServer.subtitle")}</p>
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
          <label>
            <span>{t("common.name")}</span>
            <input
              required
              maxLength={80}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t("modal.addServer.namePlaceholder")}
            />
          </label>
          <label>
            <span>{t("common.serverAddr")}</span>
            <input
              required
              value={serverAddr}
              onChange={(event) => setServerAddr(event.target.value)}
              placeholder="frps.example.com"
            />
          </label>
          <label>
            <span>{t("common.port")}</span>
            <input
              required
              type="number"
              min={1}
              max={65535}
              value={serverPort}
              onChange={(event) => setServerPort(event.target.value)}
            />
          </label>
          <label>
            <span>{t("common.token")}</span>
            <input
              required
              type="password"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              placeholder={t("modal.addServer.tokenPlaceholder")}
              autoComplete="off"
            />
          </label>
          <label>
            <span>{t("common.runtimePolicy")}</span>
            <select
              value={runtimePolicy}
              onChange={(event) =>
                setRuntimePolicy(event.target.value as RuntimePolicy)
              }
            >
              <option value="recommended">{t("common.runtimeRecommended")}</option>
              <option value="pinned">{t("common.runtimePinned")}</option>
            </select>
          </label>
          {runtimePolicy === "pinned" && (
            <label>
              <span>{t("common.runtimePinnedLabel")}</span>
              <select
                required
                value={runtimeId}
                onChange={(event) => setRuntimeId(event.target.value)}
              >
                <option value="">{t("common.selectInstalledVersion")}</option>
                {runtimes.map((runtime) => (
                  <option key={runtime.id} value={runtime.id}>
                    frpc {runtime.version} · {runtime.source}
                    {runtime.recommended ? t("common.recommendedSuffix") : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {error && <p className="form-error">{error}</p>}

        <div className="drawer-footer">
          <button className="secondary-button" type="button" onClick={onClose}>
            {t("common.cancel")}
          </button>
          <button className="primary-button" type="submit" disabled={busy}>
            {busy ? t("common.saving") : t("modal.addServer.save")}
          </button>
        </div>
      </form>
    </div>
  );
}
