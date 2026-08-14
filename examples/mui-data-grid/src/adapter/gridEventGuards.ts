import type { MuiCellId, MuiRowId } from "./types";

export interface MouseLikeEvent {
  preventDefault(): void;
  ctrlKey: boolean;
  metaKey: boolean;
}

export function asGridCellParams(value: unknown): MuiCellId | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const candidate = value as Record<string, unknown>;

  return "id" in candidate && typeof candidate.field === "string"
    ? { id: candidate.id as MuiRowId, field: candidate.field }
    : null;
}

export function asColumnHeaderParams(value: unknown): { field: string } | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const candidate = value as Record<string, unknown>;

  return typeof candidate.field === "string" ? { field: candidate.field } : null;
}

export function asMouseLikeEvent(value: unknown): MouseLikeEvent | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const candidate = value as Record<string, unknown>;

  return typeof candidate.preventDefault === "function" &&
    typeof candidate.ctrlKey === "boolean" &&
    typeof candidate.metaKey === "boolean"
    ? (candidate as unknown as MouseLikeEvent)
    : null;
}
