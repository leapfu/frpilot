import { memo, useCallback, useState, type ReactNode } from "react";
import { DiagnosticsPanel } from "./DiagnosticsPanel";
import { LogsPanel } from "./LogsPanel";
import { OverviewPanel } from "./OverviewPanel";
import { RuntimeMissingCallout } from "./RuntimeMissingCallout";
import { RuntimePanel } from "./RuntimePanel";
import { ServerSection } from "./ServerSection";
import { SettingsPanel } from "./SettingsPanel";
import { TunnelsPanel } from "./TunnelsPanel";
import type { ModalState } from "../hooks/useModals";
import type {
  AppInfo,
  AppSettings,
  DiscoveredSystemRuntime,
  NavigationId,
  RuntimeSummary,
  ServerProfileSummary,
} from "../types/domain";
import type { TunnelRow } from "./TunnelsPanel";

interface AppWorkspaceProps {
  activeNavigation: NavigationId;
  actionError: string | null;
  actionSuccess: string | null;
  profiles: ServerProfileSummary[];
  filteredProfiles: ServerProfileSummary[];
  runtimeList: RuntimeSummary[];
  tunnels: TunnelRow[];
  liveMode: boolean;
  appSettings: AppSettings;
  appInfo: AppInfo;
  busyProfileId: string | null;
  bulkBusy: boolean;
  formBusy: boolean;
  modal: ModalState;
  discoveredRuntimes: DiscoveredSystemRuntime[];
  discoveringRuntimes: boolean;
  scanMessage: string | null;
  importingRuntimePath: string | null;
  panelError: string | null;
  runtimeNotice: string | null;
  folderBusy: boolean;
  folderHint: string | null;
  updateBusy: boolean;
  updateHint: string | null;
  capabilityFootnote: string;
  onNavigate: (id: NavigationId) => void;
  onSelectProfile: (profile: ServerProfileSummary | null) => void;
  onToggleConnection: (profile: ServerProfileSummary) => void;
  onRetry: (profile: ServerProfileSummary) => void;
  onStartAll: () => void;
  onStopAll: () => void;
  onAddServer: () => void;
  onImportToml: () => void;
  onCreateTunnelFromList: () => void;
  onEditTunnel: (tunnel: TunnelRow) => void;
  onSetActionError: (message: string | null) => void;
  onImportRuntime: () => void;
  onBrowseOfficial: () => void;
  onRefreshDiscovered: () => void;
  onBrowseFolder: () => void;
  onImportDiscovered: (path: string) => void;
  onDeleteRuntime: (runtime: RuntimeSummary) => void;
  onPatchSettings: (
    patch: Partial<
      Pick<
        AppSettings,
        | "launchAtLogin"
        | "launchMinimized"
        | "defaultStartDelaySeconds"
        | "closeBehavior"
        | "theme"
        | "logs"
        | "locale"
      >
    >,
  ) => void;
  onPatchNotifications: (patch: Partial<AppSettings["notifications"]>) => void;
  onOpenDataDir: () => void;
  onCheckUpdate: () => void;
  onDraftStartDelay: (value: number) => void;
}

function WorkspaceFeedback({
  actionError,
  actionSuccess,
}: {
  actionError: string | null;
  actionSuccess: string | null;
}) {
  if (!actionError && !actionSuccess) {
    return null;
  }
  return (
    <>
      {actionError && (
        <p className="form-error" role="alert">
          {actionError}
        </p>
      )}
      {actionSuccess && (
        <p className="verify-ok" role="status">
          {actionSuccess}
        </p>
      )}
    </>
  );
}

/** Keep visited panels mounted so sidebar switches do not remount heavy trees. */
function KeptPane({
  id,
  active,
  visited,
  children,
}: {
  id: NavigationId;
  active: NavigationId;
  visited: Set<NavigationId>;
  children: ReactNode;
}) {
  if (!visited.has(id)) {
    return null;
  }
  return (
    <div className="workspace-pane" hidden={active !== id} aria-hidden={active !== id}>
      {children}
    </div>
  );
}

