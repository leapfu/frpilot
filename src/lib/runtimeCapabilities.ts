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
    description: "端口映射",
    appSupported: true,
  },
  {
    id: "udp",
    label: "UDP",
    description: "UDP 转发",
    appSupported: true,
  },
  {
    id: "http",
    label: "HTTP",
    description: "域名 / 子域名",
    appSupported: true,
  },
  {
    id: "https",
    label: "HTTPS",
    description: "TLS 域名",
    appSupported: true,
  },
  {
    id: "stcp",
    label: "STCP",
    description: "私密访问",
    appSupported: false,
  },
  {
    id: "xtcp",
    label: "XTCP",
    description: "P2P 穿透",
    appSupported: false,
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

export type CapabilityCell = "yes" | "no" | "unknown" | "planned";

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
    return runtime.verified ? "yes" : "unknown";
  }

  switch (featureId) {
    case "tcp":
      return "yes";
    case "udp":
      return versionNumber >= 18_00 ? "yes" : "unknown";
    case "http":
    case "https":
      return versionNumber >= 22_00 ? "yes" : "unknown";
    default:
      return "unknown";
  }
}

export function capabilityCellLabel(cell: CapabilityCell): string {
  switch (cell) {
    case "yes":
      return "支持";
    case "no":
      return "不支持";
    case "planned":
      return "规划中";
    default:
      return "待验证";
  }
}
