import { useLayoutEffect, useRef } from "react";
import type { HyperFormulaForTanStack } from "../adapter/tanStackTableAdapter";
import { resolveSheetId } from "../bridge";
import type { TanStackTableLike } from "../types";
import { useStableArray } from "./useStableArray";

interface OrderSnapshot {
  columnIds: string[];
  rowIds: string[];
}

export function useTableOrderSync(
  table: TanStackTableLike,
  hyperformula: HyperFormulaForTanStack,
  sheetName: string,
  onMoved: () => void,
): void {
  const columnIds = table.getVisibleLeafColumns().map((column) => column.id);
  const rowIds = table.getRowModel().rows.map((row) => row.id);
  const stableColumnIds = useStableArray(columnIds);
  const stableRowIds = useStableArray(rowIds);
  const orderRef = useRef<OrderSnapshot | null>(null);

  useLayoutEffect(() => {
    const prev = orderRef.current;

    if (prev === null) {
      orderRef.current = { columnIds, rowIds };

      return;
    }

    const sheetId = resolveSheetId(hyperformula, sheetName);
    const columnReplay = replayOrderMoves(prev.columnIds, columnIds, (from, target) => {
      if (!hyperformula.isItPossibleToMoveColumns(sheetId, from, 1, target)) {
        return false;
      }

      hyperformula.moveColumns(sheetId, from, 1, target);

      return true;
    });
    const rowReplay = replayOrderMoves(prev.rowIds, rowIds, (from, target) => {
      if (!hyperformula.isItPossibleToMoveRows(sheetId, from, 1, target)) {
        return false;
      }

      hyperformula.moveRows(sheetId, from, 1, target);

      return true;
    });

    orderRef.current = { columnIds: columnReplay.ids, rowIds: rowReplay.ids };

    if (columnReplay.moved || rowReplay.moved) {
      onMoved();
    }
  }, [stableColumnIds, stableRowIds]);
}

export function toHfMoveTarget(from: number, to: number): number {
  return to < from ? to : to + 1;
}

export function replayOrderMoves(
  prev: string[],
  next: string[],
  tryMove: (from: number, target: number) => boolean,
): { ids: string[]; moved: boolean } {
  const work = [...prev];
  let moved = false;

  for (const step of planOrderMoves(prev, next)) {
    if (!tryMove(step.from, toHfMoveTarget(step.from, step.to))) {
      break;
    }

    const spliced = work.splice(step.from, 1);
    const movedId = spliced[0];

    if (movedId === undefined) {
      break;
    }

    work.splice(step.to, 0, movedId);
    moved = true;
  }

  return { ids: work, moved };
}

export function planOrderMoves(
  prev: string[],
  next: string[],
): Array<{ from: number; to: number }> {
  if (prev.length !== next.length) {
    return [];
  }

  const singleMove = detectSingleMove(prev, next);

  if (singleMove) {
    return [singleMove];
  }

  const work = [...prev];
  const moves: Array<{ from: number; to: number }> = [];

  for (let target = 0; target < next.length; target++) {
    const desired = next[target];

    if (desired === undefined || work[target] === desired) {
      continue;
    }

    const from = work.indexOf(desired, target);

    if (from === -1) {
      return [];
    }

    moves.push({ from, to: target });
    work.splice(from, 1);
    work.splice(target, 0, desired);
  }

  return moves;
}

export function detectSingleMove(
  prev: string[],
  next: string[],
): { from: number; to: number } | null {
  if (prev.length !== next.length) {
    return null;
  }

  let left = 0;

  while (left < prev.length && prev[left] === next[left]) {
    left += 1;
  }

  if (left === prev.length) {
    return null;
  }

  let right = prev.length - 1;

  while (right >= 0 && prev[right] === next[right]) {
    right -= 1;
  }

  const forward =
    next[right] === prev[left] &&
    prev.slice(left + 1, right + 1).every((id, index) => id === next[left + index]);

  if (forward) {
    return { from: left, to: right };
  }

  const backward =
    next[left] === prev[right] &&
    prev.slice(left, right).every((id, index) => id === next[left + 1 + index]);

  if (backward) {
    return { from: right, to: left };
  }

  return null;
}
