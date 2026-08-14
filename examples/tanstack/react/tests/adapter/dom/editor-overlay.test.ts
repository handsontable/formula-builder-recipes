import { describe, expect, it } from "vitest";
import {
  createEditorOverlay,
  removeEditorOverlay,
  updateFrozenOverlayClip,
} from "../../../src/adapter/dom/editorOverlay";
import { STACKING_ORDER } from "../../../src/adapter/dom/zIndexes";

function stubRect(rect: Partial<DOMRect>): DOMRect {
  return {
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
    width: 0,
    height: 0,
    x: 0,
    y: 0,
    toJSON: () => ({}),
    ...rect,
  } as DOMRect;
}

describe("createEditorOverlay", () => {
  it("appends an overlay div to the container", () => {
    const container = document.createElement("div");
    container.getBoundingClientRect = () => stubRect({ left: 10, top: 10 });
    const cell = document.createElement("div");
    cell.getBoundingClientRect = () => stubRect({ left: 20, top: 30, width: 50, height: 20 });
    container.appendChild(cell);

    const overlay = createEditorOverlay(container, cell);

    expect(container.contains(overlay)).toBe(true);
    expect(overlay.className).toBe("hfe-tanstack-overlay");
  });

  it("positions the overlay relative to the container, accounting for scroll", () => {
    const container = document.createElement("div");
    container.getBoundingClientRect = () => stubRect({ left: 10, top: 10 });
    Object.defineProperty(container, "scrollLeft", { value: 5, configurable: true });
    Object.defineProperty(container, "scrollTop", { value: 7, configurable: true });
    const cell = document.createElement("div");
    cell.getBoundingClientRect = () => stubRect({ left: 20, top: 30, width: 50, height: 20 });
    container.appendChild(cell);

    const overlay = createEditorOverlay(container, cell);

    expect(overlay.style.left).toBe(`${20 - 10 + 5}px`);
    expect(overlay.style.top).toBe(`${30 - 10 + 7}px`);
    expect(overlay.style.minWidth).toBe("50px");
    expect(overlay.style.height).toBe("20px");
  });

  it("excludes the container's border from the origin (padding-box, not border-box)", () => {
    const container = document.createElement("div");

    container.getBoundingClientRect = () => stubRect({ left: 10, top: 10 });
    Object.defineProperty(container, "clientLeft", { value: 1, configurable: true });
    Object.defineProperty(container, "clientTop", { value: 1, configurable: true });
    const cell = document.createElement("div");

    cell.getBoundingClientRect = () => stubRect({ left: 20, top: 30, width: 50, height: 20 });
    container.appendChild(cell);

    const overlay = createEditorOverlay(container, cell);

    expect(overlay.style.left).toBe(`${20 - 10 - 1}px`);
    expect(overlay.style.top).toBe(`${30 - 10 - 1}px`);
  });

  it("excludes the container's border for a row-frozen sticky overlay", () => {
    const container = document.createElement("div");

    container.getBoundingClientRect = () => stubRect({ left: 10, top: 10 });
    Object.defineProperty(container, "clientLeft", { value: 1, configurable: true });
    Object.defineProperty(container, "clientTop", { value: 1, configurable: true });
    const cell = document.createElement("div");

    cell.getBoundingClientRect = () => stubRect({ left: 20, top: 30, width: 50, height: 20 });
    container.appendChild(cell);

    const overlay = createEditorOverlay(container, cell, { row: true, col: false });

    expect(overlay.style.top).toBe(`${30 - 10 - 1}px`);
  });

  it("sets a fixed z-index so the overlay renders above grid content", () => {
    const container = document.createElement("div");
    container.getBoundingClientRect = () => stubRect({});
    const cell = document.createElement("div");
    cell.getBoundingClientRect = () => stubRect({});
    container.appendChild(cell);

    const overlay = createEditorOverlay(container, cell);

    expect(overlay.style.zIndex).toBe("20");
  });

  it("keeps a scrollable overlay below every sticky layer in STACKING_ORDER", () => {
    const overlay = createEditorOverlay(
      document.createElement("div"),
      document.createElement("div"),
    );
    const maxSticky = Math.max(...Object.values(STACKING_ORDER));

    expect(Number(overlay.style.zIndex)).toBeLessThan(maxSticky);
  });

  it("positions a row-frozen edited cell in a sticky wrapper above every sticky layer", () => {
    const container = document.createElement("div");
    container.getBoundingClientRect = () => stubRect({ left: 10, top: 10 });
    Object.defineProperty(container, "scrollHeight", { value: 4000, configurable: true });
    const cell = document.createElement("div");
    cell.getBoundingClientRect = () => stubRect({ left: 20, top: 30, width: 50, height: 20 });
    container.appendChild(cell);

    const overlay = createEditorOverlay(container, cell, { row: true, col: false });
    const wrapper = overlay.parentElement;
    const maxSticky = Math.max(...Object.values(STACKING_ORDER));

    expect(wrapper).not.toBe(container);
    expect(container.contains(overlay)).toBe(true);
    expect(overlay.style.position).toBe("sticky");
    expect(overlay.style.top).toBe(`${30 - 10}px`);
    expect(wrapper?.style.top).toBe("0px");
    expect(wrapper?.style.height).toBe("4000px");
    expect(Number(overlay.style.zIndex)).toBeGreaterThan(maxSticky);
  });

  it("positions a col-frozen edited cell sticky on the left axis only", () => {
    const container = document.createElement("div");
    container.getBoundingClientRect = () => stubRect({ left: 10, top: 10 });
    Object.defineProperty(container, "scrollWidth", { value: 6000, configurable: true });
    const cell = document.createElement("div");
    cell.getBoundingClientRect = () => stubRect({ left: 20, top: 30, width: 50, height: 20 });
    container.appendChild(cell);

    const overlay = createEditorOverlay(container, cell, { row: false, col: true });
    const wrapper = overlay.parentElement;

    expect(overlay.style.left).toBe(`${20 - 10}px`);
    expect(overlay.style.top).toBe("");
    expect(wrapper?.style.left).toBe("0px");
    expect(wrapper?.style.width).toBe("6000px");
    expect(wrapper?.style.height).toBe("20px");
  });

  it("keeps a frozen overlay cell-sized instead of stretching to the full-span wrapper", () => {
    const container = document.createElement("div");
    container.getBoundingClientRect = () => stubRect({ left: 10, top: 10 });
    Object.defineProperty(container, "scrollWidth", { value: 6000, configurable: true });
    const cell = document.createElement("div");
    cell.getBoundingClientRect = () => stubRect({ left: 20, top: 30, width: 50, height: 20 });
    container.appendChild(cell);

    const overlay = createEditorOverlay(container, cell, { row: true, col: true });

    expect(overlay.style.width).toBe("fit-content");
    expect(overlay.style.minWidth).toBe("50px");
  });

  it("keeps a col-only frozen overlay between the frozen-col and frozen-row layers", () => {
    const container = document.createElement("div");
    container.getBoundingClientRect = () => stubRect({ left: 10, top: 10 });
    const cell = document.createElement("div");
    cell.getBoundingClientRect = () => stubRect({ left: 20, top: 30, width: 50, height: 20 });
    container.appendChild(cell);

    const overlay = createEditorOverlay(container, cell, { row: false, col: true });

    expect(Number(overlay.style.zIndex)).toBeGreaterThan(STACKING_ORDER.cellFrozenCol);
    expect(Number(overlay.style.zIndex)).toBeLessThan(STACKING_ORDER.cellFrozenRow);
  });

  it("updateFrozenOverlayClip clips the wrapper where it overlaps the frozen-col pane", () => {
    const container = document.createElement("div");
    container.getBoundingClientRect = () => stubRect({ left: 10, top: 10 });
    const cell = document.createElement("div");
    cell.getBoundingClientRect = () => stubRect({ left: 20, top: 30, width: 50, height: 20 });
    container.appendChild(cell);

    const overlay = createEditorOverlay(container, cell, { row: true, col: false });
    const wrapper = overlay.parentElement as HTMLElement;

    wrapper.getBoundingClientRect = () => stubRect({ left: 40 });

    updateFrozenOverlayClip(overlay, container, 80);

    expect(wrapper.style.clipPath).toBe("inset(0 0 0 50px)");

    updateFrozenOverlayClip(overlay, container, 20);

    expect(wrapper.style.clipPath).toBe("");
  });

  it("updateFrozenOverlayClip ignores a plain scrollable overlay", () => {
    const container = document.createElement("div");
    container.getBoundingClientRect = () => stubRect({});
    const cell = document.createElement("div");
    cell.getBoundingClientRect = () => stubRect({});
    container.appendChild(cell);

    const overlay = createEditorOverlay(container, cell);

    updateFrozenOverlayClip(overlay, container, 80);

    expect(container.style.clipPath).toBe("");
  });

  it("removeEditorOverlay removes the sticky wrapper for a frozen overlay", () => {
    const container = document.createElement("div");
    container.getBoundingClientRect = () => stubRect({});
    const cell = document.createElement("div");
    cell.getBoundingClientRect = () => stubRect({});
    container.appendChild(cell);

    const overlay = createEditorOverlay(container, cell, { row: true, col: false });
    const wrapper = overlay.parentElement;

    removeEditorOverlay(overlay);

    expect(wrapper?.isConnected).toBe(false);
    expect(container.contains(wrapper)).toBe(false);
  });

  it("removeEditorOverlay removes a plain scrollable overlay directly", () => {
    const container = document.createElement("div");
    container.getBoundingClientRect = () => stubRect({});
    const cell = document.createElement("div");
    cell.getBoundingClientRect = () => stubRect({});
    container.appendChild(cell);

    const overlay = createEditorOverlay(container, cell);

    removeEditorOverlay(overlay);

    expect(container.contains(overlay)).toBe(false);
  });
});
