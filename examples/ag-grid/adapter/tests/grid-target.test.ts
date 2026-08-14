import { describe, expect, it } from "vitest";
import { classifyGridTarget } from "../src/dom/gridTarget";

function buildContainer(): HTMLDivElement {
  const container = document.createElement("div");

  container.innerHTML = [
    '<div class="ag-header"><div class="ag-header-cell"></div></div>',
    '<div class="ag-center-cols-viewport">',
    '<div class="ag-center-cols-container">',
    '<div class="ag-row" row-index="0"><div class="ag-cell" col-id="c0"><span></span></div></div>',
    "</div>",
    "</div>",
    '<div class="ag-body-horizontal-scroll"></div>',
    '<div class="ag-grid-scrolling-rows"></div>',
    '<div class="ag-paging-panel"><button class="ag-paging-button"></button></div>',
    '<div class="hfe-ag-editor-host"><div class="hfe-ag-inline-editor"><textarea></textarea></div></div>',
  ].join("");
  document.body.appendChild(container);

  return container;
}

describe("classifyGridTarget", () => {
  it("classifies targets by grid region", () => {
    const container = buildContainer();
    const cellChild = container.querySelector(".ag-cell span");
    const cellEl = container.querySelector<HTMLElement>(".ag-cell");

    expect(classifyGridTarget(null, container)).toEqual({ kind: "outside", cellEl: null });
    expect(classifyGridTarget(document.body, container)).toEqual({
      kind: "outside",
      cellEl: null,
    });
    expect(classifyGridTarget(container.querySelector("textarea"), container)).toEqual({
      kind: "editor",
      cellEl: null,
    });
    expect(classifyGridTarget(cellChild, container)).toEqual({ kind: "cell", cellEl });
    expect(classifyGridTarget(container.querySelector(".ag-header-cell"), container)).toEqual({
      kind: "header",
      cellEl: null,
    });
    expect(
      classifyGridTarget(container.querySelector(".ag-center-cols-viewport"), container),
    ).toEqual({ kind: "canvas", cellEl: null });
    expect(
      classifyGridTarget(container.querySelector(".ag-grid-scrolling-rows"), container),
    ).toEqual({ kind: "canvas", cellEl: null });
    expect(
      classifyGridTarget(container.querySelector(".ag-body-horizontal-scroll"), container),
    ).toEqual({ kind: "chrome", cellEl: null });
    expect(classifyGridTarget(container.querySelector(".ag-paging-button"), container)).toEqual({
      kind: "paging",
      cellEl: null,
    });

    container.remove();
  });

  it("classifies an svg element inside the header as header", () => {
    const container = buildContainer();
    const headerCell = container.querySelector(".ag-header-cell");
    const svgInHeader = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    headerCell?.appendChild(svgInHeader);

    expect(classifyGridTarget(svgInHeader, container)).toEqual({
      kind: "header",
      cellEl: null,
    });

    container.remove();
  });

  it("classifies an svg element inside a cell as cell", () => {
    const container = buildContainer();
    const cellEl = container.querySelector<HTMLElement>(".ag-cell");
    const svgInCell = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    cellEl?.appendChild(svgInCell);

    expect(classifyGridTarget(svgInCell, container)).toEqual({ kind: "cell", cellEl });

    container.remove();
  });
});
