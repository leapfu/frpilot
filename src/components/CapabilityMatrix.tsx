import {
  CAPABILITY_FEATURES,
  capabilityCellLabel,
  runtimeFeatureSupport,
} from "../lib/runtimeCapabilities";
import type { RuntimeSummary } from "../types/domain";

export function CapabilityMatrix({ runtimes }: { runtimes: RuntimeSummary[] }) {
  if (runtimes.length === 0) {
    return (
      <p className="form-hint">暂无已安装运行时。导入或下载 frpc 后可查看能力矩阵。</p>
    );
  }

  return (
    <div className="capability-matrix-wrap">
      <table className="capability-matrix" aria-label="运行时能力矩阵">
        <thead>
          <tr>
            <th scope="col">能力</th>
            {runtimes.map((runtime) => (
              <th scope="col" key={runtime.id}>
                <span className="capability-runtime-version">{runtime.version}</span>
                <small>{runtime.source}</small>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {CAPABILITY_FEATURES.map((feature) => (
            <tr key={feature.id}>
              <th scope="row">
                <strong>{feature.label}</strong>
                <span>{feature.description}</span>
              </th>
              {runtimes.map((runtime) => {
                const cell = runtimeFeatureSupport(runtime, feature.id);
                return (
                  <td key={`${runtime.id}-${feature.id}`}>
                    <span className={`capability-cell capability-${cell}`}>
                      {capabilityCellLabel(cell)}
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="form-hint capability-footnote">
        矩阵基于 frpc 版本号推断；STCP / XTCP 为 v1.0 规划能力，当前客户端尚未生成对应配置。
      </p>
    </div>
  );
}
