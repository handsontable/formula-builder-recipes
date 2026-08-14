import { buildThemeTokens } from "./styles";
import type { MuiColDefLike, MuiThemeLike } from "./types";

export function arraysShallowEqual<T>(left: readonly T[], right: readonly T[]): boolean {
  return left.length === right.length && left.every((item, index) => item === right[index]);
}

export function objectsShallowEqual(
  left: Record<string, unknown>,
  right: Record<string, unknown>,
): boolean {
  if (left === right) {
    return true;
  }

  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);

  return (
    leftKeys.length === rightKeys.length &&
    leftKeys.every((key) => Object.hasOwn(right, key) && Object.is(left[key], right[key]))
  );
}

export function deepEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) {
    return true;
  }

  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) {
      return false;
    }

    return left.every((item, index) => deepEqual(item, right[index]));
  }

  if (typeof left !== "object" || typeof right !== "object" || left === null || right === null) {
    return false;
  }

  const leftRecord = left as Record<string, unknown>;
  const rightRecord = right as Record<string, unknown>;
  const leftKeys = Object.keys(leftRecord);
  const rightKeys = Object.keys(rightRecord);

  if (leftKeys.length !== rightKeys.length) {
    return false;
  }

  return leftKeys.every(
    (key) => Object.hasOwn(rightRecord, key) && deepEqual(leftRecord[key], rightRecord[key]),
  );
}

export function columnDefsEqual<ColDef extends MuiColDefLike>(
  left: readonly ColDef[],
  right: readonly ColDef[],
): boolean {
  return (
    left.length === right.length &&
    left.every((column, index) =>
      objectsShallowEqual(
        column as Record<string, unknown>,
        right[index] as unknown as Record<string, unknown>,
      ),
    )
  );
}

export function themeTokensEqual(
  left: MuiThemeLike | undefined,
  right: MuiThemeLike | undefined,
): boolean {
  if (left === right) {
    return true;
  }

  if (left === undefined || right === undefined) {
    return false;
  }

  return objectsShallowEqual(buildThemeTokens(left), buildThemeTokens(right));
}
