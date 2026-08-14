import {
  type GridApi,
  type GridCellParams,
  type GridEventLookup,
  gridExpandedSortedRowIdsSelector,
  gridPaginatedVisibleSortedGridRowIdsSelector,
} from "@mui/x-data-grid";
import { useEffect, useMemo, useReducer, useRef } from "react";
import type { MuiCellId, MuiGridSelection, MuiSelectionController } from "../adapter/types";

interface RangeRect {
  minRow: number;
  maxRow: number;
  minCol: number;
  maxCol: number;
}

export interface GridSelectionConnectors {
  host: MuiSelectionController;
  getCellClassName: (params: { id: MuiCellId["id"]; field: string }) => string;
  handleCellKeyDown: (
    params: MuiCellId,
    event: { key: string; shiftKey: boolean; defaultMuiPrevented?: boolean },
  ) => void;
}

const RANGE_CLASSES = [
  "demo-in-range",
  "demo-range-top",
  "demo-range-bottom",
  "demo-range-left",
  "demo-range-right",
];

function rangeClassesFor(range: RangeRect, row: number, col: number): string[] {
  if (row < range.minRow || row > range.maxRow || col < range.minCol || col > range.maxCol) {
    return [];
  }

  const classes = ["demo-in-range"];

  if (row === range.minRow) {
    classes.push("demo-range-top");
  }

  if (row === range.maxRow) {
    classes.push("demo-range-bottom");
  }

  if (col === range.minCol) {
    classes.push("demo-range-left");
  }

  if (col === range.maxCol) {
    classes.push("demo-range-right");
  }

  return classes;
}

const AUTOSCROLL_EDGE_THRESHOLD = 32;
const AUTOSCROLL_MAX_STEP = 20;
const AUTOSCROLL_FACTOR = 0.4;
const AUTOSCROLL_POINTER_INSET = 3;

function edgeScrollSpeed(distanceIntoEdge: number): number {
  const speed = distanceIntoEdge * AUTOSCROLL_FACTOR;

  return Math.min(Math.max(speed, 0), AUTOSCROLL_MAX_STEP);
}

const VIEWPORT_SYNC_EVENTS: (keyof GridEventLookup)[] = [
  "scrollPositionChange",
  "renderedRowsIntervalChange",
  "columnResize",
  "sortedRowsSet",
  "filteredRowsSet",
  "paginationModelChange",
  "columnVisibilityModelChange",
  "rowsSet",
];

