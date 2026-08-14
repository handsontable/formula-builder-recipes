import { useRef } from "react";

export function useStableValue<T>(value: T, equals: (previous: T, next: T) => boolean): T {
  const ref = useRef(value);

  if (!equals(ref.current, value)) {
    ref.current = value;
  }

  return ref.current;
}
