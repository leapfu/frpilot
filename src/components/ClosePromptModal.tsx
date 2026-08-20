import { useT } from "../i18n";
import { ModalShell } from "./ModalShell";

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

  return (
    <ModalShell
      closeAriaLabel={t("modal.closePrompt.cancelCloseAria")}
      title={t("modal.closePrompt.title")}
      subtitle={t("modal.closePrompt.body")}
      onClose={onCancel}
      cardClassName="close-prompt-card"
      footer={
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
      }
    />
  );
}
