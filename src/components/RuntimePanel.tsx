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
import { runtimeSourceLabels } from "../lib/format";
import type { DiscoveredSystemRuntime, RuntimeSummary } from "../types/domain";

const sourceHintLabels: Record<string, string> = {
  path: "PATH",
  homebrew: "Homebrew",
  scoop: "Scoop",
  chocolatey: "Chocolatey",
  "program-files": "Program Files",
  manual: "手动安装",
  "deep-scan": "用户目录",
  "folder-scan": "指定文件夹",
  system: "本机",
};

export function RuntimePanel({
  runtimes,
  discovered = [],
  discovering = false,
  scanMessage = null,
  importingPath = null,
  busy = false,
  error = null,
  onImport,
  onBrowseOfficial,
  officialBusy = false,
  onRefreshDiscovered,
  onBrowseFolder,
  onImportDiscovered,
  onDelete,
  onCleanupUnused,
}: {
  runtimes: RuntimeSummary[];
  discovered?: DiscoveredSystemRuntime[];
  discovering?: boolean;
  scanMessage?: string | null;
  importingPath?: string | null;
  busy?: boolean;
  error?: string | null;
  onImport?: () => void;
  onBrowseOfficial?: () => void;
  /** 官方列表面板已打开（拉取可能较慢） */
  officialBusy?: boolean;
  onRefreshDiscovered?: () => void;
  onBrowseFolder?: () => void;
  onImportDiscovered?: (path: string) => void;
  onDelete?: (runtime: RuntimeSummary) => void;
  onCleanupUnused?: () => void;
}) {
  const pendingDiscovered = discovered.filter((item) => !item.alreadyImported);
  const unusedCount = runtimes.filter(
    (runtime) => runtime.source !== "bundled" && runtime.profileCount === 0,
  ).length;

  return (
    <section className="runtime-panel">
      <div className="section-heading runtime-heading">
        <div>
          <span className="eyebrow">RUNTIME LIBRARY</span>
          <h2>frpc 运行时</h2>
          <p>自动识别本机平台与已安装版本，也可下载官方包或导入自定义路径。</p>
        </div>
        <div className="heading-actions">
          {onCleanupUnused && (
            <button
              className="secondary-button"
              type="button"
              disabled={busy || unusedCount === 0}
              onClick={onCleanupUnused}
              title={
                unusedCount === 0
                  ? "没有未使用的运行时"
                  : `清理 ${unusedCount} 个未使用版本`
              }
            >
              清理未使用
            </button>
          )}
          <button className="secondary-button" type="button" onClick={onImport}>
            <Plus size={16} />
            导入自定义版本
          </button>
          <button
            className="primary-button"
            type="button"
            onClick={onBrowseOfficial}
            disabled={officialBusy}
            aria-busy={officialBusy}
          >
            {officialBusy ? (
              <LoaderCircle size={16} className="icon-spin" />
            ) : (
              <Download size={16} />
            )}
            {officialBusy ? "正在打开官方列表…" : "获取官方版本"}
          </button>
        </div>
      </div>

      {error && <p className="form-error runtime-inline-error">{error}</p>}

      <div className="discovered-runtime-block">
        <div className="discovered-runtime-header">
          <div>
            <strong>本机已安装</strong>
            <p>
              快速扫描 PATH 与常见目录，并深度扫描用户主目录（跳过 Library、node_modules
              等）。也可手动选择文件夹。
            </p>
          </div>
          <div className="heading-actions discovered-runtime-actions">
            <button
              className="secondary-button"
              type="button"
              onClick={onBrowseFolder}
              disabled={discovering}
            >
              选择文件夹
            </button>
            <button
              className="secondary-button"
              type="button"
              onClick={onRefreshDiscovered}
              disabled={discovering}
            >
              <RefreshCcw size={15} className={discovering ? "icon-spin" : undefined} />
              {discovering ? "扫描中…" : "重新扫描"}
            </button>
          </div>
        </div>

        {discovering && (
          <div className="discovered-runtime-scanning" role="status" aria-live="polite">
            <RefreshCcw size={16} className="icon-spin" aria-hidden="true" />
            <span>{scanMessage ?? "正在扫描本机 frpc…"}</span>
          </div>
        )}

        {!discovering && discovered.length === 0 ? (
          <p className="discovered-runtime-empty">
            未发现本机 frpc。点击「重新扫描」进行深度搜索，或使用「选择文件夹」定位解压目录。
          </p>
        ) : discovered.length > 0 ? (
          <div
            className={`discovered-runtime-list ${discovering ? "discovered-runtime-list-busy" : ""}`}
            role="list"
          >
            {discovered.map((item) => (
              <div className="discovered-runtime-item" role="listitem" key={item.path}>
                <div className="discovered-runtime-meta">
                  <strong>v{item.version}</strong>
                  <span className="source-chip source-system">
                    {sourceHintLabels[item.sourceHint] ?? item.sourceHint}
                  </span>
                  <small>
                    {item.platform} · {item.architecture}
                  </small>
                  <code title={item.path}>{item.path}</code>
                </div>
                {item.alreadyImported ? (
                  <span className="discovered-imported">已导入</span>
                ) : (
                  <button
                    className="primary-button"
                    type="button"
                    disabled={importingPath === item.path}
                    onClick={() => onImportDiscovered?.(item.path)}
                  >
                    {importingPath === item.path ? "导入中…" : "一键导入"}
                  </button>
                )}
              </div>
            ))}
          </div>
        ) : null}

        {pendingDiscovered.length > 0 && (
          <p className="discovered-runtime-hint">
            导入后会复制到应用受管目录，不直接依赖系统路径。
          </p>
        )}
      </div>

      {runtimes.length === 0 ? (
        <div className="empty-state">
          <strong>还没有受管运行时</strong>
          <p>可一键导入上方检测到的本机版本，或下载官方包 / 手动指定路径。</p>
          <div className="heading-actions">
            <button className="secondary-button" type="button" onClick={onImport}>
              <Plus size={16} />
              导入自定义版本
            </button>
            <button className="primary-button" type="button" onClick={onBrowseOfficial}>
              <Download size={16} />
              获取官方版本
            </button>
          </div>
        </div>
      ) : (
        <div className="runtime-table" role="table" aria-label="已安装 frpc 版本">
          <div className="runtime-row runtime-header" role="row">
            <span>版本</span>
            <span>来源</span>
            <span>环境</span>
            <span>使用情况</span>
            <span>状态</span>
            <span aria-label="操作" />
          </div>
          {runtimes.map((runtime) => {
            const deleteBlocked =
              runtime.profileCount > 0 || runtime.source === "bundled";
            const deleteTitle =
              runtime.source === "bundled"
                ? "内置运行时不可删除"
                : runtime.profileCount > 0
                  ? `仍有 ${runtime.profileCount} 台服务器在使用`
                  : "删除版本";
            return (
              <div className="runtime-row" role="row" key={runtime.id}>
                <span className="runtime-version-cell">
                  <strong>v{runtime.version}</strong>
                  {runtime.recommended && <small>推荐版本</small>}
                </span>
                <span>
                  <span className={`source-chip source-${runtime.source}`}>
                    {runtimeSourceLabels[runtime.source]}
                  </span>
                </span>
                <span className="runtime-environment">
                  <HardDrive size={14} />
                  {runtime.platform} · {runtime.architecture}
                  <small>{runtime.size}</small>
                </span>
                <span>{runtime.profileCount} 台服务器</span>
                <span className="verified-state">
                  {runtime.verified ? <ShieldCheck size={16} /> : <Check size={16} />}
                  {runtime.verified ? "已验证" : "待验证"}
                </span>
                <span className="runtime-actions">
                  <button
                    type="button"
                    className="icon-button"
                    disabled={busy || deleteBlocked || !onDelete}
                    title={deleteTitle}
                    aria-label={`删除 v${runtime.version}`}
                    onClick={() => onDelete?.(runtime)}
                  >
                    <Trash2 size={15} />
                  </button>
                </span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
