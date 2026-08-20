import type { AppSettings } from "../types/domain";

export const defaultAppSettings: AppSettings = {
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
};
