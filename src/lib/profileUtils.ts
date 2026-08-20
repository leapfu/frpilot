import type { ProxyRecord, RuntimeSummary, ServerProfileSummary } from "../types/domain";

export function normalizeRuntime(runtime: RuntimeSummary): RuntimeSummary {
  const source =
    runtime.source === "bundled" ||
    runtime.source === "official" ||
    runtime.source === "custom"
      ? runtime.source
      : "custom";
  return { ...runtime, source };
}

export function isProfileLive(profile: ServerProfileSummary): boolean {
  return (
    profile.state === "running" ||
    profile.state === "reconnecting" ||
    profile.state === "starting"
  );
}

export function computeWorkspaceMetrics(
  profiles: ServerProfileSummary[],
  runtimeCount: number,
) {
  const tunnelCount = profiles.reduce(
    (total, profile) => total + profile.tunnels.length,
    0,
  );
  const onlineTunnels = profiles.reduce(
    (total, profile) =>
      total + profile.tunnels.filter((tunnel) => tunnel.state === "online").length,
    0,
  );

  return {
    connected: profiles.filter((profile) => profile.state === "running").length,
    tunnelCount,
    onlineTunnels,
    errors: profiles.filter((profile) => profile.state === "failed").length,
    profileCount: profiles.length,
    runtimeCount,
  };
}

export function proxyToTunnelFormInitial(proxy: ProxyRecord) {
  return {
    name: proxy.name,
    type: proxy.type,
    localIp: proxy.localIp,
    localPort: proxy.localPort,
    remotePort:
      typeof proxy.options.remotePort === "number"
        ? proxy.options.remotePort
        : Number(proxy.options.remotePort ?? 0) || undefined,
    customDomains: Array.isArray(proxy.options.customDomains)
      ? (proxy.options.customDomains as unknown[]).filter(
          (item): item is string => typeof item === "string",
        )
      : undefined,
    subdomain:
      typeof proxy.options.subdomain === "string" ? proxy.options.subdomain : undefined,
    locations: Array.isArray(proxy.options.locations)
      ? (proxy.options.locations as unknown[]).filter(
          (item): item is string => typeof item === "string",
        )
      : undefined,
    secretKey:
      typeof proxy.options.secretKey === "string" ? proxy.options.secretKey : undefined,
    role:
      proxy.options.role === "visitor"
        ? ("visitor" as const)
        : proxy.type === "stcp" || proxy.type === "xtcp"
          ? ("server" as const)
          : undefined,
    serverName:
      typeof proxy.options.serverName === "string" ? proxy.options.serverName : undefined,
    enabled: proxy.enabled,
  };
}
