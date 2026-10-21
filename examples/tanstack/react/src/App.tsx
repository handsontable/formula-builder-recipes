import {
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  horizontalListSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { ColumnPinningState, RowPinningState } from "@tanstack/react-table";
import { getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { HyperFormula } from "hyperformula";
import { indexToColLetters } from "hyperformula-ui";
import type { CSSProperties, ReactElement, ReactNode } from "react";
import { useCallback, useMemo, useRef, useState } from "react";
import { STACKING_ORDER } from "./adapter/dom";
import { FormulaBar } from "./components";
import { COLS, ROWS, buildHyperFormula } from "./data";
import { useFormulaBuilder, useMergedRef } from "./hooks";
import type { ColHeaderProps, RowHeaderProps } from "./types";

interface RowData {
  row: number;
}

interface ColumnDef {
  id: string;
  header: string;
  size: number;
}

const COL_W = 96;
const ROW_H = 28;
const ROW_HEAD_W = 48;
const HEADER_H = ROW_H;
const VIRTUAL_OVERSCAN = 110;
const FIXED_COLS = 2;
const FIXED_ROWS = 1;

function buildColumns(): ColumnDef[] {
  return Array.from({ length: COLS }, (_unused, col) => ({
    id: String(col),
    header: indexToColLetters(col),
    size: COL_W,
  }));
}

function buildRows(): RowData[] {
  return Array.from({ length: ROWS }, (_unused, row) => ({ row }));
}

function SortableColHeader({
  id,
  style,
  headerProps,
  children,
}: {
  id: string;
  style: CSSProperties;
  headerProps: ColHeaderProps;
  children: ReactNode;
}): ReactElement {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({
    id: `col:${id}`,
  });

  return (
    <div
      ref={setNodeRef}
      className="tanstack-sheet__colhead"
      style={{ ...style, transform: CSS.Translate.toString(transform), transition }}
      {...headerProps}
      {...attributes}
      {...listeners}
    >
      {children}
    </div>
  );
}

function SortableRowHead({
  id,
  style,
  headerProps,
  children,
}: {
  id: string;
  style: CSSProperties;
  headerProps: RowHeaderProps;
  children: ReactNode;
}): ReactElement {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({
    id: `row:${id}`,
  });

  return (
    <div
      ref={setNodeRef}
      className="tanstack-sheet__rowhead"
      style={{ ...style, transform: CSS.Translate.toString(transform), transition }}
      {...headerProps}
      {...attributes}
      {...listeners}
    >
      {children}
    </div>
  );
}

export function App(): ReactElement {
  const engineRef = useRef<HyperFormula | null>(null);

  if (engineRef.current === null) {
    engineRef.current = buildHyperFormula();
  }

  const engine = engineRef.current;
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const columns = useMemo(() => buildColumns(), []);
  const [data, setData] = useState<RowData[]>(() => buildRows());
  const [columnOrder, setColumnOrder] = useState<string[]>(() =>
    columns.map((column) => column.id),
  );
  const columnPinning = useMemo<ColumnPinningState>(
    () => ({ left: columnOrder.slice(0, FIXED_COLS) }),
    [columnOrder],
  );
  const rowPinning = useMemo<RowPinningState>(
    () => ({ top: Array.from({ length: FIXED_ROWS }, (_unused, index) => String(index)) }),
    [],
  );

  const table = useReactTable({
    data,
    columns,
    getRowId: (rowData) => String(rowData.row),
    state: { columnPinning, rowPinning, columnOrder },
    onColumnOrderChange: setColumnOrder,
    getCoreRowModel: getCoreRowModel(),
  });

  const virtualizer = useVirtualizer({
    count: ROWS,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_H,
    overscan: VIRTUAL_OVERSCAN,
  });

  const fb = useFormulaBuilder({
    hyperformula: engine,
    table,
    scrollToCell: (address) => virtualizer.scrollToIndex(address.row, { align: "auto" }),
  });
  const attachScrollContainer = useMergedRef(scrollRef, fb.containerRef);
  const tableRows = table.getRowModel().rows;
  const virtualRows = virtualizer.getVirtualItems();
  const bodyWidth = ROW_HEAD_W + COLS * COL_W;

  const adapterRef = useRef(fb.adapter);
  adapterRef.current = fb.adapter;

  const refAwarePointerSensor = useMemo(
    () =>
      class RefAwarePointerSensor extends PointerSensor {
        static override activators = [
          {
            eventName: "onPointerDown" as const,
            handler: ({ nativeEvent }: { nativeEvent: PointerEvent }) =>
              nativeEvent.isPrimary &&
              nativeEvent.button === 0 &&
              !(adapterRef.current?.isRefSelectionActive() ?? false),
          },
        ];
      },
    [],
  );

  const sensors = useSensors(
    useSensor(refAwarePointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const frozenColumnIds = table.getLeftLeafColumns().map((column) => column.id);
  const frozenRowIds = tableRows.filter((row) => row.getIsPinned() === "top").map((row) => row.id);

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;

      if (!over || active.id === over.id) {
        return;
      }

      const activeId = String(active.id);
      const overId = String(over.id);

      if (activeId.startsWith("col:") && overId.startsWith("col:")) {
        const activeColId = activeId.slice(4);
        const overColId = overId.slice(4);

        if (frozenColumnIds.includes(activeColId) !== frozenColumnIds.includes(overColId)) {
          return;
        }

        setColumnOrder((current) => {
          const oldIndex = current.indexOf(activeColId);
          const newIndex = current.indexOf(overColId);

          return oldIndex === -1 || newIndex === -1
            ? current
            : arrayMove(current, oldIndex, newIndex);
        });

        return;
      }

      if (activeId.startsWith("row:") && overId.startsWith("row:")) {
        const activeRowId = activeId.slice(4);
        const overRowId = overId.slice(4);

        if (frozenRowIds.includes(activeRowId) !== frozenRowIds.includes(overRowId)) {
          return;
        }

        setData((current) => {
          const oldIndex = current.findIndex((rowData) => String(rowData.row) === activeRowId);
          const newIndex = current.findIndex((rowData) => String(rowData.row) === overRowId);

          return oldIndex === -1 || newIndex === -1
            ? current
            : arrayMove(current, oldIndex, newIndex);
        });
      }
    },
    [frozenColumnIds, frozenRowIds],
  );

  const cellStyle = (colId: string): CSSProperties => {
    const column = table.getColumn(colId);

    if (column?.getIsPinned() === "left") {
      return {
        width: COL_W,
        height: ROW_H,
        position: "sticky",
        left: ROW_HEAD_W + column.getStart("left"),
        zIndex: STACKING_ORDER.cellFrozenCol,
      };
    }

    return { width: COL_W, height: ROW_H };
  };

  const renderRow = (rowIndex: number, start: number): ReactElement | null => {
    const tableRow = tableRows[rowIndex];

    if (!tableRow) {
      return null;
    }

    const frozen = tableRow.getIsPinned() === "top";
    const rowStyle: CSSProperties = frozen
      ? {
          position: "sticky",
          top: HEADER_H,
          left: 0,
          display: "flex",
          height: ROW_H,
          width: bodyWidth,
          zIndex: STACKING_ORDER.cellFrozenRow,
        }
      : { position: "absolute", top: start, left: 0, display: "flex", height: ROW_H };
    const rowHeadStyle: CSSProperties = {
      width: ROW_HEAD_W,
      height: ROW_H,
      position: "sticky",
      left: 0,
      zIndex: STACKING_ORDER.cellRowHead,
    };
    const rowHeadProps = fb.getRowHeaderProps(tableRow);

    return (
      <div key={tableRow.id} className="tanstack-sheet__row" style={rowStyle}>
        <SortableRowHead id={tableRow.id} style={rowHeadStyle} headerProps={rowHeadProps}>
          {rowHeadProps["data-header-row"] + 1}
        </SortableRowHead>
        {tableRow.getVisibleCells().map((cell) => {
          const cellProps = fb.getCellProps(cell);
          const { className, ...restCellProps } = cellProps;

          return (
            <div
              key={cell.id}
              {...restCellProps}
              className={`tanstack-sheet__cell${className ? ` ${className}` : ""}`}
              style={cellStyle(cell.column.id)}
            >
              {fb.getCellValue(cell)}
            </div>
          );
        })}
      </div>
    );
  };

  const headerGroup = table.getHeaderGroups()[0];
  const allHeaders = headerGroup?.headers ?? [];
  const frozenHeaders = allHeaders.filter((header) => header.column.getIsPinned() === "left");
  const nonFrozenHeaders = allHeaders.filter((header) => header.column.getIsPinned() !== "left");

  const colHeaderStyle = (colId: string): CSSProperties => {
    const column = table.getColumn(colId);

    if (column?.getIsPinned() !== "left") {
      return { width: COL_W, height: ROW_H };
    }

    return {
      width: COL_W,
      height: ROW_H,
      position: "sticky",
      left: ROW_HEAD_W + column.getStart("left"),
      zIndex: STACKING_ORDER.cellFrozenRow + 1,
    };
  };

  const renderColHeader = (header: (typeof allHeaders)[number]): ReactElement => (
    <SortableColHeader
      key={header.id}
      id={header.column.id}
      style={colHeaderStyle(header.column.id)}
      headerProps={fb.getColHeaderProps(header)}
    >
      {String(header.column.columnDef.header)}
    </SortableColHeader>
  );

  const sheetBody = (
    <div style={{ height: virtualizer.getTotalSize(), width: bodyWidth, position: "relative" }}>
      {virtualRows.map((virtualRow) => renderRow(virtualRow.index, virtualRow.start))}
    </div>
  );

  return (
    <main className="app">
      <h1>TanStack Table (React)</h1>
      <p className="app__hint">
        <strong>Double-click</strong> any cell to edit it inline. Inside the inline editor
        click/drag cells to insert refs. <kbd>Enter</kbd> commits, <kbd>Esc</kbd> cancels. Drag a
        column or row header to reorder it.
      </p>
      <section className="grid-wrap">
        <FormulaBar formulaBuilder={fb} className="formula-bar-host" />
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <div
            ref={attachScrollContainer}
            className="tanstack-sheet grid-scroll"
            style={{
              position: "relative",
              overflow: "auto",
              flex: 1,
              minHeight: 0,
              width: "100%",
              scrollPaddingTop: HEADER_H + FIXED_ROWS * ROW_H,
              scrollPaddingLeft: ROW_HEAD_W + FIXED_COLS * COL_W,
            }}
          >
            <div
              className="tanstack-sheet__header"
              style={{
                position: "sticky",
                top: 0,
                zIndex: STACKING_ORDER.cellFrozenRow,
                display: "flex",
                width: bodyWidth,
              }}
            >
              <div
                className="tanstack-sheet__corner"
                style={{
                  width: ROW_HEAD_W,
                  height: ROW_H,
                  position: "sticky",
                  left: 0,
                  zIndex: STACKING_ORDER.cellFrozenRow + 1,
                }}
              />
              <SortableContext
                items={frozenHeaders.map((header) => `col:${header.column.id}`)}
                strategy={horizontalListSortingStrategy}
              >
                {frozenHeaders.map(renderColHeader)}
              </SortableContext>
              <SortableContext
                items={nonFrozenHeaders.map((header) => `col:${header.column.id}`)}
                strategy={horizontalListSortingStrategy}
              >
                {nonFrozenHeaders.map(renderColHeader)}
              </SortableContext>
            </div>
            <SortableContext
              items={tableRows.map((row) => `row:${row.id}`)}
              strategy={verticalListSortingStrategy}
            >
              {sheetBody}
            </SortableContext>
          </div>
        </DndContext>
      </section>
    </main>
  );
}
