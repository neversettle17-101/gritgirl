import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

// Render the hydrated branch of the actual slip without a browser or a session.
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useSyncExternalStore: () => true,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
import { StrengthSlip } from "@/components/strength/strength-slip";
import { readStrengthDraft, writeStrengthDraft } from "@/lib/client/strength-draft-storage";
import { newDraft } from "@/lib/domain/strength-draft";

function render() {
  return renderToStaticMarkup(React.createElement(StrengthSlip, {
    mode: "new", weightUnit: "kg", today: "2026-12-03", nowTime: "08:00",
  }));
}

afterEach(() => vi.unstubAllGlobals());

const draft = newDraft({ id: "draft", date: "2026-12-03", weightUnit: "kg" });

describe("strength slip with unavailable draft storage", () => {
  it("opens a fresh slip when the browser denies access to localStorage", () => {
    vi.stubGlobal("window", Object.defineProperty({}, "localStorage", {
      get() { throw new DOMException("Storage access denied", "SecurityError"); },
    }));
    expect(render()).toContain("Nothing on the slip yet");
  });

  it("opens a fresh slip when getItem fails", () => {
    vi.stubGlobal("window", { localStorage: { getItem() { throw new Error("Storage unavailable"); } } });
    expect(render()).toContain("PRINT RECEIPT");
  });

  it("ignores write and cleanup failures, including a denied storage property", () => {
    const fail = () => { throw new DOMException("Storage disabled", "SecurityError"); };
    vi.stubGlobal("window", { localStorage: { setItem: fail, removeItem: fail } });
    expect(() => writeStrengthDraft("draft", draft)).not.toThrow();
    expect(() => writeStrengthDraft("draft", null)).not.toThrow();
    vi.stubGlobal("window", Object.defineProperty({}, "localStorage", { get: fail }));
    expect(() => writeStrengthDraft("draft", draft)).not.toThrow();
    expect(() => writeStrengthDraft("draft", null)).not.toThrow();
  });

  it("still persists, restores and clears drafts when storage is available", () => {
    const values = new Map<string, string>();
    vi.stubGlobal("window", { localStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    } });
    writeStrengthDraft("draft", draft);
    expect(readStrengthDraft("draft")).toEqual(draft);
    writeStrengthDraft("draft", null);
    expect(readStrengthDraft("draft")).toBeNull();
  });
});
