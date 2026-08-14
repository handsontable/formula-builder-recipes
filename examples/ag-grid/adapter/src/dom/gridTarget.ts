import {
  CANVAS_SELECTOR,
  CELL_SELECTOR,
  HEADER_SELECTOR,
  PAGING_PANEL_SELECTOR,
} from "../agSelectors";

export type GridTargetKind =
  | "outside"
  | "editor"
  | "cell"
  | "header"
  | "canvas"
  | "paging"
  | "chrome";

export interface GridTarget {
  kind: GridTargetKind;
  cellEl: HTMLElement | null;
}

export function classifyGridTarget(target: EventTarget | null, container: HTMLElement): GridTarget {
  const element = target instanceof Element ? target : null;

  if (!element || !container.contains(element)) {
    return { kind: "outside", cellEl: null };
  }

  if (element.closest(".hfe-ag-inline-editor")) {
    return { kind: "editor", cellEl: null };
  }

  const cellEl = element.closest<HTMLElement>(CELL_SELECTOR);

  if (cellEl) {
    return { kind: "cell", cellEl };
  }

  if (element.closest(HEADER_SELECTOR)) {
    return { kind: "header", cellEl: null };
  }

  if (element.closest(CANVAS_SELECTOR)) {
    return { kind: "canvas", cellEl: null };
  }

  if (element.closest(PAGING_PANEL_SELECTOR)) {
    return { kind: "paging", cellEl: null };
  }

  return { kind: "chrome", cellEl: null };
}
