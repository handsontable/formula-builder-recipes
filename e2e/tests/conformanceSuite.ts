import { expect, test } from "@playwright/test";
import type { ConformanceTarget } from "./conformanceTarget";
import {
  MIN_CONTRAST_DISTANCE,
  addressInput,
  addressOf,
  boxesIntersect,
  cellIndex,
  cellLocator,
  cells,
  colLetter,
  columnHeaders,
  contrastDistance,
  dataEdgeRow,
  editorTextarea,
  errorPopup,
  fnHelpPopup,
  formulaBarIdle,
  frozenPanesControl,
  hasErrorMarker,
  highlightIsUnoccluded,
  highlightItems,
  jumpToAddress,
  rowHeaders,
  scrollContainer,
  sortControl,
  suggestionsPopup,
} from "./drivers";

const VIRTUALIZATION_THRESHOLD = 200;

async function openEditorOn(
  page: import("@playwright/test").Page,
  cell: import("@playwright/test").Locator,
  seed: string,
): Promise<import("@playwright/test").Locator> {
  await cell.dblclick();
  const editor = editorTextarea(page);

  await editor.waitFor({ timeout: 10_000 });
  await editor.click();
  await editor.press("ControlOrMeta+a");
  await editor.fill(seed);

  return editor;
}

export function runConformanceSuite(
  target: ConformanceTarget,
  options: { title?: string } = {},
): void {
  const headerPick = target.capabilities?.headerPick ?? "both";
  const supportsColumnHeaderPick = headerPick === "column" || headerPick === "both";
  const supportsRowHeaderPick = headerPick === "row" || headerPick === "both";
  const suiteTitle = options.title ? `conformance: ${options.title}` : "conformance suite";
  const totalCols = target.totalCols ?? 18;
  const edgeRow = dataEdgeRow(target);

  test.describe(suiteTitle, () => {
    test.beforeEach(async ({ page }) => {
      await page.goto(target.url);
      await cells(page, target).first().waitFor({ timeout: 15_000 });
    });

    test.describe("grid", () => {
      test("renders the grid and formula bar with A1 selected", async ({ page }) => {
        await expect(page.locator(".hfe-formula-bar")).toBeVisible();
        await cells(page, target).first().click();
        await expect(addressInput(page)).toHaveValue("A1");
      });

      test("clicking a cell syncs the formula-bar address", async ({ page }) => {
        await cells(page, target)
          .nth(cellIndex(target, 0, 1))
          .click();
        await expect(addressInput(page)).not.toHaveValue("A1");
      });

      test("the active cell is marked aria-selected", async ({ page }) => {
        const cell = cells(page, target).nth(cellIndex(target, 61, 2));

        await cell.click();

        if (target.activeCellSelector) {
          await expect(page.locator(target.activeCellSelector(addressOf(61, 2)))).toHaveCount(1);
        } else {
          await expect(cell).toHaveAttribute("aria-selected", "true");
        }
      });

      test("a data cell and the address input are visibly contrasted against their background", async ({
        page,
      }) => {
        expect(await contrastDistance(cells(page, target).first())).toBeGreaterThan(
          MIN_CONTRAST_DISTANCE,
        );
        expect(await contrastDistance(addressInput(page))).toBeGreaterThan(MIN_CONTRAST_DISTANCE);
      });

      test("Tab cycles focus within a selected range", async ({ page }) => {
        test.skip(target.capabilities?.tabTrap !== true, "declared unsupported: tabTrap");

        const start = cells(page, target).nth(cellIndex(target, 62, 4));
        const end = cells(page, target).nth(cellIndex(target, 63, 5));

        await start.scrollIntoViewIfNeeded();
        const startBox = await start.boundingBox();

        await end.scrollIntoViewIfNeeded();
        const endBox = await end.boundingBox();

        if (!startBox || !endBox) {
          throw new Error("cell bounding box missing");
        }

        await page.mouse.move(startBox.x + startBox.width / 2, startBox.y + startBox.height / 2);
        await page.mouse.down();
        await page.mouse.move(endBox.x + endBox.width / 2, endBox.y + endBox.height / 2, {
          steps: 3,
        });
        await page.mouse.up();

        const rangeLeft = Math.min(startBox.x, endBox.x);
        const rangeTop = Math.min(startBox.y, endBox.y);
        const rangeRight = Math.max(startBox.x + startBox.width, endBox.x + endBox.width);
        const rangeBottom = Math.max(startBox.y + startBox.height, endBox.y + endBox.height);

        for (let tabPress = 0; tabPress < 2; tabPress++) {
          await page.keyboard.press("Tab");

          const focusedBox = await page.evaluate(() => {
            const active = document.activeElement;

            if (!active) {
              return null;
            }

            const rect = active.getBoundingClientRect();

            return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
          });

          if (!focusedBox) {
            throw new Error("no focused element after Tab");
          }

          expect(focusedBox.x).toBeGreaterThanOrEqual(rangeLeft - 1);
          expect(focusedBox.y).toBeGreaterThanOrEqual(rangeTop - 1);
          expect(focusedBox.x + focusedBox.width).toBeLessThanOrEqual(rangeRight + 1);
          expect(focusedBox.y + focusedBox.height).toBeLessThanOrEqual(rangeBottom + 1);
        }
      });
    });

    test.describe("formulaBar", () => {
      test("bar mirrors formula text of the selected cell", async ({ page }) => {
        const cell = cells(page, target).nth(cellIndex(target, 41, 12));

        await openEditorOn(page, cell, "=2+2");
        await page.keyboard.press("Enter");
        await expect(cell).toHaveText("4", { timeout: 5_000 });

        await cell.click();
        await expect(formulaBarIdle(page)).toHaveText("=2+2");
      });

      test("editing through the bar commits to the selected cell", async ({ page }) => {
        const cell = cells(page, target).nth(cellIndex(target, 42, 4));

        await cell.click();
        await formulaBarIdle(page).click();

        const editor = editorTextarea(page);

        await editor.waitFor({ timeout: 10_000 });
        await editor.click();
        await editor.press("ControlOrMeta+a");
        await editor.fill("=2+3");
        await page.keyboard.press("Enter");
        await expect(cell).toHaveText("5", { timeout: 5_000 });
      });

      test("address box navigates on Enter", async ({ page }) => {
        const box = addressInput(page);

        await box.click();
        await box.fill("F40");
        await page.keyboard.press("Enter");
        await expect(box).toHaveValue("F40");

        if (target.activeCellSelector) {
          await expect(page.locator(target.activeCellSelector("F40"))).toHaveCount(1);
        }
      });

      test("address box navigates to a range on Enter", async ({ page }) => {
        const box = addressInput(page);

        await box.click();
        await box.fill("B2:D5");
        await page.keyboard.press("Enter");
        await expect(box).toHaveValue("B2:D5");
      });
    });

    test.describe("editor", () => {
      test("editing a cell computes through the engine", async ({ page }) => {
        await cells(page, target).first().dblclick();
        const editor = editorTextarea(page);
        await editor.waitFor({ timeout: 10_000 });
        await editor.click();
        await editor.press("ControlOrMeta+a");
        await editor.fill("=1+1");
        await page.keyboard.press("Enter");
        await expect(cells(page, target).first()).toHaveText("2", { timeout: 5_000 });
      });

      test("typing on a selected cell opens the editor seeded with the char", async ({ page }) => {
        await cells(page, target).first().click();
        await page.keyboard.press("9");
        const editor = editorTextarea(page);
        await editor.waitFor({ timeout: 10_000 });
        await expect(editor).toHaveValue("9");
        await page.keyboard.press("Escape");
      });

      test("Escape cancels an edit without committing", async ({ page }) => {
        const targetCell = cells(page, target).nth(cellIndex(target, 24, 2));
        const originalText = await targetCell.textContent();

        await openEditorOn(page, targetCell, "999");
        await page.keyboard.press("Escape");
        await expect(editorTextarea(page)).toBeHidden();
        await expect(targetCell).toHaveText(originalText ?? "");
      });

      test("clicking outside the editor commits the value", async ({ page }) => {
        const editedCell = cells(page, target).nth(cellIndex(target, 25, 6));

        await openEditorOn(page, editedCell, "=1+1");
        await cells(page, target)
          .nth(cellIndex(target, 25, 7))
          .click();
        await expect(editedCell).toHaveText("2", { timeout: 5_000 });
      });

      test("re-opening an edited cell shows the formula text, not the value", async ({ page }) => {
        const cell = cells(page, target).nth(cellIndex(target, 26, 8));

        await openEditorOn(page, cell, "=1+1");
        await page.keyboard.press("Enter");
        await expect(cell).toHaveText("2", { timeout: 5_000 });

        await cell.dblclick();
        const editor = editorTextarea(page);

        await editor.waitFor({ timeout: 10_000 });
        await expect(editor).toHaveValue("=1+1");
        await page.keyboard.press("Escape");
      });

      test("Enter commits and moves selection down", async ({ page }) => {
        const cell = cells(page, target).nth(cellIndex(target, 53, 10));

        await openEditorOn(page, cell, "=3+3");
        await page.keyboard.press("Enter");
        await expect(cell).toHaveText("6", { timeout: 5_000 });

        const belowAddress = addressOf(54, 10);

        await expect(addressInput(page)).toHaveValue(belowAddress);

        if (target.activeCellSelector) {
          await expect(page.locator(target.activeCellSelector(belowAddress))).toHaveCount(1);
        }
      });

      test("Tab commits and moves selection", async ({ page }) => {
        const cell = cells(page, target).nth(cellIndex(target, 42, 14));

        await openEditorOn(page, cell, "=4+4");
        await page.keyboard.press("Tab");
        await expect(cell).toHaveText("8", { timeout: 5_000 });

        const nextAddress = addressOf(42, 15);

        await expect(addressInput(page)).toHaveValue(nextAddress);

        if (target.activeCellSelector) {
          await expect(page.locator(target.activeCellSelector(nextAddress))).toHaveCount(1);
        }
      });
    });

    test.describe("refs", () => {
      test("clicking a cell while editing inserts its address", async ({ page }) => {
        const editor = await openEditorOn(
          page,
          cells(page, target).nth(cellIndex(target, 20, 0)),
          "=",
        );

        await cells(page, target)
          .nth(cellIndex(target, 5, 3))
          .click();
        await expect(editor).toHaveValue(`=${addressOf(5, 3)}`);
        await page.keyboard.press("Escape");
      });

      test("dragging across cells inserts a range ref", async ({ page }) => {
        const editor = await openEditorOn(
          page,
          cells(page, target).nth(cellIndex(target, 21, 0)),
          "=SUM(",
        );
        const fromCell = cells(page, target).nth(cellIndex(target, 2, 2));
        const toCell = cells(page, target).nth(cellIndex(target, 3, 4));

        await fromCell.scrollIntoViewIfNeeded();
        const fromBox = await fromCell.boundingBox();

        await toCell.scrollIntoViewIfNeeded();
        const toBox = await toCell.boundingBox();

        if (!fromBox || !toBox) {
          throw new Error("cell bounding box missing");
        }

        await page.mouse.move(fromBox.x + fromBox.width / 2, fromBox.y + fromBox.height / 2);
        await page.mouse.down();
        await page.mouse.move(toBox.x + toBox.width / 2, toBox.y + toBox.height / 2, {
          steps: 5,
        });
        await page.mouse.up();

        const expectedRange = `${addressOf(2, 2)}:${addressOf(3, 4)}`;

        await expect(editor).toHaveValue(new RegExp(expectedRange));
        await page.keyboard.press("Escape");
      });

      test("clicking a column header inserts a whole-column ref", async ({ page }) => {
        test.skip(!supportsColumnHeaderPick, "declared unsupported: headerPick column");

        const editor = await openEditorOn(
          page,
          cells(page, target).nth(cellIndex(target, 22, 0)),
          "=SUM(",
        );

        await columnHeaders(page, target).nth(5).click();
        await expect(editor).toHaveValue(new RegExp(`${colLetter(5)}:${colLetter(5)}`));
        await page.keyboard.press("Escape");
      });

      test("scrolling to a far row still picks the correct cell", async ({ page }) => {
        const sourceCell = cellLocator(page, target, 85, 2);
        const targetCell = cellLocator(page, target, 85, 5);

        await jumpToAddress(page, addressOf(85, 2));
        await sourceCell.scrollIntoViewIfNeeded();
        const editor = await openEditorOn(page, sourceCell, "=");

        await targetCell.scrollIntoViewIfNeeded();
        await targetCell.click();

        await expect(editor).toHaveValue(`=${addressOf(85, 5)}`);
        await page.keyboard.press("Escape");
      });

      test("point-mode keyboard navigation builds refs", async ({ page }) => {
        const cell = cellLocator(page, target, 50, 8);

        let editor = await openEditorOn(page, cell, "=");

        await editor.press("ArrowDown");
        await expect(editor).toHaveValue(`=${addressOf(51, 8)}`);
        await page.keyboard.press("Escape");
        await page.keyboard.press("Escape");
        await expect(editorTextarea(page)).toBeHidden();

        editor = await openEditorOn(page, cell, "=");
        await editor.press("ControlOrMeta+ArrowDown");
        await expect(editor).toHaveValue(`=${addressOf(edgeRow, 8)}`);
        await page.keyboard.press("Escape");
        await page.keyboard.press("Escape");
        await expect(editorTextarea(page)).toBeHidden();

        const originAddress = addressOf(50, 8);
        const box = addressInput(page);

        await box.click();
        await box.fill(originAddress);
        await page.keyboard.press("Enter");
        await expect(box).toHaveValue(originAddress);

        editor = await openEditorOn(page, cell, "=");
        await editor.press("Shift+ArrowDown");
        await expect(editor).toHaveValue(`=${addressOf(50, 8)}:${addressOf(51, 8)}`);
        await page.keyboard.press("Escape");
        await page.keyboard.press("Escape");
        await expect(editorTextarea(page)).toBeHidden();
      });

      test("Ctrl+ArrowDown point-mode jump scrolls the target row into view", async ({ page }) => {
        const cell = cellLocator(page, target, 2, 12);

        const editor = await openEditorOn(page, cell, "=");

        await editor.press("ControlOrMeta+ArrowDown");
        await expect(editor).toHaveValue(`=${addressOf(edgeRow, 12)}`);

        const targetCell = cellLocator(page, target, edgeRow, 12);

        await expect(targetCell).toBeInViewport();

        await page.keyboard.press("Escape");
        await page.keyboard.press("Escape");
      });

      test("dragging past the container edge auto-scrolls and extends the range", async ({
        page,
      }) => {
        const editCell = cells(page, target).nth(cellIndex(target, 5, 14));
        const editor = await openEditorOn(page, editCell, "=SUM(");

        const fnHelp = fnHelpPopup(page);
        const edgeRow = dataEdgeRow(target);
        let dragRow = 15;

        while (dragRow < edgeRow) {
          const candidate = cells(page, target).nth(cellIndex(target, dragRow, 14));

          await candidate.scrollIntoViewIfNeeded();
          const candidateBox = await candidate.boundingBox();
          const fnHelpBox = (await fnHelp.isVisible()) ? await fnHelp.boundingBox() : null;

          if (!candidateBox || !fnHelpBox || candidateBox.y > fnHelpBox.y + fnHelpBox.height) {
            break;
          }

          dragRow++;
        }

        const startCell = cells(page, target).nth(cellIndex(target, dragRow, 14));

        await startCell.scrollIntoViewIfNeeded();
        const startBox = await startCell.boundingBox();
        const container = scrollContainer(page, target);
        const containerBox = await container.boundingBox();

        if (!startBox || !containerBox) {
          throw new Error("cell or container bounding box missing");
        }

        const initialScrollTop = await container.evaluate((el) => el.scrollTop);
        const dragX = startBox.x + startBox.width / 2;
        const scrollThreshold = initialScrollTop + startBox.height * 6;

        await page.mouse.move(dragX, startBox.y + startBox.height / 2);
        await page.mouse.down();
        await page.mouse.move(dragX, containerBox.y + containerBox.height + 20, { steps: 5 });

        await expect
          .poll(() => container.evaluate((el) => el.scrollTop))
          .toBeGreaterThan(scrollThreshold);

        await page.mouse.up();

        await expect
          .poll(async () => {
            const value = await editor.inputValue();
            const match = value.match(/^=SUM\(([A-Za-z]+)(\d+):([A-Za-z]+)(\d+)/);

            return match?.[2] && match[4] ? Number(match[4]) - Number(match[2]) : 0;
          })
          .toBeGreaterThan(5);

        const value = await editor.inputValue();
        const match = value.match(/^=SUM\(([A-Za-z]+)(\d+):([A-Za-z]+)(\d+)/);

        if (!match?.[1] || !match[3]) {
          throw new Error(`expected a range in ${value}`);
        }

        expect(match[1]).toBe(match[3]);

        await page.keyboard.press("Escape");
      });

      test("typing a formula with two refs paints two highlights", async ({ page }) => {
        const cell = cells(page, target).nth(cellIndex(target, 52, 10));

        await openEditorOn(page, cell, "=A1+B2");

        const highlights = highlightItems(page);

        await expect(highlights).toHaveCount(2);

        const containerBox = await scrollContainer(page, target).boundingBox();
        const count = await highlights.count();

        if (!containerBox) {
          throw new Error("scroll container bounding box missing");
        }

        for (let index = 0; index < count; index++) {
          const highlight = highlights.nth(index);

          await expect(highlight).toBeVisible();

          const box = await highlight.boundingBox();

          if (!box) {
            throw new Error("highlight bounding box missing");
          }

          expect(box.width).toBeGreaterThan(0);
          expect(box.height).toBeGreaterThan(0);

          if (boxesIntersect(box, containerBox)) {
            expect(await highlightIsUnoccluded(page, highlight)).toBe(true);
          }
        }

        await page.keyboard.press("Escape");
      });

      test("clicking a row header inserts a whole-row ref", async ({ page }) => {
        test.skip(!supportsRowHeaderPick, "declared unsupported: headerPick row");

        const editor = await openEditorOn(
          page,
          cells(page, target).nth(cellIndex(target, 58, 10)),
          "=SUM(",
        );

        await rowHeaders(page, target).nth(4).click();
        await expect(editor).toHaveValue(/5:5/);
        await page.keyboard.press("Escape");
      });
    });

    test.describe("popups", () => {
      test("typing a function prefix shows autocomplete suggestions", async ({ page }) => {
        await openEditorOn(page, cells(page, target).nth(cellIndex(target, 32, 11)), "=SU");
        await expect(suggestionsPopup(page)).toBeVisible();
        await expect(suggestionsPopup(page)).toContainText("SUM");
        await page.keyboard.press("Escape");
      });

      test("typing an open function call shows fn-help", async ({ page }) => {
        await openEditorOn(page, cells(page, target).nth(cellIndex(target, 33, 12)), "=SUM(");
        await expect(fnHelpPopup(page)).toBeVisible();
        await page.keyboard.press("Escape");
      });

      test("Escape ladder: suggestions close before the edit cancels", async ({ page }) => {
        const cell = cells(page, target).nth(cellIndex(target, 56, 10));
        const originalText = await cell.textContent();

        const editor = await openEditorOn(page, cell, "=SU");

        await expect(suggestionsPopup(page)).toBeVisible();

        await page.keyboard.press("Escape");
        await expect(suggestionsPopup(page)).toBeHidden();
        await expect(editor).toBeVisible();
        await expect(editor).toHaveValue("=SU");

        await page.keyboard.press("Escape");
        await expect(editorTextarea(page)).toBeHidden();
        await expect(cell).toHaveText(originalText ?? "");
      });

      test("an error cell shows the error popup on hover and on focus", async ({ page }) => {
        const cell = cells(page, target).nth(cellIndex(target, 40, 7));
        const neutralCell = cells(page, target).nth(cellIndex(target, 40, 8));

        await openEditorOn(page, cell, "=1/0");
        await page.keyboard.press("Enter");
        await expect.poll(() => hasErrorMarker(cell), { timeout: 5_000 }).toBe(true);

        await cell.hover();
        const popup = errorPopup(page);

        await expect(popup).toBeVisible();
        await expect(popup).not.toHaveText("");

        await neutralCell.hover();
        await expect(popup).toBeHidden();

        await cell.focus();
        await expect(popup).toBeVisible();
        await expect(popup).not.toHaveText("");
      });
    });

    test.describe("engine", () => {
      test("engine errors render through the host", async ({ page }) => {
        const cell = cells(page, target).nth(cellIndex(target, 27, 9));

        await openEditorOn(page, cell, "=1/0");
        await page.keyboard.press("Enter");
        await expect(cell).toHaveText("#DIV/0!", { timeout: 5_000 });
      });

      test("editing a precedent cell recomputes its dependent formula", async ({ page }) => {
        const inputCell = cells(page, target).nth(cellIndex(target, 30, 3));
        const formulaCell = cells(page, target).nth(cellIndex(target, 30, 4));
        const inputAddress = addressOf(30, 3);

        await openEditorOn(page, formulaCell, `=${inputAddress}*10`);
        await page.keyboard.press("Enter");

        await openEditorOn(page, inputCell, "5");
        await page.keyboard.press("Enter");

        await expect(formulaCell).toHaveText("50", { timeout: 5_000 });
      });
    });

    test.describe("sort", () => {
      test("sorting preserves formulas and values at their moved cells", async ({ page }) => {
        test.skip(!target.sortControlSelector, "not declared: sortControlSelector");

        const marker = "100000";
        const cell = cells(page, target).first();

        await openEditorOn(page, cell, "=99999+1");
        await page.keyboard.press("Enter");
        await expect(cells(page, target).filter({ hasText: marker })).toHaveCount(1);

        await sortControl(page, target).click();

        const movedCell = cells(page, target).filter({ hasText: marker });

        await expect(movedCell).toHaveCount(1);
        await expect(movedCell).toBeVisible();
      });

      test("clicking the sort control mid-edit does not disrupt the edit session", async ({
        page,
      }) => {
        test.skip(!target.sortControlSelector, "not declared: sortControlSelector");

        const cell = cells(page, target).nth(cellIndex(target, 66, 12));
        const editor = await openEditorOn(page, cell, "=88888+1");

        await sortControl(page, target).click();
        await expect(editor).toBeVisible();
        await expect(editor).toHaveValue("=88888+1");

        await editor.click();
        await page.keyboard.press("Enter");

        await expect(cell).toHaveText("88889", { timeout: 5_000 });
      });
    });

    test.describe("frozenPanes", () => {
      test("a highlight on a pinned column stays correctly positioned while scrolling", async ({
        page,
      }) => {
        test.skip(!target.frozenPanes, "not declared: frozenPanes");

        if (target.frozenPanes?.controlSelector) {
          await frozenPanesControl(page, target).click();
        }

        const cell = cells(page, target).nth(cellIndex(target, 67, 14));
        const editor = await openEditorOn(page, cell, "=A1");
        const highlight = highlightItems(page).first();

        await expect(highlight).toBeVisible();
        expect(await highlightIsUnoccluded(page, highlight)).toBe(true);

        const before = await highlight.boundingBox();
        const container = scrollContainer(page, target);

        await container.evaluate((el) => {
          el.scrollTop += 300;
        });

        const after = await highlight.boundingBox();

        if (!before || !after) {
          throw new Error("highlight bounding box missing");
        }

        expect(Math.abs(after.y - before.y)).toBeLessThan(5);

        await page.keyboard.press("Escape");
      });

      test("editing a cell keeps the editor correctly layered with frozen panes active", async ({
        page,
      }) => {
        test.skip(!target.frozenPanes, "not declared: frozenPanes");

        if (target.frozenPanes?.controlSelector) {
          await frozenPanesControl(page, target).click();
        }

        const cell = cells(page, target).nth(cellIndex(target, 68, 16));
        const editor = await openEditorOn(page, cell, "=1+1");

        await expect(editor).toBeVisible();
        await expect(editor).toBeInViewport();

        await page.keyboard.press("Escape");
      });
    });

    test.describe("virtualization", () => {
      test("large grids virtualize rows and still navigate to a far row", async ({ page }) => {
        const totalRows = target.totalRows;

        test.skip(
          !totalRows || totalRows <= VIRTUALIZATION_THRESHOLD,
          "not declared or too small: totalRows",
        );

        if (!totalRows) {
          return;
        }

        const mountedCount = await cells(page, target).count();
        const mountedRows = Math.ceil(mountedCount / totalCols);

        expect(mountedRows).toBeLessThan(totalRows);

        const deepRow = totalRows - 10;
        const deepAddress = addressOf(deepRow, 0);
        const box = addressInput(page);

        await box.click();
        await box.fill(deepAddress);
        await page.keyboard.press("Enter");
        await expect(box).toHaveValue(deepAddress);
        await expect(cellLocator(page, target, deepRow, 0)).toBeVisible();

        if (target.activeCellSelector) {
          await expect(page.locator(target.activeCellSelector(deepAddress))).toHaveCount(1);
        }
      });
    });
  });
}
