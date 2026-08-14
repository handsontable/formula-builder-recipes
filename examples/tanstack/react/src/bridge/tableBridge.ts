import type { TanStackTableLike } from "../types";
import { buildStableColumnIndex, buildStableRowIndex } from "./tanStackIndexMapping";

export interface StableTableIndex {
  columnHfIndexById: Map<string, number>;
  rowHfIndexById: Map<string, number>;
  frozenColIndexes: Set<number>;
  frozenRowIndexes: Set<number>;
  frozenColumnIds: Set<string>;
  frozenRowIds: Set<string>;
}

export function buildStableTableIndex(table: TanStackTableLike): StableTableIndex {
  const columnHfIndexById = buildStableColumnIndex(table);
  const rowHfIndexById = buildStableRowIndex(table);
  const frozenColumnIds = new Set(
    table
      .getAllLeafColumns()
      .filter((column) => column.getIsPinned() === "left")
      .map((column) => column.id),
  );
  const frozenColIndexes = new Set<number>();

  for (const columnId of frozenColumnIds) {
    const hfIndex = columnHfIndexById.get(columnId);

    if (hfIndex !== undefined) {
      frozenColIndexes.add(hfIndex);
    }
  }

  const frozenRowIds = new Set(table.getTopRows().map((row) => row.id));
  const frozenRowIndexes = new Set<number>();

  for (const rowId of frozenRowIds) {
    const hfIndex = rowHfIndexById.get(rowId);

    if (hfIndex !== undefined) {
      frozenRowIndexes.add(hfIndex);
    }
  }

  return {
    columnHfIndexById,
    rowHfIndexById,
    frozenColIndexes,
    frozenRowIndexes,
    frozenColumnIds,
    frozenRowIds,
  };
}

interface OrderIndependentDigest {
  count: number;
  sum: number;
  xor: number;
}

const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

function fnv1aHash(text: string): number {
  let hash = FNV_OFFSET_BASIS;

  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, FNV_PRIME);
  }

  return hash >>> 0;
}

function digestIds(ids: Iterable<string>): OrderIndependentDigest {
  let count = 0;
  let sum = 0;
  let xor = 0;

  for (const id of ids) {
    const hash = fnv1aHash(id);

    count += 1;
    sum = (sum + hash) >>> 0;
    xor ^= hash;
  }

  return { count, sum, xor };
}

function digestKey(digest: OrderIndependentDigest): string {
  return `${digest.count}:${digest.sum}:${digest.xor}`;
}

export function computeStructureSignature(structure: StableTableIndex): string {
  const columnIds = digestKey(digestIds(structure.columnHfIndexById.keys()));
  const frozenColumnIds = digestKey(digestIds(structure.frozenColumnIds));
  const rowIds = digestKey(digestIds(structure.rowHfIndexById.keys()));
  const frozenRowIds = digestKey(digestIds(structure.frozenRowIds));

  return [columnIds, frozenColumnIds, rowIds, frozenRowIds].join("|");
}
