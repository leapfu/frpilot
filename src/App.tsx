import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Boxes,
  CirclePlus,
  CircleStop,
  FileClock,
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
  TerminalSquare,
  TriangleAlert,
} from "lucide-react";
import "./App.css";
import { AddServerModal } from "./components/AddServerModal";
import { ClosePromptModal } from "./components/ClosePromptModal";
import {
  EditServerModal,
  type EditServerInput,
} from "./components/EditServerModal";
import { ImportRuntimeModal } from "./components/ImportRuntimeModal";
import { ImportTomlModal } from "./components/ImportTomlModal";
import { OfficialReleasesModal } from "./components/OfficialReleasesModal";
import { ProfileDetailDrawer } from "./components/ProfileDetailDrawer";
import { RuntimePanel } from "./components/RuntimePanel";
import { ServerCard } from "./components/ServerCard";
import {
  TunnelModal,
  type TunnelFormInput,
} from "./components/TunnelModal";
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
import { applyResolvedTheme, normalizeTheme } from "./lib/theme";
import {
  createProfile,
  createProxy,
  createTcpProxy,
  cleanupUnusedRuntimes,
  deleteProfile,
  deleteProxy,
  deleteRuntime,
  discoverSystemRuntimes,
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
  LogLineEvent,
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
  const [liveLogs, setLiveLogs] = useState<LogLineEvent[]>([]);
  const [showClosePrompt, setShowClosePrompt] = useState(false);
  const [appSettings, setAppSettings] = useState<AppSettings>({
    schemaVersion: 1,
    locale: "zh-CN",
    theme: "light",
    closeBehavior: "tray",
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
    appName: "FRPC Desktop",
    appVersion: "0.1.0",
    platform: "正在检测",
    architecture: "—",
    tauriAvailable: false,
  });

  const refreshWorkspace = useCallback(async () => {
    if (!isTauri()) {
      setProfiles(mockProfiles);
      setRuntimeList(mockRuntimes);
      setDiscoveredRuntimes([]);
      setLiveMode(false);
      return;
    }

    const [profileSummaries, runtimeSummaries, logs, settings, deleted] =
      await Promise.all([
        listProfileSummaries(),
        listRuntimeSummaries(),
        loadRecentLogs(),
        getSettings(),
        listDeletedProfiles().catch(() => [] as ServerProfile[]),
      ]);
    setProfiles(profileSummaries);
    setRuntimeList(runtimeSummaries.map(normalizeRuntime));
    setLiveLogs(logs);
    setDeletedProfiles(deleted);
    setAppSettings({
      ...settings,
      theme: normalizeTheme(settings.theme),
    });
    setLiveMode(true);
  }, []);

  const refreshDiscoveredRuntimes = useCallback(async () => {
    if (!isTauri()) {
      setDiscoveredRuntimes([]);
      return;
    }
    setDiscoveringRuntimes(true);
    try {
      const found = await discoverSystemRuntimes();
      setDiscoveredRuntimes(found);
    } catch {
      setDiscoveredRuntimes([]);
    } finally {
      setDiscoveringRuntimes(false);
    }
  }, []);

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

  useLiveConnectionEvents(setProfiles, setSelectedProfile, setLiveLogs);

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
    refreshDiscoveredRuntimes().catch(() => undefined);
  }, [activeNavigation, refreshDiscoveredRuntimes]);

  useEffect(() => {
    if (!isTauri()) {
      return;
    }
    let disposed = false;
    let unlisten: (() => void) | undefined;

    async function subscribeClosePrompt() {
      const { listen } = await import("@tauri-apps/api/event");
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

  async function handleCloseBehaviorChange(value: CloseBehavior) {
    setAppSettings((current) => ({ ...current, closeBehavior: value }));
    if (!isTauri()) {
      return;
    }
    try {
      const next = await updateSettings({ closeBehavior: value });
      setAppSettings(next);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
    }
  }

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

  const tunnels = useMemo<TunnelRow[]>(
    () =>
      profiles.flatMap((profile) =>
        profile.tunnels.map((tunnel) => ({
          ...tunnel,
          profileId: profile.id,
          profileName: profile.name,
        })),
      ),
    [profiles],
  );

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
      await createTcpProxy({
        profileId: profile.id,
        name: "ssh",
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
    if (!isTauri()) {
      setActionError("请在桌面应用中编辑服务器");
      return;
    }
    try {
      const profile = await getProfile(summary.id);
      setSelectedProfile(null);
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
    setSelectedProfile(null);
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
          enabled: input.enabled,
        });
      } else if (tunnelEditor.proxy) {
        await updateProxy(tunnelEditor.proxy.id, {
          name: input.name,
          localIp: input.localIp,
          localPort: input.localPort,
          remotePort: input.remotePort,
          customDomains: input.customDomains,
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
    try {
      if (!isTauri()) {
        throw new Error("请在桌面应用中清理运行时");
      }
      const result = await cleanupUnusedRuntimes();
      await refreshWorkspace();
      await refreshDiscoveredRuntimes();
      if (result.deleted.length === 0) {
        setActionError(result.message);
      } else {
        const freed =
          result.freedBytes >= 1024 * 1024
            ? `${(result.freedBytes / (1024 * 1024)).toFixed(1)} MB`
            : `${Math.max(1, Math.round(result.freedBytes / 1024))} KB`;
        setActionError(`${result.message}，释放约 ${freed}`);
      }
    } catch (error) {
      setFormError(error instanceof Error ? error.message : String(error));
    } finally {
      setFormBusy(false);
    }
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${isSidebarOpen ? "sidebar-open" : ""}`}>
        <div className="brand-lockup">
          <div className="brand-mark" aria-hidden="true">
            <span className="brand-node brand-node-a" />
            <span className="brand-node brand-node-b" />
            <span className="brand-node brand-node-c" />
          </div>
          <div>
            <strong>FRPC</strong>
            <span>DESKTOP</span>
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
            <label className="search-box">
              <Search size={16} />
              <input aria-label="搜索服务器或隧道" placeholder="搜索服务器或隧道" />
              <kbd>⌘ K</kbd>
            </label>
            <button
              className="secondary-button hide-small"
              type="button"
              onClick={() => refreshWorkspace().catch(() => undefined)}
            >
              <RefreshCcw size={16} />
              刷新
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
              {(actionError || formError) && (
                <p className="form-error" role="alert">
                  {actionError || formError}
                </p>
              )}
              {deleteUndo && (
                <div className="undo-banner" role="status">
                  <span>已删除服务器「{deleteUndo.name}」</span>
                  <button
                    className="filter-button compact"
                    type="button"
                    disabled={formBusy}
                    onClick={() => void handleUndoDelete()}
                  >
                    撤销
                  </button>
                </div>
              )}
              <ServerSection
                profiles={profiles}
                busyProfileId={busyProfileId}
                onSelect={setSelectedProfile}
                onToggleConnection={toggleConnection}
                onRetry={retryConnection}
                onAdd={() => {
                  setFormError(null);
                  setActionError(null);
                  setShowAddServer(true);
                }}
                onImport={() => {
                  setFormError(null);
                  setActionError(null);
                  setShowImportToml(true);
                }}
              />
            </>
          )}

          {activeNavigation === "servers" && (
            <>
              <MetricsGrid metrics={metrics} />
              {(actionError || formError) && (
                <p className="form-error" role="alert">
                  {actionError || formError}
                </p>
              )}
              {deleteUndo && (
                <div className="undo-banner" role="status">
                  <span>已删除服务器「{deleteUndo.name}」</span>
                  <button
                    className="filter-button compact"
                    type="button"
                    disabled={formBusy}
                    onClick={() => void handleUndoDelete()}
                  >
                    撤销
                  </button>
                </div>
              )}
              <ServerSection
                profiles={profiles}
                busyProfileId={busyProfileId}
                onSelect={setSelectedProfile}
                onToggleConnection={toggleConnection}
                onRetry={retryConnection}
                onAdd={() => {
                  setFormError(null);
                  setActionError(null);
                  setShowAddServer(true);
                }}
                onImport={() => {
                  setFormError(null);
                  setActionError(null);
                  setShowImportToml(true);
                }}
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
              logs={liveLogs}
              profiles={profiles}
              liveMode={liveMode}
            />
          )}

          {activeNavigation === "runtimes" && (
            <RuntimePanel
              runtimes={runtimeList}
              discovered={discoveredRuntimes}
              discovering={discoveringRuntimes}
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
                refreshDiscoveredRuntimes().catch(() => undefined);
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
                      void handleCloseBehaviorChange(
                        event.target.value as CloseBehavior,
                      )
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
                    <span>登录系统后自动打开 FRPC Desktop</span>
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
                    <strong>日志保留天数</strong>
                    <span>超过天数的磁盘日志会被清理</span>
                  </div>
                  <input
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
                <label className="settings-row">
                  <div>
                    <strong>界面语言</strong>
                    <span>当前仅中文界面</span>
                  </div>
                  <select defaultValue="zh-CN" aria-label="界面语言" disabled>
                    <option value="zh-CN">简体中文</option>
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
          onAddTunnel={() => {
            openCreateTunnel(selectedProfile);
            setSelectedProfile(null);
          }}
          onEditTunnel={(proxy) => openEditTunnel(selectedProfile, proxy)}
          onViewLogs={() => {
            setSelectedProfile(null);
            setActiveNavigation("logs");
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
    </div>
  );
}

function MetricsGrid({
  metrics,
}: {
  metrics: {
    connected: number;
    tunnelCount: number;
    onlineTunnels: number;
    errors: number;
    profileCount: number;
    runtimeCount: number;
  };
}) {
  return (
    <section className="metric-grid" aria-label="连接概览">
      <article className="metric-card">
        <span className="metric-icon metric-green"><ServerCog size={18} /></span>
        <div><strong>{metrics.connected}</strong><span>已连接服务器</span></div>
        <small>共 {metrics.profileCount} 台</small>
      </article>
      <article className="metric-card">
        <span className="metric-icon metric-blue"><Network size={18} /></span>
        <div><strong>{metrics.onlineTunnels}</strong><span>在线隧道</span></div>
        <small>共 {metrics.tunnelCount} 条</small>
      </article>
      <article className="metric-card metric-warning-card">
        <span className="metric-icon metric-orange"><TriangleAlert size={18} /></span>
        <div><strong>{metrics.errors}</strong><span>需要处理</span></div>
        <small>认证或连接异常</small>
      </article>
      <article className="metric-card">
        <span className="metric-icon metric-violet"><FileClock size={18} /></span>
        <div><strong>{metrics.runtimeCount}</strong><span>已安装版本</span></div>
        <small>可分别绑定</small>
      </article>
    </section>
  );
}

function ServerSection({
  profiles,
  busyProfileId,
  onSelect,
  onToggleConnection,
  onRetry,
  onAdd,
  onImport,
}: {
  profiles: ServerProfileSummary[];
  busyProfileId: string | null;
  onSelect: (profile: ServerProfileSummary) => void;
  onToggleConnection: (profile: ServerProfileSummary) => void;
  onRetry: (profile: ServerProfileSummary) => void;
  onAdd: () => void;
  onImport?: () => void;
}) {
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
            <button
              className="secondary-button"
              type="button"
              onClick={onImport}
            >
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

function LogsPanel({
  logs,
  profiles,
  liveMode,
}: {
  logs: LogLineEvent[];
  profiles: ServerProfileSummary[];
  liveMode: boolean;
}) {
  const [profileFilter, setProfileFilter] = useState("all");
  const [levelFilter, setLevelFilter] = useState<"all" | "info" | "warn" | "error">(
    "info",
  );
  const [search, setSearch] = useState("");
  const [paused, setPaused] = useState(false);
  const [frozenLogs, setFrozenLogs] = useState<LogLineEvent[]>([]);

  useEffect(() => {
    if (!paused) {
      setFrozenLogs(logs);
    }
  }, [logs, paused]);

  const sourceLogs = paused ? frozenLogs : logs;
  const profileName = (profileId: string) =>
    profiles.find((profile) => profile.id === profileId)?.name ?? profileId;

  const levelRank = (level: string) => {
    switch (level.toUpperCase()) {
      case "ERROR":
        return 3;
      case "WARN":
      case "WARNING":
        return 2;
      case "INFO":
        return 1;
      default:
        return 0;
    }
  };

  const minRank =
    levelFilter === "error" ? 3 : levelFilter === "warn" ? 2 : levelFilter === "info" ? 1 : 0;

  const filtered = sourceLogs.filter((entry) => {
    if (profileFilter !== "all" && entry.profileId !== profileFilter) {
      return false;
    }
    if (levelRank(entry.level) < minRank) {
      return false;
    }
    const keyword = search.trim().toLowerCase();
    if (!keyword) {
      return true;
    }
    return (
      entry.message.toLowerCase().includes(keyword) ||
      profileName(entry.profileId).toLowerCase().includes(keyword) ||
      entry.level.toLowerCase().includes(keyword)
    );
  });

  return (
    <section className="page-panel">
      <div className="section-heading">
        <div>
          <span className="eyebrow">LIVE LOGS</span>
          <h2>运行日志</h2>
          <p>
            {liveMode
              ? "实时展示 frpc 输出，敏感字段已脱敏。"
              : "浏览器预览无实时日志，请使用桌面应用。"}
          </p>
        </div>
        <button
          className="filter-button"
          type="button"
          onClick={() => setPaused((current) => !current)}
        >
          {paused ? "继续滚动" : "暂停"}
        </button>
      </div>

      <div className="log-filters">
        <label>
          <span>服务器</span>
          <select
            value={profileFilter}
            aria-label="按服务器筛选日志"
            onChange={(event) => setProfileFilter(event.target.value)}
          >
            <option value="all">全部</option>
            {profiles.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>等级</span>
          <select
            value={levelFilter}
            aria-label="按等级筛选日志"
            onChange={(event) =>
              setLevelFilter(event.target.value as "all" | "info" | "warn" | "error")
            }
          >
            <option value="all">全部</option>
            <option value="info">INFO+</option>
            <option value="warn">WARN+</option>
            <option value="error">ERROR</option>
          </select>
        </label>
        <label className="log-search">
          <span>搜索</span>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="关键词、服务器名…"
            aria-label="搜索日志"
          />
        </label>
      </div>

      <div className="log-console" aria-label="日志输出">
        {filtered.length === 0 ? (
          <div className="log-line">
            <span className="log-message">
              {sourceLogs.length === 0
                ? "暂无日志。连接服务器后会在这里出现。"
                : "没有符合当前筛选条件的日志。"}
            </span>
          </div>
        ) : (
          filtered.map((entry, index) => (
            <div
              className="log-line"
              key={`${entry.profileId}-${entry.timestamp}-${index}`}
            >
              <span className="log-time">
                {entry.timestamp.includes("T")
                  ? new Date(entry.timestamp).toLocaleTimeString("zh-CN", {
                      hour12: false,
                    })
                  : entry.timestamp}
              </span>
              <span
                className={`log-level log-level-${entry.level.toLowerCase()}`}
              >
                {entry.level}
              </span>
              <span className="log-profile">{profileName(entry.profileId)}</span>
              <span className="log-message">{entry.message}</span>
            </div>
          ))
        )}
      </div>
    </section>
  );
}

function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <div className="empty-state">
      <strong>{title}</strong>
      <p>{description}</p>
      <button className="primary-button" type="button" onClick={onAction}>
        <Plus size={16} />
        {actionLabel}
      </button>
    </div>
  );
}

export default App;
