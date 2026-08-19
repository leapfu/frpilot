import { FormEvent, useState } from "react";
import { X } from "lucide-react";
import { previewImportToml } from "../lib/tauri";
import { useEscapeKey } from "../lib/useEscapeKey";
import type { ImportTomlPreview, RuntimePolicy, RuntimeSummary } from "../types/domain";

interface ImportTomlModalProps {
  runtimes?: RuntimeSummary[];
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit: (input: {
    content: string;
    name: string;
    applyToken: boolean;
    runtimePolicy: RuntimePolicy;
    runtimeId: string | null;
  }) => Promise<void> | void;
}

export function ImportTomlModal({
  runtimes = [],
  busy = false,
  error,
  onClose,
  onSubmit,
}: ImportTomlModalProps) {
  useEscapeKey(!busy, onClose);
  const [content, setContent] = useState("");
  const [name, setName] = useState("");
  const [applyToken, setApplyToken] = useState(true);
  const [runtimePolicy, setRuntimePolicy] = useState<RuntimePolicy>("recommended");
  const [runtimeId, setRuntimeId] = useState("");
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
    if (runtimePolicy === "pinned" && !runtimeId) {
      return;
    }
    await onSubmit({
      content,
      name: name.trim(),
      applyToken,
      runtimePolicy,
      runtimeId: runtimePolicy === "pinned" ? runtimeId : null,
    });
  }

  return (
    <div className="drawer-layer modal-layer" role="presentation">
      <button
        type="button"
        className="drawer-backdrop"
        aria-label="关闭导入配置"
        onClick={onClose}
      />
      <form
        className="modal-card modal-card-wide"
        onSubmit={handleSubmit}
        onMouseDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="drawer-header">
          <div>
            <span className="eyebrow">IMPORT TOML</span>
            <h2>从 frpc.toml 导入</h2>
            <p>解析 serverAddr / proxies，并可同时选择要绑定的 frpc 运行时。</p>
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
          <label>
            <span>运行时策略</span>
            <select
              value={runtimePolicy}
              onChange={(event) =>
                setRuntimePolicy(event.target.value as RuntimePolicy)
              }
            >
              <option value="recommended">跟随推荐版本</option>
              <option value="pinned">固定已安装版本</option>
            </select>
          </label>
          {runtimePolicy === "pinned" && (
            <label>
              <span>固定运行时</span>
              <select
                required
                value={runtimeId}
                onChange={(event) => setRuntimeId(event.target.value)}
              >
                <option value="">选择已安装版本</option>
                {runtimes.map((runtime) => (
                  <option key={runtime.id} value={runtime.id}>
                    frpc {runtime.version} · {runtime.source}
                    {runtime.recommended ? " · 推荐" : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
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
