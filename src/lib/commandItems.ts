import type { LucideIcon } from "lucide-react";
import type { CommandPaletteItem } from "../components/CommandPalette";
import type { NavigationId, ServerProfileSummary } from "../types/domain";

type TunnelRow = {
  id: string;
  name: string;
  profileId: string;
  profileName: string;
  type: string;
  localAddress: string;
};

interface BuildCommandItemsOptions {
  navigation: Array<{ id: NavigationId; label: string; icon: LucideIcon }>;
  profiles: ServerProfileSummary[];
  tunnels: TunnelRow[];
  bulkBusy: boolean;
  liveMode: boolean;
  onNavigate: (id: NavigationId) => void;
  onOpenProfile: (profile: ServerProfileSummary) => void;
  onToggleConnection: (profile: ServerProfileSummary) => void;
  onAddServer: () => void;
  onImportToml: () => void;
  onImportRuntime: () => void;
  onOfficialReleases: () => void;
  onRefresh: () => void;
  onStartAll: () => void;
  onStopAll: () => void;
}

function connectionActionLabel(state: ServerProfileSummary["state"]): string | null {
  switch (state) {
    case "running":
    case "reconnecting":
      return "停止";
    case "starting":
    case "stopping":
      return null;
    default:
      return "启动";
  }
}

export function buildCommandItems(options: BuildCommandItemsOptions): CommandPaletteItem[] {
  const items: CommandPaletteItem[] = [];

  for (const nav of options.navigation) {
    items.push({
      id: `nav-${nav.id}`,
      group: "页面",
      label: `前往${nav.label}`,
      keywords: nav.id,
      onSelect: () => options.onNavigate(nav.id),
    });
  }

  items.push(
    {
      id: "action-add-server",
      group: "操作",
      label: "添加服务器",
      keywords: "新建 create server profile",
      disabled: !options.liveMode,
      onSelect: options.onAddServer,
    },
    {
      id: "action-import-toml",
      group: "操作",
      label: "导入 frpc.toml",
      keywords: "import config toml",
      disabled: !options.liveMode,
      onSelect: options.onImportToml,
    },
    {
      id: "action-import-runtime",
      group: "操作",
      label: "导入自定义运行时",
      keywords: "runtime frpc binary",
      disabled: !options.liveMode,
      onSelect: options.onImportRuntime,
    },
    {
      id: "action-official-runtime",
      group: "操作",
      label: "下载官方运行时",
      keywords: "download official release",
      disabled: !options.liveMode,
      onSelect: options.onOfficialReleases,
    },
    {
      id: "action-diagnostics",
      group: "操作",
      label: "打开诊断页",
      keywords: "diagnostics check health",
      onSelect: () => options.onNavigate("diagnostics"),
    },
    {
      id: "action-refresh",
      group: "操作",
      label: "刷新工作区",
      keywords: "reload sync",
      onSelect: options.onRefresh,
    },
    {
      id: "action-start-all",
      group: "操作",
      label: "启动全部服务器",
      keywords: "start all connect",
      disabled: options.bulkBusy || options.profiles.length === 0,
      onSelect: options.onStartAll,
    },
    {
      id: "action-stop-all",
      group: "操作",
      label: "停止全部服务器",
      keywords: "stop all disconnect",
      disabled: options.bulkBusy || options.profiles.length === 0,
      onSelect: options.onStopAll,
    },
  );

  for (const profile of options.profiles) {
    items.push({
      id: `profile-open-${profile.id}`,
      group: "服务器",
      label: profile.name,
      detail: profile.address,
      keywords: `${profile.runtimeVersion} ${profile.state}`,
      onSelect: () => options.onOpenProfile(profile),
    });

    const action = connectionActionLabel(profile.state);
    if (action) {
      items.push({
        id: `profile-connection-${profile.id}`,
        group: "服务器",
        label: `${action} ${profile.name}`,
        detail: profile.state,
        keywords: profile.address,
        disabled: !options.liveMode,
        onSelect: () => options.onToggleConnection(profile),
      });
    }
  }

  for (const tunnel of options.tunnels) {
    items.push({
      id: `tunnel-${tunnel.id}`,
      group: "隧道",
      label: tunnel.name,
      detail: `${tunnel.profileName} · ${tunnel.type} · ${tunnel.localAddress}`,
      keywords: `${tunnel.profileName} ${tunnel.type}`,
      onSelect: () => {
        const profile = options.profiles.find((item) => item.id === tunnel.profileId);
        if (profile) {
          options.onOpenProfile(profile);
        } else {
          options.onNavigate("tunnels");
        }
      },
    });
  }

  return items;
}
