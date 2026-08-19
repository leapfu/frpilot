export function formatUptime(
  startedAt?: string | null,
  now = Date.now(),
): string | null {
  if (!startedAt) {
    return null;
  }
  const started = Date.parse(startedAt);
  if (Number.isNaN(started)) {
    return startedAt;
  }
  const totalSeconds = Math.max(0, Math.floor((now - started) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }
  return `${seconds}s`;
}

export function matchesSearch(
  query: string,
  ...parts: Array<string | undefined | null>
): boolean {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return true;
  }
  return parts.some((part) => (part ?? "").toLowerCase().includes(normalized));
}

export const runtimeSourceLabels: Record<
  "bundled" | "official" | "custom",
  string
> = {
  bundled: "内置",
  official: "官方",
  custom: "自定义",
};
