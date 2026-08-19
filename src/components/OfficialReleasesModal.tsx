import { useEffect, useState } from "react";
import { Download, LoaderCircle, RefreshCcw, X } from "lucide-react";
import { downloadOfficialRuntime, listOfficialReleases } from "../lib/tauri";
import { useEscapeKey } from "../lib/useEscapeKey";
import type { OfficialCatalog, OfficialRelease } from "../types/domain";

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
    setProgress(`正在下载并安装 v${release.version}…`);
    try {
      await downloadOfficialRuntime(release.version);
      setProgress(`v${release.version} 已安装`);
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
        aria-label="关闭官方版本列表"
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
            <h2 id="official-releases-title">获取官方 frpc</h2>
            <p>
              自动识别本机平台并匹配 GitHub 仓库资源。
              {catalog
                ? ` 当前：${catalog.host.platform}/${catalog.host.architecture}`
                : loading
                  ? " 正在连接 GitHub…"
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
              {loading ? "拉取中…" : "刷新列表"}
            </button>
            <button
              type="button"
              className="icon-button"
              onClick={onClose}
              aria-label="关闭"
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
                {catalog ? "正在刷新官方版本列表…" : "正在获取官方版本列表…"}
              </strong>
              <p>
                需访问 GitHub Releases，网络较慢时可能需要数十秒。
                {elapsedSec > 0 ? ` 已等待 ${elapsedSec} 秒` : ""}
                {elapsedSec >= 15
                  ? " — 若长时间无响应，可关闭后检查网络或稍后重试。"
                  : ""}
              </p>
            </div>
          </div>
        )}

        {!loading && !error && compatibleReleases.length === 0 && (
          <div className="empty-state">
            <strong>未找到兼容本机的官方包</strong>
            <p>可点击「刷新列表」重试，或改用「导入自定义版本」。</p>
          </div>
        )}

        {compatibleReleases.length > 0 && (
          <div
            className={`release-table ${loading ? "release-table-busy" : ""}`}
            role="table"
            aria-label="官方 frpc 版本"
          >
            <div className="release-row release-header" role="row">
              <span>版本</span>
              <span>状态</span>
              <span>大小</span>
              <span aria-label="操作" />
            </div>
            {compatibleReleases.map((release) => (
              <div className="release-row" role="row" key={release.version}>
                <span className="runtime-version-cell">
                  <strong>v{release.version}</strong>
                  {release.recommended && <small>推荐版本</small>}
                </span>
                <span>
                  {release.installed ? (
                    <span className="source-chip source-official">已安装</span>
                  ) : (
                    <span className="source-chip source-custom">可下载</span>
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
                      ? "下载中…"
                      : release.installed
                        ? "已安装"
                        : "下载安装"}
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
