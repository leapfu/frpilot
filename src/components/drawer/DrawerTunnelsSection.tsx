import { Plus } from "lucide-react";
import { useT } from "../../i18n";
import { publicTargetOf } from "../../lib/proxyDisplay";
import type { ProxyRecord, ServerProfileSummary } from "../../types/domain";

interface DrawerTunnelsSectionProps {
  profile: ServerProfileSummary;
  proxies: ProxyRecord[];
  onAddTunnel: () => void;
  onEditTunnel: (proxy: ProxyRecord) => void;
}

export function DrawerTunnelsSection({
  profile,
  proxies,
  onAddTunnel,
  onEditTunnel,
}: DrawerTunnelsSectionProps) {
  const t = useT();

  return (
    <div className="drawer-section drawer-section-first">
      <div className="section-heading compact-heading">
        <h3>{t("drawer.tunnels")}</h3>
        <button className="filter-button compact" type="button" onClick={onAddTunnel}>
          <Plus size={14} />
          {t("drawer.add")}
        </button>
      </div>
      {proxies.length === 0 && profile.tunnels.length === 0 && (
        <p>{t("common.noTunnels")}</p>
      )}
      {proxies.map((proxy) => (
        <button
          type="button"
          className="drawer-tunnel drawer-tunnel-button"
          key={proxy.id}
          onClick={() => onEditTunnel(proxy)}
        >
          <span
            className={`tunnel-state tunnel-${
              profile.tunnels.find((item) => item.id === proxy.id)?.state ??
              (profile.state === "running" && proxy.enabled
                ? "online"
                : profile.state === "failed"
                  ? "error"
                  : "offline")
            }`}
          />
          <div>
            <strong>{proxy.name}</strong>
            <span>
              {proxy.localIp}:{proxy.localPort} →{" "}
              {publicTargetOf(proxy, t("drawer.private"))}
            </span>
          </div>
          <span className="protocol-chip">{proxy.type.toUpperCase()}</span>
        </button>
      ))}
      {proxies.length === 0 &&
        profile.tunnels.map((tunnel) => (
          <div className="drawer-tunnel" key={tunnel.id}>
            <span className={`tunnel-state tunnel-${tunnel.state}`} />
            <div>
              <strong>{tunnel.name}</strong>
              <span>{tunnel.localAddress}</span>
            </div>
            <span className="protocol-chip">{tunnel.type}</span>
          </div>
        ))}
    </div>
  );
}
