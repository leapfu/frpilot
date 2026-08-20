import { useCallback } from "react";
import type { EditServerInput } from "../components/EditServerModal";
import type { TunnelFormInput } from "../components/TunnelModal";
import type { TunnelRow } from "../components/TunnelsPanel";
import { formatError } from "../lib/errors";
import { isProfileLive, proxyToTunnelFormInitial } from "../lib/profileUtils";
import {
  createProfile,
  createProxy,
  deleteProfile,
  deleteProxy,
  deleteRuntime,
  getProfile,
  getProxy,
  importCustomRuntime,
  importProfileToml,
  isTauri,
  restartProfile,
  setProfileToken,
  stopProfile,
  switchProfileRuntime,
  updateProfile,
  updateProxy,
} from "../lib/tauri";
import type {
  NavigationId,
  RuntimePolicy,
  RuntimeSummary,
  ServerProfileSummary,
} from "../types/domain";
import { desktopOnlyMessage, type MessageKey } from "../i18n";
import type { ModalState } from "./useModals";

interface UseProfileActionsOptions {
  profiles: ServerProfileSummary[];
  modal: ModalState;
  setFormBusy: (busy: boolean) => void;
  setModalError: (message: string | null) => void;
  setActionError: (message: string | null) => void;
  setActionSuccess: (message: string | null) => void;
  setPanelError: (message: string | null) => void;
  setPendingReconnect: (value: { profileId: string; profileName: string } | null) => void;
  setSelectedProfile: (profile: ServerProfileSummary | null) => void;
  setImportingRuntimePath: (path: string | null) => void;
  refreshWorkspace: () => Promise<void>;
  refreshDiscoveredRuntimes: () => Promise<void>;
  closeModal: () => void;
  openModal: (next: Exclude<ModalState, { kind: "closed" }>) => void;
  clearModalError: () => void;
  setActiveNavigation: (id: NavigationId) => void;
  t: (key: MessageKey, params?: Record<string, string | number>) => string;
}

