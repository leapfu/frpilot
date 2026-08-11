import { useEffect, useState } from "react";
import { Download, RefreshCcw, X } from "lucide-react";
import { downloadOfficialRuntime, listOfficialReleases } from "../lib/tauri";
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
  const [busyVersion, setBusyVersion] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadCatalog() {
    setLoading(true);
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
    loadCatalog().catch(() => undefined);
  }, []);

  async function handleDownload(release: OfficialRelease) {
    setBusyVersion(release.version);
    setError(null);
    setProgress(`正在下载 v${release.version}…`);
    try {
      setProgress(`正在校验并安装 v${release.version}…`);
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
        onMouseDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="drawer-header">
          <div>
            <span className="eyebrow">OFFICIAL RELEASES</span>
            <h2>获取官方 frpc</h2>
            <p>
              自动识别本机平台并匹配 GitHub 仓库资源。
              {catalog
                ? ` 当前：${catalog.host.platform}/${catalog.host.architecture}`
                : ""}
            </p>
          </div>
          <div className="heading-actions">
            <button
              type="button"
              className="secondary-button"
              onClick={() => loadCatalog().catch(() => undefined)}
              disabled={loading || busyVersion !== null}
            >
              <RefreshCcw size={15} />
              刷新列表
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

        {loading && !catalog ? (
          <div className="empty-state">
            <strong>正在读取官方仓库…</strong>
            <p>从 GitHub Releases 拉取可用版本并匹配本机架构。</p>
          </div>
        ) : (
          <div className="release-table" role="table" aria-label="官方 frpc 版本">
            <div className="release-row release-header" role="row">
              <span>版本</span>
              <span>状态</span>
              <span>大小</span>
              <span aria-label="操作" />
            </div>
            {(catalog?.releases ?? [])
              .filter((release) => release.compatible)
              .map((release) => (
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
                      disabled={release.installed || busyVersion !== null}
                      onClick={() => handleDownload(release)}
                    >
                      <Download size={15} />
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
