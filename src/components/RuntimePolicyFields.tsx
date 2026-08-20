import { ReactNode } from "react";
import { useT } from "../i18n";
import type { RuntimePolicy, RuntimeSummary } from "../types/domain";

interface RuntimePolicyFieldsProps {
  runtimes: RuntimeSummary[];
  runtimePolicy: RuntimePolicy;
  runtimeId: string;
  onPolicyChange: (policy: RuntimePolicy) => void;
  onRuntimeIdChange: (id: string) => void;
  hint?: ReactNode;
}

export function RuntimePolicyFields({
  runtimes,
  runtimePolicy,
  runtimeId,
  onPolicyChange,
  onRuntimeIdChange,
  hint,
}: RuntimePolicyFieldsProps) {
  const t = useT();

  return (
    <>
      <label>
        <span>{t("common.runtimePolicy")}</span>
        <select
          value={runtimePolicy}
          onChange={(event) => onPolicyChange(event.target.value as RuntimePolicy)}
        >
          <option value="recommended">{t("common.runtimeRecommended")}</option>
          <option value="pinned">{t("common.runtimePinned")}</option>
        </select>
      </label>
      {runtimePolicy === "pinned" && (
        <label>
          <span>{t("common.runtimePinnedLabel")}</span>
          <select
            required
            value={runtimeId}
            onChange={(event) => onRuntimeIdChange(event.target.value)}
          >
            <option value="">{t("common.selectInstalledVersion")}</option>
            {runtimes.map((runtime) => (
              <option key={runtime.id} value={runtime.id}>
                frpc {runtime.version} · {runtime.source}
                {runtime.recommended ? t("common.recommendedSuffix") : ""}
              </option>
            ))}
          </select>
        </label>
      )}
      {hint}
    </>
  );
}
