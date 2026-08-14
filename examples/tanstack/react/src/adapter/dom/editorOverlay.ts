import { type HostOrigin, hostOrigin } from "./hostOrigin";
import { STACKING_ORDER } from "./zIndexes";

const SCROLLABLE_OVERLAY_Z_INDEX = 20;
const FROZEN_COL_ONLY_OVERLAY_Z_INDEX = STACKING_ORDER.cellFrozenCol + 1;
const FROZEN_OVERLAY_Z_INDEX = Math.max(...Object.values(STACKING_ORDER)) + 1;
const STICKY_WRAPPER_ATTR = "hfeStickyWrapper";

export interface EditorOverlayFrozenAxes {
  row: boolean;
  col: boolean;
}

function createScrollableOverlay(
  container: HTMLElement,
  origin: HostOrigin,
  cellRect: DOMRect,
): HTMLDivElement {
  const overlay = document.createElement("div");

  overlay.className = "hfe-tanstack-overlay";
  overlay.style.position = "absolute";
  overlay.style.left = `${cellRect.left - origin.left + container.scrollLeft}px`;
  overlay.style.top = `${cellRect.top - origin.top + container.scrollTop}px`;
  overlay.style.minWidth = `${cellRect.width}px`;
  overlay.style.height = `${cellRect.height}px`;
  overlay.style.zIndex = String(SCROLLABLE_OVERLAY_Z_INDEX);
  container.appendChild(overlay);

  return overlay;
}

function createFrozenOverlay(
  container: HTMLElement,
  origin: HostOrigin,
  cellRect: DOMRect,
  frozen: EditorOverlayFrozenAxes,
): HTMLDivElement {
  const wrapper = document.createElement("div");

  wrapper.style.position = "absolute";
  wrapper.style.pointerEvents = "none";
  wrapper.dataset[STICKY_WRAPPER_ATTR] = "true";

  if (frozen.row) {
    wrapper.style.top = "0";
    wrapper.style.height = `${container.scrollHeight}px`;
  } else {
    wrapper.style.top = `${cellRect.top - origin.top + container.scrollTop}px`;
    wrapper.style.height = `${cellRect.height}px`;
  }

  if (frozen.col) {
    wrapper.style.left = "0";
    wrapper.style.width = `${container.scrollWidth}px`;
  } else {
    wrapper.style.left = `${cellRect.left - origin.left + container.scrollLeft}px`;
    wrapper.style.width = `${cellRect.width}px`;
  }

  const overlay = document.createElement("div");

  overlay.className = "hfe-tanstack-overlay";
  overlay.style.position = "sticky";
  overlay.style.top = frozen.row ? `${cellRect.top - origin.top}px` : "";
  overlay.style.left = frozen.col ? `${cellRect.left - origin.left}px` : "";
  overlay.style.width = "fit-content";
  overlay.style.minWidth = `${cellRect.width}px`;
  overlay.style.height = `${cellRect.height}px`;
  overlay.style.zIndex = String(
    frozen.row ? FROZEN_OVERLAY_Z_INDEX : FROZEN_COL_ONLY_OVERLAY_Z_INDEX,
  );
  overlay.style.pointerEvents = "auto";

  wrapper.appendChild(overlay);
  container.appendChild(wrapper);

  return overlay;
}

export function createEditorOverlay(
  container: HTMLElement,
  cell: HTMLElement,
  frozen?: EditorOverlayFrozenAxes,
): HTMLDivElement {
  const origin = hostOrigin(container);
  const cellRect = cell.getBoundingClientRect();

  if (!frozen || (!frozen.row && !frozen.col)) {
    return createScrollableOverlay(container, origin, cellRect);
  }

  return createFrozenOverlay(container, origin, cellRect, frozen);
}

export function updateFrozenOverlayClip(
  overlay: HTMLDivElement,
  container: HTMLElement,
  frozenColsRight: number,
): void {
  const wrapper = overlay.parentElement;

  if (wrapper?.dataset[STICKY_WRAPPER_ATTR] === undefined) {
    return;
  }

  const wrapperViewportLeft = wrapper.getBoundingClientRect().left - hostOrigin(container).left;
  const clipLeft = Math.max(0, frozenColsRight - wrapperViewportLeft);

  wrapper.style.clipPath = clipLeft > 0 ? `inset(0 0 0 ${clipLeft}px)` : "";
}

export function removeEditorOverlay(overlay: HTMLDivElement): void {
  const wrapper = overlay.parentElement;

  if (wrapper?.dataset[STICKY_WRAPPER_ATTR] !== undefined) {
    wrapper.remove();

    return;
  }

  overlay.remove();
}
