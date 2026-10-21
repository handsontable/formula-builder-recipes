import type { CellRange, CellRun } from "hyperformula-ui";
import { describe, expect, it } from "vitest";
import { StickyHighlightRenderer } from "../../../src/adapter/dom/stickyHighlightRenderer";
import { STACKING_ORDER } from "../../../src/adapter/dom/zIndexes";

const RANGE: CellRange = {
  start: { sheet: "Sheet1", row: 0, col: 0 },
  end: { sheet: "Sheet1", row: 1, col: 1 },
};

function makeRenderer(opts: {
  runs: CellRun[];
  frozenColsRightEdge?: number;
  scrollHeight?: number;
  scrollWidth?: number;
}): {
  container: HTMLElement;
  renderer: StickyHighlightRenderer;
} {
  const container = document.createElement("div");

  document.body.appendChild(container);
  Object.defineProperty(container, "scrollHeight", {
    value: opts.scrollHeight ?? 2000,
    configurable: true,
  });
  Object.defineProperty(container, "scrollWidth", {
    value: opts.scrollWidth ?? 3000,
    configurable: true,
  });

  const renderer = new StickyHighlightRenderer({
    container,
    rangeRuns: () => opts.runs,
    frozenColsRightEdge: () => opts.frozenColsRightEdge ?? 0,
  });

  return { container, renderer };
}

function wrappers(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(".hfe-highlight__item")].map((inner) => {
    const wrapper = inner.parentElement;

    if (!wrapper) {
      throw new Error("expected a wrapper around the sticky highlight item");
    }

    return wrapper;
  });
}

function inner(wrapper: HTMLElement): HTMLElement {
  const el = wrapper.querySelector<HTMLElement>(".hfe-highlight__item");

  if (!el) {
    throw new Error("expected an inner sticky highlight item");
  }

  return el;
}

