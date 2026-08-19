import {
  CAPABILITY_FEATURES,
  capabilityCellLabel,
  capabilityDescription,
  runtimeFeatureSupport,
} from "../lib/runtimeCapabilities";
import { useLocale, useT } from "../i18n";
import type { RuntimeSummary } from "../types/domain";

export function CapabilityMatrix({
  runtimes,
  footnote,
}: {
  runtimes: RuntimeSummary[];
  footnote?: string;
}) {
  const t = useT();
  const locale = useLocale();
  if (runtimes.length === 0) {
    return (
      <p className="form-hint">{t("diagnostics.matrixEmpty")}</p>
    );
  }

  return (
    <div className="capability-matrix-wrap">
      <table className="capability-matrix" aria-label={t("diagnostics.matrixAria")}>
        <thead>
          <tr>
            <th scope="col">{t("diagnostics.capabilityCol")}</th>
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
                <span>{capabilityDescription(feature.id, locale)}</span>
              </th>
              {runtimes.map((runtime) => {
                const cell = runtimeFeatureSupport(runtime, feature.id);
                return (
                  <td key={`${runtime.id}-${feature.id}`}>
                    <span className={`capability-cell capability-${cell}`}>
                      {capabilityCellLabel(cell, locale)}
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="form-hint capability-footnote">
        {footnote ?? t("capability.footnote")}
      </p>
    </div>
  );
}
