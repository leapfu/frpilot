import { X } from "lucide-react";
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
  useEscapeKey(true, onCancel);
  return (
    <div className="drawer-layer modal-layer" role="presentation">
      <button
        type="button"
        className="drawer-backdrop"
        aria-label="取消关闭"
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
            <h2>关闭主窗口</h2>
            <p>可以选择继续在托盘后台运行，或停止全部连接并退出。</p>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onCancel}
            aria-label="取消"
          >
            <X size={18} />
          </button>
        </div>
        <div className="drawer-footer drawer-footer-wrap">
          <button className="secondary-button" type="button" onClick={onCancel}>
            取消
          </button>
          <button className="ghost-button" type="button" onClick={onMinimize}>
            最小化到托盘
          </button>
          <button className="primary-button" type="button" onClick={onQuit}>
            退出应用
          </button>
        </div>
      </div>
    </div>
  );
}
