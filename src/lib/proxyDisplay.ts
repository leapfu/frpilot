import type { ProxyRecord } from "../types/domain";

/** Resolve the public-facing endpoint label shown in the profile drawer. */
export function publicTargetOf(proxy: ProxyRecord, privateLabel: string): string {
  if (proxy.type === "http" || proxy.type === "https") {
    const domains = proxy.options.customDomains;
    if (Array.isArray(domains)) {
      const first = domains.find((item): item is string => typeof item === "string");
      if (first) {
        return first;
      }
    }
    return "—";
  }
  if (proxy.type === "stcp" || proxy.type === "xtcp") {
    const role = typeof proxy.options.role === "string" ? proxy.options.role : "server";
    if (role === "visitor") {
      return typeof proxy.options.serverName === "string"
        ? `→ ${proxy.options.serverName}`
        : "visitor";
    }
    return privateLabel;
  }
  const value = proxy.options.remotePort;
  const port = typeof value === "number" ? value : Number(value ?? 0);
  return port > 0 ? `:${port}` : "—";
}
