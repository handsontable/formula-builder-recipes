import { describe, expect, it, vi } from "vitest";
import { makeAdapter, mouseEvent } from "./helpers";

describe("edit lifecycle", () => {
  it("beginEdit mounts an overlay over the cell and emits onInlineEditStart synchronously", () => {
    const { adapter, calls, container } = makeAdapter();
    const starts: { mount: HTMLElement; seed: string }[] = [];

    adapter.onInlineEditStart((mount, seed) => starts.push({ mount, seed }));
    adapter.beginEdit({ sheet: "", row: 1, col: 2 }, "=SU");

    const overlay = container.querySelector<HTMLElement>(".hfe-mui-edit-overlay");

    expect(starts).toHaveLength(1);
    expect(starts[0]?.seed).toBe("=SU");
    expect(starts[0]?.mount).toBe(overlay);
    expect(adapter.isOverlayEditing()).toBe(true);
    expect(calls).toEqual([]);
  });

  it("beginEdit positions the overlay from the visual geometry", () => {
    const { adapter, container, seed } = makeAdapter();

    seed.expandedSortedRowIds = [3, 2, 1, 0];
    adapter.beginEdit({ sheet: "", row: 3, col: 1 });

    const overlay = container.querySelector<HTMLElement>(".hfe-mui-edit-overlay");

    expect(overlay?.style.top).toBe("0px");
    expect(overlay?.style.left).toBe("100px");
    expect(overlay?.style.width).toBe("100px");
    expect(overlay?.style.height).toBe("40px");
  });

  it("beginEdit is a no-op for editable:false columns, formula-bar edits included", () => {
    const { adapter, calls, container } = makeAdapter({
      isColumnEditable: (field) => field !== "c",
    });
    const starts: unknown[] = [];

    adapter.onInlineEditStart((mount, seed) => starts.push({ mount, seed }));
    adapter.beginEdit({ sheet: "", row: 1, col: 2 });
    expect(starts).toEqual([]);
    expect(container.querySelector(".hfe-mui-edit-overlay")).toBeNull();
    expect(calls).toEqual([]);
  });

  it("beginEdit without seed falls back to the cell formula from HF", () => {
    const { adapter } = makeAdapter({ cellText: "=A1+B2" });
    const seeds: string[] = [];

    adapter.onInlineEditStart((_mount, seed) => seeds.push(seed));
    adapter.beginEdit({ sheet: "", row: 0, col: 0 });
    expect(seeds).toEqual(["=A1+B2"]);
  });

  it("grid-initiated mount emits onInlineEditStart with the pending seed", () => {
    const { adapter } = makeAdapter();
    const starts: { seed: string }[] = [];

    adapter.onInlineEditStart((_mount, seed) => starts.push({ seed }));
    adapter.setPendingSeed("5");
    adapter.registerEditStart(0, "a");
    adapter.notifyEditMount(document.createElement("div"));
    expect(starts).toHaveLength(1);
    expect(starts[0]?.seed).toBe("5");
  });

  it("grid-initiated mount hosts the editor in a cell-sized overlay, not the in-cell mount", () => {
    const { adapter, container } = makeAdapter();
    const starts: HTMLElement[] = [];
    const cellMount = document.createElement("div");

    adapter.onInlineEditStart((mount) => starts.push(mount));
    adapter.registerEditStart(0, "a");
    adapter.notifyEditMount(cellMount);

    const overlay = container.querySelector<HTMLElement>(".hfe-mui-edit-overlay");

    expect(overlay).not.toBeNull();
    expect(starts[0]).toBe(overlay);
    expect(starts[0]).not.toBe(cellMount);
    expect(overlay?.style.height).toBe("40px");
    expect(adapter.isOverlayEditing()).toBe(false);
  });

  it("the edit overlay stops keydown/keyup propagation to the document", () => {
    const { adapter, container } = makeAdapter();
    const documentKeyDown = vi.fn();
    const documentKeyUp = vi.fn();

    document.addEventListener("keydown", documentKeyDown);
    document.addEventListener("keyup", documentKeyUp);

    try {
      document.body.appendChild(container);
      adapter.registerEditStart(0, "a");
      adapter.notifyEditMount(document.createElement("div"));

      const overlay = container.querySelector<HTMLElement>(".hfe-mui-edit-overlay");

      if (!overlay) {
        throw new Error("expected the edit overlay to render");
      }

      overlay.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
      overlay.dispatchEvent(new KeyboardEvent("keyup", { key: "a", bubbles: true }));
      expect(documentKeyDown).not.toHaveBeenCalled();
      expect(documentKeyUp).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener("keydown", documentKeyDown);
      document.removeEventListener("keyup", documentKeyUp);
      container.remove();
    }
  });

  it("notifyEditUnmount removes the grid-initiated session's overlay", () => {
    const { adapter, container } = makeAdapter();

    adapter.registerEditStart(0, "a");
    adapter.notifyEditMount(document.createElement("div"));
    expect(container.querySelector(".hfe-mui-edit-overlay")).not.toBeNull();
    adapter.notifyEditUnmount();
    expect(container.querySelector(".hfe-mui-edit-overlay")).toBeNull();
  });

  it("commit on a grid-initiated session writes HF, stops edit mode, advances selection", () => {
    const { adapter, calls, engine } = makeAdapter();

    adapter.registerEditStart(0, "a");
    adapter.notifyEditMount(document.createElement("div"));
    adapter.commit("=SUM(A1:A2)", "down");
    expect(engine.written).toContainEqual({ sheet: 0, row: 0, col: 0, value: "=SUM(A1:A2)" });
    expect(calls).toContainEqual({
      method: "stopCellEditMode",
      args: [{ id: 0, field: "a", ignoreModifications: true }],
    });
    expect(calls).toContainEqual({ method: "setCellFocus", args: [1, "a"] });
  });

  it("commit on an overlay session writes HF, removes the overlay, emits close, advances selection", () => {
    const { adapter, calls, container, engine } = makeAdapter();
    let closed = 0;

    adapter.onInlineEditClose(() => closed++);
    adapter.beginEdit({ sheet: "", row: 0, col: 0 });
    adapter.commit("=SUM(A1:A2)", "down");
    expect(engine.written).toContainEqual({ sheet: 0, row: 0, col: 0, value: "=SUM(A1:A2)" });
    expect(container.querySelector(".hfe-mui-edit-overlay")).toBeNull();
    expect(closed).toBe(1);
    expect(adapter.isOverlayEditing()).toBe(false);
    expect(calls.some((call) => call.method === "stopCellEditMode")).toBe(false);
    expect(calls).toContainEqual({ method: "setCellFocus", args: [1, "a"] });
  });

  it("cancel on an overlay session removes the overlay and emits close", () => {
    const { adapter, calls, container } = makeAdapter();
    let closed = 0;

    adapter.onInlineEditClose(() => closed++);
    adapter.beginEdit({ sheet: "", row: 0, col: 0 });
    adapter.cancel();
    expect(container.querySelector(".hfe-mui-edit-overlay")).toBeNull();
    expect(closed).toBe(1);
    expect(calls.some((call) => call.method === "stopCellEditMode")).toBe(false);
  });

  it("cancel restores the active cell to the edited address", () => {
    const { adapter, calls, seed } = makeAdapter();

    seed.focusedCell = { id: 2, field: "b" };
    adapter.registerEditStart(0, "a");
    adapter.notifyEditMount(document.createElement("div"));
    adapter.cancel();
    expect(calls).toContainEqual({ method: "setCellFocus", args: [0, "a"] });
  });

  it("cancel on a grid-initiated session stops edit mode and unmount emits close", () => {
    const { adapter, calls } = makeAdapter();
    let closed = 0;

    adapter.onInlineEditClose(() => closed++);
    adapter.registerEditStart(0, "a");
    adapter.notifyEditMount(document.createElement("div"));
    adapter.cancel();
    adapter.notifyEditUnmount();
    expect(calls.some((call) => call.method === "stopCellEditMode")).toBe(true);
    expect(closed).toBe(1);
  });

  it("notifyEditUnmount clears the editing session before emitting close", () => {
    const { adapter, seed } = makeAdapter();
    const actives: unknown[] = [];

    adapter.onInlineEditClose(() => actives.push(adapter.getActiveCell()));
    adapter.registerEditStart(0, "a");
    adapter.notifyEditMount(document.createElement("div"));
    seed.focusedCell = { id: 2, field: "b" };
    adapter.notifyEditUnmount();
    expect(actives).toEqual([{ sheet: "", row: 2, col: 1 }]);
  });

  it("setInlineEditorVisible toggles the hidden class on the overlay", () => {
    const { adapter, container } = makeAdapter();

    adapter.beginEdit({ sheet: "", row: 0, col: 0 });
    adapter.setInlineEditorVisible(false);

    const overlay = container.querySelector<HTMLElement>(".hfe-mui-edit-overlay");

    expect(overlay?.classList.contains("hfe-mui-edit-hidden")).toBe(true);
    adapter.setInlineEditorVisible(true);
    expect(overlay?.classList.contains("hfe-mui-edit-hidden")).toBe(false);
  });

  it("double-click on the bar-edited cell fires onSwitchToInline", () => {
    const { adapter } = makeAdapter();
    let switched = 0;

    adapter.onSwitchToInline(() => switched++);
    adapter.beginEdit({ sheet: "", row: 0, col: 0 });
    adapter.setInlineEditorVisible(false);
    adapter.handleCellDoubleClick(0, "a");
    expect(switched).toBe(1);
  });

  it("single mousedown on the edited cell during a bar-driven session fires onSwitchToInline instead of an outside click", () => {
    const { adapter, publish } = makeAdapter();
    const clicks: unknown[] = [];
    let switched = 0;

    adapter.onSwitchToInline(() => switched++);
    adapter.onOutsideCellClick((address) => clicks.push(address));
    adapter.beginEdit({ sheet: "", row: 0, col: 0 });
    adapter.setInlineEditorVisible(false);
    adapter.enterRefSelectionMode(undefined, () => false);

    const event = mouseEvent();

    publish("cellMouseDown", { id: 0, field: "a" }, event);
    expect(switched).toBe(0);
    document.dispatchEvent(new MouseEvent("mouseup"));
    expect(switched).toBe(1);
    expect(clicks).toEqual([]);
    expect(event.defaultPrevented).toBe(true);
  });

  it("single mousedown on the edited cell wins over an eligible ref pick", () => {
    const { adapter, publish } = makeAdapter();
    const picks: unknown[] = [];
    let switched = 0;

    adapter.onSwitchToInline(() => switched++);
    adapter.onCellPick((pick) => picks.push(pick));
    adapter.beginEdit({ sheet: "", row: 0, col: 0 });
    adapter.setInlineEditorVisible(false);
    adapter.enterRefSelectionMode(undefined, () => true);
    publish("cellMouseDown", { id: 0, field: "a" }, mouseEvent());
    document.dispatchEvent(new MouseEvent("mouseup"));
    expect(switched).toBe(1);
    expect(picks).toEqual([]);
  });

  it("destroy removes a live overlay", () => {
    const { adapter, container } = makeAdapter();

    adapter.beginEdit({ sheet: "", row: 0, col: 0 });
    adapter.destroy();
    expect(container.querySelector(".hfe-mui-edit-overlay")).toBeNull();
  });

  it("destroy stops native edit mode for a live grid-initiated session", () => {
    const { adapter, calls } = makeAdapter();

    adapter.registerEditStart(0, "a");
    adapter.notifyEditMount(document.createElement("div"));
    adapter.destroy();
    expect(calls).toContainEqual({
      method: "stopCellEditMode",
      args: [{ id: 0, field: "a", ignoreModifications: true }],
    });
  });

  it("destroy removes a grid-initiated session's overlay", () => {
    const { adapter, container } = makeAdapter();

    adapter.registerEditStart(0, "a");
    adapter.notifyEditMount(document.createElement("div"));
    adapter.destroy();
    expect(container.querySelector(".hfe-mui-edit-overlay")).toBeNull();
  });
});
