import type { ReactNode } from "react";
import { useT } from "../i18n";
import { normalizeTheme } from "../lib/theme";
import type {
  AppInfo,
  AppSettings,
  CloseBehavior,
  ThemePreference,
} from "../types/domain";

interface SettingsPanelProps {
  settings: AppSettings;
  appInfo: AppInfo;
  liveMode: boolean;
  folderBusy: boolean;
  folderHint: string | null;
  updateBusy: boolean;
  updateHint: string | null;
  feedback?: ReactNode;
  onPatchSettings: (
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
  ) => void;
  onPatchNotifications: (patch: Partial<AppSettings["notifications"]>) => void;
  onOpenDataDir: () => void;
  onCheckUpdate: () => void;
  onDraftStartDelay: (value: number) => void;
}

export function SettingsPanel({
  settings,
  appInfo,
  liveMode,
  folderBusy,
  folderHint,
  updateBusy,
  updateHint,
  feedback,
  onPatchSettings,
  onPatchNotifications,
  onOpenDataDir,
  onCheckUpdate,
  onDraftStartDelay,
}: SettingsPanelProps) {
  const t = useT();

  return (
    <section className="page-panel settings-panel">
      <div className="surface-panel">
        <div className="page-toolbar">
          <p className="page-toolbar-hint">{t("settings.subtitle")}</p>
        </div>
        {feedback}

        <div className="settings-grid surface-flush">
          <label className="settings-row">
            <div>
              <strong>{t("settings.theme")}</strong>
              <span>{t("settings.themeHint")}</span>
            </div>
            <select
              value={normalizeTheme(settings.theme)}
              aria-label={t("settings.theme")}
              onChange={(event) =>
                onPatchSettings({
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
              value={settings.closeBehavior}
              aria-label={t("settings.closeAria")}
              onChange={(event) =>
                onPatchSettings({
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
              checked={settings.launchAtLogin}
              onChange={(event) =>
                onPatchSettings({ launchAtLogin: event.target.checked })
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
              checked={settings.launchMinimized}
              onChange={(event) =>
                onPatchSettings({ launchMinimized: event.target.checked })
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
              value={settings.defaultStartDelaySeconds}
              onChange={(event) => {
                const value = Math.min(600, Math.max(0, Number(event.target.value) || 0));
                onDraftStartDelay(value);
              }}
              onBlur={(event) => {
                const value = Math.min(600, Math.max(0, Number(event.target.value) || 0));
                onPatchSettings({ defaultStartDelaySeconds: value });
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
              checked={settings.notifications.connected}
              onChange={(event) =>
                onPatchNotifications({ connected: event.target.checked })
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
              checked={settings.notifications.disconnected}
              onChange={(event) =>
                onPatchNotifications({ disconnected: event.target.checked })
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
              checked={settings.notifications.authFailed}
              onChange={(event) =>
                onPatchNotifications({ authFailed: event.target.checked })
              }
            />
          </label>

          <label className="settings-row">
            <div>
              <strong>{t("settings.updateNotify")}</strong>
              <span>{t("settings.updateNotifyHint")}</span>
            </div>
            <input
              type="checkbox"
              checked={settings.notifications.updateAvailable}
              onChange={(event) =>
                onPatchNotifications({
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
              value={settings.logs.level}
              aria-label={t("settings.logLevel")}
              onChange={(event) =>
                onPatchSettings({
                  logs: {
                    ...settings.logs,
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
              value={settings.logs.retentionDays}
              aria-label={t("settings.logRetention")}
              onChange={(event) =>
                onPatchSettings({
                  logs: {
                    ...settings.logs,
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
              value={settings.logs.maxFileSizeMb}
              aria-label={t("settings.logFileSize")}
              onChange={(event) =>
                onPatchSettings({
                  logs: {
                    ...settings.logs,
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
              value={settings.logs.maxFilesPerProfile}
              aria-label={t("settings.logFileCount")}
              onChange={(event) =>
                onPatchSettings({
                  logs: {
                    ...settings.logs,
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
              {folderHint && <span className="verify-ok">{folderHint}</span>}
            </div>
            <button
              type="button"
              className="secondary-button"
              disabled={!liveMode || folderBusy}
              onClick={onOpenDataDir}
            >
              {folderBusy ? t("settings.openingFolder") : t("settings.openFolder")}
            </button>
          </div>

          <div className="settings-row">
            <div>
              <strong>{t("settings.updateCheck")}</strong>
              <span>
                {t("settings.updateCheckHint")}
                {updateHint ? ` · ${updateHint}` : ""}
              </span>
            </div>
            <button
              type="button"
              className="secondary-button"
              disabled={!liveMode || updateBusy}
              onClick={onCheckUpdate}
            >
              {updateBusy ? t("settings.updateChecking") : t("settings.updateNow")}
            </button>
          </div>

          <label className="settings-row">
            <div>
              <strong>{t("settings.locale")}</strong>
              <span>{t("settings.localeHint")}</span>
            </div>
            <select
              value={settings.locale === "en-US" ? "en-US" : "zh-CN"}
              aria-label={t("settings.locale")}
              onChange={(event) => onPatchSettings({ locale: event.target.value })}
            >
              <option value="zh-CN">{t("settings.localeZh")}</option>
              <option value="en-US">English</option>
            </select>
          </label>
        </div>
      </div>
    </section>
  );
}
