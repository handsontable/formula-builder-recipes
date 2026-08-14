import type { ICellEditorParams } from "ag-grid-community";
import { afterEach, describe, expect, it } from "vitest";
import { type FormulaEditorHost, createFormulaCellEditor } from "../src/formulaCellEditor";

interface HostLog {
  started: {
    cell: HTMLElement;
    eventKey: string | null;
    displayRowIndex: number | null;
    colId: string;
  }[];
  destroyed: number;
  blocked: boolean;
}

function makeHost(): { host: FormulaEditorHost; log: HostLog } {
  const log: HostLog = { started: [], destroyed: 0, blocked: false };
  const host: FormulaEditorHost = {
    isEditingBlocked: () => log.blocked,
    handleEditorStarted: (cell, eventKey, displayRowIndex, colId) => {
      log.started.push({ cell, eventKey, displayRowIndex, colId });
    },
    handleEditorDestroyed: () => {
      log.destroyed += 1;
    },
  };

  return { host, log };
}

function makeParams(eventKey: string | null): ICellEditorParams {
  const cellEl = document.createElement("div");

  document.body.appendChild(cellEl);

  return {
    eventKey,
    node: { rowIndex: 3 },
    column: { getColId: () => "c2" },
    eGridCell: cellEl,
  } as unknown as ICellEditorParams;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("createFormulaCellEditor", () => {
  it("returns an inert placeholder gui and cancel-after-end", () => {
    const { host } = makeHost();
    const EditorClass = createFormulaCellEditor(() => host);
    const editor = new EditorClass();

    editor.init?.(makeParams(null));

    expect(editor.getGui().className).toBe("hfe-ag-editor-placeholder");
    expect(editor.isPopup?.()).toBeUndefined();
    expect(editor.isCancelAfterEnd?.()).toBe(true);
    expect(editor.getValue()).toBeUndefined();
  });

  it("hands the cell element, eventKey and coordinates to the host on attach", () => {
    const { host, log } = makeHost();
    const EditorClass = createFormulaCellEditor(() => host);
    const editor = new EditorClass();
    const params = makeParams("x");

    editor.init?.(params);
    editor.afterGuiAttached?.();

    expect(log.started).toHaveLength(1);
    expect(log.started[0]?.eventKey).toBe("x");
    expect(log.started[0]?.displayRowIndex).toBe(3);
    expect(log.started[0]?.colId).toBe("c2");
    expect(log.started[0]?.cell).toBe(params.eGridCell);
  });

  it("notifies the host on destroy only after attach", () => {
    const { host, log } = makeHost();
    const EditorClass = createFormulaCellEditor(() => host);

    const neverAttached = new EditorClass();

    neverAttached.init?.(makeParams(null));
    neverAttached.destroy?.();
    expect(log.destroyed).toBe(0);

    const attached = new EditorClass();

    attached.init?.(makeParams(null));
    attached.afterGuiAttached?.();
    attached.destroy?.();
    expect(log.destroyed).toBe(1);
  });

  it("cancels before start when the host blocks editing", () => {
    const { host, log } = makeHost();

    log.blocked = true;

    const EditorClass = createFormulaCellEditor(() => host);
    const editor = new EditorClass();

    editor.init?.(makeParams(null));

    expect(editor.isCancelBeforeStart?.()).toBe(true);
  });
});
