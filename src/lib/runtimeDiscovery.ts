import type { DiscoveredSystemRuntime } from "../types/domain";

export function mergeDiscoveredRuntimes(
  current: DiscoveredSystemRuntime[],
  incoming: DiscoveredSystemRuntime[],
): DiscoveredSystemRuntime[] {
  const byPath = new Map(current.map((item) => [item.path, item]));
  for (const item of incoming) {
    byPath.set(item.path, item);
  }
  return Array.from(byPath.values()).sort((left, right) =>
    right.version.localeCompare(left.version, undefined, { numeric: true }),
  );
}
