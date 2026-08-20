import {
  useCallback,
  useEffect,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { listen } from "@tauri-apps/api/event";
import {
  isTauri,
  recentLogs,
  restartProfile,
  startAllProfiles,
  startProfile,
  stopAllProfiles,
  stopProfile,
} from "./tauri";
import { formatError } from "./errors";
import { logStore } from "./logStore";
import { desktopOnlyMessage, translate, type MessageKey } from "../i18n";
import type {
  BatchConnectionResult,
  ConnectionSnapshot,
  LogLineEvent,
  ServerProfileSummary,
} from "../types/domain";

function tunnelStateFromSnapshot(
  snapshot: ConnectionSnapshot,
  tunnelName: string,
  fallback: ServerProfileSummary["tunnels"][number]["state"],
): ServerProfileSummary["tunnels"][number]["state"] {
  const known = snapshot.tunnelStates?.find((item) => item.name === tunnelName);
  if (
    known?.state === "online" ||
    known?.state === "offline" ||
    known?.state === "error"
  ) {
    return known.state;
  }
  if (snapshot.state === "running") {
    return "online";
  }
  if (snapshot.state === "failed") {
    return "error";
  }
  if (snapshot.state === "stopped" || snapshot.state === "stopping") {
    return "offline";
  }
  return fallback === "online" || fallback === "offline" || fallback === "error"
    ? fallback
    : "offline";
}

/** Merge a live connection snapshot into the workspace profile list (by id). */
export function applyConnectionSnapshot(
  profiles: ServerProfileSummary[],
  snapshot: ConnectionSnapshot,
): ServerProfileSummary[] {
  return profiles.map((profile) => {
    if (profile.id !== snapshot.profileId) {
      return profile;
    }
    return {
      ...profile,
      state: snapshot.state,
      lastError: snapshot.lastError ?? undefined,
      uptime: snapshot.startedAt ?? undefined,
      runtimeVersion: snapshot.runtimeVersion ?? profile.runtimeVersion,
      latency:
        snapshot.state === "running" || snapshot.state === "reconnecting"
          ? typeof snapshot.latencyMs === "number"
            ? snapshot.latencyMs
            : undefined
          : undefined,
      tunnels: profile.tunnels.map((tunnel) => ({
        ...tunnel,
        state: tunnelStateFromSnapshot(snapshot, tunnel.name, tunnel.state),
      })),
    };
  });
}

export function applyBatchResult(
  profiles: ServerProfileSummary[],
  result: BatchConnectionResult,
): ServerProfileSummary[] {
  return result.succeeded.reduce(
    (current, snapshot) => applyConnectionSnapshot(current, snapshot),
    profiles,
  );
}

function summarizeBatchFailure(
  t: (key: MessageKey, params?: Record<string, string | number>) => string,
  result: BatchConnectionResult,
): string | null {
  if (result.failed.length === 0) {
    return null;
  }
  if (result.failed.length === 1) {
    const item = result.failed[0];
    return `${item.profileName}: ${item.error}`;
  }
  return t("overview.batchFailMany", {
    n: result.failed.length,
    name: result.failed[0].profileName,
  });
}

export function useConnectionControls(
  setProfiles: Dispatch<SetStateAction<ServerProfileSummary[]>>,
  refreshWorkspace: () => Promise<void>,
  locale = "zh-CN",
) {
  const t = useCallback(
    (key: MessageKey, params?: Record<string, string | number>) =>
      translate(locale, key, params),
    [locale],
  );
  const [busyProfileId, setBusyProfileId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const toggleConnection = useCallback(
    async (profile: ServerProfileSummary) => {
      if (!isTauri()) {
        setActionError(desktopOnlyMessage(t, "controlConnection"));
        return;
      }
      setBusyProfileId(profile.id);
      setActionError(null);
      try {
        const snapshot =
          profile.state === "running" ||
          profile.state === "starting" ||
          profile.state === "reconnecting"
            ? await stopProfile(profile.id)
            : await startProfile(profile.id);
        setProfiles((current) => applyConnectionSnapshot(current, snapshot));
      } catch (error) {
        setActionError(formatError(error));
        await refreshWorkspace().catch(() => undefined);
      } finally {
        setBusyProfileId(null);
      }
    },
    [refreshWorkspace, setProfiles, t],
  );

  const retryConnection = useCallback(
    async (profile: ServerProfileSummary) => {
      if (!isTauri()) {
        setActionError(desktopOnlyMessage(t, "controlConnection"));
        return;
      }
      setBusyProfileId(profile.id);
      setActionError(null);
      try {
        const snapshot = await restartProfile(profile.id);
        setProfiles((current) => applyConnectionSnapshot(current, snapshot));
      } catch (error) {
        setActionError(formatError(error));
        await refreshWorkspace().catch(() => undefined);
      } finally {
        setBusyProfileId(null);
      }
    },
    [refreshWorkspace, setProfiles, t],
  );

  const startAll = useCallback(async () => {
    if (!isTauri()) {
      setActionError(desktopOnlyMessage(t, "controlConnection"));
      return;
    }
    setBulkBusy(true);
    setActionError(null);
    try {
      const result = await startAllProfiles();
      setProfiles((current) => applyBatchResult(current, result));
      const failure = summarizeBatchFailure(t, result);
      if (failure) {
        setActionError(failure);
      }
      await refreshWorkspace().catch(() => undefined);
    } catch (error) {
      setActionError(formatError(error));
      await refreshWorkspace().catch(() => undefined);
    } finally {
      setBulkBusy(false);
    }
  }, [refreshWorkspace, setProfiles, t]);

  const stopAll = useCallback(async () => {
    if (!isTauri()) {
      setActionError(desktopOnlyMessage(t, "controlConnection"));
      return;
    }
    setBulkBusy(true);
    setActionError(null);
    try {
      const result = await stopAllProfiles();
      setProfiles((current) => applyBatchResult(current, result));
      const failure = summarizeBatchFailure(t, result);
      if (failure) {
        setActionError(failure);
      }
      await refreshWorkspace().catch(() => undefined);
    } catch (error) {
      setActionError(formatError(error));
      await refreshWorkspace().catch(() => undefined);
    } finally {
      setBulkBusy(false);
    }
  }, [refreshWorkspace, setProfiles, t]);

  return {
    busyProfileId,
    bulkBusy,
    actionError,
    setActionError,
    toggleConnection,
    retryConnection,
    startAll,
    stopAll,
  };
}

export function useLiveConnectionEvents(
  setProfiles: Dispatch<SetStateAction<ServerProfileSummary[]>>,
  setSelectedProfile: Dispatch<SetStateAction<ServerProfileSummary | null>>,
) {
  useEffect(() => {
    if (!isTauri()) {
      return;
    }

    let disposed = false;
    const unlisteners: Array<() => void> = [];

    async function subscribe() {
      const unlistenState = await listen<{ snapshot: ConnectionSnapshot }>(
        "connection://state-changed",
        (event) => {
          if (disposed) return;
          setProfiles((current) =>
            applyConnectionSnapshot(current, event.payload.snapshot),
          );
          setSelectedProfile((current) =>
            current
              ? applyConnectionSnapshot([current], event.payload.snapshot)[0]
              : current,
          );
        },
      );
      const unlistenLog = await listen<LogLineEvent>("connection://log", (event) => {
        if (disposed) return;
        logStore.append(event.payload);
      });
      unlisteners.push(unlistenState, unlistenLog);
    }

    subscribe().catch(() => undefined);
    return () => {
      disposed = true;
      unlisteners.forEach((unlisten) => unlisten());
    };
  }, [setProfiles, setSelectedProfile]);
}

export async function loadRecentLogs(): Promise<LogLineEvent[]> {
  if (!isTauri()) {
    return [];
  }
  const logs = await recentLogs({ limit: 200 });
  logStore.setLogs(logs);
  return logs;
}

let recentLogsLoaded = false;

/** Loads persisted logs once; safe to call from Logs panel mount. */
export async function ensureRecentLogsLoaded(): Promise<void> {
  if (!isTauri() || recentLogsLoaded) {
    return;
  }
  await loadRecentLogs();
  recentLogsLoaded = true;
}
