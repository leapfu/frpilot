interface UndoBannerProps {
  name: string;
  busy?: boolean;
  onUndo: () => void;
}

export function UndoBanner({ name, busy = false, onUndo }: UndoBannerProps) {
  return (
    <div className="undo-banner" role="status">
      <span>已删除服务器「{name}」</span>
      <button
        className="filter-button compact"
        type="button"
        disabled={busy}
        onClick={onUndo}
      >
        撤销
      </button>
    </div>
  );
}
