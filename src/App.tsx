import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Boxes,
  CirclePlus,
  CircleStop,
  Gauge,
  HardDriveDownload,
  LayoutDashboard,
  Menu,
  Network,
  Play,
  Plus,
  RefreshCcw,
  Search,
  ServerCog,
  Settings,
  Stethoscope,
  TerminalSquare,
} from "lucide-react";
import "./App.css";
import brandLogo from "../branding/frpilot-logo.png";
import { AddServerModal } from "./components/AddServerModal";
import { ClosePromptModal } from "./components/ClosePromptModal";
import {
  CommandPalette,
  commandPaletteShortcut,
} from "./components/CommandPalette";
import { DiagnosticsPanel } from "./components/DiagnosticsPanel";
import {
  EditServerModal,
  type EditServerInput,
} from "./components/EditServerModal";
import { ImportRuntimeModal } from "./components/ImportRuntimeModal";
import { ImportTomlModal } from "./components/ImportTomlModal";
import { EmptyState } from "./components/EmptyState";
import { LogsPanel } from "./components/LogsPanel";
import { MetricsGrid } from "./components/MetricsGrid";
import { OfficialReleasesModal } from "./components/OfficialReleasesModal";
import { ProfileDetailDrawer } from "./components/ProfileDetailDrawer";
import { RuntimePanel } from "./components/RuntimePanel";
import { ServerSection } from "./components/ServerSection";
import {
  TunnelModal,
  type TunnelFormInput,
} from "./components/TunnelModal";
import { UndoBanner } from "./components/UndoBanner";
import { listen } from "@tauri-apps/api/event";
import {
  isPermissionGranted,
  requestPermission,
} from "@tauri-apps/plugin-notification";
import {
  runtimes as mockRuntimes,
  serverProfiles as mockProfiles,
} from "./data/mockData";
import {
  loadRecentLogs,
  useConnectionControls,
  useLiveConnectionEvents,
} from "./lib/connections";
import { buildCommandItems } from "./lib/commandItems";
import { mergeDiscoveredRuntimes } from "./lib/runtimeDiscovery";
import { matchesSearch } from "./lib/format";
import { applyResolvedTheme, normalizeTheme } from "./lib/theme";
import { LocaleProvider, navMessageKeys, translate, type MessageKey } from "./i18n";
import {
  createProfile,
  createProxy,
  checkForAppUpdate,
  cleanupUnusedRuntimes,
  deleteProfile,
  deleteProxy,
  deleteRuntime,
  discoverSystemRuntimes,
  discoverRuntimesInFolder,
  getAppInfo,
  getProfile,
  getProxy,
  getSettings,
  hideToTray,
  importCustomRuntime,
  importProfileToml,
  isTauri,
  listDeletedProfiles,
  listProfileSummaries,
  listRuntimeSummaries,
  nudgeConnections,
  openAppDataDir,
  quitApplication,
  restoreProfile,
  setProfileToken,
  stopProfile,
  switchProfileRuntime,
  updateProfile,
  updateProxy,
  updateSettings,
} from "./lib/tauri";
import type {
  AppInfo,
  AppSettings,
  CloseBehavior,
  DiscoveredSystemRuntime,
  NavigationId,
  ProxyRecord,
  RuntimePolicy,
  RuntimeSummary,
  ServerProfile,
  ServerProfileSummary,
  ThemePreference,
  TunnelSummary,
} from "./types/domain";

const navigationBase: Array<{
  id: NavigationId;
  icon: typeof LayoutDashboard;
}> = [
  { id: "overview", icon: LayoutDashboard },
  { id: "servers", icon: ServerCog },
  { id: "tunnels", icon: Network },
  { id: "logs", icon: TerminalSquare },
  { id: "diagnostics", icon: Stethoscope },
  { id: "runtimes", icon: Boxes },
  { id: "settings", icon: Settings },
];

type TunnelRow = TunnelSummary & {
  profileId: string;
  profileName: string;
};

function normalizeRuntime(runtime: RuntimeSummary): RuntimeSummary {
  const source =
    runtime.source === "bundled" ||
    runtime.source === "official" ||
    runtime.source === "custom"
      ? runtime.source
      : "custom";
  return { ...runtime, source };
}

