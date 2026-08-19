import { X } from "lucide-react";
import { useT } from "../i18n";
import { useEscapeKey } from "../lib/useEscapeKey";

interface ClosePromptModalProps {
  onMinimize: () => void;
  onQuit: () => void;
  onCancel: () => void;
}

export function ClosePromptModal({
  onMinimize,
  onQuit,
  onCancel,
}: ClosePromptModalProps) {
  const t = useT();
  useEscapeKey(true, onCancel);
  return (
    <div className="drawer-layer modal-layer" role="presentation">
      <button
        type="button"
        className="drawer-backdrop"
        aria-label={t("modal.closePrompt.cancelCloseAria")}
        onClick={onCancel}
      />
      <div
        className="modal-card close-prompt-card"
        role="dialog"
        aria-modal="true"
        onMouseDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="drawer-header">
          <div>
            <span className="eyebrow">CLOSE WINDOW</span>
            <h2>{t("modal.closePrompt.title")}</h2>
            <p>{t("modal.closePrompt.body")}</p>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onCancel}
            aria-label={t("common.cancel")}
          >
            <X size={18} />
          </button>
        </div>
        <div className="drawer-footer drawer-footer-wrap">
          <button className="secondary-button" type="button" onClick={onCancel}>
            {t("common.cancel")}
          </button>
          <button className="ghost-button" type="button" onClick={onMinimize}>
            {t("modal.closePrompt.minimize")}
          </button>
          <button className="primary-button" type="button" onClick={onQuit}>
            {t("modal.closePrompt.quit")}
          </button>
        </div>
      </div>
    </div>
  );
}
