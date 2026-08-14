export function positionEditorOverlay(
  overlay: HTMLElement,
  layer: HTMLElement,
  cell: HTMLElement,
): void {
  const layerRect = layer.getBoundingClientRect();
  const cellRect = cell.getBoundingClientRect();
  const rtl = getComputedStyle(cell).direction === "rtl";

  if (rtl) {
    overlay.style.removeProperty("left");
    overlay.style.right = `${layerRect.right - cellRect.right}px`;
  } else {
    overlay.style.removeProperty("right");
    overlay.style.left = `${cellRect.left - layerRect.left}px`;
  }

  overlay.style.top = `${cellRect.top - layerRect.top}px`;
  overlay.style.minWidth = `${cellRect.width}px`;
  overlay.style.height = `${cellRect.height}px`;
}

export function createEditorOverlay(layer: HTMLElement, cell: HTMLElement): HTMLDivElement {
  const overlay = document.createElement("div");

  overlay.className = "hfe-ag-inline-editor";
  overlay.style.position = "absolute";
  positionEditorOverlay(overlay, layer, cell);
  layer.appendChild(overlay);

  return overlay;
}
