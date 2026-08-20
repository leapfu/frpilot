import {
  Check,
  Download,
  HardDrive,
  LoaderCircle,
  Plus,
  RefreshCcw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { runtimeSourceLabel } from "../lib/format";
import { useLocale, useT } from "../i18n";
import type { DiscoveredSystemRuntime, RuntimeSummary } from "../types/domain";

export function RuntimePanel({
  runtimes,
  discovered = [],
  discovering = false,
  scanMessage = null,
  importingPath = null,
  busy = false,
  error = null,
  notice = null,
  onImport,
  onBrowseOfficial,
  officialBusy = false,
  onRefreshDiscovered,
  onBrowseFolder,
  onImportDiscovered,
  onDelete,
}: {
  runtimes: RuntimeSummary[];
  discovered?: DiscoveredSystemRuntime[];
  discovering?: boolean;
  scanMessage?: string | null;
  importingPath?: string | null;
  busy?: boolean;
  error?: string | null;
  notice?: string | null;
  onImport?: () => void;
  onBrowseOfficial?: () => void;
  officialBusy?: boolean;
  onRefreshDiscovered?: () => void;
  onBrowseFolder?: () => void;
  onImportDiscovered?: (path: string) => void;
  onDelete?: (runtime: RuntimeSummary) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const sourceHintLabel = (hint: string) => {
    switch (hint) {
      case "manual":
        return t("runtimes.source.manual");
      case "deep-scan":
        return t("runtimes.source.deepScan");
      case "folder-scan":
        return t("runtimes.source.folderScan");
      case "system":
        return t("runtimes.source.system");
      default:
        return hint;
    }
  };
  const pendingDiscovered = discovered.filter((item) => !item.alreadyImported);

  return (
    <section className="runtime-panel">
      <div className="surface-panel runtime-managed">
        <div className="page-toolbar">
          <p className="page-toolbar-hint">{t("runtimes.subtitle")}</p>
          <div className="heading-actions">
            <button className="secondary-button compact" type="button" onClick={onImport}>
              <Plus size={15} />
              {t("runtimes.importCustom")}
            </button>
            <button
              className="primary-button compact"
              type="button"
              onClick={onBrowseOfficial}
              disabled={officialBusy}
              aria-busy={officialBusy}
            >
              {officialBusy ? (
                <LoaderCircle size={15} className="icon-spin" />
              ) : (
                <Download size={15} />
              )}
              {officialBusy ? t("runtimes.openingOfficial") : t("runtimes.getOfficial")}
            </button>
          </div>
        </div>

        {error && <p className="form-error runtime-inline-error">{error}</p>}
        {notice && (
          <p className="verify-ok runtime-inline-notice" role="status">
            {notice}
          </p>
        )}

        {runtimes.length === 0 ? (
          <p className="runtime-empty-inline" role="status">
            {t("runtimes.emptyManagedHint")}
          </p>
        ) : (
          <>
            <div className="runtime-section-label">
              <strong>{t("runtimes.managedHeading")}</strong>
              <span>{t("runtimes.managedHint")}</span>
            </div>
            <div
              className="runtime-table"
              role="table"
              aria-label={t("runtimes.tableAria")}
            >
              <div className="runtime-row runtime-header" role="row">
                <span>{t("runtimes.colVersion")}</span>
                <span>{t("runtimes.colSource")}</span>
                <span>{t("runtimes.colEnv")}</span>
                <span>{t("runtimes.colUsage")}</span>
                <span>{t("runtimes.colStatus")}</span>
                <span aria-label={t("runtimes.colActions")} />
              </div>
              {runtimes.map((runtime) => {
                const deleteBlocked =
                  runtime.profileCount > 0 || runtime.source === "bundled";
                const deleteTitle =
                  runtime.source === "bundled"
                    ? t("runtimes.bundledUndeletable")
                    : runtime.profileCount > 0
                      ? t("runtimes.inUseBy", { n: runtime.profileCount })
                      : t("runtimes.deleteVersion");
                return (
                  <div className="runtime-row" role="row" key={runtime.id}>
                    <span className="runtime-version-cell">
                      <strong>v{runtime.version}</strong>
                      {runtime.recommended && (
                        <small className="version-badge version-badge-recommended">
                          {t("runtimes.recommended")}
                        </small>
                      )}
                    </span>
                    <span>
                      <span className={`source-chip source-${runtime.source}`}>
                        {runtimeSourceLabel(runtime.source, locale)}
                      </span>
                    </span>
                    <span className="runtime-environment">
                      <HardDrive size={14} />
                      {runtime.platform} · {runtime.architecture}
                      <small>{runtime.size}</small>
                    </span>
                    <span>{t("runtimes.profileCount", { n: runtime.profileCount })}</span>
                    <span className="verified-state">
                      {runtime.verified ? <ShieldCheck size={16} /> : <Check size={16} />}
                      {runtime.verified
                        ? t("runtimes.verified")
                        : t("runtimes.unverified")}
                    </span>
                    <span className="runtime-row-actions">
                      <button
                        type="button"
                        className="icon-button"
                        disabled={busy || deleteBlocked || !onDelete}
                        title={deleteTitle}
                        aria-label={t("runtimes.deleteAria", {
                          version: runtime.version,
                        })}
                        onClick={() => onDelete?.(runtime)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </span>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      <div className="runtime-discover">
        <div className="runtime-discover-bar">
          <div>
            <strong>{t("runtimes.localInstalled")}</strong>
            <span>{t("runtimes.scanHint")}</span>
          </div>
          <div className="heading-actions">
            <button
              className="ghost-button compact"
              type="button"
              onClick={onBrowseFolder}
              disabled={discovering}
            >
              {t("runtimes.pickFolder")}
            </button>
            <button
              className="ghost-button compact"
              type="button"
              onClick={onRefreshDiscovered}
              disabled={discovering}
            >
              <RefreshCcw size={14} className={discovering ? "icon-spin" : undefined} />
              {discovering ? t("runtimes.scanning") : t("runtimes.rescan")}
            </button>
          </div>
        </div>

        <div className="runtime-discover-body">
          {discovering && (
            <div className="discovered-runtime-scanning" role="status" aria-live="polite">
              <RefreshCcw size={16} className="icon-spin" aria-hidden="true" />
              <span>{scanMessage ?? t("runtimes.scanningDefault")}</span>
            </div>
          )}

          {!discovering && discovered.length === 0 ? (
            <p className="discovered-runtime-empty">{t("runtimes.noneFound")}</p>
          ) : discovered.length > 0 ? (
            <div
              className={`discovered-runtime-list ${discovering ? "discovered-runtime-list-busy" : ""}`}
              role="list"
            >
              {discovered.map((item) => (
                <div className="discovered-runtime-item" role="listitem" key={item.path}>
                  <div className="discovered-runtime-meta">
                    <div className="discovered-runtime-title">
                      <strong>v{item.version}</strong>
                      <span className="source-chip source-system">
                        {sourceHintLabel(item.sourceHint)}
                      </span>
                      <small>
                        {item.platform} · {item.architecture}
                      </small>
                    </div>
                    <code title={item.path}>{item.path}</code>
                  </div>
                  {item.alreadyImported ? (
                    <span className="discovered-imported">
                      {t("runtimes.alreadyImported")}
                    </span>
                  ) : (
                    <button
                      className="primary-button compact"
                      type="button"
                      disabled={importingPath === item.path}
                      onClick={() => onImportDiscovered?.(item.path)}
                    >
                      {importingPath === item.path
                        ? t("common.importing")
                        : t("runtimes.oneClickImport")}
                    </button>
                  )}
                </div>
              ))}
            </div>
          ) : null}

          {pendingDiscovered.length > 0 && (
            <p className="discovered-runtime-hint">{t("runtimes.copyHint")}</p>
          )}
        </div>
      </div>
    </section>
  );
}