export function useProfileActions(options: UseProfileActionsOptions) {
  const {
    profiles,
    modal,
    setFormBusy,
    setModalError,
    setActionError,
    setActionSuccess,
    setPanelError,
    setPendingReconnect,
    setSelectedProfile,
    setImportingRuntimePath,
    refreshWorkspace,
    refreshDiscoveredRuntimes,
    closeModal,
    openModal,
    clearModalError,
    setActiveNavigation,
    t,
  } = options;

  const editingProfile = modal.kind === "editServer" ? modal.profile : null;
  const tunnelEditor = modal.kind === "tunnel" ? modal : null;

  const openAddServer = useCallback(() => {
    clearModalError();
    setActionError(null);
    setActionSuccess(null);
    openModal({ kind: "addServer" });
  }, [clearModalError, openModal, setActionError, setActionSuccess]);

  const openImportToml = useCallback(() => {
    clearModalError();
    setActionError(null);
    setActionSuccess(null);
    openModal({ kind: "importToml" });
  }, [clearModalError, openModal, setActionError, setActionSuccess]);

  const openCreateTunnel = useCallback(
    (summary: ServerProfileSummary) => {
      clearModalError();
      openModal({
        kind: "tunnel",
        mode: "create",
        profileId: summary.id,
        profileName: summary.name,
      });
    },
    [clearModalError, openModal],
  );

  const openCreateTunnelFromList = useCallback(() => {
    if (profiles.length === 0) {
      openAddServer();
      return;
    }
    openCreateTunnel(profiles[0]);
  }, [openAddServer, openCreateTunnel, profiles]);

  const openEditTunnel = useCallback(
    (
      summary: ServerProfileSummary,
      proxy: Parameters<typeof proxyToTunnelFormInitial>[0],
    ) => {
      clearModalError();
      openModal({
        kind: "tunnel",
        mode: "edit",
        profileId: summary.id,
        profileName: summary.name,
        proxy,
      });
    },
    [clearModalError, openModal],
  );

  const stopProfileSafe = useCallback(async (profileId: string) => {
    try {
      await stopProfile(profileId);
    } catch {
      // ignore stop errors when deleting
    }
  }, []);

  const applyTunnelReconnect = useCallback(
    async (profileId: string, profileName: string, reconnect?: boolean) => {
      if (!reconnect) {
        setPendingReconnect({ profileId, profileName });
        return;
      }
      await restartProfile(profileId);
      await refreshWorkspace();
      setPendingReconnect(null);
      setActionSuccess(t("tunnels.reconnected", { name: profileName }));
    },
    [refreshWorkspace, setActionSuccess, setPendingReconnect, t],
  );

  const handleCreateServer = useCallback(
    async (input: {
      name: string;
      serverAddr: string;
      serverPort: number;
      token: string;
      runtimePolicy: RuntimePolicy;
      runtimeId: string | null;
    }) => {
      setFormBusy(true);
      setModalError(null);
      try {
        if (!isTauri()) {
          throw new Error(desktopOnlyMessage(t, "addServer"));
        }
        await createProfile({
          name: input.name,
          serverAddr: input.serverAddr,
          serverPort: input.serverPort,
          token: input.token,
          runtimePolicy: input.runtimePolicy,
          runtimeId: input.runtimeId,
        });
        await refreshWorkspace();
        closeModal();
        setActiveNavigation("servers");
      } catch (error) {
        setModalError(formatError(error));
      } finally {
        setFormBusy(false);
      }
    },
    [closeModal, refreshWorkspace, setActiveNavigation, setFormBusy, setModalError, t],
  );

  const handleImportToml = useCallback(
    async (input: {
      content: string;
      name: string;
      applyToken: boolean;
      runtimePolicy: RuntimePolicy;
      runtimeId: string | null;
    }) => {
      setFormBusy(true);
      setModalError(null);
      try {
        if (!isTauri()) {
          throw new Error(desktopOnlyMessage(t, "importToml"));
        }
        await importProfileToml({
          content: input.content,
          name: input.name || null,
          applyToken: input.applyToken,
          runtimePolicy: input.runtimePolicy,
          runtimeId: input.runtimeId,
        });
        await refreshWorkspace();
        closeModal();
        setActiveNavigation("servers");
      } catch (error) {
        setModalError(formatError(error));
      } finally {
        setFormBusy(false);
      }
    },
    [closeModal, refreshWorkspace, setActiveNavigation, setFormBusy, setModalError, t],
  );

  const openEditServer = useCallback(
    async (summary: ServerProfileSummary) => {
      clearModalError();
      setSelectedProfile(null);
      if (!isTauri()) {
        setActionError(desktopOnlyMessage(t, "editServer"));
        return;
      }
      try {
        const profile = await getProfile(summary.id);
        openModal({ kind: "editServer", profile });
      } catch (error) {
        setActionError(formatError(error));
      }
    },
    [clearModalError, openModal, setActionError, setSelectedProfile, t],
  );

  const handleUpdateServer = useCallback(
    async (input: EditServerInput) => {
      if (!editingProfile) {
        return;
      }
      setFormBusy(true);
      setModalError(null);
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
            setModalError(result.message);
            return;
          }
          setActionError(null);
        } else {
          await refreshWorkspace();
        }
        closeModal();
      } catch (error) {
        setModalError(formatError(error));
      } finally {
        setFormBusy(false);
      }
    },
    [
      closeModal,
      editingProfile,
      refreshWorkspace,
      setActionError,
      setFormBusy,
      setModalError,
    ],
  );

  const handleDeleteServer = useCallback(async () => {
    if (!editingProfile) {
      return;
    }
    const deletedId = editingProfile.id;
    setFormBusy(true);
    setModalError(null);
    try {
      if (profiles.find((item) => item.id === deletedId)?.state === "running") {
        await stopProfileSafe(deletedId);
      }
      await deleteProfile(deletedId);
      await refreshWorkspace();
      closeModal();
      setSelectedProfile(null);
    } catch (error) {
      setModalError(formatError(error));
    } finally {
      setFormBusy(false);
    }
  }, [
    closeModal,
    editingProfile,
    profiles,
    refreshWorkspace,
    setFormBusy,
    setModalError,
    setSelectedProfile,
    stopProfileSafe,
  ]);

  const handleEditTunnelRow = useCallback(
    async (tunnel: TunnelRow) => {
      if (!isTauri()) {
        setActionError(desktopOnlyMessage(t, "editTunnel"));
        return;
      }
      try {
        const proxy = await getProxy(tunnel.id);
        const profile = profiles.find((item) => item.id === tunnel.profileId);
        if (!profile) {
          return;
        }
        openEditTunnel(profile, proxy);
      } catch (error) {
        setActionError(formatError(error));
      }
    },
    [openEditTunnel, profiles, setActionError, t],
  );

  const handlePendingReconnectNow = useCallback(
    async (pending: { profileId: string; profileName: string }) => {
      setFormBusy(true);
      setActionError(null);
      try {
        await restartProfile(pending.profileId);
        await refreshWorkspace();
        setActionSuccess(t("tunnels.reconnected", { name: pending.profileName }));
        setPendingReconnect(null);
      } catch (error) {
        setActionError(formatError(error));
      } finally {
        setFormBusy(false);
      }
    },
    [
      refreshWorkspace,
      setActionError,
      setActionSuccess,
      setFormBusy,
      setPendingReconnect,
      t,
    ],
  );

  const handleSaveTunnel = useCallback(
    async (input: TunnelFormInput & { profileId?: string; reconnect?: boolean }) => {
      if (!tunnelEditor) {
        return;
      }
      setFormBusy(true);
      setModalError(null);
      try {
        if (!isTauri()) {
          throw new Error(desktopOnlyMessage(t, "manageTunnels"));
        }
        const profileId = input.profileId ?? tunnelEditor.profileId;
        const profile = profiles.find((item) => item.id === profileId);
        const wasLive = profile ? isProfileLive(profile) : false;
        if (tunnelEditor.mode === "create") {
          await createProxy({
            profileId,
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
        closeModal();
        if (wasLive && profile) {
          await applyTunnelReconnect(profile.id, profile.name, input.reconnect);
        }
      } catch (error) {
        setModalError(formatError(error));
      } finally {
        setFormBusy(false);
      }
    },
    [
      applyTunnelReconnect,
      closeModal,
      profiles,
      refreshWorkspace,
      setFormBusy,
      setModalError,
      t,
      tunnelEditor,
    ],
  );

  const handleDeleteTunnel = useCallback(
    async (options?: { reconnect?: boolean }) => {
      if (!tunnelEditor?.proxy) {
        return;
      }
      setFormBusy(true);
      setModalError(null);
      try {
        const profile = profiles.find((item) => item.id === tunnelEditor.profileId);
        const wasLive = profile ? isProfileLive(profile) : false;
        await deleteProxy(tunnelEditor.proxy.id);
        await refreshWorkspace();
        closeModal();
        if (wasLive && profile) {
          await applyTunnelReconnect(profile.id, profile.name, options?.reconnect);
        }
      } catch (error) {
        setModalError(formatError(error));
      } finally {
        setFormBusy(false);
      }
    },
    [
      applyTunnelReconnect,
      closeModal,
      profiles,
      refreshWorkspace,
      setFormBusy,
      setModalError,
      tunnelEditor,
    ],
  );

  const handleImportRuntime = useCallback(
    async (path: string) => {
      setFormBusy(true);
      setModalError(null);
      setImportingRuntimePath(path);
      try {
        if (!isTauri()) {
          throw new Error(desktopOnlyMessage(t, "importRuntime"));
        }
        await importCustomRuntime(path);
        await refreshWorkspace();
        await refreshDiscoveredRuntimes();
        closeModal();
        setActiveNavigation("runtimes");
      } catch (error) {
        setModalError(formatError(error));
      } finally {
        setFormBusy(false);
        setImportingRuntimePath(null);
      }
    },
    [
      closeModal,
      refreshDiscoveredRuntimes,
      refreshWorkspace,
      setActiveNavigation,
      setFormBusy,
      setImportingRuntimePath,
      setModalError,
      t,
    ],
  );

  const handleDeleteRuntime = useCallback(
    async (runtime: RuntimeSummary) => {
      if (runtime.source === "bundled" || runtime.profileCount > 0) {
        return;
      }
      setFormBusy(true);
      setPanelError(null);
      try {
        if (!isTauri()) {
          throw new Error(desktopOnlyMessage(t, "deleteRuntime"));
        }
        await deleteRuntime(runtime.id);
        await refreshWorkspace();
        await refreshDiscoveredRuntimes();
      } catch (error) {
        setPanelError(formatError(error));
      } finally {
        setFormBusy(false);
      }
    },
    [refreshDiscoveredRuntimes, refreshWorkspace, setFormBusy, setPanelError, t],
  );

  return {
    editingProfile,
    tunnelEditor,
    openAddServer,
    openImportToml,
    openCreateTunnel,
    openCreateTunnelFromList,
    openEditTunnel,
    openEditServer,
    handleCreateServer,
    handleImportToml,
    handleUpdateServer,
    handleDeleteServer,
    handleEditTunnelRow,
    handlePendingReconnectNow,
    handleSaveTunnel,
    handleDeleteTunnel,
    handleImportRuntime,
    handleDeleteRuntime,
    proxyToTunnelFormInitial,
  };
}
