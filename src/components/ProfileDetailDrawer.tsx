import { ShieldCheck, X } from "lucide-react";
import { DrawerBackupsSection } from "./drawer/DrawerBackupsSection";
import { DrawerConfigSection } from "./drawer/DrawerConfigSection";
import { DrawerDiagnosticsSection } from "./drawer/DrawerDiagnosticsSection";
import { DrawerTunnelsSection } from "./drawer/DrawerTunnelsSection";
import { useProfileDrawerData } from "../hooks/useProfileDrawerData";
import { runtimeSourceLabel } from "../lib/format";
import { useEscapeKey } from "../lib/useEscapeKey";
import { useLocale, useT } from "../i18n";
import type { ProxyRecord, ServerProfileSummary } from "../types/domain";

interface ProfileDetailDrawerProps {
  profile: ServerProfileSummary;
  liveMode: boolean;
  onClose: () => void;
  onEdit: () => void;
  onAddTunnel: () => void;
  onEditTunnel: (proxy: ProxyRecord) => void;
  onViewLogs: () => void;
  onOpenRuntimes?: () => void;
}

export function ProfileDetailDrawer({
  profile,
  liveMode,
  onClose,
  onEdit,
  onAddTunnel,
  onEditTunnel,
  onViewLogs,
  onOpenRuntimes,
}: ProfileDetailDrawerProps) {
  const t = useT();
  const locale = useLocale();
  useEscapeKey(true, onClose);
  const drawer = useProfileDrawerData(profile, liveMode);

  return (
    <div className="drawer-layer drawer-panel-layer" role="presentation">
      <button
        type="button"
        className="drawer-backdrop"
        aria-label={t("drawer.closeAria")}
        onClick={onClose}
      />
      <aside
        className="detail-drawer"
        aria-label={t("drawer.detailsAria", { name: profile.name })}
        onMouseDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="drawer-header">
          <div>
            <h2>{profile.name}</h2>
            <p className="drawer-meta">
              <span className="mono-cell">{profile.address}</span>
              <span className="drawer-meta-sep">·</span>
              <span>
                frpc v{profile.runtimeVersion}
                {" · "}
                {runtimeSourceLabel(profile.runtimeSource, locale)}
              </span>
            </p>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label={t("common.close")}
          >
            <X size={18} />
          </button>
        </div>

        <div className="detail-drawer-body">
          <DrawerTunnelsSection
            profile={profile}
            proxies={drawer.proxies}
            onAddTunnel={onAddTunnel}
            onEditTunnel={onEditTunnel}
          />

          <DrawerConfigSection
            liveMode={liveMode}
            busy={drawer.busy}
            preview={drawer.preview}
            verifyResult={drawer.verifyResult}
            restoreMessage={drawer.restoreMessage}
            verifyResultRef={drawer.verifyResultRef}
            onPreview={() => void drawer.handlePreview()}
            onExport={() => void drawer.handleExport()}
          />

          {liveMode && (
            <DrawerDiagnosticsSection
              busy={drawer.busy}
              diagnostics={drawer.diagnostics}
              profileName={profile.name}
              onDiagnose={() => void drawer.handleDiagnostics()}
              onOpenProfile={onEdit}
              onOpenRuntimes={onOpenRuntimes}
              onOpenLogs={onViewLogs}
            />
          )}

          {liveMode && (
            <DrawerBackupsSection
              busy={drawer.busy}
              backups={drawer.backups}
              onRestore={(fileName) => void drawer.handleRestoreBackup(fileName)}
              onDelete={(fileName) => void drawer.handleDeleteBackup(fileName)}
            />
          )}

          <div className="drawer-section drawer-note">
            <h3>{t("drawer.dataSource")}</h3>
            <p>{liveMode ? t("drawer.dataLive") : t("drawer.dataPreview")}</p>
          </div>

          {drawer.error && <p className="form-error">{drawer.error}</p>}
        </div>

        <div className="drawer-footer drawer-footer-wrap">
          <button className="secondary-button" type="button" onClick={onViewLogs}>
            {t("common.viewLogs")}
          </button>
          <button
            className="secondary-button"
            type="button"
            disabled={drawer.busy || !liveMode}
            onClick={() => void drawer.handleVerify()}
          >
            <ShieldCheck size={15} />
            {t("drawer.verifyConfig")}
          </button>
          <button className="primary-button" type="button" onClick={onEdit}>
            {t("common.editServer")}
          </button>
        </div>
      </aside>
    </div>
  );
}
