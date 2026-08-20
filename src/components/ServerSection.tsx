import type { ReactNode } from "react";
import { CirclePlus } from "lucide-react";
import { useT } from "../i18n";
import type { ServerProfileSummary } from "../types/domain";
import { ConnectionCard } from "./ConnectionCard";
import { EmptyState } from "./EmptyState";

interface ServerSectionProps {
  profiles: ServerProfileSummary[];
  busyProfileId: string | null;
  onSelect: (profile: ServerProfileSummary) => void;
  onToggleConnection: (profile: ServerProfileSummary) => void;
  onRetry: (profile: ServerProfileSummary) => void;
  onAdd: () => void;
  onImport?: () => void;
  extraActions?: ReactNode;
}

export function ServerSection({
  profiles,
  busyProfileId,
  onSelect,
  onToggleConnection,
  onRetry,
  onAdd,
  onImport,
  extraActions,
}: ServerSectionProps) {
  const t = useT();
  return (
    <section className="server-section">
      <div className="surface-panel server-workspace">
        <div className="page-toolbar">
          <p className="page-toolbar-hint">{t("servers.subtitle")}</p>
          <div className="heading-actions">
            {extraActions}
            {onImport && (
              <button
                className="secondary-button compact"
                type="button"
                onClick={onImport}
              >
                {t("servers.importToml")}
              </button>
            )}
            <button className="primary-button compact" type="button" onClick={onAdd}>
              <CirclePlus size={14} />
              {t("common.addServer")}
            </button>
          </div>
        </div>

        {profiles.length === 0 ? (
          <div className="surface-well">
            <EmptyState
              title={t("servers.emptyTitle")}
              description={t("servers.emptyDesc")}
              actionLabel={t("common.addServer")}
              onAction={onAdd}
            />
          </div>
        ) : (
          <div className="server-card-group">
            {profiles.map((profile) => (
              <ConnectionCard
                key={profile.id}
                profile={profile}
                variant="server"
                busy={busyProfileId === profile.id}
                onSelect={onSelect}
                onToggleConnection={onToggleConnection}
                onRetry={onRetry}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