function AppWorkspaceComponent(props: AppWorkspaceProps) {
  const {
    activeNavigation,
    actionError,
    actionSuccess,
    profiles,
    filteredProfiles,
    runtimeList,
    tunnels,
    liveMode,
    appSettings,
    appInfo,
    busyProfileId,
    bulkBusy,
    formBusy,
    modal,
    discoveredRuntimes,
    discoveringRuntimes,
    scanMessage,
    importingRuntimePath,
    panelError,
    runtimeNotice,
    folderBusy,
    folderHint,
    updateBusy,
    updateHint,
    capabilityFootnote,
    onNavigate,
    onSelectProfile,
    onToggleConnection,
    onRetry,
    onStartAll,
    onStopAll,
    onAddServer,
    onImportToml,
    onCreateTunnelFromList,
    onEditTunnel,
    onSetActionError,
    onImportRuntime,
    onBrowseOfficial,
    onRefreshDiscovered,
    onBrowseFolder,
    onImportDiscovered,
    onDeleteRuntime,
    onPatchSettings,
    onPatchNotifications,
    onOpenDataDir,
    onCheckUpdate,
    onDraftStartDelay,
  } = props;

  const [visited, setVisited] = useState(() => new Set<NavigationId>(["overview"]));
  if (!visited.has(activeNavigation)) {
    setVisited(new Set(visited).add(activeNavigation));
  }

  const openServers = useCallback(() => onNavigate("servers"), [onNavigate]);
  const openRuntimes = useCallback(() => onNavigate("runtimes"), [onNavigate]);
  const openLogs = useCallback(() => onNavigate("logs"), [onNavigate]);

  const feedback = (
    <WorkspaceFeedback actionError={actionError} actionSuccess={actionSuccess} />
  );

  return (
    <>
      <KeptPane id="overview" active={activeNavigation} visited={visited}>
        {feedback}
        <OverviewPanel
          profiles={filteredProfiles}
          runtimes={runtimeList}
          busyProfileId={busyProfileId}
          bulkBusy={bulkBusy}
          onStartAll={onStartAll}
          onStopAll={onStopAll}
          onToggleConnection={onToggleConnection}
          onRetry={onRetry}
          onSelect={onSelectProfile}
          onOpenServers={openServers}
          onOpenRuntimes={openRuntimes}
        />
      </KeptPane>

      <KeptPane id="servers" active={activeNavigation} visited={visited}>
        {liveMode && runtimeList.length === 0 && (
          <RuntimeMissingCallout onOpenRuntimes={openRuntimes} />
        )}
        {feedback}
        <ServerSection
          profiles={filteredProfiles}
          busyProfileId={busyProfileId}
          onSelect={onSelectProfile}
          onToggleConnection={onToggleConnection}
          onRetry={onRetry}
          onAdd={onAddServer}
          onImport={onImportToml}
        />
      </KeptPane>

      <KeptPane id="tunnels" active={activeNavigation} visited={visited}>
        {feedback}
        <TunnelsPanel
          tunnels={tunnels}
          profiles={profiles}
          onAdd={onCreateTunnelFromList}
          onAddServer={onAddServer}
          onEditTunnel={onEditTunnel}
        />
      </KeptPane>

      <KeptPane id="logs" active={activeNavigation} visited={visited}>
        <LogsPanel
          profiles={profiles}
          liveMode={liveMode}
          defaultMinLevel={appSettings.logs.level}
        />
      </KeptPane>

      <KeptPane id="diagnostics" active={activeNavigation} visited={visited}>
        <DiagnosticsPanel
          profiles={profiles}
          runtimes={runtimeList}
          liveMode={liveMode}
          footnote={capabilityFootnote}
          onOpenProfile={onSelectProfile}
          onOpenRuntimes={openRuntimes}
          onOpenLogs={openLogs}
          onError={onSetActionError}
        />
      </KeptPane>

      <KeptPane id="runtimes" active={activeNavigation} visited={visited}>
        <RuntimePanel
          runtimes={runtimeList}
          discovered={discoveredRuntimes}
          officialBusy={modal.kind === "officialReleases"}
          discovering={discoveringRuntimes}
          scanMessage={scanMessage}
          importingPath={importingRuntimePath}
          busy={formBusy}
          error={panelError || actionError}
          notice={runtimeNotice}
          onImport={onImportRuntime}
          onBrowseOfficial={onBrowseOfficial}
          onRefreshDiscovered={onRefreshDiscovered}
          onBrowseFolder={onBrowseFolder}
          onImportDiscovered={onImportDiscovered}
          onDelete={onDeleteRuntime}
        />
      </KeptPane>

      <KeptPane id="settings" active={activeNavigation} visited={visited}>
        <SettingsPanel
          settings={appSettings}
          appInfo={appInfo}
          liveMode={liveMode}
          folderBusy={folderBusy}
          folderHint={folderHint}
          updateBusy={updateBusy}
          updateHint={updateHint}
          feedback={
            actionError ? (
              <p className="form-error" role="alert">
                {actionError}
              </p>
            ) : null
          }
          onPatchSettings={onPatchSettings}
          onPatchNotifications={onPatchNotifications}
          onOpenDataDir={onOpenDataDir}
          onCheckUpdate={onCheckUpdate}
          onDraftStartDelay={onDraftStartDelay}
        />
      </KeptPane>
    </>
  );
}

export const AppWorkspace = memo(AppWorkspaceComponent);
