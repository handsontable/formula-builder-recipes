import { useCallback, useRef, useSyncExternalStore } from "react";

export interface ChangeVersion {
  version: number;
  bump: () => void;
}

export function useChangeVersion(): ChangeVersion {
  const versionRef = useRef(0);
  const listenersRef = useRef(new Set<() => void>());
  const bump = useCallback(() => {
    versionRef.current += 1;

    for (const listener of listenersRef.current) {
      listener();
    }
  }, []);
  const subscribe = useCallback((listener: () => void) => {
    listenersRef.current.add(listener);

    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  const version = useSyncExternalStore(subscribe, () => versionRef.current);

  return { version, bump };
}
