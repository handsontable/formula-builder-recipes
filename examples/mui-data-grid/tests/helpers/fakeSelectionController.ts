import type { MuiGridSelection, MuiSelectionController } from "../../src/adapter/types";

export interface FakeSelectionController extends MuiSelectionController {
  emit(selection: MuiGridSelection | null): void;
  setSelectionCalls: MuiGridSelection[];
  guardCalls: boolean[];
}

export function createFakeSelectionController(): FakeSelectionController {
  const listeners = new Set<(selection: MuiGridSelection | null) => void>();
  let current: MuiGridSelection | null = null;
  const setSelectionCalls: MuiGridSelection[] = [];
  const guardCalls: boolean[] = [];

  return {
    getSelection: () => current,
    setSelection: (selection) => {
      setSelectionCalls.push(selection);
      current = selection;
    },
    onSelectionChange: (callback) => {
      listeners.add(callback);

      return () => listeners.delete(callback);
    },
    setGestureGuard: (active) => {
      guardCalls.push(active);
    },
    emit: (selection) => {
      current = selection;

      for (const listener of listeners) {
        listener(selection);
      }
    },
    setSelectionCalls,
    guardCalls,
  };
}
