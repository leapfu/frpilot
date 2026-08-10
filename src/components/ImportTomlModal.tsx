import { FormEvent, useState } from "react";
import { X } from "lucide-react";
import { previewImportToml } from "../lib/tauri";
import type { ImportTomlPreview } from "../types/domain";

interface ImportTomlModalProps {
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit: (input: {
    content: string;
    name: string;
    applyToken: boolean;
  }) => Promise<void> | void;
}

export function ImportTomlModal({
  busy = false,
  error,
  onClose,
  onSubmit,
}: ImportTomlModalProps) {
  const [content, setContent] = useState("");
  const [name, setName] = useState("");
  const [applyToken, setApplyToken] = useState(true);
  const [preview, setPreview] = useState<ImportTomlPreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);

  async function handlePreview() {
    setPreviewBusy(true);
    setPreviewError(null);
    try {
      const next = await previewImportToml(content);
      setPreview(next);
      if (!name.trim()) {
        setName(`Imported ${next.serverAddr}`);
      }
    } catch (err) {
      setPreview(null);
      setPreviewError(err instanceof Error ? err.message : String(err));
    } finally {
      setPreviewBusy(false);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    await onSubmit({
      content,
      name: name.trim(),
      applyToken,
    });
  }

  return (
    <div className="drawer-layer" role="presentation">
      <button
        type="button"
        className="drawer-backdrop"
        aria-label="关闭导入配置"
        onClick={onClose}
      />
      <form className="modal-card modal-card-wide" onSubmit={handleSubmit}>
        <div className="drawer-header">
          <div>
            <span className="eyebrow">IMPORT TOML</span>
            <h2>从 frpc.toml 导入</h2>
            <p>解析 serverAddr / proxies，Token 可选择写入凭据库。</p>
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
            <span>服务器名称</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Imported frps.example.com"
            />
          </label>
          <label className="full-span">
            <span>TOML 内容</span>
            <textarea
              required
              rows={12}
              value={content}
              onChange={(event) => {
                setContent(event.target.value);
                setPreview(null);
              }}
              placeholder={`serverAddr = "frps.example.com"\nserverPort = 7000\n\n[auth]\ntoken = "..."\n\n[[proxies]]\nname = "ssh"\ntype = "tcp"\nlocalPort = 22\nremotePort = 6000`}
            />
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={applyToken}
              onChange={(event) => setApplyToken(event.target.checked)}
            />
            <span>导入 Token（脱敏 `***` 会被忽略）</span>
          </label>
        </div>

        {preview && (
          <div className="import-preview">
            <p>
              {preview.serverAddr}:{preview.serverPort} · {preview.proxies.length}{" "}
              条隧道
              {preview.tokenPresent ? " · 检测到 Token" : " · 无 Token"}
            </p>
            {preview.warnings.length > 0 && (
              <ul>
                {preview.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {(error || previewError) && (
          <p className="form-error">{error || previewError}</p>
        )}

        <div className="drawer-footer drawer-footer-split">
          <button
            className="secondary-button"
            type="button"
            disabled={busy || previewBusy || !content.trim()}
            onClick={() => void handlePreview()}
          >
            {previewBusy ? "解析中…" : "先预览"}
          </button>
          <div className="footer-actions">
            <button className="secondary-button" type="button" onClick={onClose}>
              取消
            </button>
            <button className="primary-button" type="submit" disabled={busy}>
              {busy ? "导入中…" : "确认导入"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
