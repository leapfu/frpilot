import { describe, expect, it } from "vitest";
import { desktopOnlyMessage, translate } from "./i18n";

describe("desktopOnlyMessage", () => {
  it("composes zh and en desktop-only copy from action keys", () => {
    const zh = (
      key: Parameters<typeof translate>[1],
      params?: Record<string, string | number>,
    ) => translate("zh-CN", key, params);
    const en = (
      key: Parameters<typeof translate>[1],
      params?: Record<string, string | number>,
    ) => translate("en-US", key, params);

    expect(desktopOnlyMessage(zh, "checkPort")).toBe("请在桌面应用中检查端口");
    expect(desktopOnlyMessage(en, "controlConnection")).toBe(
      "Control connections in the desktop app",
    );
    expect(desktopOnlyMessage(zh, "addServer")).toContain("浏览器预览");
  });
});
