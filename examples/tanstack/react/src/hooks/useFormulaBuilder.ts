import {
  CN,
  type CellAddress,
  type EditStartIntent,
  type EditStartKeyEvent,
  FormulaBuilder,
  cellErrorMessage,
  formatCellValue,
  resolveEditStartKey,
} from "hyperformula-ui";
import type { KeyboardEvent, MouseEvent } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { HyperFormulaForTanStack } from "../adapter/tanStackTableAdapter";
import { TanStackTableAdapter } from "../adapter/tanStackTableAdapter";
import {
  type StableTableIndex,
  buildStableTableIndex,
  computeStructureSignature,
  resolveSheetId,
} from "../bridge";
import type {
  CellCoords,
  CellProps,
  ColHeaderProps,
  ReactPopupsOptions,
  RowHeaderProps,
  TanStackCellLike,
  TanStackHeaderLike,
  TanStackRowLike,
  TanStackTableLike,
} from "../types";
import { useChangeVersion } from "./useChangeVersion";
import { useStableArray } from "./useStableArray";
import { useStablePopupsOptions } from "./useStablePopupsOptions";
import { useTableOrderSync } from "./useTableOrderSync";

export interface UseFormulaBuilderOptions {
  table: TanStackTableLike;
  hyperformula: HyperFormulaForTanStack;
  sheetName?: string;
  popups?: ReactPopupsOptions;
  scrollToCell?: (address: CellAddress) => void;
  shouldStartEdit?: (event: EditStartKeyEvent) => EditStartIntent | null;
}

export interface FormulaBuilderConnectors {
  containerRef: (element: HTMLElement | null) => void;
  getCellProps(cell: TanStackCellLike): CellProps;
  getCellValue(cell: TanStackCellLike): string;
  getColHeaderProps(header: TanStackHeaderLike): ColHeaderProps;
  getRowHeaderProps(row: TanStackRowLike): RowHeaderProps;
  readonly adapter: TanStackTableAdapter | null;
  readonly builder: FormulaBuilder | null;
}

interface BuilderInstances {
  adapter: TanStackTableAdapter;
  builder: FormulaBuilder;
}

interface LiveState {
  options: UseFormulaBuilderOptions;
  structure: StableTableIndex;
  instances: BuilderInstances | null;
  sheetId: number;
  cellValueCache: Map<string, unknown>;
  cellValueCacheVersion: number;
  cellValueCacheSheetId: number;
  cellValueCacheStructureSignature: string;
}

