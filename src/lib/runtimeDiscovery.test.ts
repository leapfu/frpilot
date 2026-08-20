import { describe, expect, it } from "vitest";
import { mergeDiscoveredRuntimes } from "./runtimeDiscovery";
import type { DiscoveredSystemRuntime } from "../types/domain";

function discovered(path: string, version: string): DiscoveredSystemRuntime {
  return {
    path,
    version,
    platform: "darwin",
    architecture: "aarch64",
    sourceHint: "path",
    alreadyImported: false,
    sha256: null,
  };
}

describe("mergeDiscoveredRuntimes", () => {
  it("merges by path and sorts versions descending", () => {
    const merged = mergeDiscoveredRuntimes(
      [discovered("/a/frpc", "0.50.0"), discovered("/b/frpc", "0.60.0")],
      [discovered("/a/frpc", "0.61.0"), discovered("/c/frpc", "0.58.0")],
    );

    expect(merged.map((item) => item.path)).toEqual(["/a/frpc", "/b/frpc", "/c/frpc"]);
    expect(merged[0]?.version).toBe("0.61.0");
  });
});
