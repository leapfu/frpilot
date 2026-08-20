import { useT } from "../i18n";

interface RuntimeMissingCalloutProps {
  onOpenRuntimes: () => void;
}

export function RuntimeMissingCallout({ onOpenRuntimes }: RuntimeMissingCalloutProps) {
  const t = useT();
  return (
    <div className="runtime-missing-callout" role="status">
      <div>
        <strong>{t("overview.noRuntimeTitle")}</strong>
        <p>{t("overview.noRuntimeDesc")}</p>
      </div>
      <button className="primary-button compact" type="button" onClick={onOpenRuntimes}>
        {t("common.goInstallRuntime")}
      </button>
    </div>
  );
}
