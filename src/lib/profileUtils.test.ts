import { describe, expect, it } from "vitest";
import {
  computeWorkspaceMetrics,
  isProfileLive,
  normalizeRuntime,
  proxyToTunnelFormInitial,
} from "./profileUtils";
import type { RuntimeSummary, ServerProfileSummary } from "../types/domain";

function profile(
  overrides: Partial<ServerProfileSummary> & Pick<ServerProfileSummary, "id" | "state">,
): ServerProfileSummary {
  return {
    name: overrides.name ?? overrides.id,
    address: "127.0.0.1:7000",
    runtimeVersion: "0.61.0",
    runtimeSource: "official",
    tunnels: overrides.tunnels ?? [],
    ...overrides,
  };
}

const runtimeBase: RuntimeSummary = {
  id: "r1",
  version: "0.61.0",
  source: "official",
  platform: "darwin",
  architecture: "aarch64",
  verified: true,
  recommended: true,
  profileCount: 0,
  size: "12 MB",
};

describe("normalizeRuntime", () => {
  it("keeps known sources and falls back to custom", () => {
    expect(normalizeRuntime(runtimeBase).source).toBe("official");
    expect(
      normalizeRuntime({ ...runtimeBase, source: "weird" as RuntimeSummary["source"] })
        .source,
    ).toBe("custom");
  });
});

describe("isProfileLive", () => {
  it("treats running/reconnecting/starting as live", () => {
    expect(isProfileLive(profile({ id: "a", state: "running" }))).toBe(true);
    expect(isProfileLive(profile({ id: "b", state: "reconnecting" }))).toBe(true);
    expect(isProfileLive(profile({ id: "c", state: "starting" }))).toBe(true);
    expect(isProfileLive(profile({ id: "d", state: "stopped" }))).toBe(false);
    expect(isProfileLive(profile({ id: "e", state: "failed" }))).toBe(false);
  });
});

describe("computeWorkspaceMetrics", () => {
  it("aggregates connection and tunnel counts", () => {
    const profiles = [
      profile({
        id: "p1",
        state: "running",
        tunnels: [
          {
            id: "t1",
            name: "web",
            type: "HTTP",
            localAddress: "127.0.0.1:80",
            publicAddress: "example.com",
            state: "online",
          },
          {
            id: "t2",
            name: "ssh",
            type: "TCP",
            localAddress: "127.0.0.1:22",
            publicAddress: ":6000",
            state: "offline",
          },
        ],
      }),
      profile({ id: "p2", state: "failed", tunnels: [] }),
      profile({ id: "p3", state: "stopped", tunnels: [] }),
    ];

    expect(computeWorkspaceMetrics(profiles, 2)).toEqual({
      connected: 1,
      tunnelCount: 2,
      onlineTunnels: 1,
      errors: 1,
      profileCount: 3,
      runtimeCount: 2,
    });
  });
});

describe("proxyToTunnelFormInitial", () => {
  it("maps proxy options into tunnel form fields", () => {
    expect(
      proxyToTunnelFormInitial({
        id: "px1",
        profileId: "p1",
        name: "web",
        type: "http",
        localIp: "127.0.0.1",
        localPort: 8080,
        enabled: true,
        options: {
          customDomains: ["a.example.com", 1, "b.example.com"],
          subdomain: "app",
          locations: ["/api", null, "/admin"],
        },
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-01T00:00:00Z",
        deletedAt: null,
      }),
    ).toMatchObject({
      name: "web",
      type: "http",
      localIp: "127.0.0.1",
      localPort: 8080,
      customDomains: ["a.example.com", "b.example.com"],
      subdomain: "app",
      locations: ["/api", "/admin"],
      enabled: true,
    });
  });

  it("defaults stcp/xtcp role to server when unset", () => {
    expect(
      proxyToTunnelFormInitial({
        id: "px2",
        profileId: "p1",
        name: "secure",
        type: "stcp",
        localIp: "127.0.0.1",
        localPort: 22,
        enabled: true,
        options: { secretKey: "s3cret" },
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-01T00:00:00Z",
        deletedAt: null,
      }).role,
    ).toBe("server");
  });
});
