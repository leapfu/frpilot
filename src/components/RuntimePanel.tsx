import { Check, Download, HardDrive, Plus, ShieldCheck, Trash2 } from "lucide-react";
import type { RuntimeSummary } from "../types/domain";

const sourceLabels: Record<RuntimeSummary["source"], string> = {
  bundled: "内置",
  official: "官方",
  custom: "自定义",
};

export function RuntimePanel({
  runtimes,
  onImport,
  onBrowseOfficial,
}: {
  runtimes: RuntimeSummary[];
  onImport?: () => void;
  onBrowseOfficial?: () => void;
}) {
  return (
    <section className="runtime-panel">
      <div className="section-heading runtime-heading">
        <div>
          <span className="eyebrow">RUNTIME LIBRARY</span>
          <h2>frpc 运行时</h2>
          <p>自动识别本机平台，可从官方仓库下载或导入自定义版本。</p>
        </div>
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

      {runtimes.length === 0 ? (
        <div className="empty-state">
          <strong>还没有运行时</strong>
          <p>先下载官方 frpc，或导入本机已有可执行文件。</p>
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
          {runtimes.map((runtime) => (
            <div className="runtime-row" role="row" key={runtime.id}>
              <span className="runtime-version-cell">
                <strong>v{runtime.version}</strong>
                {runtime.recommended && <small>推荐版本</small>}
              </span>
              <span>
                <span className={`source-chip source-${runtime.source}`}>
                  {sourceLabels[runtime.source]}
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
                  disabled={runtime.profileCount > 0 || runtime.source === "bundled"}
                  title={runtime.profileCount > 0 ? "仍有服务器正在使用" : "删除版本"}
                  aria-label={`删除 v${runtime.version}`}
                >
                  <Trash2 size={15} />
                </button>
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
