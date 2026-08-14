import type { ICellRendererParams } from "ag-grid-community";
import { afterEach, describe, expect, it } from "vitest";
import {
  type FormulaCellRendererHost,
  createFormulaCellRenderer,
} from "../src/formulaCellRenderer";

interface HostLog {
  marked: { cell: HTMLElement; rawValue: unknown }[];
  hfRow: number | null;
}

function makeHost(hfRow: number | null): { host: FormulaCellRendererHost; log: HostLog } {
  const log: HostLog = { marked: [], hfRow };
  const host: FormulaCellRendererHost = {
    resolveHfRow: () => log.hfRow,
    markCell: (cell, rawValue) => {
      log.marked.push({ cell, rawValue });
    },
  };

  return { host, log };
}

function makeParams(value: unknown): ICellRendererParams {
  const cell = document.createElement("div");

  return { value, eGridCell: cell } as unknown as ICellRendererParams;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("createFormulaCellRenderer", () => {
  it("renders a formatted span and marks the cell when the row resolves", () => {
    const { host, log } = makeHost(0);
    const RendererClass = createFormulaCellRenderer(() => host);
    const renderer = new RendererClass();
    const params = makeParams(3);

    renderer.init?.(params);

    expect(renderer.getGui().tagName).toBe("SPAN");
    expect(renderer.getGui().textContent).toBe("3");
    expect(log.marked).toHaveLength(1);
    expect(log.marked[0]?.cell).toBe(params.eGridCell);
  });

  it("renders an empty node without marking when the row does not resolve", () => {
    const { host, log } = makeHost(null);
    const RendererClass = createFormulaCellRenderer(() => host);
    const renderer = new RendererClass();

    renderer.init?.(makeParams(3));

    expect(renderer.getGui().textContent).toBe("");
    expect(log.marked).toHaveLength(0);
  });

  it("renders an empty node when no host is available", () => {
    const RendererClass = createFormulaCellRenderer(() => null);
    const renderer = new RendererClass();

    renderer.init?.(makeParams(3));

    expect(renderer.getGui().textContent).toBe("");
  });

  it("re-renders in place on refresh and keeps the cell live", () => {
    const { host, log } = makeHost(0);
    const RendererClass = createFormulaCellRenderer(() => host);
    const renderer = new RendererClass();

    renderer.init?.(makeParams(1));

    const handled = renderer.refresh?.(makeParams(2));

    expect(handled).toBe(true);
    expect(renderer.getGui().textContent).toBe("2");
    expect(log.marked).toHaveLength(2);
  });

  it("escapes markup as text (XSS regression)", () => {
    const { host } = makeHost(0);
    const RendererClass = createFormulaCellRenderer(() => host);
    const renderer = new RendererClass();
    const markup = "<img src=x onerror=window.__pwned=1>";

    renderer.init?.(makeParams(markup));

    const gui = renderer.getGui();

    expect(gui.textContent).toBe(markup);
    expect(gui.querySelector("img")).toBeNull();
  });
});
