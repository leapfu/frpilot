import { CirclePlus } from "lucide-react";
import { useT } from "../i18n";
import type { ServerProfileSummary } from "../types/domain";
import { EmptyState } from "./EmptyState";
import { ServerCard } from "./ServerCard";

interface ServerSectionProps {
  profiles: ServerProfileSummary[];
  busyProfileId: string | null;
  onSelect: (profile: ServerProfileSummary) => void;
  onToggleConnection: (profile: ServerProfileSummary) => void;
  onRetry: (profile: ServerProfileSummary) => void;
  onAdd: () => void;
  onImport?: () => void;
}

export function ServerSection({
  profiles,
  busyProfileId,
  onSelect,
  onToggleConnection,
  onRetry,
  onAdd,
  onImport,
}: ServerSectionProps) {
  const t = useT();
  return (
    <section className="server-section">
      <div className="section-heading">
        <div>
          <span className="eyebrow">SERVER PROFILES</span>
          <h2>{t("servers.heading")}</h2>
          <p>{t("servers.subtitle")}</p>
        </div>
        <div className="heading-actions">
          {onImport && (
            <button className="secondary-button" type="button" onClick={onImport}>
              {t("servers.importToml")}
            </button>
          )}
          <button className="filter-button" type="button" onClick={onAdd}>
            <CirclePlus size={15} />
            {t("common.addServer")}
          </button>
        </div>
      </div>

      {profiles.length === 0 ? (
        <EmptyState
          title={t("servers.emptyTitle")}
          description={t("servers.emptyDesc")}
          actionLabel={t("common.addServer")}
          onAction={onAdd}
        />
      ) : (
        <div className="server-grid">
          {profiles.map((profile) => (
            <ServerCard
              key={profile.id}
              profile={profile}
              busy={busyProfileId === profile.id}
              onSelect={onSelect}
              onToggleConnection={onToggleConnection}
              onRetry={onRetry}
            />
          ))}
        </div>
      )}
    </section>
  );
}