export function useFormulaBuilder(options: UseFormulaBuilderOptions): FormulaBuilderConnectors {
  if (!options.table) {
    throw new Error("useFormulaBuilder requires a TanStack Table instance");
  }

  if (!options.hyperformula) {
    throw new Error("useFormulaBuilder requires a HyperFormula instance");
  }

  const { table, hyperformula, sheetName = "" } = options;
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const stablePopups = useStablePopupsOptions(options.popups);
  const columnIds = table.getVisibleLeafColumns().map((column) => column.id);
  const rowIds = table.getRowModel().rows.map((row) => row.id);
  const pinnedColumnIds = table
    .getAllLeafColumns()
    .filter((column) => column.getIsPinned() === "left")
    .map((column) => column.id);
  const pinnedRowIds = table.getTopRows().map((row) => row.id);
  const stableColumnIds = useStableArray(columnIds);
  const stableRowIds = useStableArray(rowIds);
  const stablePinnedColumnIds = useStableArray(pinnedColumnIds);
  const stablePinnedRowIds = useStableArray(pinnedRowIds);
  const structure = useMemo(
    () => buildStableTableIndex(table),
    [stableColumnIds, stableRowIds, stablePinnedColumnIds, stablePinnedRowIds],
  );
  const sheetId = resolveSheetId(hyperformula, sheetName);
  const liveRef = useRef<LiveState>({
    options,
    structure,
    instances: null,
    sheetId,
    cellValueCache: new Map(),
    cellValueCacheVersion: -1,
    cellValueCacheSheetId: sheetId,
    cellValueCacheStructureSignature: "",
  });

  liveRef.current.options = options;
  liveRef.current.structure = structure;
  liveRef.current.sheetId = sheetId;

  const structureSignature = computeStructureSignature(liveRef.current.structure);

  const { version: changeVersion, bump } = useChangeVersion();

  const cellValueCacheIsStale =
    liveRef.current.cellValueCacheVersion !== changeVersion ||
    liveRef.current.cellValueCacheSheetId !== sheetId ||
    liveRef.current.cellValueCacheStructureSignature !== structureSignature;

  if (cellValueCacheIsStale) {
    liveRef.current.cellValueCache.clear();
    liveRef.current.cellValueCacheVersion = changeVersion;
    liveRef.current.cellValueCacheSheetId = sheetId;
    liveRef.current.cellValueCacheStructureSignature = structureSignature;
  }

  const dragSelectingRef = useRef(false);
  const didDragRef = useRef(false);

  useTableOrderSync(table, hyperformula, sheetName, () => {
    liveRef.current.instances?.adapter.notifyStructureChange();
    bump();
  });

  useEffect(() => {
    const stopDragSelecting = (): void => {
      dragSelectingRef.current = false;
    };

    window.addEventListener("mouseup", stopDragSelecting);

    return () => window.removeEventListener("mouseup", stopDragSelecting);
  }, []);

  useEffect(() => {
    if (container === null) {
      return;
    }

    const sheetId = resolveSheetId(hyperformula, sheetName);
    const adapter = new TanStackTableAdapter({
      container,
      hyperformula,
      sheetName,
      isRowFrozen: (row) => liveRef.current.structure.frozenRowIndexes.has(row),
      isColFrozen: (col) => liveRef.current.structure.frozenColIndexes.has(col),
      getGridSize: () => ({
        rows: liveRef.current.structure.rowHfIndexById.size,
        cols: liveRef.current.structure.columnHfIndexById.size,
      }),
      ...(liveRef.current.options.scrollToCell && {
        scrollToCell: (address: CellAddress) => liveRef.current.options.scrollToCell?.(address),
      }),
    });
    const builder = new FormulaBuilder({
      rootEl: container,
      adapter,
      hyperformula,
      sheetId,
      ...(stablePopups !== undefined && { popups: stablePopups }),
    });
    const unsubscribeChange = adapter.onChange(bump);
    const onValuesUpdated = (): void => bump();

    hyperformula.on?.("valuesUpdated", onValuesUpdated);

    liveRef.current.instances = { adapter, builder };
    bump();

    return () => {
      hyperformula.off?.("valuesUpdated", onValuesUpdated);
      unsubscribeChange();
      builder.destroy();
      adapter.destroy();
      liveRef.current.instances = null;
      bump();
    };
  }, [container, hyperformula, sheetName, stablePopups, structureSignature, bump]);

  const connectorsRef = useRef<FormulaBuilderConnectors | null>(null);

  if (connectorsRef.current === null) {
    connectorsRef.current = createConnectors(liveRef, setContainer, dragSelectingRef, didDragRef);
  }

  return connectorsRef.current;
}

interface RangeBounds {
  rowMin: number;
  rowMax: number;
  colMin: number;
  colMax: number;
}

function stepActiveRowMajor(active: CellCoords, bounds: RangeBounds, step: 1 | -1): CellCoords {
  const width = bounds.colMax - bounds.colMin + 1;
  const height = bounds.rowMax - bounds.rowMin + 1;
  const total = width * height;
  const index = (active.row - bounds.rowMin) * width + (active.col - bounds.colMin);
  const nextIndex = (((index + step) % total) + total) % total;

  return {
    row: bounds.rowMin + Math.floor(nextIndex / width),
    col: bounds.colMin + (nextIndex % width),
  };
}

