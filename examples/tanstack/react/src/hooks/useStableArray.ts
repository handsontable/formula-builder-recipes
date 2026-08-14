import { useRef } from "react";

export function arraysEqual(previous: readonly string[], next: readonly string[]): boolean {
  if (previous === next) {
    return true;
  }

  if (previous.length !== next.length) {
    return false;
  }

  for (let index = 0; index < previous.length; index++) {
    if (previous[index] !== next[index]) {
      return false;
    }
  }

  return true;
}

export function useStableArray(current: string[]): string[] {
  const stableRef = useRef<string[]>(current);

  if (!arraysEqual(stableRef.current, current)) {
    stableRef.current = current;
  }

  return stableRef.current;
}
