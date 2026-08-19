import { FormEvent, useEffect, useState } from "react";
import { X } from "lucide-react";
import { useT } from "../i18n";
import type { RuntimePolicy, RuntimeSummary, ServerProfile } from "../types/domain";
import { useEscapeKey } from "../lib/useEscapeKey";

export interface EditServerInput {
  name: string;
  serverAddr: string;
  serverPort: number;
  token?: string;
  runtimePolicy: RuntimePolicy;
  runtimeId: string | null;
  autoStart: boolean;
  startDelaySeconds: number;
  reconnectEnabled: boolean;
  note: string | null;
}

interface EditServerModalProps {
  profile: ServerProfile;
  runtimes: RuntimeSummary[];
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit: (input: EditServerInput) => Promise<void> | void;
  onDelete: () => Promise<void> | void;
}

export function EditServerModal({
  profile,
  runtimes,
  busy = false,
  error,
  onClose,
  onSubmit,
  onDelete,
}: EditServerModalProps) {
  const t = useT();
  useEscapeKey(!busy, onClose);
  const [name, setName] = useState(profile.name);
  const [serverAddr, setServerAddr] = useState(profile.serverAddr);
  const [serverPort, setServerPort] = useState(String(profile.serverPort));
  const [token, setToken] = useState("");
  const [runtimePolicy, setRuntimePolicy] = useState<RuntimePolicy>(
    profile.runtimePolicy,
  );
  const [runtimeId, setRuntimeId] = useState(profile.runtimeId ?? "");
  const [reconnectEnabled, setReconnectEnabled] = useState(
    profile.reconnectEnabled,
  );
  const [autoStart, setAutoStart] = useState(profile.autoStart);
  const [startDelaySeconds, setStartDelaySeconds] = useState(
    String(profile.startDelaySeconds),
  );
  const [note, setNote] = useState(profile.note ?? "");
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setName(profile.name);
    setServerAddr(profile.serverAddr);
    setServerPort(String(profile.serverPort));
    setToken("");
    setRuntimePolicy(profile.runtimePolicy);
    setRuntimeId(profile.runtimeId ?? "");
    setReconnectEnabled(profile.reconnectEnabled);
    setAutoStart(profile.autoStart);
    setStartDelaySeconds(String(profile.startDelaySeconds));
    setNote(profile.note ?? "");
    setConfirmDelete(false);
  }, [profile]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (runtimePolicy === "pinned" && !runtimeId) {
      return;
    }
    await onSubmit({
      name: name.trim(),
      serverAddr: serverAddr.trim(),
      serverPort: Number(serverPort),
      token: token.trim() ? token.trim() : undefined,
      runtimePolicy,
      runtimeId: runtimePolicy === "pinned" ? runtimeId : null,
      autoStart,
      startDelaySeconds: Math.min(
        600,
        Math.max(0, Number(startDelaySeconds) || 0),
      ),
      reconnectEnabled,
      note: note.trim() ? note.trim() : null,
    });
  }

  return (
    <div className="drawer-layer modal-layer" role="presentation">
      <button
        type="button"
        className="drawer-backdrop"
        aria-label={t("modal.editServer.closeAria")}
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
            <span className="eyebrow">EDIT PROFILE</span>
            <h2>{t("modal.editServer.title")}</h2>
            <p>{t("modal.editServer.subtitle")}</p>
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
            />
          </label>
          <label>
            <span>{t("common.serverAddr")}</span>
            <input
              required
              value={serverAddr}
              onChange={(event) => setServerAddr(event.target.value)}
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
            <span>{t("modal.editServer.tokenOptional")}</span>
            <input
              type="password"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              placeholder={t("modal.editServer.tokenPlaceholder")}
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
          {(runtimePolicy !== profile.runtimePolicy ||
            (runtimePolicy === "pinned" &&
              runtimeId !== (profile.runtimeId ?? ""))) && (
            <p className="form-hint">{t("modal.editServer.runtimeSwitchHint")}</p>
          )}
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={autoStart}
              onChange={(event) => setAutoStart(event.target.checked)}
            />
            <span>{t("modal.editServer.autoStart")}</span>
          </label>
          <label>
            <span>{t("modal.editServer.extraDelay")}</span>
            <input
              type="number"
              min={0}
              max={600}
              value={startDelaySeconds}
              onChange={(event) => setStartDelaySeconds(event.target.value)}
              disabled={!autoStart}
            />
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={reconnectEnabled}
              onChange={(event) => setReconnectEnabled(event.target.checked)}
            />
            <span>{t("modal.editServer.reconnect")}</span>
          </label>
          <label>
            <span>{t("modal.editServer.note")}</span>
            <input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder={t("modal.editServer.notePlaceholder")}
            />
          </label>
        </div>

        {error && <p className="form-error">{error}</p>}

        <div className="drawer-footer drawer-footer-split">
          <div className="danger-actions">
            {!confirmDelete ? (
              <button
                className="ghost-button danger-text"
                type="button"
                disabled={busy}
                onClick={() => setConfirmDelete(true)}
              >
                {t("modal.editServer.delete")}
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
          </div>
          <div className="footer-actions">
            <button className="secondary-button" type="button" onClick={onClose}>
              {t("common.cancel")}
            </button>
            <button className="primary-button" type="submit" disabled={busy}>
              {busy ? t("common.saving") : t("common.save")}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
