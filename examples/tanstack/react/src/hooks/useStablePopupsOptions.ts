import { useRef } from "react";
import type { ReactPopupsOptions } from "../types";

export function popupsOptionsEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) {
    return true;
  }

  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) {
      return false;
    }

    return left.every((item, index) => popupsOptionsEqual(item, right[index]));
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
    (key) =>
      Object.hasOwn(rightRecord, key) && popupsOptionsEqual(leftRecord[key], rightRecord[key]),
  );
}

export function useStablePopupsOptions(
  popups: ReactPopupsOptions | undefined,
): ReactPopupsOptions | undefined {
  const ref = useRef(popups);

  if (!popupsOptionsEqual(ref.current, popups)) {
    ref.current = popups;
  }

  return ref.current;
}
