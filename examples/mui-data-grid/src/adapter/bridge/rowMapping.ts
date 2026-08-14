import type { MuiRowId, PageRange } from "../types";
import type { RowMaps } from "./types";

export function buildRowMaps(
  dataRowIds: MuiRowId[],
  expandedSortedRowIds: MuiRowId[],
  pageRange: PageRange | null,
): RowMaps {
  const idByVisualIndex = pageRange
    ? expandedSortedRowIds.slice(pageRange.firstRowIndex, pageRange.lastRowIndex + 1)
    : [...expandedSortedRowIds];
  const visualIndexById = new Map<MuiRowId, number>();
  const hfRowById = new Map<MuiRowId, number>();
  const fullIndexById = new Map<MuiRowId, number>();

  for (const [index, id] of idByVisualIndex.entries()) {
    visualIndexById.set(id, index);
  }

  for (const [index, id] of dataRowIds.entries()) {
    hfRowById.set(id, index);
  }

  for (const [index, id] of expandedSortedRowIds.entries()) {
    fullIndexById.set(id, index);
  }

  return {
    idByVisualIndex,
    visualIndexById,
    hfRowById,
    idByHfRow: [...dataRowIds],
    fullIndexById,
    pageRange,
  };
}
