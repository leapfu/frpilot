import type { CommandPaletteItem } from "../components/CommandPalette";
import type { MessageKey } from "../i18n";
import type { NavigationId, ServerProfileSummary } from "../types/domain";

type Translate = (key: MessageKey, params?: Record<string, string | number>) => string;

type TunnelRow = {
  id: string;
  name: string;
  profileId: string;
  profileName: string;
  type: string;
  localAddress: string;
};

interface BuildCommandItemsOptions {
  t: Translate;
  navigation: Array<{ id: NavigationId; label: string }>;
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

function connectionActionLabel(
  t: Translate,
  state: ServerProfileSummary["state"],
): string | null {
  switch (state) {
    case "running":
    case "reconnecting":
      return t("command.stop");
    case "starting":
    case "stopping":
      return null;
    default:
      return t("command.start");
  }
}

export function buildCommandItems(
  options: BuildCommandItemsOptions,
): CommandPaletteItem[] {
  const { t } = options;
  const items: CommandPaletteItem[] = [];

  for (const nav of options.navigation) {
    items.push({
      id: `nav-${nav.id}`,
      group: t("command.group.pages"),
      label: t("command.goTo", { label: nav.label }),
      keywords: nav.id,
      onSelect: () => options.onNavigate(nav.id),
    });
  }

  items.push(
    {
      id: "action-add-server",
      group: t("command.group.actions"),
      label: t("common.addServer"),
      keywords: `create server profile ${t("command.kw.create")}`,
      disabled: !options.liveMode,
      onSelect: options.onAddServer,
    },
    {
      id: "action-import-toml",
      group: t("command.group.actions"),
      label: t("command.importToml"),
      keywords: "import config toml",
      disabled: !options.liveMode,
      onSelect: options.onImportToml,
    },
    {
      id: "action-import-runtime",
      group: t("command.group.actions"),
      label: t("command.importRuntime"),
      keywords: "runtime frpc binary",
      disabled: !options.liveMode,
      onSelect: options.onImportRuntime,
    },
    {
      id: "action-official-runtime",
      group: t("command.group.actions"),
      label: t("command.downloadOfficial"),
      keywords: "download official release",
      disabled: !options.liveMode,
      onSelect: options.onOfficialReleases,
    },
    {
      id: "action-refresh",
      group: t("command.group.actions"),
      label: t("command.refreshWorkspace"),
      keywords: "reload sync",
      onSelect: options.onRefresh,
    },
    {
      id: "action-start-all",
      group: t("command.group.actions"),
      label: t("command.startAll"),
      keywords: "start all connect",
      disabled: options.bulkBusy || options.profiles.length === 0,
      onSelect: options.onStartAll,
    },
    {
      id: "action-stop-all",
      group: t("command.group.actions"),
      label: t("command.stopAll"),
      keywords: "stop all disconnect",
      disabled: options.bulkBusy || options.profiles.length === 0,
      onSelect: options.onStopAll,
    },
  );

  for (const profile of options.profiles) {
    items.push({
      id: `profile-open-${profile.id}`,
      group: t("command.group.servers"),
      label: profile.name,
      detail: profile.address,
      keywords: `${profile.runtimeVersion} ${profile.state}`,
      onSelect: () => options.onOpenProfile(profile),
    });

    const action = connectionActionLabel(t, profile.state);
    if (action) {
      items.push({
        id: `profile-connection-${profile.id}`,
        group: t("command.group.servers"),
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
      group: t("command.group.tunnels"),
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
