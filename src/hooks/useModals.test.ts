import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useModals } from "./useModals";

describe("useModals", () => {
  it("starts closed and opens/closes with error reset", () => {
    const { result } = renderHook(() => useModals());

    expect(result.current.modal).toEqual({ kind: "closed" });
    expect(result.current.modalError).toBeNull();
    expect(result.current.formBusy).toBe(false);

    act(() => {
      result.current.openModal({ kind: "addServer" });
    });
    expect(result.current.modal).toEqual({ kind: "addServer" });

    act(() => {
      result.current.setModalError("oops");
      result.current.setFormBusy(true);
    });
    expect(result.current.modalError).toBe("oops");
    expect(result.current.formBusy).toBe(true);

    act(() => {
      result.current.closeModal();
    });
    expect(result.current.modal).toEqual({ kind: "closed" });
    expect(result.current.modalError).toBeNull();
  });

  it("clearModalError only clears the error", () => {
    const { result } = renderHook(() => useModals());

    act(() => {
      result.current.openModal({ kind: "importToml" });
      result.current.setModalError("bad");
    });

    act(() => {
      result.current.clearModalError();
    });

    expect(result.current.modal).toEqual({ kind: "importToml" });
    expect(result.current.modalError).toBeNull();
  });
});
