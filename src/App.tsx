import { useCallback, useEffect, useMemo, useState } from "react";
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
import {
  createProfile,
  createProxy,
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
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: "overview", label: "概览", icon: LayoutDashboard },
  { id: "servers", label: "服务器", icon: ServerCog },
  { id: "tunnels", label: "隧道", icon: Network },
  { id: "logs", label: "日志", icon: TerminalSquare },
  { id: "diagnostics", label: "诊断", icon: Stethoscope },
  { id: "runtimes", label: "运行时", icon: Boxes },
  { id: "settings", label: "设置", icon: Settings },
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
  const [appInfo, setAppInfo] = useState<AppInfo>({
    appName: "Frpilot",
    appVersion: "0.1.0",
    platform: "正在检测",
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
      deep ? "正在深度扫描（常见目录 + 用户主目录）…" : "正在快速扫描常见目录…",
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
      setFormError("请在桌面应用中选择文件夹扫描");
      return;
    }
    setFormError(null);
    try {
      const { open } = await import("@tauri-apps/plugin-dialog");
      const selected = await open({
        directory: true,
        multiple: false,
        title: "选择可能包含 frpc 的文件夹",
      });
      if (!selected || Array.isArray(selected)) {
        return;
      }
      setDiscoveringRuntimes(true);
      setScanMessage("正在扫描所选文件夹…");
      await new Promise<void>((resolve) => {
        window.requestAnimationFrame(() => resolve());
      });
      const found = await discoverRuntimesInFolder(selected);
      setDiscoveredRuntimes((current) => mergeDiscoveredRuntimes(current, found));
      if (found.length === 0) {
        setFormError("所选文件夹内未发现可用的 frpc 可执行文件");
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
        message: isTauri() ? "工作区已刷新" : "浏览器预览 · 已重置样例数据",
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
  } = useConnectionControls(setProfiles, refreshWorkspace);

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
        setActionError("系统通知权限未授予，请在系统设置中允许后重试");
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
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
      await refreshWorkspace().catch(() => undefined);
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
    if (item.id === "servers") {
      return { ...item, badge: metrics.profileCount };
    }
    if (item.id === "tunnels") {
      return { ...item, badge: metrics.tunnelCount };
    }
    if (item.id === "runtimes") {
      return { ...item, badge: metrics.runtimeCount };
    }
    return item;
  });

  const pageTitle = navigation.find((item) => item.id === activeNavigation)?.label ?? "概览";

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
        throw new Error("请在桌面应用中添加服务器（浏览器预览仅展示样例数据）");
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
        throw new Error("请在桌面应用中导入配置");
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
      setActionError("请在桌面应用中编辑服务器");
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
        throw new Error("请在桌面应用中撤销删除");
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
        throw new Error("请在桌面应用中恢复服务器");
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
        throw new Error("请在桌面应用中管理隧道");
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
        throw new Error("请在桌面应用中导入运行时");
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
        throw new Error("请在桌面应用中删除运行时");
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
        throw new Error("请在桌面应用中清理运行时");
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
        setActionSuccess(`${result.message}，释放约 ${freed}`);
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
        navigation: navigationBase,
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
      profiles,
      tunnels,
      bulkBusy,
      liveMode,
      toggleConnection,
      refreshWorkspace,
      startAll,
      stopAll,
      handleRefreshWorkspace,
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
            <span>控制中心</span>
          </div>
        </div>

        <nav className="main-nav" aria-label="主导航">
          <span className="nav-section-label">工作区</span>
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
            <strong>{liveMode ? "已连接本地数据" : "浏览器预览"}</strong>
            <span>
              {liveMode
                ? `${metrics.runtimeCount} 个运行时 · ${metrics.profileCount} 台服务器`
                : "样例数据"}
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
          aria-label="关闭导航"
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
              aria-label="打开导航"
            >
              <Menu size={19} />
            </button>
            <div>
              <span className="topbar-path">工作区 / {pageTitle}</span>
              <h1>{pageTitle}</h1>
            </div>
          </div>

          <div className="topbar-actions">
            <label className="search-box" aria-label="搜索服务器或隧道">
              <Search size={16} aria-hidden="true" />
              <input
                className="search-box-placeholder"
                value={listQuery}
                onChange={(event) => setListQuery(event.target.value)}
                placeholder="搜索服务器或隧道"
              />
              <kbd
                role="button"
                tabIndex={0}
                title="打开命令面板"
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
              {workspaceRefreshing ? "刷新中…" : "刷新"}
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
              添加服务器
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
                  <h2>内网服务，一眼掌控。</h2>
                  <p>
                    每台服务器独立运行、独立选版本。配置在启动前验证，连接异常直接告诉你怎么修。
                  </p>
                  <div className="hero-actions">
                    <button
                      className="primary-button"
                      type="button"
                      disabled={bulkBusy || profiles.length === 0}
                      onClick={() => void startAll()}
                    >
                      <Play size={16} fill="currentColor" />
                      {bulkBusy ? "处理中…" : "启动全部"}
                    </button>
                    <button
                      className="ghost-button"
                      type="button"
                      disabled={bulkBusy || profiles.length === 0}
                      onClick={() => void stopAll()}
                    >
                      <CircleStop size={16} />
                      停止全部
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
                      添加服务器
                    </button>
                  </div>
                </div>

                <div className="connection-map" aria-label="连接状态示意图">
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
                  title="还没有可用的 frpc 运行时"
                  description="先下载官方版本或导入本机 frpc，才能验证配置并启动连接。"
                  actionLabel="获取官方 frpc"
                  onAction={() => {
                    setActiveNavigation("runtimes");
                    setShowOfficialReleases(true);
                  }}
                  secondaryLabel="导入本机 frpc"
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
                  title="还没有可用的 frpc 运行时"
                  description="先下载官方版本或导入本机 frpc，才能验证配置并启动连接。"
                  actionLabel="获取官方 frpc"
                  onAction={() => {
                    setShowOfficialReleases(true);
                  }}
                  secondaryLabel="导入本机 frpc"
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
                      <h2>最近删除</h2>
                      <p>软删除的服务器可恢复，Token 与隧道会一并还原。</p>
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
                          恢复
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
                  <h2>全部隧道</h2>
                  <p>跨服务器查看本地端口到公网入口的映射关系。</p>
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
                  添加隧道
                </button>
              </div>

              {tunnels.length === 0 ? (
                <EmptyState
                  title="还没有隧道"
                  description="先添加服务器，或创建 TCP / UDP / HTTP / HTTPS 隧道。"
                  actionLabel="添加服务器"
                  onAction={() => {
                    setFormError(null);
                    setShowAddServer(true);
                  }}
                />
              ) : (
                <div className="data-table" role="table" aria-label="隧道列表">
                  <div className="data-row data-header" role="row">
                    <span>名称</span>
                    <span>服务器</span>
                    <span>类型</span>
                    <span>本地</span>
                    <span>公网</span>
                    <span>状态</span>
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
                            setActionError("请在桌面应用中编辑隧道");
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
                          ? "在线"
                          : tunnel.state === "error"
                            ? "异常"
                            : "离线"}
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
                  <h2>应用设置</h2>
                  <p>开机启动、最小化与延迟连接会写入本地设置并立即生效。</p>
                </div>
              </div>
              {renderWorkspaceFeedback()}

              <div className="settings-grid">
                <label className="settings-row">
                  <div>
                    <strong>外观主题</strong>
                    <span>浅色、深色，或跟随系统</span>
                  </div>
                  <select
                    value={normalizeTheme(appSettings.theme)}
                    aria-label="外观主题"
                    onChange={(event) =>
                      void patchSettings({
                        theme: event.target.value as ThemePreference,
                      })
                    }
                  >
                    <option value="system">跟随系统</option>
                    <option value="light">浅色</option>
                    <option value="dark">深色</option>
                  </select>
                </label>
                <label className="settings-row">
                  <div>
                    <strong>关闭窗口时</strong>
                    <span>保持后台运行或直接退出</span>
                  </div>
                  <select
                    value={appSettings.closeBehavior}
                    aria-label="关闭窗口行为"
                    onChange={(event) =>
                      void patchSettings({
                        closeBehavior: event.target.value as CloseBehavior,
                      })
                    }
                  >
                    <option value="ask">每次询问</option>
                    <option value="tray">最小化到托盘</option>
                    <option value="quit">退出应用</option>
                  </select>
                </label>
                <label className="settings-row">
                  <div>
                    <strong>开机启动</strong>
                    <span>登录系统后自动打开 Frpilot</span>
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
                    <strong>启动时最小化</strong>
                    <span>启动后隐藏主窗口，仅保留托盘</span>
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
                    <strong>启动后延迟连接</strong>
                    <span>全局等待秒数，再启动已开启自动连接的服务器</span>
                  </div>
                  <input
                    className="settings-number"
                    type="number"
                    min={0}
                    max={600}
                    aria-label="启动后延迟连接秒数"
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
                    <strong>连接成功通知</strong>
                    <span>连接建立或重连成功时提醒</span>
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
                    <strong>断开 / 异常通知</strong>
                    <span>意外断开或进入自动重连时提醒</span>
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
                    <strong>认证失败通知</strong>
                    <span>令牌或鉴权失败等永久错误时提醒</span>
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
                    <strong>日志最低级别</strong>
                    <span>日志页默认只显示该级别及以上的条目</span>
                  </div>
                  <select
                    value={appSettings.logs.level}
                    aria-label="日志最低级别"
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
                    <strong>日志保留天数</strong>
                    <span>超过天数的磁盘日志会被清理</span>
                  </div>
                  <input
                    className="settings-number"
                    type="number"
                    min={1}
                    max={365}
                    value={appSettings.logs.retentionDays}
                    aria-label="日志保留天数"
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
                    <strong>单文件大小上限 (MB)</strong>
                    <span>超过后按日期分片轮转</span>
                  </div>
                  <input
                    className="settings-number"
                    type="number"
                    min={1}
                    max={512}
                    value={appSettings.logs.maxFileSizeMb}
                    aria-label="日志单文件大小上限"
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
                    <strong>每服务器保留文件数</strong>
                    <span>超出数量的旧日志自动删除</span>
                  </div>
                  <input
                    className="settings-number"
                    type="number"
                    min={1}
                    max={50}
                    value={appSettings.logs.maxFilesPerProfile}
                    aria-label="每服务器日志文件数"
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
                    <strong>数据目录</strong>
                    <span>配置、运行时、日志与备份所在位置</span>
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
                          setFolderHint("已打开文件夹");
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
                    {folderBusy ? "打开中…" : "打开文件夹"}
                  </button>
                </div>
                <div className="settings-row">
                  <div>
                    <strong>界面语言</strong>
                    <span>当前仅简体中文；英文界面将在后续版本提供</span>
                  </div>
                  <span className="settings-static-value" aria-label="界面语言">
                    简体中文
                  </span>
                </div>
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
  );
}

export default App;
