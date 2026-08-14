import type { Locator, Page } from "@playwright/test";
import type { ConformanceTarget } from "./conformanceTarget";

export const MIN_CONTRAST_DISTANCE = 50;

export function addressInput(page: Page): Locator {
  return page.locator(".hfe-formula-bar__address-input").first();
}

export async function jumpToAddress(page: Page, address: string): Promise<void> {
  const box = addressInput(page);

  await box.click();
  await box.fill(address);
  await page.keyboard.press("Enter");
}

export function editorTextarea(page: Page): Locator {
  return page.locator(".hfe-editor__input").first();
}

export function cells(page: Page, target: ConformanceTarget): Locator {
  return page.locator(target.cellSelector);
}

export function cellIndex(target: ConformanceTarget, row: number, col: number): number {
  return row * (target.totalCols ?? 18) + col;
}

export function dataEdgeRow(target: ConformanceTarget): number {
  return (target.filledRows ?? 100) - 1;
}

export function cellLocator(
  page: Page,
  target: ConformanceTarget,
  row: number,
  col: number,
): Locator {
  if (target.cellAt) {
    return page.locator(target.cellAt(row, col));
  }

  return cells(page, target).nth(cellIndex(target, row, col));
}

export function columnHeaders(page: Page, target: ConformanceTarget): Locator {
  if (!target.headerSelector) {
    throw new Error("target has no headerSelector");
  }

  return page.locator(target.headerSelector);
}

export function rowHeaders(page: Page, target: ConformanceTarget): Locator {
  if (!target.rowHeaderSelector) {
    throw new Error("target has no rowHeaderSelector");
  }

  return page.locator(target.rowHeaderSelector);
}

export function scrollContainer(page: Page, target: ConformanceTarget): Locator {
  return page.locator(target.scrollContainerSelector);
}

export function sortControl(page: Page, target: ConformanceTarget): Locator {
  if (!target.sortControlSelector) {
    throw new Error("target has no sortControlSelector");
  }

  return page.locator(target.sortControlSelector);
}

export function frozenPanesControl(page: Page, target: ConformanceTarget): Locator {
  if (!target.frozenPanes?.controlSelector) {
    throw new Error("target has no frozenPanes.controlSelector");
  }

  return page.locator(target.frozenPanes.controlSelector);
}

export function suggestionsPopup(page: Page): Locator {
  return page.locator(".hfe-suggestions").first();
}

export function fnHelpPopup(page: Page): Locator {
  return page.locator(".hfe-fn-help").first();
}

export function errorPopup(page: Page): Locator {
  return page.locator(".hfe-error").first();
}

export function formulaBarIdle(page: Page): Locator {
  return page.locator(".hfe-formula-bar__idle").first();
}

export function highlightItems(page: Page): Locator {
  return page.locator(".hfe-highlight__item");
}

export async function hasErrorMarker(cell: Locator): Promise<boolean> {
  return cell.evaluate(
    (el) => el.matches(".hfe-cell--error") || el.querySelector(".hfe-cell--error") !== null,
  );
}

export function boxesIntersect(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

export async function highlightIsUnoccluded(page: Page, highlight: Locator): Promise<boolean> {
  const box = await highlight.boundingBox();

  if (!box || box.width <= 0 || box.height <= 0) {
    return false;
  }

  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;

  return highlight.evaluate(
    (el, [x, y]) => {
      const previousPointerEvents = el.style.pointerEvents;

      el.style.pointerEvents = "auto";

      try {
        const topmost = document.elementFromPoint(x, y);

        if (!topmost) {
          return false;
        }

        return (
          topmost.closest(".hfe-highlight__item") === el || topmost.closest(".hfe-editor") !== null
        );
      } finally {
        el.style.pointerEvents = previousPointerEvents;
      }
    },
    [centerX, centerY] as [number, number],
  );
}

export async function contrastDistance(locator: Locator): Promise<number> {
  return locator.evaluate((el) => {
    const toRgb = (value: string): number[] => {
      const parts = value.match(/[\d.]+/g);

      if (!parts) {
        return [0, 0, 0];
      }

      const scale = value.startsWith("color(") ? 255 : 1;

      return parts.slice(0, 3).map((part) => Number(part) * scale);
    };

    const isOpaque = (value: string): boolean => {
      const parts = value.match(/[\d.]+/g);

      return !parts || parts.length < 4 || Number(parts[3]) >= 0.999;
    };

    const findBackground = (start: Element): string => {
      let node: Element | null = start;

      while (node) {
        const background = getComputedStyle(node).backgroundColor;

        if (isOpaque(background)) {
          return background;
        }

        node = node.parentElement;
      }

      return "rgb(255, 255, 255)";
    };

    const [colorR = 0, colorG = 0, colorB = 0] = toRgb(getComputedStyle(el).color);
    const [bgR = 0, bgG = 0, bgB = 0] = toRgb(findBackground(el));

    return Math.sqrt((colorR - bgR) ** 2 + (colorG - bgG) ** 2 + (colorB - bgB) ** 2);
  });
}

export function colLetter(index: number): string {
  let remaining = index + 1;
  let letters = "";

  while (remaining > 0) {
    const digit = (remaining - 1) % 26;

    letters = String.fromCharCode(65 + digit) + letters;
    remaining = Math.floor((remaining - 1) / 26);
  }

  return letters;
}

export function addressOf(row: number, col: number): string {
  return `${colLetter(col)}${row + 1}`;
}
