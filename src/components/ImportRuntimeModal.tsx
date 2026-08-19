import { FormEvent, useState } from "react";
import { X } from "lucide-react";
import { useEscapeKey } from "../lib/useEscapeKey";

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
        aria-label="关闭导入运行时"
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
            <h2>导入自定义 frpc</h2>
            <p>
              填写本机 frpc 可执行文件路径（Windows 如 C:\Tools\frpc.exe，macOS 如
              /usr/local/bin/frpc）。应用会探测版本并复制到受管目录。
            </p>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="关闭"
          >
            <X size={18} />
          </button>
        </div>

        <div className="form-grid">
          <label>
            <span>可执行文件路径</span>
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
            取消
          </button>
          <button className="primary-button" type="submit" disabled={busy}>
            {busy ? "导入中…" : "导入并验证"}
          </button>
        </div>
      </form>
    </div>
  );
}
