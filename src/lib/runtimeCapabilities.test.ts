import { describe, expect, it } from "vitest";
import { runtimeFeatureSupport } from "./runtimeCapabilities";
import type { RuntimeSummary } from "../types/domain";

function runtime(overrides: Partial<RuntimeSummary> = {}): RuntimeSummary {
  return {
    id: "r1",
    version: "0.61.0",
    source: "official",
    platform: "darwin",
    architecture: "aarch64",
    verified: true,
    recommended: true,
    profileCount: 0,
    size: "12 MB",
    ...overrides,
  };
}

describe("runtimeFeatureSupport", () => {
  it("marks unverified runtimes as unknown", () => {
    expect(runtimeFeatureSupport(runtime({ verified: false }), "tcp")).toBe("unknown");
  });

  it("supports core proxies on modern verified runtimes", () => {
    const modern = runtime({ version: "0.61.1" });
    expect(runtimeFeatureSupport(modern, "tcp")).toBe("yes");
    expect(runtimeFeatureSupport(modern, "udp")).toBe("yes");
    expect(runtimeFeatureSupport(modern, "http")).toBe("yes");
    expect(runtimeFeatureSupport(modern, "stcp")).toBe("yes");
  });

  it("returns unknown for missing features and old versions", () => {
    expect(runtimeFeatureSupport(runtime(), "nope")).toBe("unknown");
    expect(runtimeFeatureSupport(runtime({ version: "0.10.0" }), "http")).toBe("unknown");
  });
});
