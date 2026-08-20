import { useCallback } from "react";
import "./styles/index.css";
import { AppLayout } from "./components/AppLayout";
import { AppModals } from "./components/AppModals";
import { AppWorkspace } from "./components/AppWorkspace";
import { CommandPalette } from "./components/CommandPalette";
import { ProfileDetailDrawer } from "./components/ProfileDetailDrawer";
import { useAppController } from "./hooks/useAppController";
import { LocaleProvider } from "./i18n";
import type { NavigationId, ProxyRecord, RuntimeSummary } from "./types/domain";
import type { TunnelRow } from "./components/TunnelsPanel";

function App() {
  const c = useAppController();
  const {
    workspace,
    settings,
    connections,
    modals,
    runtimeDiscovery,
    profileActions,
    setActiveNavigation,
    setSidebarOpen,
    setListQuery,
    setShowCommandPalette,
    setPendingReconnect,
    handleRefreshWorkspace,
    handleCheckUpdate,
    handleOpenDataDir,
    openImportRuntime,
    openOfficialReleases,
    pendingReconnect,
  } = c;

  const handleNavigate = useCallback(
    (id: NavigationId) => {
      setActiveNavigation(id);
      setSidebarOpen(false);
    },
    [setActiveNavigation, setSidebarOpen],
  );

  const handleReconnectNow = useCallback(() => {
    if (pendingReconnect) {
      void profileActions.handlePendingReconnectNow(pendingReconnect);
    }
  }, [pendingReconnect, profileActions]);

  const handleEditSelected = useCallback(() => {
    if (workspace.selectedProfile) {
      void profileActions.openEditServer(workspace.selectedProfile);
    }
  }, [profileActions, workspace.selectedProfile]);

  const handleAddTunnelSelected = useCallback(() => {
    if (workspace.selectedProfile) {
      profileActions.openCreateTunnel(workspace.selectedProfile);
    }
  }, [profileActions, workspace.selectedProfile]);

  const handleEditTunnelSelected = useCallback(
    (proxy: ProxyRecord) => {
      if (workspace.selectedProfile) {
        profileActions.openEditTunnel(workspace.selectedProfile, proxy);
      }
    },
    [profileActions, workspace.selectedProfile],
  );

  const handleViewLogsFromDrawer = useCallback(() => {
    workspace.setSelectedProfile(null);
    setActiveNavigation("logs");
  }, [setActiveNavigation, workspace]);

  const handleOpenRuntimesFromDrawer = useCallback(() => {
    workspace.setSelectedProfile(null);
    setActiveNavigation("runtimes");
  }, [setActiveNavigation, workspace]);

  const handleCreateTunnelFromList = useCallback(() => {
    modals.clearModalError();
    profileActions.openCreateTunnelFromList();
  }, [modals, profileActions]);

  const handleEditTunnelRow = useCallback(
    (tunnel: TunnelRow) => {
      void profileActions.handleEditTunnelRow(tunnel);
    },
    [profileActions],
  );

  const handleImportDiscovered = useCallback(
    (path: string) => {
      profileActions.handleImportRuntime(path).catch(() => undefined);
    },
    [profileActions],
  );

  const handleDeleteRuntime = useCallback(
    (runtime: RuntimeSummary) => {
      void profileActions.handleDeleteRuntime(runtime);
    },
    [profileActions],
  );

  return (
    <LocaleProvider locale={c.locale}>
      <AppLayout
        navigation={c.navigation}
        activeNavigation={c.activeNavigation}
        pageTitle={c.pageTitle}
        appInfo={c.appInfo}
        isSidebarOpen={c.isSidebarOpen}
        listQuery={c.listQuery}
        showSearch={c.showSearch}
        workspaceRefreshing={workspace.workspaceRefreshing}
        refreshNotice={workspace.refreshNotice}
        pendingReconnect={pendingReconnect}
        formBusy={modals.formBusy}
        liveMode={workspace.liveMode}
        metrics={workspace.metrics}
        onNavigate={handleNavigate}
        onSidebarOpen={() => setSidebarOpen(true)}
        onSidebarClose={() => setSidebarOpen(false)}
        onListQueryChange={setListQuery}
        onOpenCommandPalette={() => setShowCommandPalette(true)}
        onRefresh={() => void handleRefreshWorkspace()}
        onDismissReconnect={() => setPendingReconnect(null)}
        onReconnectNow={handleReconnectNow}
        overlays={
          <>
            {workspace.selectedProfile && (
              <ProfileDetailDrawer
                profile={workspace.selectedProfile}
                liveMode={workspace.liveMode}
                onClose={() => workspace.setSelectedProfile(null)}
                onEdit={handleEditSelected}
                onAddTunnel={handleAddTunnelSelected}
                onEditTunnel={handleEditTunnelSelected}
                onViewLogs={handleViewLogsFromDrawer}
                onOpenRuntimes={handleOpenRuntimesFromDrawer}
              />
            )}

            <AppModals
              modal={modals.modal}
              formBusy={modals.formBusy}
              modalError={modals.modalError}
              runtimeList={workspace.runtimeList}
              profiles={workspace.profiles}
              onClose={modals.closeModal}
              onCreateServer={profileActions.handleCreateServer}
              onImportToml={profileActions.handleImportToml}
              onUpdateServer={profileActions.handleUpdateServer}
              onDeleteServer={profileActions.handleDeleteServer}
              onSaveTunnel={profileActions.handleSaveTunnel}
              onDeleteTunnel={profileActions.handleDeleteTunnel}
              onImportRuntime={profileActions.handleImportRuntime}
              onInstalledOfficial={workspace.refreshWorkspace}
            />

            <CommandPalette
              open={c.showCommandPalette}
              onClose={() => setShowCommandPalette(false)}
              items={c.commandItems}
            />
          </>
        }
      >
        <AppWorkspace
          activeNavigation={c.activeNavigation}
          actionError={connections.actionError}
          actionSuccess={c.actionSuccess}
          profiles={workspace.profiles}
          filteredProfiles={workspace.filteredProfiles}
          runtimeList={workspace.runtimeList}
          tunnels={workspace.tunnels}
          liveMode={workspace.liveMode}
          appSettings={settings.appSettings}
          appInfo={c.appInfo}
          busyProfileId={connections.busyProfileId}
          bulkBusy={connections.bulkBusy}
          formBusy={modals.formBusy}
          modal={modals.modal}
          discoveredRuntimes={runtimeDiscovery.discoveredRuntimes}
          discoveringRuntimes={runtimeDiscovery.discoveringRuntimes}
          scanMessage={runtimeDiscovery.scanMessage}
          importingRuntimePath={runtimeDiscovery.importingRuntimePath}
          panelError={runtimeDiscovery.panelError}
          runtimeNotice={runtimeDiscovery.runtimeNotice}
          folderBusy={settings.folderBusy}
          folderHint={settings.folderHint}
          updateBusy={settings.updateBusy}
          updateHint={settings.updateHint}
          capabilityFootnote={c.capabilityFootnote}
          onNavigate={handleNavigate}
          onSelectProfile={workspace.setSelectedProfile}
          onToggleConnection={connections.toggleConnection}
          onRetry={connections.retryConnection}
          onStartAll={() => void connections.startAll()}
          onStopAll={() => void connections.stopAll()}
          onAddServer={profileActions.openAddServer}
          onImportToml={profileActions.openImportToml}
          onCreateTunnelFromList={handleCreateTunnelFromList}
          onEditTunnel={handleEditTunnelRow}
          onSetActionError={connections.setActionError}
          onImportRuntime={openImportRuntime}
          onBrowseOfficial={openOfficialReleases}
          onRefreshDiscovered={() => {
            runtimeDiscovery.refreshDiscoveredRuntimes(true).catch(() => undefined);
          }}
          onBrowseFolder={() => {
            runtimeDiscovery.scanFolderForRuntimes().catch(() => undefined);
          }}
          onImportDiscovered={handleImportDiscovered}
          onDeleteRuntime={handleDeleteRuntime}
          onPatchSettings={settings.patchSettings}
          onPatchNotifications={settings.patchNotifications}
          onOpenDataDir={handleOpenDataDir}
          onCheckUpdate={() => void handleCheckUpdate()}
          onDraftStartDelay={settings.draftStartDelay}
        />
      </AppLayout>
    </LocaleProvider>
  );
}

export default App;
