import { FormEvent, useState } from "react";
import { useT } from "../i18n";
import { ModalActionFooter } from "./ModalActionFooter";
import { ModalShell } from "./ModalShell";

interface ImportRuntimeModalProps {
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit: (path: string) => Promise<void> | void;
}

export function ImportRuntimeModal({
  busy = false,
  error,
  onClose,
  onSubmit,
}: ImportRuntimeModalProps) {
  const t = useT();
  const [path, setPath] = useState("");

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    await onSubmit(path.trim());
  }

  return (
    <ModalShell
      as="form"
      onSubmit={handleSubmit}
      closeAriaLabel={t("modal.importRuntime.closeAria")}
      title={t("modal.importRuntime.title")}
      subtitle={t("modal.importRuntime.subtitle")}
      onClose={onClose}
      busy={busy}
      footer={
        <ModalActionFooter
          busy={busy}
          onCancel={onClose}
          submitLabel={t("modal.importRuntime.submit")}
          busyLabel={t("common.importing")}
        />
      }
    >
      <div className="form-grid">
        <label>
          <span>{t("modal.importRuntime.path")}</span>
          <input
            required
            value={path}
            onChange={(event) => setPath(event.target.value)}
            placeholder="/usr/local/bin/frpc"
            spellCheck={false}
          />
        </label>
      </div>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </ModalShell>
  );
}
