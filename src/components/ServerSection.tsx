import { CirclePlus } from "lucide-react";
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
  return (
    <section className="server-section">
      <div className="section-heading">
        <div>
          <span className="eyebrow">SERVER PROFILES</span>
          <h2>服务器连接</h2>
          <p>每台服务器使用独立配置、进程和运行时。</p>
        </div>
        <div className="heading-actions">
          {onImport && (
            <button className="secondary-button" type="button" onClick={onImport}>
              导入 TOML
            </button>
          )}
          <button className="filter-button" type="button" onClick={onAdd}>
            <CirclePlus size={15} />
            添加服务器
          </button>
        </div>
      </div>

      {profiles.length === 0 ? (
        <EmptyState
          title="还没有服务器"
          description="添加第一台 frps，或从现有 frpc.toml 导入。"
          actionLabel="添加服务器"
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
