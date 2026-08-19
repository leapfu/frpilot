import { FormEvent, useState } from "react";
import { X } from "lucide-react";
import { previewImportToml } from "../lib/tauri";
import { useEscapeKey } from "../lib/useEscapeKey";
import type { ImportTomlPreview, RuntimePolicy, RuntimeSummary } from "../types/domain";
import { useT } from "../i18n";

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
  const t = useT();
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
        aria-label={t("modal.importToml.closeAria")}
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
            <h2>{t("modal.importToml.title")}</h2>
            <p>{t("modal.importToml.subtitle")}</p>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label={t("common.close")}
          >
            <X size={18} />
          </button>
        </div>

        <div className="form-grid">
          <label>
            <span>{t("modal.importToml.serverName")}</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Imported frps.example.com"
            />
          </label>
          <label>
            <span>{t("common.runtimePolicy")}</span>
            <select
              value={runtimePolicy}
              onChange={(event) =>
                setRuntimePolicy(event.target.value as RuntimePolicy)
              }
            >
              <option value="recommended">{t("common.runtimeRecommended")}</option>
              <option value="pinned">{t("common.runtimePinned")}</option>
            </select>
          </label>
          {runtimePolicy === "pinned" && (
            <label>
              <span>{t("common.runtimePinnedLabel")}</span>
              <select
                required
                value={runtimeId}
                onChange={(event) => setRuntimeId(event.target.value)}
              >
                <option value="">{t("common.selectInstalledVersion")}</option>
                {runtimes.map((runtime) => (
                  <option key={runtime.id} value={runtime.id}>
                    frpc {runtime.version} · {runtime.source}
                    {runtime.recommended ? t("common.recommendedSuffix") : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="full-span">
            <span>{t("modal.importToml.content")}</span>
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
            <span>{t("modal.importToml.applyToken")}</span>
          </label>
        </div>

        {preview && (
          <div className="import-preview">
            <p>
              {t("modal.importToml.previewCount", {
                addr: preview.serverAddr,
                port: preview.serverPort,
                n: preview.proxies.length,
              })}
              {preview.tokenPresent
                ? t("modal.importToml.tokenFound")
                : t("modal.importToml.noToken")}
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
            {previewBusy ? t("modal.importToml.parsing") : t("modal.importToml.preview")}
          </button>
          <div className="footer-actions">
            <button className="secondary-button" type="button" onClick={onClose}>
              {t("common.cancel")}
            </button>
            <button className="primary-button" type="submit" disabled={busy}>
              {busy ? t("common.importing") : t("modal.importToml.confirm")}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