export function useGridSelection(apiRef: { current: GridApi | null }): GridSelectionConnectors {
  const stateRef = useRef<MuiGridSelection | null>(null);
  const guardRef = useRef(false);
  const draggingRef = useRef(false);
  const pointerRef = useRef<{ x: number; y: number } | null>(null);
  const autoScrollFrameRef = useRef(0);
  const shiftHeldRef = useRef(false);
  const listenersRef = useRef(new Set<(selection: MuiGridSelection | null) => void>());
  const retriedRef = useRef(false);
  const [retryTick, bumpRetryTick] = useReducer((tick: number) => tick + 1, 0);

  useEffect(() => {
    const handleDocumentMouseUp = (): void => {
      draggingRef.current = false;
    };

    const trackShift = (event: KeyboardEvent): void => {
      shiftHeldRef.current = event.shiftKey;
    };

    document.addEventListener("mouseup", handleDocumentMouseUp);
    document.addEventListener("keydown", trackShift, true);
    document.addEventListener("keyup", trackShift, true);

    return () => {
      document.removeEventListener("mouseup", handleDocumentMouseUp);
      document.removeEventListener("keydown", trackShift, true);
      document.removeEventListener("keyup", trackShift, true);
    };
  }, []);

  const connectors = useMemo(() => {
    const applyRangeClasses = (): void => {
      const root = apiRef.current?.rootElementRef.current;

      if (!root) {
        return;
      }

      const selection = stateRef.current;
      const range = selection ? rangeOf(selection) : null;

      for (const cell of root.querySelectorAll<HTMLElement>(".MuiDataGrid-cell[data-colindex]")) {
        const rowElement = cell.closest<HTMLElement>(".MuiDataGrid-row");
        const col = Number(cell.dataset.colindex);
        const row = rowElement ? Number(rowElement.dataset.rowindex) : Number.NaN;

        cell.classList.remove(...RANGE_CLASSES);

        if (!range) {
          continue;
        }

        const classes = rangeClassesFor(range, row, col);

        if (classes.length > 0) {
          cell.classList.add(...classes);
        }
      }
    };

    const notify = (): void => {
      applyRangeClasses();

      for (const listener of listenersRef.current) {
        listener(stateRef.current);
      }
    };

    const setAnchorFocus = (anchor: MuiCellId, focus: MuiCellId): void => {
      stateRef.current = { anchor, focus };
      notify();
    };

    const host: MuiSelectionController = {
      getSelection: () => stateRef.current,
      setSelection: (selection) => {
        stateRef.current = selection;
        notify();
      },
      onSelectionChange: (callback) => {
        listenersRef.current.add(callback);

        return () => listenersRef.current.delete(callback);
      },
      setGestureGuard: (active) => {
        guardRef.current = active;
      },
    };

    const rowIndexOf = (id: MuiCellId["id"]): number => {
      const api = apiRef.current;

      return api ? gridExpandedSortedRowIdsSelector({ current: api }).indexOf(id) : 0;
    };

    const colIndexOf = (field: string): number => {
      const api = apiRef.current;

      return api ? api.getVisibleColumns().findIndex((column) => column.field === field) : 0;
    };

    const rangeOf = (selection: MuiGridSelection): RangeRect | null => {
      const anchorRow = rowIndexOf(selection.anchor.id);
      const focusRow = rowIndexOf(selection.focus.id);
      const anchorCol = colIndexOf(selection.anchor.field);
      const focusCol = colIndexOf(selection.focus.field);

      if (anchorRow < 0 || focusRow < 0 || anchorCol < 0 || focusCol < 0) {
        return null;
      }

      return {
        minRow: Math.min(anchorRow, focusRow),
        maxRow: Math.max(anchorRow, focusRow),
        minCol: Math.min(anchorCol, focusCol),
        maxCol: Math.max(anchorCol, focusCol),
      };
    };

    const getCellClassName = (params: { id: MuiCellId["id"]; field: string }): string => {
      const selection = stateRef.current;

      if (!selection) {
        return "";
      }

      const range = rangeOf(selection);

      if (!range) {
        return "";
      }

      return rangeClassesFor(range, rowIndexOf(params.id), colIndexOf(params.field)).join(" ");
    };

    const startSelection = (cell: MuiCellId, extend: boolean): void => {
      if (guardRef.current) {
        return;
      }

      const anchor = extend && stateRef.current ? stateRef.current.anchor : cell;

      setAnchorFocus(anchor, cell);
    };

    const extendSelection = (cell: MuiCellId): void => {
      if (guardRef.current || !stateRef.current) {
        return;
      }

      setAnchorFocus(stateRef.current.anchor, cell);
    };

    const scrollerElement = (): HTMLElement | null =>
      apiRef.current?.rootElementRef.current?.querySelector<HTMLElement>(
        ".MuiDataGrid-virtualScroller",
      ) ?? null;

    const cellAt = (clientX: number, clientY: number): MuiCellId | null => {
      const api = apiRef.current;

      if (!api) {
        return null;
      }

      const target = document.elementFromPoint(clientX, clientY);
      const cellElement = target?.closest<HTMLElement>(".MuiDataGrid-cell[data-colindex]");
      const rowElement = cellElement?.closest<HTMLElement>(".MuiDataGrid-row");

      if (!cellElement || !rowElement) {
        return null;
      }

      const field = api.getVisibleColumns()[Number(cellElement.dataset.colindex)]?.field;
      const id = gridExpandedSortedRowIdsSelector({ current: api })[
        Number(rowElement.dataset.rowindex)
      ];

      if (field === undefined || id === undefined) {
        return null;
      }

      return { id, field };
    };

    const stopAutoScroll = (): void => {
      pointerRef.current = null;

      if (autoScrollFrameRef.current) {
        cancelAnimationFrame(autoScrollFrameRef.current);
        autoScrollFrameRef.current = 0;
      }
    };

    const scheduleAutoScrollFrame = (): void => {
      if (autoScrollFrameRef.current) {
        return;
      }

      autoScrollFrameRef.current = requestAnimationFrame(() => {
        autoScrollFrameRef.current = 0;
        runAutoScroll();
      });
    };

    const runAutoScroll = (): void => {
      const scroller = scrollerElement();
      const pointer = pointerRef.current;

      if (!scroller || !pointer || !draggingRef.current || guardRef.current) {
        stopAutoScroll();

        return;
      }

      const rect = scroller.getBoundingClientRect();
      const topDepth = AUTOSCROLL_EDGE_THRESHOLD - (pointer.y - rect.top);
      const bottomDepth = AUTOSCROLL_EDGE_THRESHOLD - (rect.bottom - pointer.y);
      const leftDepth = AUTOSCROLL_EDGE_THRESHOLD - (pointer.x - rect.left);
      const rightDepth = AUTOSCROLL_EDGE_THRESHOLD - (rect.right - pointer.x);
      const deltaY =
        topDepth > 0
          ? -edgeScrollSpeed(topDepth)
          : bottomDepth > 0
            ? edgeScrollSpeed(bottomDepth)
            : 0;
      const deltaX =
        leftDepth > 0
          ? -edgeScrollSpeed(leftDepth)
          : rightDepth > 0
            ? edgeScrollSpeed(rightDepth)
            : 0;

      if (deltaX === 0 && deltaY === 0) {
        return;
      }

      const beforeTop = scroller.scrollTop;
      const beforeLeft = scroller.scrollLeft;

      scroller.scrollTop += deltaY;
      scroller.scrollLeft += deltaX;

      const moved = scroller.scrollTop !== beforeTop || scroller.scrollLeft !== beforeLeft;
      const clientLeft = rect.left + scroller.clientLeft;
      const clientTop = rect.top + scroller.clientTop;
      const clampedX = Math.min(
        Math.max(pointer.x, clientLeft + AUTOSCROLL_POINTER_INSET),
        clientLeft + scroller.clientWidth - AUTOSCROLL_POINTER_INSET,
      );
      const clampedY = Math.min(
        Math.max(pointer.y, clientTop + AUTOSCROLL_POINTER_INSET),
        clientTop + scroller.clientHeight - AUTOSCROLL_POINTER_INSET,
      );
      const target = cellAt(clampedX, clampedY);

      if (target) {
        extendSelection(target);
      }

      if (moved) {
        scheduleAutoScrollFrame();
      }
    };

    const onDragPointerMove = (clientX: number, clientY: number): void => {
      if (!draggingRef.current || guardRef.current) {
        return;
      }

      pointerRef.current = { x: clientX, y: clientY };
      scheduleAutoScrollFrame();
    };

    const onCellMouseDown = (params: GridCellParams, event: { shiftKey: boolean }): void => {
      draggingRef.current = true;
      startSelection(params, event.shiftKey);
    };

    const onCellMouseOver = (params: GridCellParams): void => {
      if (draggingRef.current) {
        extendSelection(params);
      }
    };

    const onCellFocusIn = (params: GridCellParams): void => {
      if (guardRef.current || shiftHeldRef.current || draggingRef.current) {
        return;
      }

      const selection = stateRef.current;

      if (
        selection &&
        selection.anchor.id === params.id &&
        selection.anchor.field === params.field
      ) {
        return;
      }

      setAnchorFocus(params, params);
    };

    const handleCellKeyDown = (
      params: MuiCellId,
      event: { key: string; shiftKey: boolean; defaultMuiPrevented?: boolean },
    ): void => {
      if (guardRef.current || !event.shiftKey) {
        return;
      }

      const api = apiRef.current;

      if (!api) {
        return;
      }

      const directions: Record<string, "up" | "down" | "left" | "right"> = {
        ArrowUp: "up",
        ArrowDown: "down",
        ArrowLeft: "left",
        ArrowRight: "right",
      };
      const direction = directions[event.key];

      if (!direction) {
        return;
      }

      event.defaultMuiPrevented = true;

      const focus = stateRef.current?.focus ?? params;
      const pageRowIds = gridPaginatedVisibleSortedGridRowIdsSelector({ current: api });
      const row = pageRowIds.indexOf(focus.id);
      const col = colIndexOf(focus.field);
      const target =
        direction === "up"
          ? { row: row - 1, col }
          : direction === "down"
            ? { row: row + 1, col }
            : direction === "left"
              ? { row, col: col - 1 }
              : { row, col: col + 1 };
      const columns = api.getVisibleColumns();
      const targetField = columns[target.col]?.field;
      const targetId = row < 0 ? undefined : pageRowIds[target.row];

      if (targetField === undefined || targetId === undefined) {
        return;
      }

      extendSelection({ id: targetId, field: targetField });

      const expandedRowIndex = gridExpandedSortedRowIdsSelector({ current: api }).indexOf(targetId);

      if (expandedRowIndex >= 0) {
        api.scrollToIndexes({ rowIndex: expandedRowIndex, colIndex: target.col });
      }
    };

    return {
      host,
      getCellClassName,
      handleCellKeyDown,
      onCellMouseDown,
      onCellMouseOver,
      onCellFocusIn,
      onDragPointerMove,
      stopAutoScroll,
      applyRangeClasses,
    };
  }, [apiRef]);

  useEffect(() => {
    const api = apiRef.current;

    if (!api) {
      if (retriedRef.current) {
        retriedRef.current = false;
        console.warn(
          "useGridSelection: apiRef.current is still null after the grid rendered; selection is not wired",
        );

        return;
      }

      retriedRef.current = true;

      let cancelled = false;

      queueMicrotask(() => {
        if (!cancelled) {
          bumpRetryTick();
        }
      });

      return () => {
        cancelled = true;
      };
    }

    retriedRef.current = false;

    const handleDocumentMouseMove = (event: MouseEvent): void => {
      connectors.onDragPointerMove(event.clientX, event.clientY);
    };

    const handleDocumentMouseUp = (): void => {
      connectors.stopAutoScroll();
    };

    document.addEventListener("mousemove", handleDocumentMouseMove);
    document.addEventListener("mouseup", handleDocumentMouseUp);

    const unsubscribeMouseDown = api.subscribeEvent("cellMouseDown", connectors.onCellMouseDown);
    const unsubscribeMouseOver = api.subscribeEvent("cellMouseOver", connectors.onCellMouseOver);
    const unsubscribeFocusIn = api.subscribeEvent("cellFocusIn", connectors.onCellFocusIn);
    const unsubscribeViewport = VIEWPORT_SYNC_EVENTS.map((name) =>
      api.subscribeEvent(name, connectors.applyRangeClasses),
    );

    if (stateRef.current === null) {
      const firstId = api.getRowIdFromRowIndex(0);
      const firstField = api.getVisibleColumns()[0]?.field;

      if (firstId !== undefined && firstField !== undefined) {
        const firstCell = { id: firstId, field: firstField };

        api.setCellFocus(firstId, firstField);
        connectors.host.setSelection({ anchor: firstCell, focus: firstCell });
      }
    }

    connectors.applyRangeClasses();

    return () => {
      document.removeEventListener("mousemove", handleDocumentMouseMove);
      document.removeEventListener("mouseup", handleDocumentMouseUp);
      connectors.stopAutoScroll();
      unsubscribeMouseDown();
      unsubscribeMouseOver();
      unsubscribeFocusIn();

      for (const unsubscribe of unsubscribeViewport) {
        unsubscribe();
      }
    };
  }, [apiRef, connectors, retryTick]);

  return connectors;
}
