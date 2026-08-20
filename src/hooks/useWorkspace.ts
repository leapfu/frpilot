import { useCallback, useEffect, useMemo, useState } from "react";
import {
  runtimes as mockRuntimes,
  serverProfiles as mockProfiles,
} from "../data/mockData";
import { formatError } from "../lib/errors";
import { matchesSearch } from "../lib/format";
import { computeWorkspaceMetrics, normalizeRuntime } from "../lib/profileUtils";
import { normalizeTheme } from "../lib/theme";
import {
  getSettings,
  isTauri,
  listProfileSummaries,
  listRuntimeSummaries,
  purgeSoftDeletedProfiles,
} from "../lib/tauri";
import type { AppSettings, RuntimeSummary, ServerProfileSummary } from "../types/domain";
import type { TunnelRow } from "../components/TunnelsPanel";

interface UseWorkspaceOptions {
  listQuery: string;
  onSettingsLoaded?: (settings: AppSettings) => void;
}

export function useWorkspace({ listQuery, onSettingsLoaded }: UseWorkspaceOptions) {
  const [profiles, setProfiles] = useState<ServerProfileSummary[]>(() =>
    isTauri() ? [] : mockProfiles,
  );
  const [runtimeList, setRuntimeList] = useState<RuntimeSummary[]>(() =>
    isTauri() ? [] : mockRuntimes,
  );
  const [liveMode, setLiveMode] = useState(false);
  const [selectedProfile, setSelectedProfile] = useState<ServerProfileSummary | null>(
    null,
  );
  const [workspaceRefreshing, setWorkspaceRefreshing] = useState(false);
  const [refreshNotice, setRefreshNotice] = useState<{
    kind: "ok" | "err";
    message: string;
  } | null>(null);

  const refreshWorkspace = useCallback(async () => {
    if (!isTauri()) {
      setProfiles(mockProfiles);
      setRuntimeList(mockRuntimes);
      setLiveMode(false);
      return;
    }

    try {
      const [profileSummaries, runtimeSummaries, settings] = await Promise.all([
        listProfileSummaries(),
        listRuntimeSummaries(),
        getSettings(),
        purgeSoftDeletedProfiles().catch(() => undefined),
      ]);
      setProfiles(profileSummaries);
      setSelectedProfile((current) => {
        if (!current) {
          return null;
        }
        return profileSummaries.find((profile) => profile.id === current.id) ?? null;
      });
      setRuntimeList(runtimeSummaries.map(normalizeRuntime));
      const normalizedSettings = {
        ...settings,
        theme: normalizeTheme(settings.theme),
      };
      onSettingsLoaded?.(normalizedSettings);
      setLiveMode(true);
    } catch {
      // Initial load errors surface via actionError on refresh.
    }
  }, [onSettingsLoaded]);

  useEffect(() => {
    if (!refreshNotice) {
      return;
    }
    const timer = window.setTimeout(() => setRefreshNotice(null), 2500);
    return () => window.clearTimeout(timer);
  }, [refreshNotice]);

  const metrics = useMemo(
    () => computeWorkspaceMetrics(profiles, runtimeList.length),
    [profiles, runtimeList.length],
  );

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

  return {
    profiles,
    setProfiles,
    runtimeList,
    liveMode,
    selectedProfile,
    setSelectedProfile,
    workspaceRefreshing,
    setWorkspaceRefreshing,
    refreshNotice,
    setRefreshNotice,
    refreshWorkspace,
    metrics,
    filteredProfiles,
    tunnels,
  };
}

export function useWorkspaceRefresh(options: {
  workspaceRefreshing: boolean;
  setWorkspaceRefreshing: (value: boolean) => void;
  setRefreshNotice: (value: { kind: "ok" | "err"; message: string } | null) => void;
  refreshWorkspace: () => Promise<void>;
  refreshDiscoveredRuntimes?: () => Promise<void>;
  activeNavigation: string;
  setActionError: (message: string | null) => void;
  setActionSuccess: (message: string | null) => void;
  t: (key: string) => string;
}) {
  const {
    workspaceRefreshing,
    setWorkspaceRefreshing,
    setRefreshNotice,
    refreshWorkspace,
    refreshDiscoveredRuntimes,
    activeNavigation,
    setActionError,
    setActionSuccess,
    t,
  } = options;

  return useCallback(async () => {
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
        await refreshDiscoveredRuntimes?.();
      }
      setRefreshNotice({
        kind: "ok",
        message: isTauri() ? t("common.workspaceRefreshed") : t("common.previewReset"),
      });
    } catch (error) {
      const message = formatError(error);
      setRefreshNotice({ kind: "err", message });
      setActionError(message);
    } finally {
      setWorkspaceRefreshing(false);
    }
  }, [
    activeNavigation,
    refreshDiscoveredRuntimes,
    refreshWorkspace,
    setActionError,
    setActionSuccess,
    setRefreshNotice,
    setWorkspaceRefreshing,
    t,
    workspaceRefreshing,
  ]);
}
