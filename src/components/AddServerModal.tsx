import { FormEvent, useState } from "react";
import { useT } from "../i18n";
import type { RuntimePolicy, RuntimeSummary } from "../types/domain";
import { ModalActionFooter } from "./ModalActionFooter";
import { ModalShell } from "./ModalShell";
import { RuntimePolicyFields } from "./RuntimePolicyFields";
import { ServerConnectionFields } from "./ServerConnectionFields";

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
  const [name, setName] = useState("");
  const [serverAddr, setServerAddr] = useState("");
  const [serverPort, setServerPort] = useState("7000");
  const [token, setToken] = useState("");
  const [runtimePolicy, setRuntimePolicy] = useState<RuntimePolicy>("recommended");
  const [runtimeId, setRuntimeId] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);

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
      token: token.trim(),
      runtimePolicy,
      runtimeId: runtimePolicy === "pinned" ? runtimeId : null,
    });
  }

  return (
    <ModalShell
      as="form"
      onSubmit={handleSubmit}
      closeAriaLabel={t("modal.addServer.closeAria")}
      titleId="add-server-title"
      title={t("modal.addServer.title")}
      subtitle={t("modal.addServer.subtitle")}
      onClose={onClose}
      busy={busy}
      footer={
        <ModalActionFooter
          busy={busy}
          onCancel={onClose}
          submitLabel={t("modal.addServer.save")}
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
          namePlaceholder={t("modal.addServer.namePlaceholder")}
          tokenPlaceholder={t("modal.addServer.tokenPlaceholder")}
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
        />
      </div>

      {(validationError || error) && (
        <p className="form-error" role="alert">
          {validationError || error}
        </p>
      )}
    </ModalShell>
  );
}
