import { useCallback, useEffect, useState } from "react";
import { isPermissionGranted, requestPermission } from "@tauri-apps/plugin-notification";
import { defaultAppSettings } from "../lib/defaultSettings";
import { formatError } from "../lib/errors";
import { applyResolvedTheme, normalizeTheme } from "../lib/theme";
import { isTauri, updateSettings } from "../lib/tauri";
import type { AppSettings } from "../types/domain";
import type { MessageKey } from "../i18n";

type SettingsPatch = Partial<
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
>;

export function useAppSettings(
  refreshWorkspace: () => Promise<void>,
  setActionError: (message: string | null) => void,
  t: (key: MessageKey) => string,
) {
  const [appSettings, setAppSettings] = useState<AppSettings>(defaultAppSettings);
  const [updateHint, setUpdateHint] = useState<string | null>(null);
  const [updateBusy, setUpdateBusy] = useState(false);
  const [folderBusy, setFolderBusy] = useState(false);
  const [folderHint, setFolderHint] = useState<string | null>(null);

  const loadSettings = useCallback((settings: AppSettings) => {
    setAppSettings({
      ...settings,
      theme: normalizeTheme(settings.theme),
    });
  }, []);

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

  const patchNotifications = useCallback(
    async (patch: Partial<AppSettings["notifications"]>) => {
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
        setActionError(formatError(error));
        await refreshWorkspace().catch(() => undefined);
      }
    },
    [appSettings.notifications, refreshWorkspace, setActionError, t],
  );

  const patchSettings = useCallback(
    async (patch: SettingsPatch) => {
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
        setActionError(formatError(error));
        await refreshWorkspace().catch(() => undefined);
      }
    },
    [refreshWorkspace, setActionError],
  );

  const draftStartDelay = useCallback((value: number) => {
    setAppSettings((current) => ({
      ...current,
      defaultStartDelaySeconds: value,
    }));
  }, []);

  return {
    appSettings,
    setAppSettings,
    loadSettings,
    patchSettings,
    patchNotifications,
    draftStartDelay,
    updateHint,
    setUpdateHint,
    updateBusy,
    setUpdateBusy,
    folderBusy,
    setFolderBusy,
    folderHint,
    setFolderHint,
  };
}