function createConnectors(
  liveRef: { current: LiveState },
  setContainer: (element: HTMLElement | null) => void,
  dragSelectingRef: { current: boolean },
  didDragRef: { current: boolean },
): FormulaBuilderConnectors {
  const resolveCoords = (cell: TanStackCellLike): CellCoords => {
    const { structure } = liveRef.current;

    return {
      row: structure.rowHfIndexById.get(cell.row.id) ?? -1,
      col: structure.columnHfIndexById.get(cell.column.id) ?? -1,
    };
  };

  const readEngineCellValue = (row: number, col: number): unknown => {
    const { options, sheetId, cellValueCache } = liveRef.current;
    const cellKey = `${row}:${col}`;

    if (cellValueCache.has(cellKey)) {
      return cellValueCache.get(cellKey);
    }

    const value = options.hyperformula.getCellValue({ sheet: sheetId, row, col });

    cellValueCache.set(cellKey, value);

    return value;
  };

  const getSelection = (): CellCoords | null => {
    return liveRef.current.instances?.adapter.getSelected() ?? null;
  };

  const selectCell = ({ row, col }: CellCoords): void => {
    const { instances } = liveRef.current;

    if (!instances) {
      return;
    }

    if (!instances.adapter.isEditing()) {
      instances.adapter.setSelected(row, col);

      return;
    }

    if (instances.builder.editor.isRefSelectionActive()) {
      return;
    }

    instances.builder.editor.closeUnbalancedParens();
    instances.adapter.commit(instances.builder.editor.getValue());
    instances.adapter.setSelected(row, col);
  };

  const openEditor = ({ row, col }: CellCoords, seed?: string): void => {
    liveRef.current.instances?.adapter.openEditor(row, col, seed);
  };

  const connectors: FormulaBuilderConnectors = {
    containerRef: setContainer,

    get adapter() {
      return liveRef.current.instances?.adapter ?? null;
    },

    get builder() {
      return liveRef.current.instances?.builder ?? null;
    },

    getCellProps(cell) {
      const { row, col } = resolveCoords(cell);
      const selected = getSelection();
      const isSelected = selected !== null && selected.row === row && selected.col === col;
      const isTabStop = isSelected || (selected === null && row === 0 && col === 0);
      const errorMessage = cellErrorMessage(readEngineCellValue(row, col));
      const adapter = liveRef.current.instances?.adapter;
      const selectedRange = adapter?.getSelectedRange() ?? null;
      const isInRange = (() => {
        if (!selectedRange) {
          return false;
        }

        const { anchor, focus } = selectedRange;

        if (anchor.row === focus.row && anchor.col === focus.col) {
          return false;
        }

        return (
          row >= Math.min(anchor.row, focus.row) &&
          row <= Math.max(anchor.row, focus.row) &&
          col >= Math.min(anchor.col, focus.col) &&
          col <= Math.max(anchor.col, focus.col)
        );
      })();
      const rangeEdges = (() => {
        if (!isInRange || !selectedRange) {
          return "";
        }

        const { anchor, focus } = selectedRange;
        const edges: string[] = [];

        if (row === Math.min(anchor.row, focus.row)) {
          edges.push("top");
        }

        if (row === Math.max(anchor.row, focus.row)) {
          edges.push("bottom");
        }

        if (col === Math.min(anchor.col, focus.col)) {
          edges.push("left");
        }

        if (col === Math.max(anchor.col, focus.col)) {
          edges.push("right");
        }

        return edges.join(" ");
      })();
      const gesturesBlocked = (): boolean =>
        !adapter || adapter.isEditing() || adapter.isRefSelectionActive();

      return {
        "data-row": row,
        "data-col": col,
        tabIndex: isTabStop ? 0 : -1,
        "aria-selected": isSelected,
        ...(errorMessage
          ? { "data-hfe-error": errorMessage, "aria-invalid": true, className: CN.cellError }
          : {}),
        ...(isInRange ? { "data-hfe-in-range": "" } : {}),
        ...(rangeEdges ? { "data-hfe-range-edge": rangeEdges } : {}),
        onClick: (event: MouseEvent) => {
          if (event.shiftKey) {
            return;
          }

          if (didDragRef.current) {
            didDragRef.current = false;

            return;
          }

          selectCell({ row, col });
        },
        onDoubleClick: () => openEditor({ row, col }),
        onMouseDown: (event: MouseEvent) => {
          didDragRef.current = false;

          if (
            !adapter ||
            gesturesBlocked() ||
            event.metaKey ||
            event.ctrlKey ||
            event.button !== 0
          ) {
            return;
          }

          const current = adapter.getSelectedRange();

          if (event.shiftKey && current) {
            adapter.setSelectedRange(current.anchor, { row, col });
          } else {
            adapter.setSelectedRange({ row, col }, { row, col });
          }

          dragSelectingRef.current = true;
        },
        onMouseEnter: () => {
          if (!adapter || !dragSelectingRef.current || gesturesBlocked()) {
            return;
          }

          didDragRef.current = true;

          const current = adapter.getSelectedRange();

          if (current) {
            adapter.setSelectedRange(current.anchor, { row, col });
          }
        },
        onKeyDown: (event: KeyboardEvent) => {
          const resolveEditStart = liveRef.current.options.shouldStartEdit ?? resolveEditStartKey;
          const editStart = resolveEditStart(event);

          if (editStart) {
            event.preventDefault();
            openEditor({ row, col }, editStart.seed);

            return;
          }

          if (!adapter || gesturesBlocked()) {
            return;
          }

          if (event.key === "Tab") {
            const current = adapter.getSelectedRange();

            if (!current) {
              return;
            }

            const isMultiCell =
              current.anchor.row !== current.focus.row || current.anchor.col !== current.focus.col;

            if (!isMultiCell) {
              return;
            }

            event.preventDefault();

            const bounds = {
              rowMin: Math.min(current.anchor.row, current.focus.row),
              rowMax: Math.max(current.anchor.row, current.focus.row),
              colMin: Math.min(current.anchor.col, current.focus.col),
              colMax: Math.max(current.anchor.col, current.focus.col),
            };
            const activeCell = adapter.getSelected() ?? current.anchor;
            const nextActive = stepActiveRowMajor(activeCell, bounds, event.shiftKey ? -1 : 1);

            adapter.setActiveWithinRange(nextActive);
            adapter.focusSelectedCell();

            return;
          }

          const direction = (
            { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" } as const
          )[event.key];
          const current = adapter.getSelectedRange();

          if (!direction || !current) {
            return;
          }

          event.preventDefault();

          const jumpToEdge = event.metaKey || event.ctrlKey;

          if (event.shiftKey) {
            const from = { sheet: "", ...current.focus };
            const focus = jumpToEdge
              ? adapter.getDataEdge(from, direction)
              : adapter.stepCell(from, direction);

            adapter.setSelectedRange(current.anchor, { row: focus.row, col: focus.col });

            if (jumpToEdge) {
              adapter.scrollCellIntoView(focus);
            }
          } else {
            const from = { sheet: "", ...(adapter.getSelected() ?? current.anchor) };
            const next = jumpToEdge
              ? adapter.getDataEdge(from, direction)
              : adapter.stepCell(from, direction);

            adapter.setSelected(next.row, next.col);

            if (jumpToEdge) {
              adapter.scrollCellIntoView(next);
            }

            adapter.focusSelectedCell();
          }
        },
      };
    },

    getCellValue(cell) {
      const { row, col } = resolveCoords(cell);

      return formatCellValue(readEngineCellValue(row, col));
    },

    getColHeaderProps(header) {
      return {
        "data-header-col": liveRef.current.structure.columnHfIndexById.get(header.column.id) ?? -1,
      };
    },

    getRowHeaderProps(row) {
      return { "data-header-row": liveRef.current.structure.rowHfIndexById.get(row.id) ?? -1 };
    },
  };

  return connectors;
}
