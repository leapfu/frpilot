import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Menu, RefreshCcw, Search } from "lucide-react";
import brandLogo from "../../branding/frpilot-logo.png";
import { useT } from "../i18n";
import type { AppInfo, NavigationId } from "../types/domain";
import { commandPaletteShortcut } from "../lib/commandPaletteShortcut";

export interface AppNavItem {
  id: NavigationId;
  icon: LucideIcon;
  label: string;
  badge?: number;
}

interface AppLayoutProps {
  navigation: AppNavItem[];
  activeNavigation: NavigationId;
  pageTitle: string;
  appInfo: AppInfo;
  isSidebarOpen: boolean;
  listQuery: string;
  showSearch: boolean;
  workspaceRefreshing: boolean;
  refreshNotice: { kind: "ok" | "err"; message: string } | null;
  pendingReconnect: { profileId: string; profileName: string } | null;
  formBusy: boolean;
  liveMode: boolean;
  metrics: {
    connected: number;
    profileCount: number;
    onlineTunnels: number;
    errors: number;
  };
  onNavigate: (id: NavigationId) => void;
  onSidebarOpen: () => void;
  onSidebarClose: () => void;
  onListQueryChange: (query: string) => void;
  onOpenCommandPalette: () => void;
  onRefresh: () => void;
  onDismissReconnect: () => void;
  onReconnectNow: () => void;
  children: ReactNode;
  overlays?: ReactNode;
}

export function AppLayout({
  navigation,
  activeNavigation,
  pageTitle,
  appInfo,
  isSidebarOpen,
  listQuery,
  showSearch,
  workspaceRefreshing,
  refreshNotice,
  pendingReconnect,
  formBusy,
  liveMode,
  metrics,
  onNavigate,
  onSidebarOpen,
  onSidebarClose,
  onListQueryChange,
  onOpenCommandPalette,
  onRefresh,
  onDismissReconnect,
  onReconnectNow,
  children,
  overlays,
}: AppLayoutProps) {
  const t = useT();
  return (
    <div className="app-shell">
      <aside className={`sidebar ${isSidebarOpen ? "sidebar-open" : ""}`}>
        <div className="brand-lockup">
          <img
            className="brand-mark"
            src={brandLogo}
            alt=""
            width={28}
            height={28}
            aria-hidden="true"
          />
          <div>
            <strong>Frpilot</strong>
          </div>
        </div>

        <nav className="main-nav" aria-label={t("nav.aria")}>
          {navigation.map((item) => {
            const Icon = item.icon;
            const active = item.id === activeNavigation;
            return (
              <button
                type="button"
                key={item.id}
                className={`nav-item ${active ? "nav-item-active" : ""}`}
                onClick={() => onNavigate(item.id)}
              >
                <Icon size={16} strokeWidth={1.75} />
                <span>{item.label}</span>
                {item.badge !== undefined && <small>{item.badge}</small>}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-spacer" />

        <div className="sidebar-footer">
          <div className="app-version">
            <span>
              {appInfo.appName} v{appInfo.appVersion}
            </span>
            <small>
              {appInfo.platform} · {appInfo.architecture}
            </small>
          </div>
        </div>
      </aside>

      {isSidebarOpen && (
        <button
          className="sidebar-backdrop"
          aria-label={t("nav.close")}
          onClick={onSidebarClose}
        />
      )}

      <main className="workspace">
        <header className="topbar">
          <div className="topbar-title">
            <button
              type="button"
              className="mobile-menu-button"
              onClick={onSidebarOpen}
              aria-label={t("nav.open")}
            >
              <Menu size={19} />
            </button>
            <div>
              <h1>{pageTitle}</h1>
            </div>
          </div>

          <div className="topbar-actions">
            {showSearch && (
              <label className="search-box" aria-label={t("common.searchServersTunnels")}>
                <Search size={14} aria-hidden="true" />
                <input
                  className="search-box-placeholder"
                  value={listQuery}
                  onChange={(event) => onListQueryChange(event.target.value)}
                  placeholder={t("common.searchServersTunnels")}
                />
                <kbd
                  role="button"
                  tabIndex={0}
                  title={t("command.openTitle")}
                  onClick={onOpenCommandPalette}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      onOpenCommandPalette();
                    }
                  }}
                >
                  {commandPaletteShortcut()}
                </kbd>
              </label>
            )}
            <button
              className="icon-button"
              type="button"
              disabled={workspaceRefreshing}
              aria-busy={workspaceRefreshing}
              aria-label={
                workspaceRefreshing ? t("common.refreshing") : t("common.refresh")
              }
              title={workspaceRefreshing ? t("common.refreshing") : t("common.refresh")}
              onClick={onRefresh}
            >
              <RefreshCcw
                size={15}
                className={workspaceRefreshing ? "icon-spin" : undefined}
              />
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

        {pendingReconnect && (
          <div className="reconnect-banner" role="status">
            <span>
              {t("tunnels.savedNeedsReconnect", {
                name: pendingReconnect.profileName,
              })}
            </span>
            <div className="reconnect-banner-actions">
              <button
                className="filter-button compact"
                type="button"
                disabled={formBusy}
                onClick={onDismissReconnect}
              >
                {t("tunnels.reconnectLater")}
              </button>
              <button
                className="primary-button compact"
                type="button"
                disabled={formBusy}
                onClick={onReconnectNow}
              >
                {t("tunnels.reconnectNow")}
              </button>
            </div>
          </div>
        )}

        <div className="workspace-scroll">{children}</div>

        <footer className="status-bar">
          <span className="status-bar-live">
            <span
              className={`healthy-dot${liveMode ? "" : " healthy-dot-idle"}`}
              aria-hidden="true"
            />
            {liveMode ? t("nav.liveData") : t("nav.browserPreview")}
          </span>
          <span className="status-bar-sep" aria-hidden="true" />
          <span>
            {t("chrome.connected", {
              connected: metrics.connected,
              total: metrics.profileCount,
            })}
          </span>
          <span className="status-bar-sep" aria-hidden="true" />
          <span>{t("chrome.tunnels", { n: metrics.onlineTunnels })}</span>
          {metrics.errors > 0 && (
            <>
              <span className="status-bar-sep" aria-hidden="true" />
              <span className="status-bar-warn">
                {t("chrome.errors", { n: metrics.errors })}
              </span>
            </>
          )}
        </footer>
      </main>

      {overlays}
    </div>
  );
}
