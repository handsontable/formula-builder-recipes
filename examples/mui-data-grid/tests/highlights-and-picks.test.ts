import { describe, expect, it } from "vitest";
import { highlightTop, makeAdapter, mouseEvent, nextFrame } from "./helpers";

describe("highlights", () => {
  it("renders a range rect positioned from geometry, spanning unmounted rows", () => {
    const { adapter, container } = makeAdapter();

    adapter.setHighlights([
      {
        range: { start: { sheet: "", row: 0, col: 0 }, end: { sheet: "", row: 2, col: 1 } },
        color: "#0A84FF",
      },
    ]);

    const rects = container.querySelectorAll<HTMLElement>(".hfe-highlight__item");

    expect(rects).toHaveLength(1);
    expect(rects[0]?.style.left).toBe("0px");
    expect(rects[0]?.style.top).toBe("0px");
    expect(rects[0]?.style.width).toBe("200px");
    expect(rects[0]?.style.height).toBe("120px");
  });

  it("recomputes after a sort changes the mapping", async () => {
    const { adapter, container, seed, publish } = makeAdapter();

    adapter.setHighlights([
      {
        range: { start: { sheet: "", row: 0, col: 0 }, end: { sheet: "", row: 0, col: 0 } },
        color: "#0A84FF",
      },
    ]);
    const before = highlightTop(container);

    seed.expandedSortedRowIds = [3, 2, 1, 0];
    publish("sortedRowsSet", {});
    await nextFrame();

    expect(highlightTop(container)).not.toBe(before);
  });

  it("clamps a range spanning the current page from both sides to the page window", () => {
    const { adapter, container, seed } = makeAdapter();

    seed.paginationRange = { firstRowIndex: 1, lastRowIndex: 2 };
    adapter.setHighlights([
      {
        range: { start: { sheet: "", row: 0, col: 0 }, end: { sheet: "", row: 3, col: 0 } },
        color: "#0A84FF",
      },
    ]);

    const rects = container.querySelectorAll<HTMLElement>(".hfe-highlight__item");

    expect(rects).toHaveLength(1);
    expect(rects[0]?.style.top).toBe("0px");
    expect(rects[0]?.style.height).toBe("80px");
  });

  it("clamps a range endpoint hidden by a filter to the nearest visible row", () => {
    const { adapter, container, seed } = makeAdapter();

    seed.expandedSortedRowIds = [0, 1, 2];
    adapter.setHighlights([
      {
        range: { start: { sheet: "", row: 0, col: 0 }, end: { sheet: "", row: 3, col: 0 } },
        color: "#0A84FF",
      },
    ]);

    const rects = container.querySelectorAll<HTMLElement>(".hfe-highlight__item");

    expect(rects).toHaveLength(1);
    expect(rects[0]?.style.top).toBe("0px");
    expect(rects[0]?.style.height).toBe("120px");
  });

  it("drops a highlight whose rows are all hidden by a filter", () => {
    const { adapter, container, seed } = makeAdapter();

    seed.expandedSortedRowIds = [0, 1];
    adapter.setHighlights([
      {
        range: { start: { sheet: "", row: 2, col: 0 }, end: { sheet: "", row: 3, col: 0 } },
        color: "#0A84FF",
      },
    ]);

    expect(container.querySelectorAll(".hfe-highlight__item").length).toBe(0);
  });

  it("skips a range entirely before the current page", () => {
    const { adapter, container, seed } = makeAdapter();

    seed.paginationRange = { firstRowIndex: 2, lastRowIndex: 3 };
    adapter.setHighlights([
      {
        range: { start: { sheet: "", row: 0, col: 0 }, end: { sheet: "", row: 1, col: 0 } },
        color: "#0A84FF",
      },
    ]);

    expect(container.querySelectorAll(".hfe-highlight__item").length).toBe(0);
  });

  it("skips highlights for rows outside the current page", () => {
    const { adapter, container, seed } = makeAdapter();

    seed.paginationRange = { firstRowIndex: 0, lastRowIndex: 1 };
    adapter.setHighlights([
      {
        range: { start: { sheet: "", row: 3, col: 0 }, end: { sheet: "", row: 3, col: 0 } },
        color: "#0A84FF",
      },
    ]);

    expect(container.querySelectorAll(".hfe-highlight__item").length).toBe(0);
  });
});

