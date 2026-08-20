import { describe, expect, it } from "vitest";
import { applyBatchResult, applyConnectionSnapshot } from "./connections";
import type {
  BatchConnectionResult,
  ConnectionSnapshot,
  ServerProfileSummary,
} from "../types/domain";

function profile(
  overrides: Partial<ServerProfileSummary> & Pick<ServerProfileSummary, "id" | "state">,
): ServerProfileSummary {
  return {
    name: overrides.name ?? overrides.id,
    address: "127.0.0.1:7000",
    runtimeVersion: "0.61.0",
    runtimeSource: "official",
    tunnels: overrides.tunnels ?? [
      {
        id: "t1",
        name: "ssh",
        type: "TCP",
        localAddress: "127.0.0.1:22",
        publicAddress: ":6000",
        state: "offline",
      },
    ],
    ...overrides,
  };
}

function snapshot(
  overrides: Partial<ConnectionSnapshot> &
    Pick<ConnectionSnapshot, "profileId" | "state">,
): ConnectionSnapshot {
  return {
    runtimeId: "rt",
    runtimeVersion: "0.61.1",
    startedAt: "2026-01-01T12:00:00.000Z",
    lastError: null,
    tunnelStates: [],
    latencyMs: null,
    pid: 1,
    ...overrides,
  };
}

describe("applyConnectionSnapshot", () => {
  it("keeps unrelated profile object identity", () => {
    const a = profile({ id: "a", state: "stopped" });
    const b = profile({ id: "b", state: "stopped" });
    const next = applyConnectionSnapshot(
      [a, b],
      snapshot({ profileId: "a", state: "running", latencyMs: 12 }),
    );
    expect(next[1]).toBe(b);
    expect(next[0]).not.toBe(a);
    expect(next[0].state).toBe("running");
    expect(next[0].latency).toBe(12);
    expect(next[0].runtimeVersion).toBe("0.61.1");
    expect(next[0].tunnels[0].state).toBe("online");
  });

  it("clears latency when not running or reconnecting", () => {
    const running = profile({ id: "a", state: "running", latency: 20 });
    const next = applyConnectionSnapshot(
      [running],
      snapshot({ profileId: "a", state: "stopped", latencyMs: 99 }),
    );
    expect(next[0].latency).toBeUndefined();
    expect(next[0].tunnels[0].state).toBe("offline");
  });

  it("prefers explicit tunnelStates from the snapshot", () => {
    const current = profile({ id: "a", state: "running" });
    const next = applyConnectionSnapshot(
      [current],
      snapshot({
        profileId: "a",
        state: "running",
        tunnelStates: [{ name: "ssh", state: "error" }],
      }),
    );
    expect(next[0].tunnels[0].state).toBe("error");
  });
});

describe("applyBatchResult", () => {
  it("applies each succeeded snapshot in order", () => {
    const a = profile({ id: "a", state: "stopped" });
    const b = profile({ id: "b", state: "stopped" });
    const result: BatchConnectionResult = {
      succeeded: [
        snapshot({ profileId: "a", state: "running" }),
        snapshot({ profileId: "b", state: "failed", lastError: "boom" }),
      ],
      failed: [],
    };
    const next = applyBatchResult([a, b], result);
    expect(next[0].state).toBe("running");
    expect(next[1].state).toBe("failed");
    expect(next[1].lastError).toBe("boom");
  });
});
