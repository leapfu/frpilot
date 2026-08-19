import type { MessageKey } from "../i18n";
import { translate } from "../i18n";
import type { RuntimeSummary } from "../types/domain";

export interface CapabilityFeature {
  id: string;
  label: string;
  description: string;
  /** App support — not necessarily frpc support */
  appSupported: boolean;
}

export const CAPABILITY_FEATURES: CapabilityFeature[] = [
  {
    id: "tcp",
    label: "TCP",
    description: "capability.tcp.desc",
    appSupported: true,
  },
  {
    id: "udp",
    label: "UDP",
    description: "capability.udp.desc",
    appSupported: true,
  },
  {
    id: "http",
    label: "HTTP",
    description: "capability.http.desc",
    appSupported: true,
  },
  {
    id: "https",
    label: "HTTPS",
    description: "capability.https.desc",
    appSupported: true,
  },
  {
    id: "stcp",
    label: "STCP",
    description: "capability.stcp.desc",
    appSupported: true,
  },
  {
    id: "xtcp",
    label: "XTCP",
    description: "capability.xtcp.desc",
    appSupported: true,
  },
];

function parseFrpcVersion(version: string): number | null {
  const match = version.match(/(\d+)\.(\d+)(?:\.(\d+))?/);
  if (!match) {
    return null;
  }
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3] ?? 0);
  return major * 10_000 + minor * 100 + patch;
}

type CapabilityCell = "yes" | "unknown" | "planned";

export function runtimeFeatureSupport(
  runtime: RuntimeSummary,
  featureId: string,
): CapabilityCell {
  const feature = CAPABILITY_FEATURES.find((item) => item.id === featureId);
  if (!feature) {
    return "unknown";
  }
  if (!feature.appSupported) {
    return "planned";
  }
  if (!runtime.verified) {
    return "unknown";
  }

  const versionNumber = parseFrpcVersion(runtime.version);
  if (versionNumber === null) {
    return "yes";
  }

  switch (featureId) {
    case "tcp":
      return "yes";
    case "udp":
      return versionNumber >= 18_00 ? "yes" : "unknown";
    case "http":
    case "https":
      return versionNumber >= 22_00 ? "yes" : "unknown";
    case "stcp":
    case "xtcp":
      return versionNumber >= 16_00 ? "yes" : "unknown";
    default:
      return "unknown";
  }
}

export function capabilityCellLabel(
  cell: CapabilityCell,
  locale?: string,
): string {
  switch (cell) {
    case "yes":
      return translate(locale, "capability.yes");
    case "planned":
      return translate(locale, "capability.planned");
    default:
      return translate(locale, "capability.unverified");
  }
}

export function capabilityDescription(featureId: string, locale?: string): string {
  const key = `capability.${featureId}.desc` as MessageKey;
  return translate(locale, key);
}
