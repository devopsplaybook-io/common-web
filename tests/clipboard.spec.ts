import { afterEach, describe, expect, it, vi } from "vitest";
import { ClipboardWriteText } from "@devopsplaybook.io/common-web/services/ClipboardService";

const originalExecCommand = document.execCommand;

function setClipboard(value: unknown) {
  if (typeof navigator === "undefined") return;
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value,
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  setClipboard(undefined);
  document.execCommand = originalExecCommand;
  vi.restoreAllMocks();
});

describe("ClipboardWriteText", () => {
  it("uses navigator.clipboard when available", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard({ writeText });

    await ClipboardWriteText("hello");

    expect(writeText).toHaveBeenCalledWith("hello");
  });

  it("propagates a rejection from navigator.clipboard", async () => {
    setClipboard({
      writeText: vi.fn().mockRejectedValue(new Error("denied")),
    });

    await expect(ClipboardWriteText("hello")).rejects.toThrow("denied");
  });

  it("falls back to a temporary textarea when the Clipboard API is missing", async () => {
    setClipboard(undefined);
    let copiedText = "";
    const execCommand = vi.fn(() => {
      copiedText = (document.querySelector("textarea") as HTMLTextAreaElement)
        .value;
      return true;
    });
    document.execCommand = execCommand as unknown as typeof document.execCommand;

    await ClipboardWriteText("filtered view");

    expect(execCommand).toHaveBeenCalledWith("copy");
    expect(copiedText).toBe("filtered view");
    expect(document.querySelectorAll("textarea")).toHaveLength(0);
  });

  it("falls back when navigator is undefined", async () => {
    vi.stubGlobal("navigator", undefined);
    const execCommand = vi.fn(() => true);
    document.execCommand = execCommand as unknown as typeof document.execCommand;

    await ClipboardWriteText("server rendered");

    expect(execCommand).toHaveBeenCalledWith("copy");
    expect(document.querySelectorAll("textarea")).toHaveLength(0);
  });

  it("rejects when the fallback copy returns false", async () => {
    setClipboard(undefined);
    document.execCommand = vi.fn(() => false) as unknown as typeof document.execCommand;

    await expect(ClipboardWriteText("nope")).rejects.toThrow(
      "Clipboard copy failed",
    );
    expect(document.querySelectorAll("textarea")).toHaveLength(0);
  });
});