describe("StickyHighlightRenderer layer styling", () => {
  it("frozenCol run: sticky left, no sticky top, full-width wrapper", () => {
    const { container, renderer } = makeRenderer({
      runs: [{ layer: "frozenCol", left: 0, top: 28, width: 80, height: 28 }],
    });

    renderer.render([{ range: RANGE, color: "red" }], null);

    const [wrapper] = wrappers(container);

    if (!wrapper) {
      throw new Error("expected one sticky wrapper");
    }

    expect(inner(wrapper).style.position).toBe("sticky");
    expect(inner(wrapper).style.left).toBe("0px");
    expect(inner(wrapper).style.top).toBe("");
    expect(wrapper.style.left).toBe("0px");
    expect(wrapper.style.right).toBe("");
    expect(wrapper.style.top).toBe("28px");
    expect(wrapper.style.width).toBe("3000px");
    expect(wrapper.style.height).toBe("28px");
    expect(wrapper.style.zIndex).toBe(String(STACKING_ORDER.highlightFrozenColOnly));
    expect(wrapper.style.clipPath).toBe("");
    renderer.destroy();
    container.remove();
  });

  it("frozenRow run: sticky top, no sticky left, full-height wrapper", () => {
    const { container, renderer } = makeRenderer({
      runs: [{ layer: "frozenRow", left: 80, top: 0, width: 80, height: 28 }],
    });

    renderer.render([{ range: RANGE, color: "red" }], null);

    const [wrapper] = wrappers(container);

    if (!wrapper) {
      throw new Error("expected one sticky wrapper");
    }

    expect(inner(wrapper).style.position).toBe("sticky");
    expect(inner(wrapper).style.top).toBe("0px");
    expect(inner(wrapper).style.left).toBe("");
    expect(wrapper.style.top).toBe("0px");
    expect(wrapper.style.bottom).toBe("");
    expect(wrapper.style.height).toBe("2000px");
    expect(wrapper.style.left).toBe("80px");
    expect(wrapper.style.width).toBe("80px");
    expect(wrapper.style.zIndex).toBe(String(STACKING_ORDER.highlightFrozenRowOnly));
    renderer.destroy();
    container.remove();
  });

  it("frozenRow run: clipped on the left when frozen columns overlap it", () => {
    const { container, renderer } = makeRenderer({
      runs: [{ layer: "frozenRow", left: 80, top: 0, width: 80, height: 28 }],
      frozenColsRightEdge: 100,
    });

    renderer.render([{ range: RANGE, color: "red" }], null);

    const [wrapper] = wrappers(container);

    expect(wrapper?.style.clipPath).toBe("inset(0 0 0 20px)");
    renderer.destroy();
    container.remove();
  });

  it("corner run: both sticky coordinates, corner z-index", () => {
    const { container, renderer } = makeRenderer({
      runs: [{ layer: "corner", left: 0, top: 0, width: 80, height: 28 }],
    });

    renderer.render([{ range: RANGE, color: "red" }], null);

    const [wrapper] = wrappers(container);

    if (!wrapper) {
      throw new Error("expected one sticky wrapper");
    }

    expect(inner(wrapper).style.left).toBe("0px");
    expect(inner(wrapper).style.top).toBe("0px");
    expect(wrapper.style.left).toBe("0px");
    expect(wrapper.style.right).toBe("");
    expect(wrapper.style.top).toBe("0px");
    expect(wrapper.style.bottom).toBe("");
    expect(wrapper.style.width).toBe("3000px");
    expect(wrapper.style.height).toBe("2000px");
    expect(wrapper.style.zIndex).toBe(String(STACKING_ORDER.highlightCorner));
    renderer.destroy();
    container.remove();
  });

  it("sizes a full-span wrapper to the container's scroll extent, not just its visible client box, so the sticky highlight can't lose its pin at deep scroll", () => {
    const { container, renderer } = makeRenderer({
      runs: [{ layer: "corner", left: 0, top: 0, width: 80, height: 28 }],
      scrollHeight: 5000,
      scrollWidth: 4000,
    });

    renderer.render([{ range: RANGE, color: "red" }], null);

    const [wrapper] = wrappers(container);

    expect(wrapper?.style.height).toBe("5000px");
    expect(wrapper?.style.width).toBe("4000px");
    renderer.destroy();
    container.remove();
  });

  it("scroll runs produce no sticky wrappers", () => {
    const { container, renderer } = makeRenderer({
      runs: [{ layer: "scroll", left: 80, top: 28, width: 80, height: 28 }],
    });

    renderer.render([{ range: RANGE, color: "red" }], null);

    expect(wrappers(container)).toHaveLength(0);
    renderer.destroy();
    container.remove();
  });

  it("paints the highlight color and fills ephemeral highlights", () => {
    const { container, renderer } = makeRenderer({
      runs: [{ layer: "corner", left: 0, top: 0, width: 80, height: 28 }],
    });

    renderer.render([], { range: RANGE, color: "rgb(255, 0, 0)" });

    const [wrapper] = wrappers(container);

    if (!wrapper) {
      throw new Error("expected one sticky wrapper");
    }

    expect(inner(wrapper).style.borderColor).toBe("rgb(255, 0, 0)");
    expect(inner(wrapper).style.backgroundColor).not.toBe("transparent");
    renderer.destroy();
    container.remove();
  });
});

describe("StickyHighlightRenderer setClassName", () => {
  const CORNER_RUNS: CellRun[] = [{ layer: "corner", left: 0, top: 0, width: 80, height: 28 }];

  it("adds the class to sticky wrappers created after the call", () => {
    const { container, renderer } = makeRenderer({ runs: CORNER_RUNS });

    renderer.setClassName("my-theme");
    renderer.render([{ range: RANGE, color: "red" }], null);

    expect(wrappers(container)[0]?.classList.contains("my-theme")).toBe(true);
    renderer.destroy();
    container.remove();
  });

  it("adds the class to already-rendered sticky wrappers", () => {
    const { container, renderer } = makeRenderer({ runs: CORNER_RUNS });

    renderer.render([{ range: RANGE, color: "red" }], null);
    renderer.setClassName("my-theme");

    expect(wrappers(container)[0]?.classList.contains("my-theme")).toBe(true);
    renderer.destroy();
    container.remove();
  });

  it("removes the class when called with null", () => {
    const { container, renderer } = makeRenderer({ runs: CORNER_RUNS });

    renderer.setClassName("my-theme");
    renderer.render([{ range: RANGE, color: "red" }], null);
    renderer.setClassName(null);

    expect(wrappers(container)[0]?.classList.contains("my-theme")).toBe(false);
    renderer.destroy();
    container.remove();
  });
});
