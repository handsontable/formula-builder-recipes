import { describe, expect, it, vi } from "vitest";
import { resolveSheetId } from "../src/bridge";
import { createEditorOverlay, positionEditorOverlay } from "../src/dom";
import type { HyperFormulaForAg } from "../src/types";
import { buildEngine } from "./helpers";

describe("resolveSheetId", () => {
  it("resolves a known sheet name to its id", () => {
    const engine = buildEngine([["=1"]], "Ledger");

    expect(resolveSheetId(engine as unknown as HyperFormulaForAg, "Ledger")).toBe(
      engine.getSheetId("Ledger"),
    );
  });

  it("throws for an unknown sheet name instead of writing into sheet 0", () => {
    const engine = buildEngine([["=1"]], "Ledger");

    expect(() => resolveSheetId(engine as unknown as HyperFormulaForAg, "Nope")).toThrow(
      'sheet "Nope" not found',
    );
  });

  it("defaults to sheet 0 when no sheet name is given", () => {
    expect(resolveSheetId({} as HyperFormulaForAg, undefined)).toBe(0);
  });
});

describe("editor overlay", () => {
  it("creates an absolutely-positioned overlay mounted in the layer", () => {
    const layer = document.createElement("div");
    const cell = document.createElement("div");
    const overlay = createEditorOverlay(layer, cell);

    expect(overlay.className).toBe("hfe-ag-inline-editor");
    expect(overlay.style.position).toBe("absolute");
    expect(overlay.parentElement).toBe(layer);
  });

  it("repositions against the layer without throwing", () => {
    const layer = document.createElement("div");
    const cell = document.createElement("div");
    const overlay = createEditorOverlay(layer, cell);

    expect(() => positionEditorOverlay(overlay, layer, cell)).not.toThrow();
    expect(overlay.style.left.endsWith("px")).toBe(true);
    expect(overlay.style.top.endsWith("px")).toBe(true);
  });

  function stubRect(element: HTMLElement, left: number, right: number): void {
    element.getBoundingClientRect = () =>
      ({ left, right, top: 0, bottom: 20, width: right - left, height: 20 }) as DOMRect;
  }

  it("anchors the overlay left edge in LTR so it grows toward the end edge", () => {
    const layer = document.createElement("div");
    const cell = document.createElement("div");

    stubRect(layer, 0, 1000);
    stubRect(cell, 100, 200);
    const overlay = createEditorOverlay(layer, cell);

    positionEditorOverlay(overlay, layer, cell);

    expect(overlay.style.left).toBe("100px");
    expect(overlay.style.right).toBe("");
  });

  it("anchors the overlay right edge in RTL so it grows toward the end edge", () => {
    const layer = document.createElement("div");
    const cell = document.createElement("div");

    stubRect(layer, 0, 1000);
    stubRect(cell, 800, 900);
    const computedStyle = vi
      .spyOn(window, "getComputedStyle")
      .mockReturnValue({ direction: "rtl" } as CSSStyleDeclaration);
    const overlay = createEditorOverlay(layer, cell);

    positionEditorOverlay(overlay, layer, cell);
    computedStyle.mockRestore();

    expect(overlay.style.right).toBe("100px");
    expect(overlay.style.left).toBe("");
  });
});
