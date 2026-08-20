import { describe, expect, it } from "vitest";
import { formatError } from "./errors";

describe("formatError", () => {
  it("returns Error.message for Error instances", () => {
    expect(formatError(new Error("boom"))).toBe("boom");
  });

  it("stringifies non-Error values", () => {
    expect(formatError("plain")).toBe("plain");
    expect(formatError(42)).toBe("42");
    expect(formatError(null)).toBe("null");
  });
});
