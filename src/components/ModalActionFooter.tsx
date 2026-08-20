import type { ReactNode } from "react";
import { useT } from "../i18n";

interface ModalActionFooterProps {
  busy?: boolean;
  submitLabel: string;
  busyLabel?: string;
  cancelLabel?: string;
  onCancel: () => void;
  submitType?: "submit" | "button";
  onSubmitClick?: () => void;
  submitDisabled?: boolean;
  /** Left-side danger action (delete confirm flow). */
  danger?: {
    idleLabel: string;
    confirmLabel: string;
    confirming: boolean;
    onAskConfirm: () => void;
    onConfirm: () => void;
  };
  /** Extra content on the left (e.g. preview button). Replaces danger when both unused. */
  leading?: ReactNode;
  split?: boolean;
  wrap?: boolean;
}

export function ModalActionFooter({
  busy = false,
  submitLabel,
  busyLabel,
  cancelLabel,
  onCancel,
  submitType = "submit",
  onSubmitClick,
  submitDisabled,
  danger,
  leading,
  split,
  wrap,
}: ModalActionFooterProps) {
  const t = useT();
  const useSplit = split ?? Boolean(danger || leading);
  const className = [
    "drawer-footer",
    useSplit ? "drawer-footer-split" : "",
    wrap ? "drawer-footer-wrap" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={className}>
      {danger ? (
        <div className="danger-actions">
          {!danger.confirming ? (
            <button
              className="ghost-button danger-text"
              type="button"
              disabled={busy}
              onClick={danger.onAskConfirm}
            >
              {danger.idleLabel}
            </button>
          ) : (
            <button
              className="secondary-button danger-text"
              type="button"
              disabled={busy}
              onClick={danger.onConfirm}
            >
              {danger.confirmLabel}
            </button>
          )}
        </div>
      ) : (
        leading
      )}
      <div className={useSplit ? "footer-actions" : undefined}>
        <button className="secondary-button" type="button" onClick={onCancel}>
          {cancelLabel ?? t("common.cancel")}
        </button>
        <button
          className="primary-button"
          type={submitType}
          disabled={busy || submitDisabled}
          onClick={onSubmitClick}
        >
          {busy ? (busyLabel ?? t("common.saving")) : submitLabel}
        </button>
      </div>
    </div>
  );
}
