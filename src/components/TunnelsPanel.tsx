import { Plus } from "lucide-react";
import { useT } from "../i18n";
import type { ServerProfileSummary, TunnelSummary } from "../types/domain";
import { EmptyState } from "./EmptyState";

export type TunnelRow = TunnelSummary & {
  profileId: string;
  profileName: string;
};

interface TunnelsPanelProps {
  tunnels: TunnelRow[];
  profiles: ServerProfileSummary[];
  onAdd: () => void;
  onAddServer: () => void;
  onEditTunnel: (tunnel: TunnelRow) => void;
}

export function TunnelsPanel({
  tunnels,
  profiles,
  onAdd,
  onAddServer,
  onEditTunnel,
}: TunnelsPanelProps) {
  const t = useT();

  return (
    <section className="page-panel">
      <div className="surface-panel tunnels-workspace">
        <div className="page-toolbar">
          <p className="page-toolbar-hint">{t("tunnels.subtitle")}</p>
          <button
            className="primary-button compact"
            type="button"
            onClick={() => {
              if (profiles.length === 0) {
                onAddServer();
                return;
              }
              onAdd();
            }}
          >
            <Plus size={15} />
            {t("tunnels.add")}
          </button>
        </div>

        {tunnels.length === 0 ? (
          <div className="surface-well">
            <EmptyState
              title={t("tunnels.emptyTitle")}
              description={t("tunnels.emptyDesc")}
              actionLabel={
                profiles.length === 0 ? t("common.addServer") : t("tunnels.add")
              }
              onAction={() => {
                if (profiles.length === 0) {
                  onAddServer();
                  return;
                }
                onAdd();
              }}
            />
          </div>
        ) : (
          <div
            className="data-table surface-flush"
            role="table"
            aria-label={t("tunnels.tableAria")}
          >
            <div className="data-row data-header" role="row">
              <span>{t("tunnels.colName")}</span>
              <span>{t("tunnels.colServer")}</span>
              <span>{t("tunnels.colType")}</span>
              <span>{t("tunnels.colLocal")}</span>
              <span>{t("tunnels.colPublic")}</span>
              <span>{t("tunnels.colStatus")}</span>
            </div>
            {tunnels.map((tunnel) => (
              <button
                className="data-row data-row-button"
                type="button"
                role="row"
                key={tunnel.id}
                onClick={() => onEditTunnel(tunnel)}
              >
                <strong>{tunnel.name}</strong>
                <span>{tunnel.profileName}</span>
                <span className={`protocol-chip protocol-${tunnel.type.toLowerCase()}`}>
                  {tunnel.type}
                </span>
                <span className="mono-cell">{tunnel.localAddress}</span>
                <span className="mono-cell">{tunnel.publicAddress}</span>
                <span className={`state-chip state-${tunnel.state}`}>
                  <span className={`tunnel-state tunnel-${tunnel.state}`} />
                  {tunnel.state === "online"
                    ? t("status.online")
                    : tunnel.state === "error"
                      ? t("status.error")
                      : t("status.offline")}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
