import type { VisualCell } from "../types";
import type { GeometrySnapshot, RangeGeometry } from "./types";

function lastIndexAtOrBelow(positions: number[], value: number): number {
  let low = 0;
  let high = positions.length - 1;
  let result = -1;

  while (low <= high) {
    const mid = (low + high) >> 1;

    if (positions[mid] !== undefined && positions[mid] <= value) {
      result = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return result;
}

function axisEnd(positions: number[], index: number, total: number): number {
  const next = positions[index + 1];

  return next === undefined ? total : next;
}

export function pointToCell(
  snapshot: GeometrySnapshot,
  clientX: number,
  clientY: number,
): VisualCell | null {
  const contentX = clientX - snapshot.originX + snapshot.scrollLeft;
  const contentY = clientY - snapshot.originY + snapshot.scrollTop;
  const colIndex = lastIndexAtOrBelow(snapshot.columnPositions, contentX);
  const rowIndex = lastIndexAtOrBelow(snapshot.rowPositions, contentY);

  if (colIndex < 0 || rowIndex < 0) {
    return null;
  }

  const nextColPos = snapshot.columnPositions[colIndex + 1];
  if (nextColPos === undefined) {
    return null;
  }

  if (contentX >= nextColPos) {
    return null;
  }

  if (contentY >= snapshot.contentHeight) {
    return null;
  }

  return { rowIndex, colIndex };
}

export function visualRangeRect(
  geometry: RangeGeometry,
  start: VisualCell,
  end: VisualCell,
): { left: number; top: number; width: number; height: number } {
  const left = geometry.columnPositions[Math.min(start.colIndex, end.colIndex)] ?? 0;
  const top = geometry.rowPositions[Math.min(start.rowIndex, end.rowIndex)] ?? 0;
  const maxCol = Math.max(start.colIndex, end.colIndex);
  const maxRow = Math.max(start.rowIndex, end.rowIndex);
  const right = axisEnd(
    geometry.columnPositions,
    maxCol,
    geometry.columnPositions[geometry.columnPositions.length - 1] ?? 0,
  );
  const bottom = axisEnd(geometry.rowPositions, maxRow, geometry.contentHeight);

  return { left, top, width: right - left, height: bottom - top };
}
