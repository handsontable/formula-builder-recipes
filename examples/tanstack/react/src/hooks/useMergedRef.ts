import type { MutableRefObject, RefCallback } from "react";
import { useCallback } from "react";

export function useMergedRef<T>(
  ...refs: Array<RefCallback<T> | MutableRefObject<T | null> | null | undefined>
): RefCallback<T> {
  return useCallback((value: T | null) => {
    for (const ref of refs) {
      if (typeof ref === "function") {
        ref(value);
      } else if (ref) {
        ref.current = value;
      }
    }
  }, refs);
}
