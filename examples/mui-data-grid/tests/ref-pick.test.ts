import { describe, expect, it, vi } from "vitest";
import type { RefPickDelegate } from "../src/adapter/refPick";
import { RefPickController } from "../src/adapter/refPick";
import { mouseEvent } from "./helpers";

function makeController() {
  const container = document.createElement("div");

  document.body.append(container);

  const delegate: RefPickDelegate = {
    scroller: () => null,
    getCellAddressAt: () => null,
    cellToAddress: () => null,
    focusedCellAddress: () => null,
    setEphemeralHighlight: vi.fn(),
    isBarDrivenCell: () => true,
    requestSwitchToInline: vi.fn(),
    setGestureGuard: vi.fn(),
    hfColForField: (field) => ({ a: 0, b: 1, c: 2 })[field] ?? null,
    getGridSize: () => ({ rows: 4, cols: 3 }),
  };
  const controller = new RefPickController(container, delegate);

  return { container, delegate, controller };
}

function makeColumnHeader(container: HTMLElement, field: string): HTMLElement {
  const header = document.createElement("div");

  header.className = "MuiDataGrid-columnHeader";
  header.dataset.field = field;
  container.append(header);

  return header;
}

describe("RefPickController bar-driven switch deferral", () => {
  it("emits switch-to-inline on the mouseup following a bar-driven cell mousedown", () => {
    const { container, delegate, controller } = makeController();

    try {
      controller.enter(undefined, () => true);
      controller.handleCellMouseDown({ id: 0, field: "a" }, mouseEvent());

      expect(delegate.requestSwitchToInline).not.toHaveBeenCalled();

      document.dispatchEvent(new MouseEvent("mouseup"));

      expect(delegate.requestSwitchToInline).toHaveBeenCalledTimes(1);
    } finally {
      controller.destroy();
      container.remove();
    }
  });

  it("does not emit switch-to-inline when exit() runs before the deferred mouseup", () => {
    const { container, delegate, controller } = makeController();

    try {
      controller.enter(undefined, () => true);
      controller.handleCellMouseDown({ id: 0, field: "a" }, mouseEvent());
      controller.exit();
      document.dispatchEvent(new MouseEvent("mouseup"));

      expect(delegate.requestSwitchToInline).not.toHaveBeenCalled();
    } finally {
      controller.destroy();
      container.remove();
    }
  });

  it("does not emit switch-to-inline when destroyed before the deferred mouseup", () => {
    const { container, delegate, controller } = makeController();

    try {
      controller.enter(undefined, () => true);
      controller.handleCellMouseDown({ id: 0, field: "a" }, mouseEvent());
      controller.destroy();
      document.dispatchEvent(new MouseEvent("mouseup"));

      expect(delegate.requestSwitchToInline).not.toHaveBeenCalled();
    } finally {
      container.remove();
    }
  });

  it("removes the deferred mouseup listener from the document after destroy", () => {
    const { container, controller } = makeController();
    const addSpy = vi.spyOn(document, "addEventListener");
    const removeSpy = vi.spyOn(document, "removeEventListener");

    try {
      controller.enter(undefined, () => true);
      controller.handleCellMouseDown({ id: 0, field: "a" }, mouseEvent());

      const registration = addSpy.mock.calls.find(([type]) => type === "mouseup");

      expect(registration).toBeDefined();

      const handler = registration?.[1];

      controller.destroy();

      expect(removeSpy).toHaveBeenCalledWith("mouseup", handler, expect.anything());
    } finally {
      container.remove();
      addSpy.mockRestore();
      removeSpy.mockRestore();
    }
  });
});

