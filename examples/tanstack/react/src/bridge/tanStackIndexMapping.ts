import type { TanStackTableLike } from "../types";

export function buildStableColumnIndex(table: TanStackTableLike): Map<string, number> {
  const columnHfIndexById = new Map<string, number>();

  table.getVisibleLeafColumns().forEach((column, index) => {
    columnHfIndexById.set(column.id, index);
  });

  return columnHfIndexById;
}

export function buildStableRowIndex(table: TanStackTableLike): Map<string, number> {
  const rowHfIndexById = new Map<string, number>();

  table.getRowModel().rows.forEach((row, index) => {
    rowHfIndexById.set(row.id, index);
  });

  return rowHfIndexById;
}
