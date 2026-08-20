import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useCommandPaletteShortcut, useAppBootstrap } from "./useAppBootstrap";
import { useAppSettings } from "./useAppSettings";
import { useModals } from "./useModals";
import { useProfileActions } from "./useProfileActions";
import { useRuntimeDiscovery } from "./useRuntimeDiscovery";
import { useWorkspace, useWorkspaceRefresh } from "./useWorkspace";
import { useConnectionControls, useLiveConnectionEvents } from "../lib/connections";
import { buildCommandItems } from "../lib/commandItems";
import { formatError } from "../lib/errors";
import { navigationBase } from "../lib/navigation";
import { checkForAppUpdate, isTauri, openAppDataDir } from "../lib/tauri";
import { desktopOnlyMessage, navMessageKeys, translate, type MessageKey } from "../i18n";
import type { AppInfo, AppSettings, NavigationId } from "../types/domain";

export function useAppController() {
  const [activeNavigation, setActiveNavigation] = useState<NavigationId>("overview");
  const [isSidebarOpen, setSidebarOpen] = useState(false);
  const [listQuery, setListQuery] = useState("");
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [pendingReconnect, setPendingReconnect] = useState<{
    profileId: string;
    profileName: string;
  } | null>(null);
  const [appInfo, setAppInfo] = useState<AppInfo>({
    appName: "Frpilot",
    appVersion: "1.0.0",
    platform: "…",
    architecture: "—",
    tauriAvailable: false,
  });

  const settingsLoadedRef = useRef<(settings: AppSettings) => void>(() => undefined);
  const setActionErrorRef = useRef<(message: string | null) => void>(() => undefined);

  const workspace = useWorkspace({
    listQuery,
    onSettingsLoaded: (settings) => settingsLoadedRef.current(settings),
  });

  const modals = useModals();
  const localeRef = useRef("zh-CN");
  const t = useCallback(
    (key: MessageKey, params?: Record<string, string | number>) =>
      translate(localeRef.current as "zh-CN" | "en-US", key, params),
    [],
  );

  const settings = useAppSettings(
    workspace.refreshWorkspace,
    (message) => setActionErrorRef.current(message),
    t,
  );

  settingsLoadedRef.current = settings.loadSettings;
  localeRef.current = settings.appSettings.locale;

  const connections = useConnectionControls(
    workspace.setProfiles,
    workspace.refreshWorkspace,
    settings.appSettings.locale,
  );
  setActionErrorRef.current = connections.setActionError;

  useLiveConnectionEvents(workspace.setProfiles, workspace.setSelectedProfile);

  const runtimeDiscovery = useRuntimeDiscovery(activeNavigation, t);

  const handleRefreshWorkspace = useWorkspaceRefresh({
    workspaceRefreshing: workspace.workspaceRefreshing,
    setWorkspaceRefreshing: workspace.setWorkspaceRefreshing,
    setRefreshNotice: workspace.setRefreshNotice,
    refreshWorkspace: workspace.refreshWorkspace,
    refreshDiscoveredRuntimes: runtimeDiscovery.refreshDiscoveredRuntimes,
    activeNavigation,
    setActionError: connections.setActionError,
    setActionSuccess,
    t: (key) => t(key as MessageKey),
  });

  const profileActions = useProfileActions({
    profiles: workspace.profiles,
    modal: modals.modal,
    setFormBusy: modals.setFormBusy,
    setModalError: modals.setModalError,
    setActionError: connections.setActionError,
    setActionSuccess,
    setPanelError: runtimeDiscovery.setPanelError,
    setPendingReconnect,
    setSelectedProfile: workspace.setSelectedProfile,
    setImportingRuntimePath: runtimeDiscovery.setImportingRuntimePath,
    refreshWorkspace: workspace.refreshWorkspace,
    refreshDiscoveredRuntimes: runtimeDiscovery.refreshDiscoveredRuntimes,
    closeModal: modals.closeModal,
    openModal: modals.openModal,
    clearModalError: modals.clearModalError,
    setActiveNavigation,
    t,
  });

  useAppBootstrap({
    refreshWorkspace: workspace.refreshWorkspace,
    setAppInfo,
    onCloseRequested: () => modals.openModal({ kind: "closePrompt" }),
  });

  useCommandPaletteShortcut(() => setShowCommandPalette(true));

  useEffect(() => {
    setActionSuccess(null);
  }, [activeNavigation]);

  const handleCheckUpdate = useCallback(async () => {
    settings.setUpdateBusy(true);
    settings.setUpdateHint(null);
    try {
      if (!isTauri()) {
        settings.setUpdateHint(desktopOnlyMessage(t, "checkUpdate"));
        return;
      }
      const result = await checkForAppUpdate();
      settings.setUpdateHint(result.message);
    } catch (error) {
      settings.setUpdateHint(formatError(error));
    } finally {
      settings.setUpdateBusy(false);
    }
  }, [settings, t]);

  const handleOpenDataDir = useCallback(() => {
    settings.setFolderBusy(true);
    settings.setFolderHint(null);
    void openAppDataDir()
      .then((opened) => {
        setAppInfo((current) => ({ ...current, appDataDir: opened }));
        settings.setFolderHint(t("settings.folderOpened"));
        connections.setActionError(null);
      })
      .catch((error) => {
        settings.setFolderHint(null);
        connections.setActionError(formatError(error));
      })
      .finally(() => settings.setFolderBusy(false));
  }, [connections, settings, t]);

  const navigation = useMemo(
    () =>
      navigationBase.map((item) => {
        const labeled = {
          ...item,
          label: translate(settings.appSettings.locale, navMessageKeys[item.id]),
        };
        if (item.id === "servers") {
          return { ...labeled, badge: workspace.metrics.profileCount };
        }
        if (item.id === "tunnels") {
          return { ...labeled, badge: workspace.metrics.tunnelCount };
        }
        if (item.id === "runtimes") {
          return { ...labeled, badge: workspace.metrics.runtimeCount };
        }
        return labeled;
      }),
    [
      settings.appSettings.locale,
      workspace.metrics.profileCount,
      workspace.metrics.runtimeCount,
      workspace.metrics.tunnelCount,
    ],
  );

  const pageTitle =
    navigation.find((item) => item.id === activeNavigation)?.label ??
    translate(settings.appSettings.locale, "nav.overview");

  const openImportRuntime = useCallback(() => {
    connections.setActionError(null);
    modals.openModal({ kind: "importRuntime" });
  }, [connections, modals]);

  const openOfficialReleases = useCallback(() => {
    modals.openModal({ kind: "officialReleases" });
  }, [modals]);

  const commandItems = useMemo(
    () =>
      buildCommandItems({
        t,
        navigation,
        profiles: workspace.profiles,
        tunnels: workspace.tunnels,
        bulkBusy: connections.bulkBusy,
        liveMode: workspace.liveMode,
        onNavigate: (id) => {
          setActiveNavigation(id);
          setSidebarOpen(false);
        },
        onOpenProfile: (profile) => {
          workspace.setSelectedProfile(profile);
          setActiveNavigation("servers");
          setSidebarOpen(false);
        },
        onToggleConnection: (profile) => {
          void connections.toggleConnection(profile);
        },
        onAddServer: profileActions.openAddServer,
        onImportToml: profileActions.openImportToml,
        onImportRuntime: openImportRuntime,
        onOfficialReleases: openOfficialReleases,
        onRefresh: () => {
          void handleRefreshWorkspace();
        },
        onStartAll: () => {
          void connections.startAll();
        },
        onStopAll: () => {
          void connections.stopAll();
        },
      }),
    [
      connections,
      handleRefreshWorkspace,
      navigation,
      openImportRuntime,
      openOfficialReleases,
      profileActions.openAddServer,
      profileActions.openImportToml,
      t,
      workspace,
    ],
  );

  const showSearch =
    activeNavigation === "overview" ||
    activeNavigation === "servers" ||
    activeNavigation === "tunnels";

  return {
    t,
    locale: settings.appSettings.locale,
    activeNavigation,
    isSidebarOpen,
    listQuery,
    showCommandPalette,
    pendingReconnect,
    appInfo,
    navigation,
    pageTitle,
    showSearch,
    commandItems,
    actionSuccess: activeNavigation === "settings" ? null : actionSuccess,
    workspace,
    settings,
    connections,
    modals,
    runtimeDiscovery,
    profileActions,
    capabilityFootnote: translate(settings.appSettings.locale, "capability.footnote"),
    setSidebarOpen,
    setListQuery,
    setShowCommandPalette,
    setPendingReconnect,
    setActiveNavigation,
    handleRefreshWorkspace,
    handleCheckUpdate,
    handleOpenDataDir,
    openImportRuntime,
    openOfficialReleases,
  };
}
