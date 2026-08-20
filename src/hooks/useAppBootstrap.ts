import { useEffect } from "react";
import { listen } from "@tauri-apps/api/event";
import { isPermissionGranted, requestPermission } from "@tauri-apps/plugin-notification";
import { getAppInfo, isTauri, nudgeConnections } from "../lib/tauri";
import type { AppInfo } from "../types/domain";

export function useAppBootstrap(options: {
  refreshWorkspace: () => Promise<void>;
  setAppInfo: React.Dispatch<React.SetStateAction<AppInfo>>;
  onCloseRequested: () => void;
}) {
  const { refreshWorkspace, setAppInfo, onCloseRequested } = options;

  useEffect(() => {
    getAppInfo()
      .then(setAppInfo)
      .catch(() => undefined);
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
  }, [refreshWorkspace, setAppInfo]);

  useEffect(() => {
    if (!isTauri()) {
      return;
    }
    let disposed = false;
    let unlisten: (() => void) | undefined;

    async function subscribeClosePrompt() {
      unlisten = await listen("app://close-requested", () => {
        if (!disposed) {
          onCloseRequested();
        }
      });
    }

    subscribeClosePrompt().catch(() => undefined);
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [onCloseRequested]);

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
}

export function useCommandPaletteShortcut(onOpen: () => void) {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        onOpen();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onOpen]);
}
