import type { CellAddress, Direction, GridSize } from "hyperformula-ui";
import { findDataEdge, stepCell as stepVisualCell } from "hyperformula-ui";
import type { MuiCellId, MuiRowId, VisualCell } from "../types";
import { buildColMaps } from "./colMapping";
import type { GridStateReader } from "./gridStateReader";
import { buildRowMaps } from "./rowMapping";
import type { ColMaps, RowMaps } from "./types";

export class CoordinateReader {
  constructor(
    private readonly rows: RowMaps,
    private readonly cols: ColMaps,
    private readonly sheet: string,
  ) {}

  sheetToVisual(address: CellAddress): VisualCell | null {
    const id = this.rows.idByHfRow[address.row];
    const field = this.cols.fieldByHfCol[address.col];

    if (id === undefined || field === undefined) {
      return null;
    }

    const rowIndex = this.rows.visualIndexById.get(id);
    const colIndex = this.cols.visualIndexByField.get(field);

    return rowIndex === undefined || colIndex === undefined ? null : { rowIndex, colIndex };
  }

  sheetToScrollIndexes(address: CellAddress): VisualCell | null {
    const id = this.rows.idByHfRow[address.row];
    const field = this.cols.fieldByHfCol[address.col];

    if (id === undefined || field === undefined) {
      return null;
    }

    const rowIndex = this.rows.fullIndexById.get(id);
    const colIndex = this.cols.visualIndexByField.get(field);

    return rowIndex === undefined || colIndex === undefined ? null : { rowIndex, colIndex };
  }

  visualToSheet(cell: VisualCell): CellAddress | null {
    const id = this.rows.idByVisualIndex[cell.rowIndex];
    const field = this.cols.fieldByVisualIndex[cell.colIndex];

    if (id === undefined || field === undefined) {
      return null;
    }

    const row = this.rows.hfRowById.get(id);
    const col = this.cols.hfColByField.get(field);

    return row === undefined || col === undefined ? null : { sheet: this.sheet, row, col };
  }

  sheetToGridCell(address: CellAddress): MuiCellId | null {
    const id = this.rows.idByHfRow[address.row];
    const field = this.cols.fieldByHfCol[address.col];

    return id === undefined || field === undefined ? null : { id, field };
  }

  gridCellToSheet(cell: MuiCellId): CellAddress | null {
    const row = this.rows.hfRowById.get(cell.id);
    const col = this.cols.hfColByField.get(cell.field);

    return row === undefined || col === undefined ? null : { sheet: this.sheet, row, col };
  }

  hfColForField(field: string): number | undefined {
    return this.cols.hfColByField.get(field);
  }

  fieldOfHfCol(col: number): string | undefined {
    return this.cols.fieldByHfCol[col];
  }

  rangeSpansPage(start: CellAddress, end: CellAddress): boolean {
    const pageRange = this.rows.pageRange;

    if (!pageRange) {
      return false;
    }

    const startId = this.rows.idByHfRow[start.row];
    const endId = this.rows.idByHfRow[end.row];

    if (startId === undefined || endId === undefined) {
      return false;
    }

    const startIndex = this.rows.fullIndexById.get(startId);
    const endIndex = this.rows.fullIndexById.get(endId);

    if (startIndex === undefined || endIndex === undefined) {
      return false;
    }

    return (
      Math.min(startIndex, endIndex) < pageRange.firstRowIndex &&
      Math.max(startIndex, endIndex) > pageRange.lastRowIndex
    );
  }

  clampToPage(address: CellAddress): VisualCell | null {
    const pageRange = this.rows.pageRange;

    if (!pageRange) {
      return null;
    }

    const field = this.cols.fieldByHfCol[address.col];
    const colIndex = field === undefined ? undefined : this.cols.visualIndexByField.get(field);

    if (colIndex === undefined) {
      return null;
    }

    const id = this.rows.idByHfRow[address.row];

    if (id === undefined || this.rows.idByVisualIndex.length === 0) {
      return null;
    }

    const fullIndex = this.rows.fullIndexById.get(id);

    if (fullIndex === undefined) {
      return null;
    }

    const rowIndex = fullIndex < pageRange.firstRowIndex ? 0 : this.rows.idByVisualIndex.length - 1;

    return { rowIndex, colIndex };
  }

  clampToNearestVisible(address: CellAddress, towardRow: number): VisualCell | null {
    const field = this.cols.fieldByHfCol[address.col];
    const colIndex = field === undefined ? undefined : this.cols.visualIndexByField.get(field);

    if (colIndex === undefined) {
      return null;
    }

    const step = towardRow >= address.row ? 1 : -1;

    for (let row = address.row; step > 0 ? row <= towardRow : row >= towardRow; row += step) {
      const id = this.rows.idByHfRow[row];
      const rowIndex = id === undefined ? undefined : this.rows.visualIndexById.get(id);

      if (rowIndex !== undefined) {
        return { rowIndex, colIndex };
      }
    }

    return null;
  }

  gridSize(): GridSize {
    return {
      rows: this.rows.idByVisualIndex.length,
      cols: this.cols.fieldByVisualIndex.length,
    };
  }

  hfRowOf(id: MuiRowId): number | undefined {
    return this.rows.hfRowById.get(id);
  }

  stepCell(from: CellAddress, direction: Direction): CellAddress {
    const visual = this.sheetToVisual(from);

    if (!visual) {
      return from;
    }

    const steppedVisual = stepVisualCell(
      { sheet: this.sheet, row: visual.rowIndex, col: visual.colIndex },
      direction,
      this.gridSize(),
    );

    return this.visualToSheet({ rowIndex: steppedVisual.row, colIndex: steppedVisual.col }) ?? from;
  }

  dataEdge(
    from: CellAddress,
    direction: Direction,
    hasDataAt: (address: CellAddress) => boolean,
  ): CellAddress {
    const visual = this.sheetToVisual(from);

    if (!visual) {
      return from;
    }

    const edgeVisual = findDataEdge(
      { sheet: this.sheet, row: visual.rowIndex, col: visual.colIndex },
      direction,
      this.gridSize(),
      (row, col) => {
        const address = this.visualToSheet({ rowIndex: row, colIndex: col });

        return address !== null && hasDataAt(address);
      },
    );

    return this.visualToSheet({ rowIndex: edgeVisual.row, colIndex: edgeVisual.col }) ?? from;
  }
}

export class CoordinateMapper {
  private cachedReader: CoordinateReader | null = null;

  constructor(
    private readonly state: GridStateReader,
    private readonly hfColumnFields: string[],
    private readonly sheet: string,
  ) {}

  read(): CoordinateReader {
    if (this.cachedReader) {
      return this.cachedReader;
    }

    const expandedSortedRowIds = this.state.expandedSortedRowIds();
    const pageRange = this.state.paginationRange(expandedSortedRowIds.length);
    const rows = buildRowMaps(this.state.dataRowIds(), expandedSortedRowIds, pageRange);
    const cols = buildColMaps(this.hfColumnFields, this.state.visibleFields());

    this.cachedReader = new CoordinateReader(rows, cols, this.sheet);

    return this.cachedReader;
  }

  invalidate(): void {
    this.cachedReader = null;
  }
}
