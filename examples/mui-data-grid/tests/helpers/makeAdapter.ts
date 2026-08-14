import { afterEach } from "vitest";
import { MuiDataGridAdapter } from "../../src/adapter/muiDataGridAdapter";
import type { HyperFormulaForMui, MuiSelectionController } from "../../src/adapter/types";
import type { FakeApiCall } from "./fakeApiRef";
import { createFakeApiRef } from "./fakeApiRef";
import type { FakeGridStateSeed } from "./fakeGridState";
import { createFakeGridState } from "./fakeGridState";

const liveAdapters = new Set<MuiDataGridAdapter>();

afterEach(() => {
  for (const adapter of liveAdapters) {
    adapter.destroy();
  }

  liveAdapters.clear();
});

export interface WrittenCell {
  sheet: number;
  row: number;
  col: number;
  value: unknown;
}

export interface StubEngine extends HyperFormulaForMui {
  written: WrittenCell[];
}

export interface MakeAdapterOptions {
  seed?: Partial<FakeGridStateSeed>;
  scrollerRect?: { x: number; y: number };
  hfColumnFields?: string[];
  isColumnEditable?: (field: string) => boolean;
  cellText?: string;
  selection?: MuiSelectionController;
  sheetName?: string;
}

function createStubEngine(cellText: string): StubEngine {
  const written: WrittenCell[] = [];

  return {
    getCellValue: () => "",
    getCellFormula: () => (cellText.length > 0 ? cellText : undefined),
    setCellContents: (addr: { sheet: number; row: number; col: number }, contents: unknown) => {
      const value = Array.isArray(contents) ? contents[0]?.[0] : contents;

      written.push({ sheet: addr.sheet, row: addr.row, col: addr.col, value });
    },
    getSheetId: () => 0,
    written,
  };
}

function createScroller(rect: { x: number; y: number }): HTMLElement {
  const scroller = document.createElement("div");

  scroller.getBoundingClientRect = () =>
    ({
      x: rect.x,
      y: rect.y,
      left: rect.x,
      top: rect.y,
      right: rect.x + 300,
      bottom: rect.y + 160,
      width: 300,
      height: 160,
      toJSON: () => ({}),
    }) as DOMRect;

  return scroller;
}

export function makeAdapter(options: MakeAdapterOptions = {}): {
  adapter: MuiDataGridAdapter;
  calls: FakeApiCall[];
  seed: FakeGridStateSeed;
  container: HTMLElement;
  engine: StubEngine;
  publish: (name: string, params: unknown, event?: unknown) => void;
  apiRef: ReturnType<typeof createFakeApiRef>["apiRef"];
} {
  const scroller = createScroller(options.scrollerRect ?? { x: 0, y: 0 });
  const { reader, seed } = createFakeGridState({ ...options.seed, scroller });
  const { apiRef, calls, publish } = createFakeApiRef();
  const container = document.createElement("div");
  const engine = createStubEngine(options.cellText ?? "");

  const adapter = new MuiDataGridAdapter({
    container,
    api: apiRef,
    state: reader,
    hyperformula: engine,
    hfColumnFields: options.hfColumnFields ?? ["a", "b", "c"],
    isColumnEditable: options.isColumnEditable ?? (() => true),
    ...(options.selection !== undefined && { selection: options.selection }),
    ...(options.sheetName !== undefined && { sheetName: options.sheetName }),
  });

  adapter.connectGridEvents();

  const originalDestroy = adapter.destroy.bind(adapter);

  adapter.destroy = () => {
    liveAdapters.delete(adapter);
    originalDestroy();
  };
  liveAdapters.add(adapter);

  return { adapter, calls, seed, container, engine, publish, apiRef };
}
