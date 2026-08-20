import { describe, expect, it } from "vitest";
import { formatUptime, matchesSearch, runtimeSourceLabel } from "./format";

describe("formatUptime", () => {
  it("returns null without a start time", () => {
    expect(formatUptime(null)).toBeNull();
    expect(formatUptime(undefined)).toBeNull();
  });

  it("passes through unparseable values", () => {
    expect(formatUptime("not-a-date")).toBe("not-a-date");
  });

  it("formats seconds, minutes, and hours", () => {
    const now = Date.parse("2026-01-01T12:00:00.000Z");
    expect(formatUptime("2026-01-01T11:59:45.000Z", now)).toBe("15s");
    expect(formatUptime("2026-01-01T11:57:30.000Z", now)).toBe("2m 30s");
    expect(formatUptime("2026-01-01T09:30:00.000Z", now)).toBe("2h 30m");
  });
});

describe("matchesSearch", () => {
  it("matches empty query against anything", () => {
    expect(matchesSearch("")).toBe(true);
    expect(matchesSearch("  ", "alpha")).toBe(true);
  });

  it("matches any part case-insensitively", () => {
    expect(matchesSearch("WEB", "home", "web-tunnel")).toBe(true);
    expect(matchesSearch("zzz", "home", "web-tunnel")).toBe(false);
  });
});

describe("runtimeSourceLabel", () => {
  it("translates known sources and passes through unknown", () => {
    expect(runtimeSourceLabel("official", "en-US")).toMatch(/official/i);
    expect(runtimeSourceLabel("custom", "zh-CN")).toBeTruthy();
    expect(runtimeSourceLabel("local-build")).toBe("local-build");
  });
});
