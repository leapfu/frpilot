import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useNow } from "./useNow";

describe("useNow", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("stays at 0 while disabled", () => {
    const { result } = renderHook(() => useNow(false));
    expect(result.current).toBe(0);
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(result.current).toBe(0);
  });

  it("ticks once per second on a shared timer", () => {
    const first = renderHook(() => useNow(true));
    const second = renderHook(() => useNow(true));

    const start = first.result.current;
    expect(start).toBe(Date.parse("2026-01-01T12:00:00.000Z"));
    expect(second.result.current).toBe(start);

    act(() => {
      vi.advanceTimersByTime(1000);
    });

    expect(first.result.current).toBe(start + 1000);
    expect(second.result.current).toBe(start + 1000);

    first.unmount();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(second.result.current).toBe(start + 2000);

    second.unmount();
  });

  it("stops the shared timer after the last subscriber unmounts", () => {
    const clearSpy = vi.spyOn(window, "clearInterval");
    const { unmount } = renderHook(() => useNow(true));
    unmount();
    expect(clearSpy).toHaveBeenCalled();
    clearSpy.mockRestore();
  });
});
