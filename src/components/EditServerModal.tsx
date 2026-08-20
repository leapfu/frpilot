import { FormEvent, useEffect, useState } from "react";
import { useT } from "../i18n";
import type { RuntimePolicy, RuntimeSummary, ServerProfile } from "../types/domain";
import { ModalActionFooter } from "./ModalActionFooter";
import { ModalShell } from "./ModalShell";
import { RuntimePolicyFields } from "./RuntimePolicyFields";
import { ServerConnectionFields } from "./ServerConnectionFields";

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
  const [name, setName] = useState(profile.name);
  const [serverAddr, setServerAddr] = useState(profile.serverAddr);
  const [serverPort, setServerPort] = useState(String(profile.serverPort));
  const [token, setToken] = useState("");
  const [runtimePolicy, setRuntimePolicy] = useState<RuntimePolicy>(
    profile.runtimePolicy,
  );
  const [runtimeId, setRuntimeId] = useState(profile.runtimeId ?? "");
  const [reconnectEnabled, setReconnectEnabled] = useState(profile.reconnectEnabled);
  const [autoStart, setAutoStart] = useState(profile.autoStart);
  const [startDelaySeconds, setStartDelaySeconds] = useState(
    String(profile.startDelaySeconds),
  );
  const [note, setNote] = useState(profile.note ?? "");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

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
    setValidationError(null);
  }, [profile]);

  const runtimeChanged =
    runtimePolicy !== profile.runtimePolicy ||
    (runtimePolicy === "pinned" && runtimeId !== (profile.runtimeId ?? ""));

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (runtimePolicy === "pinned" && !runtimeId) {
      setValidationError(t("common.validation.pinnedRuntime"));
      return;
    }
    setValidationError(null);
    await onSubmit({
      name: name.trim(),
      serverAddr: serverAddr.trim(),
      serverPort: Number(serverPort),
      token: token.trim() ? token.trim() : undefined,
      runtimePolicy,
      runtimeId: runtimePolicy === "pinned" ? runtimeId : null,
      autoStart,
      startDelaySeconds: Math.min(600, Math.max(0, Number(startDelaySeconds) || 0)),
      reconnectEnabled,
      note: note.trim() ? note.trim() : null,
    });
  }

  return (
    <ModalShell
      as="form"
      onSubmit={handleSubmit}
      closeAriaLabel={t("modal.editServer.closeAria")}
      title={t("modal.editServer.title")}
      subtitle={t("modal.editServer.subtitle")}
      onClose={onClose}
      busy={busy}
      footer={
        <ModalActionFooter
          busy={busy}
          onCancel={onClose}
          submitLabel={t("common.save")}
          danger={{
            idleLabel: t("modal.editServer.delete"),
            confirmLabel: t("common.confirmDelete"),
            confirming: confirmDelete,
            onAskConfirm: () => setConfirmDelete(true),
            onConfirm: () => void onDelete(),
          }}
        />
      }
    >
      <div className="form-grid">
        <ServerConnectionFields
          name={name}
          serverAddr={serverAddr}
          serverPort={serverPort}
          token={token}
          onNameChange={setName}
          onServerAddrChange={setServerAddr}
          onServerPortChange={setServerPort}
          onTokenChange={setToken}
          tokenRequired={false}
          tokenLabel={t("modal.editServer.tokenOptional")}
          tokenPlaceholder={t("modal.editServer.tokenPlaceholder")}
        />
        <RuntimePolicyFields
          runtimes={runtimes}
          runtimePolicy={runtimePolicy}
          runtimeId={runtimeId}
          onPolicyChange={(policy) => {
            setRuntimePolicy(policy);
            setValidationError(null);
          }}
          onRuntimeIdChange={(id) => {
            setRuntimeId(id);
            setValidationError(null);
          }}
          hint={
            runtimeChanged ? (
              <p className="form-hint">{t("modal.editServer.runtimeSwitchHint")}</p>
            ) : undefined
          }
        />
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

      {(validationError || error) && (
        <p className="form-error" role="alert">
          {validationError || error}
        </p>
      )}
    </ModalShell>
  );
}
