import { describe, expect, it } from "vitest";
import { stripAnsi } from "./stripAnsi";

describe("stripAnsi", () => {
  it("removes color codes from frpc-style lines", () => {
    const colored = "\u001b[1;34mINFO\u001b[0m [sub/root.go:194] start frpc service";
    expect(stripAnsi(colored)).toBe("INFO [sub/root.go:194] start frpc service");
  });

  it("leaves plain text unchanged", () => {
    expect(stripAnsi("login to server success")).toBe("login to server success");
  });
});
