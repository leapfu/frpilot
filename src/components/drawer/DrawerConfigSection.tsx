import type { RefObject } from "react";
import { useT } from "../../i18n";
import type { ConfigPreview, ConfigVerifyResult } from "../../types/domain";

interface DrawerConfigSectionProps {
  liveMode: boolean;
  busy: boolean;
  preview: ConfigPreview | null;
  verifyResult: ConfigVerifyResult | null;
  restoreMessage: string | null;
  verifyResultRef: RefObject<HTMLParagraphElement | null>;
  onPreview: () => void;
  onExport: () => void;
}

export function DrawerConfigSection({
  liveMode,
  busy,
  preview,
  verifyResult,
  restoreMessage,
  verifyResultRef,
  onPreview,
  onExport,
}: DrawerConfigSectionProps) {
  const t = useT();

  return (
    <div className="drawer-section">
      <div className="section-heading compact-heading">
        <h3>{t("drawer.config")}</h3>
        <div className="heading-actions">
          <button
            className="filter-button compact"
            type="button"
            disabled={busy || !liveMode}
            onClick={onPreview}
          >
            {t("drawer.previewToml")}
          </button>
          <button
            className="filter-button compact"
            type="button"
            disabled={busy || !liveMode}
            onClick={onExport}
          >
            {t("drawer.exportRedacted")}
          </button>
        </div>
      </div>
      {preview && (
        <pre className="config-preview" aria-label={t("drawer.previewAria")}>
          {preview.content}
        </pre>
      )}
      {verifyResult && (
        <p
          ref={verifyResultRef}
          className={verifyResult.valid ? "verify-ok" : "form-error"}
        >
          {verifyResult.valid
            ? verifyResult.backupCreated
              ? t("drawer.verifySaved", { version: verifyResult.runtimeVersion })
              : t("drawer.verifyUnchanged", {
                  version: verifyResult.runtimeVersion,
                })
            : verifyResult.message}
        </p>
      )}
      {restoreMessage && <p className="verify-ok">{restoreMessage}</p>}
    </div>
  );
}
