import { useEffect, useState } from "react";
import { Download, LoaderCircle, RefreshCcw, X } from "lucide-react";
import { downloadOfficialRuntime, listOfficialReleases } from "../lib/tauri";
import { useEscapeKey } from "../lib/useEscapeKey";
import type { OfficialCatalog, OfficialRelease } from "../types/domain";
import { useT } from "../i18n";

interface OfficialReleasesModalProps {
  onClose: () => void;
  onInstalled: () => Promise<void> | void;
}

function formatSize(size?: number | null) {
  if (!size) return "—";
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(0)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export function OfficialReleasesModal({
  onClose,
  onInstalled,
}: OfficialReleasesModalProps) {
  const t = useT();
  const [catalog, setCatalog] = useState<OfficialCatalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [busyVersion, setBusyVersion] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEscapeKey(busyVersion === null, onClose);

  async function loadCatalog() {
    setLoading(true);
    setElapsedSec(0);
    setError(null);
    try {
      const next = await listOfficialReleases();
      setCatalog(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadCatalog();
  }, []);

  useEffect(() => {
    if (!loading) {
      return;
    }
    const started = Date.now();
    const timer = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - started) / 1000));
    }, 250);
    return () => window.clearInterval(timer);
  }, [loading]);

  async function handleDownload(release: OfficialRelease) {
    setBusyVersion(release.version);
    setError(null);
    setProgress(t("modal.officialReleases.downloading", { version: release.version }));
    try {
      await downloadOfficialRuntime(release.version);
      setProgress(t("modal.officialReleases.installedOk", { version: release.version }));
      await onInstalled();
      await loadCatalog();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyVersion(null);
      setProgress(null);
    }
  }

  const compatibleReleases = (catalog?.releases ?? []).filter(
    (release) => release.compatible,
  );

  return (
    <div className="drawer-layer modal-layer" role="presentation">
      <button
        type="button"
        className="drawer-backdrop"
        aria-label={t("modal.officialReleases.closeAria")}
        onClick={onClose}
      />
      <div
        className="modal-card modal-card-wide"
        role="dialog"
        aria-modal="true"
        aria-busy={loading || busyVersion !== null}
        aria-labelledby="official-releases-title"
        onMouseDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="drawer-header">
          <div>
            <span className="eyebrow">OFFICIAL RELEASES</span>
            <h2 id="official-releases-title">{t("modal.officialReleases.title")}</h2>
            <p>
              {t("modal.officialReleases.subtitle")}
              {catalog
                ? ` ${t("modal.officialReleases.host", {
                    platform: catalog.host.platform,
                    arch: catalog.host.architecture,
                  })}`
                : loading
                  ? ` ${t("modal.officialReleases.connecting")}`
                  : ""}
            </p>
          </div>
          <div className="heading-actions">
            <button
              type="button"
              className="secondary-button"
              onClick={() => void loadCatalog()}
              disabled={loading || busyVersion !== null}
            >
              <RefreshCcw
                size={15}
                className={loading ? "icon-spin" : undefined}
              />
              {loading ? t("modal.officialReleases.fetching") : t("modal.officialReleases.refresh")}
            </button>
            <button
              type="button"
              className="icon-button"
              onClick={onClose}
              aria-label={t("common.close")}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {error && <p className="form-error">{error}</p>}
        {progress && (
          <p className="form-hint" role="status">
            {progress}
          </p>
        )}

        {loading && (
          <div
            className="release-loading"
            role="status"
            aria-live="polite"
          >
            <LoaderCircle size={22} className="icon-spin" aria-hidden="true" />
            <div>
              <strong>
                {catalog ? t("modal.officialReleases.refreshingList") : t("modal.officialReleases.fetchingList")}
              </strong>
              <p>
                {t("modal.officialReleases.slowHint")}
                {elapsedSec > 0
                  ? ` ${t("modal.officialReleases.waited", { n: elapsedSec })}`
                  : ""}
                {elapsedSec >= 15 ? t("modal.officialReleases.timeoutHint") : ""}
              </p>
            </div>
          </div>
        )}

        {!loading && !error && compatibleReleases.length === 0 && (
          <div className="empty-state">
            <strong>{t("modal.officialReleases.emptyTitle")}</strong>
            <p>{t("modal.officialReleases.emptyHint")}</p>
          </div>
        )}

        {compatibleReleases.length > 0 && (
          <div
            className={`release-table ${loading ? "release-table-busy" : ""}`}
            role="table"
            aria-label={t("modal.officialReleases.tableAria")}
          >
            <div className="release-row release-header" role="row">
              <span>{t("runtimes.colVersion")}</span>
              <span>{t("runtimes.colStatus")}</span>
              <span>{t("modal.officialReleases.size")}</span>
              <span aria-label={t("runtimes.colActions")} />
            </div>
            {compatibleReleases.map((release) => (
              <div className="release-row" role="row" key={release.version}>
                <span className="runtime-version-cell">
                  <strong>v{release.version}</strong>
                  {release.recommended && <small>{t("runtimes.recommended")}</small>}
                </span>
                <span>
                  {release.installed ? (
                    <span className="source-chip source-official">{t("modal.officialReleases.installed")}</span>
                  ) : (
                    <span className="source-chip source-custom">{t("modal.officialReleases.downloadable")}</span>
                  )}
                </span>
                <span className="mono-cell">{formatSize(release.size)}</span>
                <span>
                  <button
                    type="button"
                    className="primary-button compact"
                    disabled={
                      release.installed || busyVersion !== null || loading
                    }
                    onClick={() => void handleDownload(release)}
                  >
                    {busyVersion === release.version ? (
                      <LoaderCircle size={15} className="icon-spin" />
                    ) : (
                      <Download size={15} />
                    )}
                    {busyVersion === release.version
                      ? t("modal.officialReleases.downloadingBtn")
                      : release.installed
                        ? t("modal.officialReleases.installed")
                        : t("modal.officialReleases.downloadInstall")}
                  </button>
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