describe("ref picks", () => {
  it("emits a cell pick translated to sheet coords when active", () => {
    const { adapter, publish, seed } = makeAdapter();
    const picks: unknown[] = [];

    seed.expandedSortedRowIds = [3, 2, 1, 0];
    adapter.enterRefSelectionMode(undefined, () => true);
    adapter.onCellPick((pick) => picks.push(pick));
    publish("cellMouseDown", { id: 3, field: "a" }, mouseEvent());
    window.dispatchEvent(new MouseEvent("mouseup"));

    expect(picks).toEqual([{ ref: { sheet: "", row: 3, col: 0 }, append: false }]);
  });

  it("does not begin a pick when ineligible", () => {
    const { adapter, publish } = makeAdapter();
    const picks: unknown[] = [];

    adapter.enterRefSelectionMode(undefined, () => false);
    adapter.onCellPick((pick) => picks.push(pick));
    publish("cellMouseDown", { id: 0, field: "a" }, mouseEvent());
    window.dispatchEvent(new MouseEvent("mouseup"));

    expect(picks).toEqual([]);
  });

  it("emits an outside cell click with the clicked cell's sheet address when ineligible", () => {
    const { adapter, publish, seed } = makeAdapter();
    const clicks: unknown[] = [];

    seed.expandedSortedRowIds = [3, 2, 1, 0];
    adapter.enterRefSelectionMode(undefined, () => false);
    adapter.onOutsideCellClick((address) => clicks.push(address));
    publish("cellMouseDown", { id: 3, field: "b" }, mouseEvent());

    expect(clicks).toEqual([{ sheet: "", row: 3, col: 1 }]);
  });

  it("does not begin a pick when the mousedown originates inside the editor", () => {
    const { adapter, publish } = makeAdapter();
    const picks: unknown[] = [];
    const cell = document.createElement("div");
    const editor = document.createElement("div");

    cell.className = "MuiDataGrid-cell";
    editor.className = "hfe-editor";
    cell.append(editor);
    document.body.append(cell);

    try {
      adapter.enterRefSelectionMode(undefined, () => true);
      adapter.onCellPick((pick) => picks.push(pick));
      editor.addEventListener("mousedown", (event) =>
        publish("cellMouseDown", { id: 0, field: "a" }, event),
      );
      editor.dispatchEvent(mouseEvent());
      window.dispatchEvent(new MouseEvent("mouseup"));
      expect(picks).toEqual([]);
    } finally {
      cell.remove();
    }
  });

  it("does not emit an outside cell click when an ineligible mousedown originates inside the editor", () => {
    const { adapter, publish } = makeAdapter();
    const clicks: unknown[] = [];
    const cell = document.createElement("div");
    const editor = document.createElement("div");

    cell.className = "MuiDataGrid-cell";
    editor.className = "hfe-editor";
    cell.append(editor);
    document.body.append(cell);

    try {
      adapter.enterRefSelectionMode(undefined, () => false);
      adapter.onOutsideCellClick((address) => clicks.push(address));
      editor.addEventListener("mousedown", (event) =>
        publish("cellMouseDown", { id: 0, field: "a" }, event),
      );
      editor.dispatchEvent(mouseEvent());
      expect(clicks).toEqual([]);
    } finally {
      cell.remove();
    }
  });

  it("does not emit an outside cell click for a document mousedown inside the popup portal", () => {
    const { adapter, seed } = makeAdapter();
    const clicks: unknown[] = [];
    const portal = document.createElement("div");

    portal.className = "hfe-popup-portal";
    document.body.append(portal);
    seed.focusedCell = { id: 0, field: "a" };

    try {
      adapter.enterRefSelectionMode(undefined, () => false);
      adapter.onOutsideCellClick((address) => clicks.push(address));
      portal.dispatchEvent(mouseEvent());
      expect(clicks).toEqual([]);
    } finally {
      portal.remove();
    }
  });
});

describe("header picks", () => {
  function makeColumnHeader(container: HTMLElement, field: string): HTMLElement {
    const header = document.createElement("div");

    header.className = "MuiDataGrid-columnHeader";
    header.dataset.field = field;
    container.append(header);

    return header;
  }

  it("surfaces a header pick through the public onHeaderPick", () => {
    const { adapter, container } = makeAdapter();
    const header = makeColumnHeader(container, "b");
    const picks: unknown[] = [];

    adapter.enterRefSelectionMode(undefined, () => true);
    adapter.onHeaderPick((pick) => picks.push(pick));
    header.dispatchEvent(mouseEvent());
    window.dispatchEvent(new MouseEvent("mouseup"));

    expect(picks).toEqual([{ axis: "column", sheet: "", start: 1, end: 1, append: false }]);
  });

  it("tints the stamped header element for a whole-column highlight", () => {
    const { adapter, container } = makeAdapter();
    const header = makeColumnHeader(container, "b");

    adapter.setHighlights([
      {
        range: { start: { sheet: "", row: 0, col: 1 }, end: { sheet: "", row: 2, col: 1 } },
        color: "#ff0000",
        whole: "column",
      },
    ]);

    expect(header.style.backgroundColor).not.toBe("");
  });
});
