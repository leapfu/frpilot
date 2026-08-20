import { describe, expect, it } from "vitest";
import { nextStepHints } from "./diagnosticsHints";
import type { DiagnosticsReport } from "../types/domain";

function report(checks: DiagnosticsReport["checks"]): DiagnosticsReport {
  return {
    profileId: "p1",
    finishedAt: "2026-01-01T00:00:01Z",
    checks,
  };
}

describe("nextStepHints", () => {
  it("returns empty for null report", () => {
    expect(nextStepHints(null)).toEqual([]);
  });

  it("collects unique fix hints from fail and warn checks", () => {
    const hints = nextStepHints(
      report([
        { id: "a", title: "A", detail: "", status: "fail", fixHint: "Fix A" },
        { id: "b", title: "B", detail: "", status: "warn", fixHint: "Fix B" },
        { id: "c", title: "C", detail: "", status: "pass" },
        { id: "d", title: "D", detail: "", status: "fail", fixHint: "Fix A" },
      ]),
    );
    expect(hints).toEqual(["Fix A", "Fix B"]);
  });
});
