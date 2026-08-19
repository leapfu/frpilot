import { FormEvent, useState } from "react";
import { X } from "lucide-react";
import { useEscapeKey } from "../lib/useEscapeKey";
import { useT } from "../i18n";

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
  useEscapeKey(!busy, onClose);
  const [path, setPath] = useState("");

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    await onSubmit(path.trim());
  }

  return (
    <div className="drawer-layer modal-layer" role="presentation">
      <button
        type="button"
        className="drawer-backdrop"
        aria-label={t("modal.importRuntime.closeAria")}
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
            <span className="eyebrow">IMPORT RUNTIME</span>
            <h2>{t("modal.importRuntime.title")}</h2>
            <p>{t("modal.importRuntime.subtitle")}</p>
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

        {error && <p className="form-error">{error}</p>}

        <div className="drawer-footer">
          <button className="secondary-button" type="button" onClick={onClose}>
            {t("common.cancel")}
          </button>
          <button className="primary-button" type="submit" disabled={busy}>
            {busy ? t("common.importing") : t("modal.importRuntime.submit")}
          </button>
        </div>
      </form>
    </div>
  );
}