describe("RefPickController header picking", () => {
  it("emits a column pick from an eligible header mousedown through window mouseup", () => {
    const { container, controller } = makeController();
    const header = makeColumnHeader(container, "b");
    const picks: unknown[] = [];

    try {
      controller.enter(undefined, () => true);
      controller.onHeaderPick((pick) => picks.push(pick));
      header.dispatchEvent(mouseEvent());
      window.dispatchEvent(new MouseEvent("mouseup"));

      expect(picks).toEqual([{ axis: "column", sheet: "", start: 1, end: 1, append: false }]);
    } finally {
      controller.destroy();
      container.remove();
    }
  });

  it("leaves an ineligible header mousedown untouched", () => {
    const { container, controller } = makeController();
    const header = makeColumnHeader(container, "b");
    const picks: unknown[] = [];

    try {
      controller.enter(undefined, () => false);
      controller.onHeaderPick((pick) => picks.push(pick));

      const event = mouseEvent();

      header.dispatchEvent(event);
      window.dispatchEvent(new MouseEvent("mouseup"));

      expect(picks).toEqual([]);
      expect(event.defaultPrevented).toBe(false);
    } finally {
      controller.destroy();
      container.remove();
    }
  });

  it("prevents the trailing click on a header after an eligible header mousedown", () => {
    const { container, controller } = makeController();
    const header = makeColumnHeader(container, "b");

    try {
      controller.enter(undefined, () => true);
      header.dispatchEvent(mouseEvent());
      window.dispatchEvent(new MouseEvent("mouseup"));

      const clickEvent = new MouseEvent("click", { bubbles: true, cancelable: true });

      header.dispatchEvent(clickEvent);

      expect(clickEvent.defaultPrevented).toBe(true);
    } finally {
      controller.destroy();
      container.remove();
    }
  });

  it("leaves the trailing click on a header untouched after an ineligible header mousedown", () => {
    const { container, controller } = makeController();
    const header = makeColumnHeader(container, "b");

    try {
      controller.enter(undefined, () => false);
      header.dispatchEvent(mouseEvent());
      window.dispatchEvent(new MouseEvent("mouseup"));

      const clickEvent = new MouseEvent("click", { bubbles: true, cancelable: true });

      header.dispatchEvent(clickEvent);

      expect(clickEvent.defaultPrevented).toBe(false);
    } finally {
      controller.destroy();
      container.remove();
    }
  });

  it("extends the header span via handleColumnHeaderOver", () => {
    const { container, controller } = makeController();
    const header = makeColumnHeader(container, "b");
    const picks: unknown[] = [];

    try {
      controller.enter(undefined, () => true);
      controller.onHeaderPick((pick) => picks.push(pick));
      header.dispatchEvent(mouseEvent());
      controller.handleColumnHeaderOver({ field: "c" });
      window.dispatchEvent(new MouseEvent("mouseup"));

      expect(picks).toEqual([{ axis: "column", sheet: "", start: 1, end: 2, append: false }]);
    } finally {
      controller.destroy();
      container.remove();
    }
  });
});

describe("RefPickController ineligible header mousedown", () => {
  it("does not emit outside-click for an ineligible header mousedown", () => {
    const { container, delegate, controller } = makeController();

    try {
      delegate.focusedCellAddress = () => ({ sheet: "", row: 1, col: 1 });

      const outsideClicks: unknown[] = [];

      controller.onOutsideCellClick((address) => outsideClicks.push(address));
      controller.enter(undefined, () => false);

      const header = makeColumnHeader(container, "b");

      header.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));

      expect(outsideClicks).toEqual([]);
    } finally {
      controller.destroy();
      container.remove();
    }
  });
});

describe("RefPickController header drag interrupt recovery", () => {
  function startHeaderDrag() {
    const { container, delegate, controller } = makeController();
    const picks: unknown[] = [];

    controller.onHeaderPick((pick) => picks.push(pick));
    controller.enter(undefined, () => true);
    makeColumnHeader(container, "b").dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
    );

    return { container, delegate, controller, picks };
  }

  it("finishes a header drag on window blur", () => {
    const { container, controller, picks } = startHeaderDrag();

    try {
      window.dispatchEvent(new Event("blur"));

      expect(picks).toHaveLength(1);

      window.dispatchEvent(new MouseEvent("mouseup"));

      expect(picks).toHaveLength(1);
    } finally {
      controller.destroy();
      container.remove();
    }
  });

  it("finishes a header drag on a buttonless mousemove", () => {
    const { container, controller, picks } = startHeaderDrag();

    try {
      window.dispatchEvent(new MouseEvent("mousemove", { buttons: 0 }));

      expect(picks).toHaveLength(1);
    } finally {
      controller.destroy();
      container.remove();
    }
  });

  it("cancels a stale header drag when a cell pick begins", () => {
    const { container, delegate, controller, picks } = startHeaderDrag();

    try {
      delegate.cellToAddress = () => ({ sheet: "", row: 2, col: 1 });
      delegate.isBarDrivenCell = () => false;
      controller.handleCellMouseDown({ id: 2, field: "b" }, mouseEvent());
      window.dispatchEvent(new MouseEvent("mouseup"));

      expect(picks).toHaveLength(0);
    } finally {
      controller.destroy();
      container.remove();
    }
  });
});
