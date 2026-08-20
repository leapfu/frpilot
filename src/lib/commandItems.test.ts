import { describe, expect, it, vi } from "vitest";
import { buildCommandItems } from "./commandItems";
import type { ServerProfileSummary } from "../types/domain";

function profile(
  overrides: Partial<ServerProfileSummary> & Pick<ServerProfileSummary, "id" | "state">,
): ServerProfileSummary {
  return {
    name: overrides.name ?? overrides.id,
    address: "127.0.0.1:7000",
    runtimeVersion: "0.61.0",
    runtimeSource: "official",
    tunnels: [],
    ...overrides,
  };
}

describe("buildCommandItems", () => {
  it("includes navigation, bulk actions, and per-profile start/stop", () => {
    const onNavigate = vi.fn();
    const onToggleConnection = vi.fn();
    const items = buildCommandItems({
      t: (key, params) =>
        params ? `${key}:${JSON.stringify(params)}` : key,
      navigation: [
        { id: "overview", label: "Overview" },
        { id: "servers", label: "Servers" },
      ],
      profiles: [
        profile({ id: "p1", name: "Home", state: "stopped" }),
        profile({ id: "p2", name: "Lab", state: "running" }),
        profile({ id: "p3", name: "Busy", state: "starting" }),
      ],
      tunnels: [
        {
          id: "t1",
          name: "ssh",
          profileId: "p1",
          profileName: "Home",
          type: "TCP",
          localAddress: "127.0.0.1:22",
        },
      ],
      bulkBusy: false,
      liveMode: true,
      onNavigate,
      onOpenProfile: vi.fn(),
      onToggleConnection,
      onAddServer: vi.fn(),
      onImportToml: vi.fn(),
      onImportRuntime: vi.fn(),
      onOfficialReleases: vi.fn(),
      onRefresh: vi.fn(),
      onStartAll: vi.fn(),
      onStopAll: vi.fn(),
    });

    expect(items.some((item) => item.id === "nav-overview")).toBe(true);
    expect(items.some((item) => item.id === "action-start-all")).toBe(true);
    expect(items.some((item) => item.id === "action-stop-all")).toBe(true);
    expect(items.some((item) => item.id === "profile-open-p1")).toBe(true);
    expect(items.some((item) => item.id === "profile-connection-p1")).toBe(true);
    expect(items.some((item) => item.id === "profile-connection-p2")).toBe(true);
    expect(items.some((item) => item.id === "profile-connection-p3")).toBe(false);
    expect(items.some((item) => item.id === "tunnel-t1")).toBe(true);

    const startHome = items.find((item) => item.id === "profile-connection-p1");
    startHome?.onSelect();
    expect(onToggleConnection).toHaveBeenCalledWith(
      expect.objectContaining({ id: "p1" }),
    );
  });

  it("disables live-only actions when not in live mode", () => {
    const items = buildCommandItems({
      t: (key) => key,
      navigation: [{ id: "overview", label: "Overview" }],
      profiles: [profile({ id: "p1", state: "stopped" })],
      tunnels: [],
      bulkBusy: false,
      liveMode: false,
      onNavigate: vi.fn(),
      onOpenProfile: vi.fn(),
      onToggleConnection: vi.fn(),
      onAddServer: vi.fn(),
      onImportToml: vi.fn(),
      onImportRuntime: vi.fn(),
      onOfficialReleases: vi.fn(),
      onRefresh: vi.fn(),
      onStartAll: vi.fn(),
      onStopAll: vi.fn(),
    });

    expect(items.find((item) => item.id === "action-add-server")?.disabled).toBe(true);
    expect(items.find((item) => item.id === "profile-connection-p1")?.disabled).toBe(
      true,
    );
  });
});
