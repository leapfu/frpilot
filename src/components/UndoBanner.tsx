import { useT } from "../i18n";

interface UndoBannerProps {
  name: string;
  busy?: boolean;
  onUndo: () => void;
}

export function UndoBanner({ name, busy = false, onUndo }: UndoBannerProps) {
  const t = useT();
  return (
    <div className="undo-banner" role="status">
      <span>{t("undo.deletedServer", { name })}</span>
      <button
        className="filter-button compact"
        type="button"
        disabled={busy}
        onClick={onUndo}
      >
        {t("undo.action")}
      </button>
    </div>
  );
}
