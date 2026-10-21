import type { CellRange, CellRun, RangeHighlight } from "hyperformula-ui";
import { CN, fillColor } from "hyperformula-ui";
import { STACKING_ORDER } from "./zIndexes";

interface FrozenPieceRect {
  contentTop: number;
  contentLeft: number;
  fullWidth: boolean;
  fullHeight: boolean;
  stickyLeft: number | undefined;
  stickyTop: number | undefined;
  width: number;
  height: number;
}

export interface StickyHighlightRendererOptions {
  container: HTMLElement;
  rangeRuns(range: CellRange): CellRun[];
  frozenColsRightEdge(): number;
}

export class StickyHighlightRenderer {
  private readonly container: HTMLElement;
  private readonly rangeRuns: (range: CellRange) => CellRun[];
  private readonly frozenColsRightEdge: () => number;
  private stickyPool: Array<{ wrapper: HTMLDivElement; inner: HTMLDivElement }> = [];
  private sharedClassName: string | null = null;

  constructor(options: StickyHighlightRendererOptions) {
    this.container = options.container;
    this.rangeRuns = options.rangeRuns;
    this.frozenColsRightEdge = options.frozenColsRightEdge;
  }

  private runRect(run: CellRun): FrozenPieceRect {
    const stickyCol = run.layer === "frozenCol" || run.layer === "corner";
    const stickyRow = run.layer === "frozenRow" || run.layer === "corner";

    return {
      stickyLeft: stickyCol ? run.left : undefined,
      stickyTop: stickyRow ? run.top : undefined,
      contentTop: stickyRow ? 0 : run.top + this.container.scrollTop,
      contentLeft: stickyCol ? 0 : run.left + this.container.scrollLeft,
      fullWidth: stickyCol,
      fullHeight: stickyRow,
      width: run.width,
      height: run.height,
    };
  }

  private collectFrozenPlacements(
    highlights: RangeHighlight[],
    ephemeral: RangeHighlight | null,
  ): Array<{
    rect: FrozenPieceRect;
    color: string;
    fill: boolean;
  }> {
    const allHighlights: RangeHighlight[] = [...highlights];

    if (ephemeral) {
      allHighlights.push({
        range: ephemeral.range,
        color: ephemeral.color,
        fill: true,
      });
    }

    const placements: Array<{ rect: FrozenPieceRect; color: string; fill: boolean }> = [];

    for (const item of allHighlights) {
      for (const run of this.rangeRuns(item.range)) {
        if (run.layer === "scroll") {
          continue;
        }

        placements.push({ rect: this.runRect(run), color: item.color, fill: item.fill ?? false });
      }
    }

    return placements;
  }

  private applyStickyPair(
    wrapper: HTMLDivElement,
    inner: HTMLDivElement,
    rect: FrozenPieceRect,
    color: string,
    fill: boolean,
    frozenColsRight: number,
  ): void {
    wrapper.style.position = "absolute";
    wrapper.style.pointerEvents = "none";
    wrapper.style.top = rect.fullHeight ? "0" : `${rect.contentTop}px`;
    wrapper.style.bottom = "";
    wrapper.style.left = rect.fullWidth ? "0" : `${rect.contentLeft}px`;
    wrapper.style.right = "";
    wrapper.style.width = rect.fullWidth ? `${this.container.scrollWidth}px` : `${rect.width}px`;
    wrapper.style.height = rect.fullHeight
      ? `${this.container.scrollHeight}px`
      : `${rect.height}px`;

    const isFrozenColOnly = rect.stickyLeft !== undefined && rect.stickyTop === undefined;
    const isFrozenRowOnly = rect.stickyTop !== undefined && rect.stickyLeft === undefined;

    if (isFrozenColOnly) {
      wrapper.style.zIndex = String(STACKING_ORDER.highlightFrozenColOnly);
      wrapper.style.clipPath = "";
    } else if (isFrozenRowOnly) {
      wrapper.style.zIndex = String(STACKING_ORDER.highlightFrozenRowOnly);
      const wrapperViewportLeft = rect.contentLeft - this.container.scrollLeft;
      const clipLeft = Math.max(0, frozenColsRight - wrapperViewportLeft);
      wrapper.style.clipPath = clipLeft > 0 ? `inset(0 0 0 ${clipLeft}px)` : "";
    } else {
      wrapper.style.zIndex = String(STACKING_ORDER.highlightCorner);
      wrapper.style.clipPath = "";
    }

    inner.style.position = "sticky";
    inner.style.display = "block";
    inner.style.left = rect.stickyLeft === undefined ? "" : `${rect.stickyLeft}px`;
    inner.style.top = rect.stickyTop === undefined ? "" : `${rect.stickyTop}px`;
    inner.style.width = `${rect.width}px`;
    inner.style.height = `${rect.height}px`;
    inner.style.borderColor = color;
    inner.style.backgroundColor = fill ? fillColor(color) : "transparent";
  }

  setClassName(className: string | null): void {
    if (this.sharedClassName === className) {
      return;
    }

    for (const entry of this.stickyPool) {
      if (this.sharedClassName !== null) {
        entry.wrapper.classList.remove(this.sharedClassName);
      }

      if (className !== null) {
        entry.wrapper.classList.add(className);
      }
    }

    this.sharedClassName = className;
  }

  render(highlights: RangeHighlight[], ephemeral: RangeHighlight | null): void {
    const placements = this.collectFrozenPlacements(highlights, ephemeral);
    const frozenColsRight = this.frozenColsRightEdge();

    while (this.stickyPool.length < placements.length) {
      const wrapper = document.createElement("div");

      if (this.sharedClassName !== null) {
        wrapper.classList.add(this.sharedClassName);
      }

      const inner = document.createElement("div");
      inner.className = CN.highlightItem;
      wrapper.appendChild(inner);
      this.container.appendChild(wrapper);
      this.stickyPool.push({ wrapper, inner });
    }

    while (this.stickyPool.length > placements.length) {
      const entry = this.stickyPool.pop();

      if (entry) {
        entry.wrapper.remove();
      }
    }

    for (let index = 0; index < placements.length; index++) {
      const entry = this.stickyPool[index];
      const placement = placements[index];

      if (!entry || !placement) {
        continue;
      }

      this.applyStickyPair(
        entry.wrapper,
        entry.inner,
        placement.rect,
        placement.color,
        placement.fill,
        frozenColsRight,
      );
    }
  }

  destroy(): void {
    for (const entry of this.stickyPool) {
      entry.wrapper.remove();
    }

    this.stickyPool = [];
  }
}
