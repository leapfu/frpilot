import { describe, expect, it } from "vitest";
import { publicTargetOf } from "./proxyDisplay";
import type { ProxyRecord } from "../types/domain";

function proxy(overrides: Partial<ProxyRecord> & Pick<ProxyRecord, "type">): ProxyRecord {
  return {
    id: "px1",
    profileId: "p1",
    name: "tunnel",
    enabled: true,
    localIp: "127.0.0.1",
    localPort: 22,
    options: {},
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    deletedAt: null,
    ...overrides,
  };
}

describe("publicTargetOf", () => {
  it("prefers the first custom domain for http(s)", () => {
    expect(
      publicTargetOf(
        proxy({
          type: "http",
          options: { customDomains: ["a.example.com", "b.example.com"] },
        }),
        "private",
      ),
    ).toBe("a.example.com");
  });

  it("formats tcp remote ports and secret roles", () => {
    expect(
      publicTargetOf(proxy({ type: "tcp", options: { remotePort: 6000 } }), "private"),
    ).toBe(":6000");
    expect(
      publicTargetOf(
        proxy({
          type: "stcp",
          options: { role: "visitor", serverName: "peer" },
        }),
        "private",
      ),
    ).toBe("→ peer");
    expect(publicTargetOf(proxy({ type: "xtcp", options: {} }), "私有")).toBe("私有");
  });
});