function App() {
  const [activeNavigation, setActiveNavigation] = useState<NavigationId>("overview");
  const [selectedProfile, setSelectedProfile] = useState<ServerProfileSummary | null>(null);
  const [isSidebarOpen, setSidebarOpen] = useState(false);
  const [profiles, setProfiles] = useState<ServerProfileSummary[]>(mockProfiles);
  const [runtimeList, setRuntimeList] = useState<RuntimeSummary[]>(mockRuntimes);
  const [discoveredRuntimes, setDiscoveredRuntimes] = useState<
    DiscoveredSystemRuntime[]
  >([]);
  const [discoveringRuntimes, setDiscoveringRuntimes] = useState(false);
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const [importingRuntimePath, setImportingRuntimePath] = useState<string | null>(
    null,
  );
  const [liveMode, setLiveMode] = useState(false);
  const [showAddServer, setShowAddServer] = useState(false);
  const [showImportToml, setShowImportToml] = useState(false);
  const [showImportRuntime, setShowImportRuntime] = useState(false);
  const [showOfficialReleases, setShowOfficialReleases] = useState(false);
  const [editingProfile, setEditingProfile] = useState<ServerProfile | null>(
    null,
  );
  const [tunnelEditor, setTunnelEditor] = useState<{
    mode: "create" | "edit";
    profileId: string;
    profileName: string;
    proxy?: ProxyRecord;
  } | null>(null);
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteUndo, setDeleteUndo] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [deletedProfiles, setDeletedProfiles] = useState<ServerProfile[]>([]);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [showClosePrompt, setShowClosePrompt] = useState(false);
  const [listQuery, setListQuery] = useState("");
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [workspaceRefreshing, setWorkspaceRefreshing] = useState(false);
  const [refreshNotice, setRefreshNotice] = useState<{
    kind: "ok" | "err";
    message: string;
  } | null>(null);
  const [updateHint, setUpdateHint] = useState<string | null>(null);
  const [updateBusy, setUpdateBusy] = useState(false);
  const [appSettings, setAppSettings] = useState<AppSettings>({
    schemaVersion: 1,
    locale: "zh-CN",
    theme: "light",
    closeBehavior: "ask",
    launchAtLogin: false,
    launchMinimized: false,
    defaultStartDelaySeconds: 0,
    notifications: {
      connected: true,
      disconnected: true,
      authFailed: true,
      updateAvailable: true,
    },
    logs: {
      level: "info",
      retentionDays: 14,
      maxFileSizeMb: 20,
      maxFilesPerProfile: 5,
    },
  });
  const localeRef = useRef(appSettings.locale);
  localeRef.current = appSettings.locale;
  const t = useCallback(
    (key: MessageKey, params?: Record<string, string | number>) =>
      translate(localeRef.current, key, params),
    [],
  );
  const [appInfo, setAppInfo] = useState<AppInfo>({
    appName: "Frpilot",
    appVersion: "0.1.0",
    platform: t("common.detecting"),
    architecture: "—",
    tauriAvailable: false,
  });
  const [folderBusy, setFolderBusy] = useState(false);
  const [folderHint, setFolderHint] = useState<string | null>(null);

  const refreshWorkspace = useCallback(async () => {
    if (!isTauri()) {
      setProfiles(mockProfiles);
      setRuntimeList(mockRuntimes);
      setDiscoveredRuntimes([]);
      setLiveMode(false);
      return;
    }

    const [profileSummaries, runtimeSummaries, , settings, deleted] =
      await Promise.all([
        listProfileSummaries(),
        listRuntimeSummaries(),
        loadRecentLogs(),
        getSettings(),
        listDeletedProfiles().catch(() => [] as ServerProfile[]),
      ]);
    setProfiles(profileSummaries);
    setSelectedProfile((current) => {
      if (!current) {
        return null;
      }
      return profileSummaries.find((profile) => profile.id === current.id) ?? null;
    });
    setRuntimeList(runtimeSummaries.map(normalizeRuntime));
    setDeletedProfiles(deleted);
    setAppSettings({
      ...settings,
      theme: normalizeTheme(settings.theme),
    });
    setLiveMode(true);
  }, []);

  const refreshDiscoveredRuntimes = useCallback(async (deep = true) => {
    if (!isTauri()) {
      setDiscoveredRuntimes([]);
      return;
    }
    setDiscoveringRuntimes(true);
    setScanMessage(
      deep ? t("runtimes.scanDeep") : t("runtimes.scanQuick"),
    );
    setFormError(null);
    await new Promise<void>((resolve) => {
      window.requestAnimationFrame(() => resolve());
    });
    try {
      const found = await discoverSystemRuntimes(deep);
      setDiscoveredRuntimes(found);
    } catch (error) {
      setDiscoveredRuntimes([]);
      setFormError(error instanceof Error ? error.message : String(error));
    } finally {
      setDiscoveringRuntimes(false);
      setScanMessage(null);
    }
  }, []);

  const scanFolderForRuntimes = useCallback(async () => {
    if (!isTauri()) {
      setFormError(t("common.desktopOnly.scanFolder"));
      return;
    }
    setFormError(null);
    try {
      const { open } = await import("@tauri-apps/plugin-dialog");
      const selected = await open({
        directory: true,
        multiple: false,
        title: t("runtimes.pickFolderTitle"),
      });
      if (!selected || Array.isArray(selected)) {
        return;
      }
      setDiscoveringRuntimes(true);
      setScanMessage(t("runtimes.scanFolder"));
      await new Promise<void>((resolve) => {
        window.requestAnimationFrame(() => resolve());
      });
      const found = await discoverRuntimesInFolder(selected);
      setDiscoveredRuntimes((current) => mergeDiscoveredRuntimes(current, found));
      if (found.length === 0) {
        setFormError(t("runtimes.folderEmpty"));
      }
    } catch (error) {
      setFormError(error instanceof Error ? error.message : String(error));
    } finally {
      setDiscoveringRuntimes(false);
      setScanMessage(null);
    }
  }, []);

  const handleRefreshWorkspace = useCallback(async () => {
    if (workspaceRefreshing) {
      return;
    }
    setWorkspaceRefreshing(true);
    setRefreshNotice(null);
    setActionError(null);
    setActionSuccess(null);
    try {
      await refreshWorkspace();
      if (activeNavigation === "runtimes") {
        await refreshDiscoveredRuntimes();
      }
      setRefreshNotice({
        kind: "ok",
        message: isTauri() ? t("common.workspaceRefreshed") : t("common.previewReset"),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setRefreshNotice({ kind: "err", message });
      setActionError(message);
    } finally {
      setWorkspaceRefreshing(false);
    }
  }, [
    activeNavigation,
    refreshDiscoveredRuntimes,
    refreshWorkspace,
    workspaceRefreshing,
  ]);

  useEffect(() => {
    if (!refreshNotice) {
      return;
    }
    const timer = window.setTimeout(() => setRefreshNotice(null), 2500);
    return () => window.clearTimeout(timer);
  }, [refreshNotice]);

  const {
    busyProfileId,
    bulkBusy,
    actionError,
    setActionError,
    toggleConnection,
    retryConnection,
    startAll,
    stopAll,
  } = useConnectionControls(setProfiles, refreshWorkspace, appSettings.locale);

  useEffect(() => {
    if (!isTauri()) {
      return;
    }
    let unlisten: (() => void) | undefined;
    void listen<string>("app://open-profile", (event) => {
      const profile = profiles.find((item) => item.id === event.payload);
      if (profile) {
        setSelectedProfile(profile);
        setActiveNavigation("servers");
        setSidebarOpen(false);
      }
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, [profiles]);

  useLiveConnectionEvents(setProfiles, setSelectedProfile);

  useEffect(() => {
    if (!deleteUndo) {
      return;
    }
    const timer = window.setTimeout(() => setDeleteUndo(null), 12_000);
    return () => window.clearTimeout(timer);
  }, [deleteUndo]);

  useEffect(() => {
    applyResolvedTheme(normalizeTheme(appSettings.theme));
    if (normalizeTheme(appSettings.theme) !== "system") {
      return;
    }
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyResolvedTheme("system");
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [appSettings.theme]);

  useEffect(() => {
    getAppInfo().then(setAppInfo).catch(() => undefined);
    refreshWorkspace()
      .then(async () => {
        if (!isTauri()) {
          return;
        }
        try {
          const granted = await isPermissionGranted();
          if (!granted) {
            await requestPermission();
          }
        } catch {
          // Permission prompt may fail in unsupported environments.
        }
      })
      .catch(() => undefined);
  }, [refreshWorkspace]);

  useEffect(() => {
    if (activeNavigation !== "runtimes") {
      return;
    }
    refreshDiscoveredRuntimes(false).catch(() => undefined);
  }, [activeNavigation, refreshDiscoveredRuntimes]);

  useEffect(() => {
    if (!isTauri()) {
      return;
    }
    let disposed = false;
    let unlisten: (() => void) | undefined;

    async function subscribeClosePrompt() {
      unlisten = await listen("app://close-requested", () => {
        if (!disposed) {
          setShowClosePrompt(true);
        }
      });
    }

    subscribeClosePrompt().catch(() => undefined);
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    if (!isTauri()) {
      return;
    }
    let lastNudge = 0;
    const nudge = () => {
      const now = Date.now();
      if (now - lastNudge < 4000) {
        return;
      }
      lastNudge = now;
      void nudgeConnections().catch(() => undefined);
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        nudge();
      }
    };
    window.addEventListener("online", nudge);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("online", nudge);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  async function ensureNotificationPermission() {
    if (!isTauri()) {
      return true;
    }
    try {
      let granted = await isPermissionGranted();
      if (!granted) {
        granted = (await requestPermission()) === "granted";
      }
      return granted;
    } catch {
      return false;
    }
  }

  async function patchNotifications(
    patch: Partial<AppSettings["notifications"]>,
  ) {
    const enabling = Object.values(patch).some((value) => value === true);
    if (enabling) {
      const granted = await ensureNotificationPermission();
      if (!granted) {
        setActionError(t("settings.notifyPermissionDenied"));
        return;
      }
    }
    const notifications = { ...appSettings.notifications, ...patch };
    setAppSettings((current) => ({ ...current, notifications }));
    if (!isTauri()) {
      return;
    }
    try {
      const next = await updateSettings({ notifications });
      setAppSettings(next);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
      await refreshWorkspace().catch(() => undefined);
    }
  }

  async function patchSettings(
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
  ) {
    if (patch.theme) {
      applyResolvedTheme(normalizeTheme(patch.theme));
    }
    setAppSettings((current) => ({ ...current, ...patch }));
    if (!isTauri()) {
      return;
    }
    try {
      const next = await updateSettings(patch);
      setAppSettings({
        ...next,
        theme: normalizeTheme(next.theme),
      });
      if (patch.locale) {
        await refreshWorkspace().catch(() => undefined);
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
      await refreshWorkspace().catch(() => undefined);
    }
  }

  async function handleCheckUpdate() {
    setUpdateBusy(true);
    setUpdateHint(null);
    try {
      if (!isTauri()) {
        setUpdateHint(t("common.desktopOnly.checkUpdate"));
        return;
      }
      const result = await checkForAppUpdate();
      setUpdateHint(result.message);
    } catch (error) {
      setUpdateHint(error instanceof Error ? error.message : String(error));
    } finally {
      setUpdateBusy(false);
    }
  }

  const metrics = useMemo(() => {
    const tunnelCount = profiles.reduce(
      (total, profile) => total + profile.tunnels.length,
      0,
    );
    const onlineTunnels = profiles.reduce(
      (total, profile) =>
        total + profile.tunnels.filter((tunnel) => tunnel.state === "online").length,
      0,
    );

    return {
      connected: profiles.filter((profile) => profile.state === "running").length,
      tunnelCount,
      onlineTunnels,
      errors: profiles.filter((profile) => profile.state === "failed").length,
      profileCount: profiles.length,
      runtimeCount: runtimeList.length,
    };
  }, [profiles, runtimeList.length]);

  const filteredProfiles = useMemo(() => {
    if (!listQuery.trim()) {
      return profiles;
    }
    return profiles.filter((profile) =>
      matchesSearch(
        listQuery,
        profile.name,
        profile.address,
        profile.runtimeVersion,
        ...profile.tunnels.flatMap((tunnel) => [
          tunnel.name,
          tunnel.localAddress,
          tunnel.publicAddress,
          tunnel.type,
        ]),
      ),
    );
  }, [listQuery, profiles]);

  const tunnels = useMemo<TunnelRow[]>(() => {
    const rows = profiles.flatMap((profile) =>
      profile.tunnels.map((tunnel) => ({
        ...tunnel,
        profileId: profile.id,
        profileName: profile.name,
      })),
    );
    if (!listQuery.trim()) {
      return rows;
    }
    return rows.filter((tunnel) =>
      matchesSearch(
        listQuery,
        tunnel.profileName,
        tunnel.name,
        tunnel.localAddress,
        tunnel.publicAddress,
        tunnel.type,
      ),
    );
  }, [listQuery, profiles]);

  const navigation = navigationBase.map((item) => {
    const labeled = {
      ...item,
      label: translate(appSettings.locale, navMessageKeys[item.id]),
    };
    if (item.id === "servers") {
      return { ...labeled, badge: metrics.profileCount };
    }
    if (item.id === "tunnels") {
      return { ...labeled, badge: metrics.tunnelCount };
    }
    if (item.id === "runtimes") {
      return { ...labeled, badge: metrics.runtimeCount };
    }
    return labeled;
  });

  const pageTitle =
    navigation.find((item) => item.id === activeNavigation)?.label ??
    translate(appSettings.locale, "nav.overview");

  async function handleCreateServer(input: {
    name: string;
    serverAddr: string;
    serverPort: number;
    token: string;
    runtimePolicy: RuntimePolicy;
    runtimeId: string | null;
  }) {
    setFormBusy(true);
    setFormError(null);
    try {
      if (!isTauri()) {
        throw new Error(t("common.desktopOnly.addServer"));
      }
      const profile = await createProfile({
        name: input.name,
        serverAddr: input.serverAddr,
        serverPort: input.serverPort,
        token: input.token,
        runtimePolicy: input.runtimePolicy,
        runtimeId: input.runtimeId,
      });
      await createProxy({
        profileId: profile.id,
        name: "ssh",
        type: "tcp",
        localIp: "127.0.0.1",
        localPort: 22,
        remotePort: 6000,
        enabled: true,
      });
      await refreshWorkspace();
      setShowAddServer(false);
      setActiveNavigation("servers");
    } catch (error) {
      setFormError(error instanceof Error ? error.message : String(error));
    } finally {
      setFormBusy(false);
    }
  }

  async function handleImportToml(input: {
    content: string;
    name: string;
    applyToken: boolean;
    runtimePolicy: RuntimePolicy;
    runtimeId: string | null;
  }) {
    setFormBusy(true);
    setFormError(null);
    try {
      if (!isTauri()) {
        throw new Error(t("common.desktopOnly.importToml"));
      }
      await importProfileToml({
        content: input.content,
        name: input.name || null,
        applyToken: input.applyToken,
        runtimePolicy: input.runtimePolicy,
        runtimeId: input.runtimeId,
      });
      await refreshWorkspace();
      setShowImportToml(false);
      setActiveNavigation("servers");
    } catch (error) {
      setFormError(error instanceof Error ? error.message : String(error));
    } finally {
      setFormBusy(false);
    }
  }

  async function openEditServer(summary: ServerProfileSummary) {
    setFormError(null);
    setSelectedProfile(null);
    if (!isTauri()) {
      setActionError(t("common.desktopOnly.editServer"));
      return;
    }
    try {
      const profile = await getProfile(summary.id);
      setEditingProfile(profile);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
    }
  }

  async function handleUpdateServer(input: EditServerInput) {
    if (!editingProfile) {
      return;
    }
    setFormBusy(true);
    setFormError(null);
    try {
      const runtimeChanged =
        input.runtimePolicy !== editingProfile.runtimePolicy ||
        (input.runtimeId ?? null) !== (editingProfile.runtimeId ?? null);

      await updateProfile(editingProfile.id, {
        name: input.name,
        serverAddr: input.serverAddr,
        serverPort: input.serverPort,
        autoStart: input.autoStart,
        startDelaySeconds: input.startDelaySeconds,
        reconnectEnabled: input.reconnectEnabled,
        note: input.note,
      });
      if (input.token) {
        await setProfileToken(editingProfile.id, input.token);
      }
      if (runtimeChanged) {
        const result = await switchProfileRuntime(editingProfile.id, {
          runtimePolicy: input.runtimePolicy,
          runtimeId: input.runtimeId,
        });
        await refreshWorkspace();
        if (result.rolledBack) {
          setFormError(result.message);
          return;
        }
        setActionError(null);
      } else {
        await refreshWorkspace();
      }
      setEditingProfile(null);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : String(error));
    } finally {
      setFormBusy(false);
    }
  }

  async function handleDeleteServer() {
    if (!editingProfile) {
      return;
    }
    const deletedId = editingProfile.id;
    const deletedName = editingProfile.name;
    setFormBusy(true);
    setFormError(null);
    try {
      if (
        profiles.find((item) => item.id === deletedId)?.state === "running"
      ) {
        await stopProfileSafe(deletedId);
      }
      await deleteProfile(deletedId);
      await refreshWorkspace();
      setEditingProfile(null);
      setSelectedProfile(null);
      setDeleteUndo({ id: deletedId, name: deletedName });
    } catch (error) {
      setFormError(error instanceof Error ? error.message : String(error));
    } finally {
      setFormBusy(false);
    }
  }

  async function handleUndoDelete() {
    if (!deleteUndo) {
      return;
    }
    const id = deleteUndo.id;
    setFormBusy(true);
    try {
      if (!isTauri()) {
        throw new Error(t("common.desktopOnly.undoDelete"));
      }
      await restoreProfile(id);
      setDeleteUndo(null);
      await refreshWorkspace();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
    } finally {
      setFormBusy(false);
    }
  }

  async function handleRestoreDeleted(id: string) {
    setFormBusy(true);
    setActionError(null);
    try {
      if (!isTauri()) {
        throw new Error(t("common.desktopOnly.restoreServer"));
      }
      await restoreProfile(id);
      if (deleteUndo?.id === id) {
        setDeleteUndo(null);
      }
      await refreshWorkspace();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
    } finally {
      setFormBusy(false);
    }
  }

  async function stopProfileSafe(profileId: string) {
    try {
      await stopProfile(profileId);
    } catch {
      // ignore stop errors when deleting
    }
  }

  function openCreateTunnel(summary: ServerProfileSummary) {
    setFormError(null);
    setTunnelEditor({
      mode: "create",
      profileId: summary.id,
      profileName: summary.name,
    });
  }

  function openEditTunnel(summary: ServerProfileSummary, proxy: ProxyRecord) {
    setFormError(null);
    setTunnelEditor({
      mode: "edit",
      profileId: summary.id,
      profileName: summary.name,
      proxy,
    });
  }

  async function handleSaveTunnel(
    input: TunnelFormInput & { profileId?: string },
  ) {
    if (!tunnelEditor) {
      return;
    }
    setFormBusy(true);
    setFormError(null);
    try {
      if (!isTauri()) {
        throw new Error(t("common.desktopOnly.manageTunnels"));
      }
      if (tunnelEditor.mode === "create") {
        await createProxy({
          profileId: input.profileId ?? tunnelEditor.profileId,
          name: input.name,
          type: input.type,
          localIp: input.localIp,
          localPort: input.localPort,
          remotePort: input.remotePort,
          customDomains: input.customDomains,
          subdomain: input.subdomain,
          locations: input.locations,
          secretKey: input.secretKey,
          role: input.role,
          serverName: input.serverName,
          enabled: input.enabled,
        });
      } else if (tunnelEditor.proxy) {
        await updateProxy(tunnelEditor.proxy.id, {
          name: input.name,
          localIp: input.localIp,
          localPort: input.localPort,
          remotePort: input.remotePort,
          customDomains: input.customDomains,
          subdomain: input.subdomain,
          locations: input.locations,
          secretKey: input.secretKey,
          role: input.role,
          serverName: input.serverName,
          enabled: input.enabled,
        });
      }
      await refreshWorkspace();
      setTunnelEditor(null);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : String(error));
    } finally {
      setFormBusy(false);
    }
  }

  async function handleDeleteTunnel() {
    if (!tunnelEditor?.proxy) {
      return;
    }
    setFormBusy(true);
    setFormError(null);
    try {
      await deleteProxy(tunnelEditor.proxy.id);
      await refreshWorkspace();
      setTunnelEditor(null);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : String(error));
    } finally {
      setFormBusy(false);
    }
  }

  async function handleImportRuntime(path: string) {
    setFormBusy(true);
    setFormError(null);
    setImportingRuntimePath(path);
    try {
      if (!isTauri()) {
        throw new Error(t("common.desktopOnly.importRuntime"));
      }
      await importCustomRuntime(path);
      await refreshWorkspace();
      await refreshDiscoveredRuntimes();
      setShowImportRuntime(false);
      setActiveNavigation("runtimes");
    } catch (error) {
      setFormError(error instanceof Error ? error.message : String(error));
    } finally {
      setFormBusy(false);
      setImportingRuntimePath(null);
    }
  }

  async function handleDeleteRuntime(runtime: RuntimeSummary) {
    if (runtime.source === "bundled" || runtime.profileCount > 0) {
      return;
    }
    setFormBusy(true);
    setFormError(null);
    try {
      if (!isTauri()) {
        throw new Error(t("common.desktopOnly.deleteRuntime"));
      }
      await deleteRuntime(runtime.id);
      await refreshWorkspace();
      await refreshDiscoveredRuntimes();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : String(error));
    } finally {
      setFormBusy(false);
    }
  }

  async function handleCleanupUnusedRuntimes() {
    setFormBusy(true);
    setFormError(null);
    setActionSuccess(null);
    try {
      if (!isTauri()) {
        throw new Error(t("common.desktopOnly.cleanupRuntime"));
      }
      const result = await cleanupUnusedRuntimes();
      await refreshWorkspace();
      await refreshDiscoveredRuntimes();
      if (result.deleted.length === 0) {
        setActionSuccess(result.message);
      } else {
        const freed =
          result.freedBytes >= 1024 * 1024
            ? `${(result.freedBytes / (1024 * 1024)).toFixed(1)} MB`
            : `${Math.max(1, Math.round(result.freedBytes / 1024))} KB`;
        setActionSuccess(t("runtimes.freedAbout", { message: result.message, size: freed }));
      }
    } catch (error) {
      setFormError(error instanceof Error ? error.message : String(error));
    } finally {
      setFormBusy(false);
    }
  }

  function openAddServer() {
    setFormError(null);
    setActionError(null);
    setActionSuccess(null);
    setShowAddServer(true);
  }

  function openImportToml() {
    setFormError(null);
    setActionError(null);
    setActionSuccess(null);
    setShowImportToml(true);
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setShowCommandPalette(true);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const commandItems = useMemo(
    () =>
      buildCommandItems({
        t,
        navigation,
        profiles,
        tunnels,
        bulkBusy,
        liveMode,
        onNavigate: (id) => {
          setActiveNavigation(id);
          setSidebarOpen(false);
        },
        onOpenProfile: (profile) => {
          setSelectedProfile(profile);
          setActiveNavigation("servers");
          setSidebarOpen(false);
        },
        onToggleConnection: (profile) => {
          void toggleConnection(profile);
        },
        onAddServer: openAddServer,
        onImportToml: openImportToml,
        onImportRuntime: () => {
          setFormError(null);
          setActionError(null);
          setShowImportRuntime(true);
        },
        onOfficialReleases: () => {
          setFormError(null);
          setShowOfficialReleases(true);
        },
        onRefresh: () => {
          void handleRefreshWorkspace();
        },
        onStartAll: () => {
          void startAll();
        },
        onStopAll: () => {
          void stopAll();
        },
      }),
    [
      navigation,
      profiles,
      tunnels,
      bulkBusy,
      liveMode,
      toggleConnection,
      refreshWorkspace,
      startAll,
      stopAll,
      handleRefreshWorkspace,
      t,
    ],
  );

  function renderWorkspaceFeedback() {
    return (
      <>
        {(actionError || formError) && (
          <p className="form-error" role="alert">
            {actionError || formError}
          </p>
        )}
        {actionSuccess && (
          <p className="verify-ok" role="status">
            {actionSuccess}
          </p>
        )}
        {deleteUndo && (
          <UndoBanner
            name={deleteUndo.name}
            busy={formBusy}
            onUndo={() => void handleUndoDelete()}
          />
        )}
      </>
    );
  }

  return (
    <LocaleProvider locale={appSettings.locale}>
    <div className="app-shell">
      <aside className={`sidebar ${isSidebarOpen ? "sidebar-open" : ""}`}>
        <div className="brand-lockup">
          <img
            className="brand-mark"
            src={brandLogo}
            alt=""
            width={34}
            height={34}
            aria-hidden="true"
          />
          <div>
            <strong>Frpilot</strong>
            <span>{t("common.controlCenter")}</span>
          </div>
        </div>

        <nav className="main-nav" aria-label={t("nav.aria")}>
          <span className="nav-section-label">{t("nav.workspace")}</span>
          {navigation.map((item) => {
            const Icon = item.icon;
            const active = item.id === activeNavigation;
            return (
              <button
                type="button"
                key={item.id}
                className={`nav-item ${active ? "nav-item-active" : ""}`}
                onClick={() => {
                  setActiveNavigation(item.id);
                  setSidebarOpen(false);
                }}
              >
                <Icon size={18} strokeWidth={1.75} />
                <span>{item.label}</span>
                {"badge" in item && item.badge !== undefined && <small>{item.badge}</small>}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-spacer" />

        <div className="runtime-health-card">
          <span className="runtime-health-icon">
            <Activity size={16} />
          </span>
          <div>
            <strong>{liveMode ? t("nav.liveData") : t("nav.browserPreview")}</strong>
            <span>
              {liveMode
                ? t("nav.runtimeServerCount", { runtimeCount: metrics.runtimeCount, profileCount: metrics.profileCount })
                : t("nav.sampleData")}
            </span>
          </div>
          <span className="healthy-dot" />
        </div>

        <div className="app-version">
          <span>{appInfo.appName} v{appInfo.appVersion}</span>
          <small>{appInfo.platform} · {appInfo.architecture}</small>
        </div>
      </aside>

      {isSidebarOpen && (
        <button
          className="sidebar-backdrop"
          aria-label={t("nav.close")}
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <main className="workspace">
        <header className="topbar">
          <div className="topbar-title">
            <button
              type="button"
              className="mobile-menu-button"
              onClick={() => setSidebarOpen(true)}
              aria-label={t("nav.open")}
            >
              <Menu size={19} />
            </button>
            <div>
              <span className="topbar-path">{t("nav.workspacePath", { pageTitle })}</span>
              <h1>{pageTitle}</h1>
            </div>
          </div>

          <div className="topbar-actions">
            <label className="search-box" aria-label={t("common.searchServersTunnels")}>
              <Search size={16} aria-hidden="true" />
              <input
                className="search-box-placeholder"
                value={listQuery}
                onChange={(event) => setListQuery(event.target.value)}
                placeholder={t("common.searchServersTunnels")}
              />
              <kbd
                role="button"
                tabIndex={0}
                title={t("command.openTitle")}
                onClick={() => setShowCommandPalette(true)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setShowCommandPalette(true);
                  }
                }}
              >
                {commandPaletteShortcut()}
              </kbd>
            </label>
            <button
              className="secondary-button"
              type="button"
              disabled={workspaceRefreshing}
              aria-busy={workspaceRefreshing}
              onClick={() => void handleRefreshWorkspace()}
            >
              <RefreshCcw
                size={16}
                className={workspaceRefreshing ? "icon-spin" : undefined}
              />
              {workspaceRefreshing ? t("common.refreshing") : t("common.refresh")}
            </button>
            <button
              className="primary-button"
              type="button"
              onClick={() => {
                setFormError(null);
                setShowAddServer(true);
              }}
            >
              <Plus size={17} />
              {t("common.addServer")}
            </button>
          </div>
        </header>

        {refreshNotice && (
          <div
            className={`topbar-notice topbar-notice-${refreshNotice.kind}`}
            role="status"
          >
            {refreshNotice.message}
          </div>
        )}

        <div className="workspace-scroll" key={activeNavigation}>
          {activeNavigation === "overview" && (
            <>
              <section className="network-hero">
                <div className="network-copy">
                  <span className="eyebrow">CONNECTION CONTROL</span>
                  <h2>{t("overview.heroTitle")}</h2>
                  <p>
                    {t("overview.heroBody")}
                  </p>
                  <div className="hero-actions">
                    <button
                      className="primary-button"
                      type="button"
                      disabled={bulkBusy || profiles.length === 0}
                      onClick={() => void startAll()}
                    >
                      <Play size={16} fill="currentColor" />
                      {bulkBusy ? t("overview.processing") : t("overview.startAll")}
                    </button>
                    <button
                      className="ghost-button"
                      type="button"
                      disabled={bulkBusy || profiles.length === 0}
                      onClick={() => void stopAll()}
                    >
                      <CircleStop size={16} />
                      {t("overview.stopAll")}
                    </button>
                    <button
                      className="ghost-button"
                      type="button"
                      onClick={() => {
                        setFormError(null);
                        setShowAddServer(true);
                      }}
                    >
                      <CirclePlus size={16} />
                      {t("common.addServer")}
                    </button>
                  </div>
                </div>

                <div className="connection-map" aria-label={t("overview.connectionMapAria")}>
                  <span className="map-grid" />
                  <span className="map-line map-line-a" />
                  <span className="map-line map-line-b" />
                  <span className="map-line map-line-c" />
                  <span className="map-node map-node-local">
                    <HardDriveDownload size={17} />
                    <small>LOCAL</small>
                  </span>
                  <span className="map-node map-node-relay">
                    <Gauge size={18} />
                    <small>FRPC</small>
                  </span>
                  <span className="map-node map-node-server">
                    <ServerCog size={17} />
                    <small>FRPS</small>
                  </span>
                  <span className="map-pulse map-pulse-a" />
                  <span className="map-pulse map-pulse-b" />
                  <span className="map-caption">{metrics.profileCount} PROFILE ROUTES</span>
                </div>
              </section>

              <MetricsGrid metrics={metrics} />
              {liveMode && runtimeList.length === 0 && (
                <EmptyState
                  title={t("overview.noRuntimeTitle")}
                  description={t("overview.noRuntimeDesc")}
                  actionLabel={t("overview.getOfficialFrpc")}
                  onAction={() => {
                    setActiveNavigation("runtimes");
                    setShowOfficialReleases(true);
                  }}
                  secondaryLabel={t("overview.importLocalFrpc")}
                  onSecondaryAction={() => {
                    setActiveNavigation("runtimes");
                    setShowImportRuntime(true);
                  }}
                />
              )}
              {renderWorkspaceFeedback()}
              <ServerSection
                profiles={filteredProfiles}
                busyProfileId={busyProfileId}
                onSelect={setSelectedProfile}
                onToggleConnection={toggleConnection}
                onRetry={retryConnection}
                onAdd={openAddServer}
                onImport={openImportToml}
              />
            </>
          )}

          {activeNavigation === "servers" && (
            <>
              <MetricsGrid metrics={metrics} />
              {liveMode && runtimeList.length === 0 && (
                <EmptyState
                  title={t("overview.noRuntimeTitle")}
                  description={t("overview.noRuntimeDesc")}
                  actionLabel={t("overview.getOfficialFrpc")}
                  onAction={() => {
                    setShowOfficialReleases(true);
                  }}
                  secondaryLabel={t("overview.importLocalFrpc")}
                  onSecondaryAction={() => setShowImportRuntime(true)}
                />
              )}
              {renderWorkspaceFeedback()}
              <ServerSection
                profiles={filteredProfiles}
                busyProfileId={busyProfileId}
                onSelect={setSelectedProfile}
                onToggleConnection={toggleConnection}
                onRetry={retryConnection}
                onAdd={openAddServer}
                onImport={openImportToml}
              />
              {liveMode && deletedProfiles.length > 0 && (
                <section className="page-panel deleted-profiles">
                  <div className="section-heading">
                    <div>
                      <span className="eyebrow">RECENTLY DELETED</span>
                      <h2>{t("servers.recentlyDeleted")}</h2>
                      <p>{t("servers.recentlyDeletedHint")}</p>
                    </div>
                  </div>
                  <div className="deleted-list">
                    {deletedProfiles.map((profile) => (
                      <div className="deleted-row" key={profile.id}>
                        <div>
                          <strong>{profile.name}</strong>
                          <span>
                            {profile.serverAddr}:{profile.serverPort}
                            {profile.deletedAt
                              ? ` · ${new Date(profile.deletedAt).toLocaleString()}`
                              : ""}
                          </span>
                        </div>
                        <button
                          className="secondary-button"
                          type="button"
                          disabled={formBusy}
                          onClick={() => void handleRestoreDeleted(profile.id)}
                        >
                          {t("common.restore")}
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}

          {activeNavigation === "tunnels" && (
            <section className="page-panel">
              <div className="section-heading">
                <div>
                  <span className="eyebrow">TUNNELS</span>
                  <h2>{t("tunnels.heading")}</h2>
                  <p>{t("tunnels.subtitle")}</p>
                </div>
                <button
                  className="filter-button"
                  type="button"
                  onClick={() => {
                    setFormError(null);
                    if (profiles.length === 0) {
                      setShowAddServer(true);
                      return;
                    }
                    openCreateTunnel(profiles[0]);
                  }}
                >
                  <Plus size={15} />
                  {t("tunnels.add")}
                </button>
              </div>

              {tunnels.length === 0 ? (
                <EmptyState
                  title={t("tunnels.emptyTitle")}
                  description={t("tunnels.emptyDesc")}
                  actionLabel={t("common.addServer")}
                  onAction={() => {
                    setFormError(null);
                    setShowAddServer(true);
                  }}
                />
              ) : (
                <div className="data-table" role="table" aria-label={t("tunnels.tableAria")}>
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
                      onClick={() => {
                        void (async () => {
                          if (!isTauri()) {
                            setActionError(t("common.desktopOnly.editTunnel"));
                            return;
                          }
                          try {
                            const proxy = await getProxy(tunnel.id);
                            const profile = profiles.find(
                              (item) => item.id === tunnel.profileId,
                            );
                            if (!profile) {
                              return;
                            }
                            openEditTunnel(profile, proxy);
                          } catch (error) {
                            setActionError(
                              error instanceof Error
                                ? error.message
                                : String(error),
                            );
                          }
                        })();
                      }}
                    >
                      <strong>{tunnel.name}</strong>
                      <span>{tunnel.profileName}</span>
                      <span className="protocol-chip">{tunnel.type}</span>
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
            </section>
          )}

          {activeNavigation === "logs" && (
            <LogsPanel
              profiles={profiles}
              liveMode={liveMode}
              defaultMinLevel={appSettings.logs.level}
            />
          )}

          {activeNavigation === "diagnostics" && (
            <DiagnosticsPanel
              profiles={profiles}
              runtimes={runtimeList}
              liveMode={liveMode}
              footnote={translate(appSettings.locale, "capability.footnote")}
              onOpenProfile={(profile) => setSelectedProfile(profile)}
              onOpenRuntimes={() => setActiveNavigation("runtimes")}
              onOpenLogs={() => setActiveNavigation("logs")}
              onError={setActionError}
            />
          )}

          {activeNavigation === "runtimes" && (
            <RuntimePanel
              runtimes={runtimeList}
              discovered={discoveredRuntimes}
              officialBusy={showOfficialReleases}
              discovering={discoveringRuntimes}
              scanMessage={scanMessage}
              importingPath={importingRuntimePath}
              busy={formBusy}
              error={formError || actionError}
              onImport={() => {
                setFormError(null);
                setActionError(null);
                setShowImportRuntime(true);
              }}
              onBrowseOfficial={() => {
                setFormError(null);
                setActionError(null);
                setShowOfficialReleases(true);
              }}
              onRefreshDiscovered={() => {
                refreshDiscoveredRuntimes(true).catch(() => undefined);
              }}
              onBrowseFolder={() => {
                scanFolderForRuntimes().catch(() => undefined);
              }}
              onImportDiscovered={(path) => {
                handleImportRuntime(path).catch(() => undefined);
              }}
              onDelete={(runtime) => {
                void handleDeleteRuntime(runtime);
              }}
              onCleanupUnused={() => {
                void handleCleanupUnusedRuntimes();
              }}
            />
          )}

          {activeNavigation === "settings" && (
            <section className="page-panel settings-panel">
              <div className="section-heading">
                <div>
                  <span className="eyebrow">PREFERENCES</span>
                  <h2>{t("settings.heading")}</h2>
                  <p>{t("settings.subtitle")}</p>
                </div>
              </div>
              {renderWorkspaceFeedback()}

              <div className="settings-grid">
                <label className="settings-row">
                  <div>
                    <strong>{t("settings.theme")}</strong>
                    <span>{t("settings.themeHint")}</span>
                  </div>
                  <select
                    value={normalizeTheme(appSettings.theme)}
                    aria-label={t("settings.theme")}
                    onChange={(event) =>
                      void patchSettings({
                        theme: event.target.value as ThemePreference,
                      })
                    }
                  >
                    <option value="system">{t("settings.themeSystem")}</option>
                    <option value="light">{t("settings.themeLight")}</option>
                    <option value="dark">{t("settings.themeDark")}</option>
                  </select>
                </label>
                <label className="settings-row">
                  <div>
                    <strong>{t("settings.closeWhen")}</strong>
                    <span>{t("settings.closeWhenHint")}</span>
                  </div>
                  <select
                    value={appSettings.closeBehavior}
                    aria-label={t("settings.closeAria")}
                    onChange={(event) =>
                      void patchSettings({
                        closeBehavior: event.target.value as CloseBehavior,
                      })
                    }
                  >
                    <option value="ask">{t("settings.closeAsk")}</option>
                    <option value="tray">{t("settings.closeTray")}</option>
                    <option value="quit">{t("settings.closeQuit")}</option>
                  </select>
                </label>
                <label className="settings-row">
                  <div>
                    <strong>{t("settings.launchAtLogin")}</strong>
                    <span>{t("settings.launchAtLoginHint")}</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={appSettings.launchAtLogin}
                    onChange={(event) =>
                      void patchSettings({ launchAtLogin: event.target.checked })
                    }
                  />
                </label>
                <label className="settings-row">
                  <div>
                    <strong>{t("settings.launchMinimized")}</strong>
                    <span>{t("settings.launchMinimizedHint")}</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={appSettings.launchMinimized}
                    onChange={(event) =>
                      void patchSettings({
                        launchMinimized: event.target.checked,
                      })
                    }
                  />
                </label>
                <label className="settings-row">
                  <div>
                    <strong>{t("settings.startDelay")}</strong>
                    <span>{t("settings.startDelayHint")}</span>
                  </div>
                  <input
                    className="settings-number"
                    type="number"
                    min={0}
                    max={600}
                    aria-label={t("settings.startDelayAria")}
                    value={appSettings.defaultStartDelaySeconds}
                    onChange={(event) => {
                      const value = Math.min(
                        600,
                        Math.max(0, Number(event.target.value) || 0),
                      );
                      setAppSettings((current) => ({
                        ...current,
                        defaultStartDelaySeconds: value,
                      }));
                    }}
                    onBlur={(event) => {
                      const value = Math.min(
                        600,
                        Math.max(0, Number(event.target.value) || 0),
                      );
                      void patchSettings({ defaultStartDelaySeconds: value });
                    }}
                  />
                </label>
                <label className="settings-row">
                  <div>
                    <strong>{t("settings.notifyConnected")}</strong>
                    <span>{t("settings.notifyConnectedHint")}</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={appSettings.notifications.connected}
                    onChange={(event) =>
                      void patchNotifications({ connected: event.target.checked })
                    }
                  />
                </label>
                <label className="settings-row">
                  <div>
                    <strong>{t("settings.notifyDisconnected")}</strong>
                    <span>{t("settings.notifyDisconnectedHint")}</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={appSettings.notifications.disconnected}
                    onChange={(event) =>
                      void patchNotifications({
                        disconnected: event.target.checked,
                      })
                    }
                  />
                </label>
                <label className="settings-row">
                  <div>
                    <strong>{t("settings.notifyAuthFailed")}</strong>
                    <span>{t("settings.notifyAuthFailedHint")}</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={appSettings.notifications.authFailed}
                    onChange={(event) =>
                      void patchNotifications({
                        authFailed: event.target.checked,
                      })
                    }
                  />
                </label>
                <label className="settings-row">
                  <div>
                    <strong>{translate(appSettings.locale, "settings.updateNotify")}</strong>
                    <span>{translate(appSettings.locale, "settings.updateNotifyHint")}</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={appSettings.notifications.updateAvailable}
                    onChange={(event) =>
                      void patchNotifications({
                        updateAvailable: event.target.checked,
                      })
                    }
                  />
                </label>
                <label className="settings-row">
                  <div>
                    <strong>{t("settings.logLevel")}</strong>
                    <span>{t("settings.logLevelHint")}</span>
                  </div>
                  <select
                    value={appSettings.logs.level}
                    aria-label={t("settings.logLevel")}
                    onChange={(event) =>
                      void patchSettings({
                        logs: {
                          ...appSettings.logs,
                          level: event.target.value,
                        },
                      })
                    }
                  >
                    <option value="debug">DEBUG+</option>
                    <option value="info">INFO+</option>
                    <option value="warn">WARN+</option>
                    <option value="error">ERROR</option>
                  </select>
                </label>
                <label className="settings-row">
                  <div>
                    <strong>{t("settings.logRetention")}</strong>
                    <span>{t("settings.logRetentionHint")}</span>
                  </div>
                  <input
                    className="settings-number"
                    type="number"
                    min={1}
                    max={365}
                    value={appSettings.logs.retentionDays}
                    aria-label={t("settings.logRetention")}
                    onChange={(event) =>
                      void patchSettings({
                        logs: {
                          ...appSettings.logs,
                          retentionDays: Number(event.target.value) || 14,
                        },
                      })
                    }
                  />
                </label>
                <label className="settings-row">
                  <div>
                    <strong>{t("settings.logFileSize")}</strong>
                    <span>{t("settings.logFileSizeHint")}</span>
                  </div>
                  <input
                    className="settings-number"
                    type="number"
                    min={1}
                    max={512}
                    value={appSettings.logs.maxFileSizeMb}
                    aria-label={t("settings.logFileSize")}
                    onChange={(event) =>
                      void patchSettings({
                        logs: {
                          ...appSettings.logs,
                          maxFileSizeMb: Number(event.target.value) || 20,
                        },
                      })
                    }
                  />
                </label>
                <label className="settings-row">
                  <div>
                    <strong>{t("settings.logFileCount")}</strong>
                    <span>{t("settings.logFileCountHint")}</span>
                  </div>
                  <input
                    className="settings-number"
                    type="number"
                    min={1}
                    max={50}
                    value={appSettings.logs.maxFilesPerProfile}
                    aria-label={t("settings.logFileCount")}
                    onChange={(event) =>
                      void patchSettings({
                        logs: {
                          ...appSettings.logs,
                          maxFilesPerProfile: Number(event.target.value) || 5,
                        },
                      })
                    }
                  />
                </label>
                <div className="settings-row">
                  <div>
                    <strong>{t("settings.dataDir")}</strong>
                    <span>{t("settings.dataDirHint")}</span>
                    {appInfo.appDataDir && (
                      <span className="mono-cell">{appInfo.appDataDir}</span>
                    )}
                    {folderHint && (
                      <span className="verify-ok">{folderHint}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={!liveMode || folderBusy}
                    onClick={() => {
                      setFolderBusy(true);
                      setFolderHint(null);
                      void openAppDataDir()
                        .then((opened) => {
                          setAppInfo((current) => ({
                            ...current,
                            appDataDir: opened,
                          }));
                          setFolderHint(t("settings.folderOpened"));
                          setActionError(null);
                        })
                        .catch((error) => {
                          setFolderHint(null);
                          setActionError(
                            error instanceof Error
                              ? error.message
                              : String(error),
                          );
                        })
                        .finally(() => setFolderBusy(false));
                    }}
                  >
                    {folderBusy ? t("settings.openingFolder") : t("settings.openFolder")}
                  </button>
                </div>
                <div className="settings-row">
                  <div>
                    <strong>{translate(appSettings.locale, "settings.updateCheck")}</strong>
                    <span>
                      {translate(appSettings.locale, "settings.updateCheckHint")}
                      {updateHint ? ` · ${updateHint}` : ""}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={!liveMode || updateBusy}
                    onClick={() => void handleCheckUpdate()}
                  >
                    {updateBusy
                      ? translate(appSettings.locale, "settings.updateChecking")
                      : translate(appSettings.locale, "settings.updateNow")}
                  </button>
                </div>
                <label className="settings-row">
                  <div>
                    <strong>{translate(appSettings.locale, "settings.locale")}</strong>
                    <span>{translate(appSettings.locale, "settings.localeHint")}</span>
                  </div>
                  <select
                    value={appSettings.locale === "en-US" ? "en-US" : "zh-CN"}
                    aria-label={translate(appSettings.locale, "settings.locale")}
                    onChange={(event) =>
                      void patchSettings({ locale: event.target.value })
                    }
                  >
                    <option value="zh-CN">{t("settings.localeZh")}</option>
                    <option value="en-US">English</option>
                  </select>
                </label>
              </div>
            </section>
          )}
        </div>
      </main>

      {selectedProfile && (
        <ProfileDetailDrawer
          profile={selectedProfile}
          liveMode={liveMode}
          onClose={() => setSelectedProfile(null)}
          onEdit={() => void openEditServer(selectedProfile)}
          onAddTunnel={() => openCreateTunnel(selectedProfile)}
          onEditTunnel={(proxy) => openEditTunnel(selectedProfile, proxy)}
          onViewLogs={() => {
            setSelectedProfile(null);
            setActiveNavigation("logs");
          }}
          onOpenRuntimes={() => {
            setSelectedProfile(null);
            setActiveNavigation("runtimes");
          }}
        />
      )}

      {showAddServer && (
        <AddServerModal
          busy={formBusy}
          error={formError}
          runtimes={runtimeList}
          onClose={() => setShowAddServer(false)}
          onSubmit={handleCreateServer}
        />
      )}

      {showImportToml && (
        <ImportTomlModal
          runtimes={runtimeList}
          busy={formBusy}
          error={formError}
          onClose={() => setShowImportToml(false)}
          onSubmit={handleImportToml}
        />
      )}

      {editingProfile && (
        <EditServerModal
          profile={editingProfile}
          runtimes={runtimeList}
          busy={formBusy}
          error={formError}
          onClose={() => setEditingProfile(null)}
          onSubmit={handleUpdateServer}
          onDelete={handleDeleteServer}
        />
      )}

      {tunnelEditor && (
        <TunnelModal
          mode={tunnelEditor.mode}
          profileName={tunnelEditor.profileName}
          profileId={tunnelEditor.profileId}
          profiles={profiles.map((profile) => ({
            id: profile.id,
            name: profile.name,
          }))}
          initial={
            tunnelEditor.proxy
              ? {
                  name: tunnelEditor.proxy.name,
                  type: tunnelEditor.proxy.type,
                  localIp: tunnelEditor.proxy.localIp,
                  localPort: tunnelEditor.proxy.localPort,
                  remotePort:
                    typeof tunnelEditor.proxy.options.remotePort === "number"
                      ? tunnelEditor.proxy.options.remotePort
                      : Number(tunnelEditor.proxy.options.remotePort ?? 0) ||
                        undefined,
                  customDomains: Array.isArray(
                    tunnelEditor.proxy.options.customDomains,
                  )
                    ? (tunnelEditor.proxy.options.customDomains as unknown[]).filter(
                        (item): item is string => typeof item === "string",
                      )
                    : undefined,
                  subdomain:
                    typeof tunnelEditor.proxy.options.subdomain === "string"
                      ? tunnelEditor.proxy.options.subdomain
                      : undefined,
                  locations: Array.isArray(tunnelEditor.proxy.options.locations)
                    ? (tunnelEditor.proxy.options.locations as unknown[]).filter(
                        (item): item is string => typeof item === "string",
                      )
                    : undefined,
                  secretKey:
                    typeof tunnelEditor.proxy.options.secretKey === "string"
                      ? tunnelEditor.proxy.options.secretKey
                      : undefined,
                  role:
                    tunnelEditor.proxy.options.role === "visitor"
                      ? "visitor"
                      : tunnelEditor.proxy.type === "stcp" ||
                          tunnelEditor.proxy.type === "xtcp"
                        ? "server"
                        : undefined,
                  serverName:
                    typeof tunnelEditor.proxy.options.serverName === "string"
                      ? tunnelEditor.proxy.options.serverName
                      : undefined,
                  enabled: tunnelEditor.proxy.enabled,
                }
              : undefined
          }
          busy={formBusy}
          error={formError}
          onClose={() => setTunnelEditor(null)}
          onSubmit={handleSaveTunnel}
          onDelete={
            tunnelEditor.mode === "edit" ? handleDeleteTunnel : undefined
          }
        />
      )}

      {showImportRuntime && (
        <ImportRuntimeModal
          busy={formBusy}
          error={formError}
          onClose={() => setShowImportRuntime(false)}
          onSubmit={handleImportRuntime}
        />
      )}

      {showOfficialReleases && (
        <OfficialReleasesModal
          onClose={() => setShowOfficialReleases(false)}
          onInstalled={refreshWorkspace}
        />
      )}

      {showClosePrompt && (
        <ClosePromptModal
          onCancel={() => setShowClosePrompt(false)}
          onMinimize={() => {
            setShowClosePrompt(false);
            void hideToTray();
          }}
          onQuit={() => {
            setShowClosePrompt(false);
            void quitApplication();
          }}
        />
      )}

      <CommandPalette
        open={showCommandPalette}
        onClose={() => setShowCommandPalette(false)}
        items={commandItems}
      />
    </div>
    </LocaleProvider>
  );
}

export default App;
