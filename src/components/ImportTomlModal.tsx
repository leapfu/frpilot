import { FormEvent, useState } from "react";
import { previewImportToml } from "../lib/tauri";
import { formatError } from "../lib/errors";
import type { ImportTomlPreview, RuntimePolicy, RuntimeSummary } from "../types/domain";
import { useT } from "../i18n";
import { ModalActionFooter } from "./ModalActionFooter";
import { ModalShell } from "./ModalShell";
import { RuntimePolicyFields } from "./RuntimePolicyFields";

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
  const [content, setContent] = useState("");
  const [name, setName] = useState("");
  const [applyToken, setApplyToken] = useState(true);
  const [runtimePolicy, setRuntimePolicy] = useState<RuntimePolicy>("recommended");
  const [runtimeId, setRuntimeId] = useState("");
  const [preview, setPreview] = useState<ImportTomlPreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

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
      setPreviewError(formatError(err));
    } finally {
      setPreviewBusy(false);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (runtimePolicy === "pinned" && !runtimeId) {
      setValidationError(t("common.validation.pinnedRuntime"));
      return;
    }
    setValidationError(null);
    await onSubmit({
      content,
      name: name.trim(),
      applyToken,
      runtimePolicy,
      runtimeId: runtimePolicy === "pinned" ? runtimeId : null,
    });
  }

  return (
    <ModalShell
      as="form"
      wide
      onSubmit={handleSubmit}
      closeAriaLabel={t("modal.importToml.closeAria")}
      title={t("modal.importToml.title")}
      subtitle={t("modal.importToml.subtitle")}
      onClose={onClose}
      busy={busy}
      footer={
        <ModalActionFooter
          busy={busy}
          onCancel={onClose}
          submitLabel={t("modal.importToml.confirm")}
          busyLabel={t("common.importing")}
          leading={
            <button
              className="secondary-button"
              type="button"
              disabled={busy || previewBusy || !content.trim()}
              onClick={() => void handlePreview()}
            >
              {previewBusy
                ? t("modal.importToml.parsing")
                : t("modal.importToml.preview")}
            </button>
          }
        />
      }
    >
      <div className="form-grid">
        <label>
          <span>{t("modal.importToml.serverName")}</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Imported frps.example.com"
          />
        </label>
        <RuntimePolicyFields
          runtimes={runtimes}
          runtimePolicy={runtimePolicy}
          runtimeId={runtimeId}
          onPolicyChange={setRuntimePolicy}
          onRuntimeIdChange={setRuntimeId}
        />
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

      {(validationError || error || previewError) && (
        <p className="form-error" role="alert">
          {validationError || error || previewError}
        </p>
      )}
    </ModalShell>
  );
}
