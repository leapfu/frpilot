import { FormEvent, ReactNode } from "react";
import { X } from "lucide-react";
import { useT } from "../i18n";
import { useEscapeKey } from "../lib/useEscapeKey";

interface ModalShellProps {
  closeAriaLabel: string;
  onClose: () => void;
  busy?: boolean;
  wide?: boolean;
  cardClassName?: string;
  titleId?: string;
  ariaBusy?: boolean;
  as?: "form" | "div";
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
  title?: ReactNode;
  subtitle?: ReactNode;
  headerActions?: ReactNode;
  footer?: ReactNode;
  children?: ReactNode;
}

export function ModalShell({
  closeAriaLabel,
  onClose,
  busy = false,
  wide = false,
  cardClassName,
  titleId,
  ariaBusy,
  as = "div",
  onSubmit,
  title,
  subtitle,
  headerActions,
  footer,
  children,
}: ModalShellProps) {
  const t = useT();
  useEscapeKey(!busy, onClose);

  const cardClasses = ["modal-card", wide ? "modal-card-wide" : "", cardClassName ?? ""]
    .filter(Boolean)
    .join(" ");

  const stopPropagation = (event: React.MouseEvent) => event.stopPropagation();

  const header = (
    <div className="drawer-header">
      <div>
        {title !== undefined && <h2 id={titleId}>{title}</h2>}
        {subtitle !== undefined && <p>{subtitle}</p>}
      </div>
      <div className={headerActions ? "heading-actions" : undefined}>
        {headerActions}
        <button
          type="button"
          className="icon-button"
          onClick={onClose}
          aria-label={t("common.close")}
        >
          <X size={18} />
        </button>
      </div>
    </div>
  );

  const body = (
    <>
      {header}
      {children ?? null}
      {footer}
    </>
  );

  return (
    <div className="drawer-layer modal-layer" role="presentation">
      <button
        type="button"
        className="drawer-backdrop"
        aria-label={closeAriaLabel}
        onClick={onClose}
      />
      {as === "form" ? (
        <form
          className={cardClasses}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-busy={ariaBusy}
          onSubmit={onSubmit}
          onMouseDown={stopPropagation}
          onClick={stopPropagation}
        >
          {body}
        </form>
      ) : (
        <div
          className={cardClasses}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-busy={ariaBusy}
          onMouseDown={stopPropagation}
          onClick={stopPropagation}
        >
          {body}
        </div>
      )}
    </div>
  );
}
