import { createTheme } from "@mui/material/styles";
import type { GridColDef } from "@mui/x-data-grid";
import { act, createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeApiRef } from "../helpers/fakeApiRef";

vi.mock("../../src/hooks/scheduleRetry", () => ({
  scheduleApiRetry: vi.fn((callback: () => void) => queueMicrotask(callback)),
}));

vi.mock("../../src/adapter/muiDataGridAdapter", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../../src/adapter/muiDataGridAdapter")>();

  return {
    ...mod,
    MuiDataGridAdapter: vi.fn().mockImplementation(() => ({
      connectGridEvents: vi.fn(),
      destroy: vi.fn(),
      hfRowOf: vi.fn(() => 0),
      isOverlayEditing: vi.fn(() => false),
      setPendingSeed: vi.fn(),
      registerEditStart: vi.fn(),
      handleCellDoubleClick: vi.fn(),
      setSelectionController: vi.fn(),
    })),
  };
});

vi.mock("hyperformula-ui", async (importOriginal) => {
  const mod = await importOriginal<typeof import("hyperformula-ui")>();

  return {
    ...mod,
    FormulaBuilder: vi.fn().mockImplementation((options: { className?: string }) => {
      const portal = document.createElement("div");

      portal.classList.add("hfe-popup-portal");

      if (options.className !== undefined) {
        portal.classList.add(options.className);
      }

      document.body.appendChild(portal);

      return {
        destroy: vi.fn(() => portal.remove()),
      };
    }),
  };
});

import { FormulaBuilder } from "hyperformula-ui";
import { MuiDataGridAdapter } from "../../src/adapter/muiDataGridAdapter";
import { MUI_THEME_CLASS } from "../../src/adapter/styles/themeTokens";
import type { HyperFormulaForMui, MuiApiRef, MuiThemeLike } from "../../src/adapter/types";
import { scheduleApiRetry } from "../../src/hooks/scheduleRetry";
import type { MuiFormulaBuilderConnectors } from "../../src/hooks/types";
import { useFormulaBuilder } from "../../src/hooks/useFormulaBuilder";

const columns: GridColDef[] = [{ field: "a" }, { field: "b" }];

function makeHyperformulaMock(): HyperFormulaForMui {
  return {
    getSheetId: vi.fn(() => 0),
    getCellValue: vi.fn(() => null),
    setCellContents: vi.fn(),
  } as unknown as HyperFormulaForMui;
}

describe("useFormulaBuilder", () => {
  let mountPoint: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    mountPoint = document.createElement("div");
    document.body.appendChild(mountPoint);
    root = createRoot(mountPoint);
    vi.mocked(MuiDataGridAdapter).mockClear();
    vi.mocked(FormulaBuilder).mockClear();
    vi.mocked(scheduleApiRetry).mockImplementation((callback: () => void) =>
      queueMicrotask(callback),
    );
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    mountPoint.remove();
  });

  async function mountProbe(
    options: Parameters<typeof useFormulaBuilder>[0],
  ): Promise<MuiFormulaBuilderConnectors> {
    let captured: MuiFormulaBuilderConnectors | null = null;

    function Probe(): ReturnType<typeof createElement> {
      captured = useFormulaBuilder(options);

      return createElement("div", { ref: captured.containerRef });
    }

    await act(async () => {
      root.render(createElement(Probe));
    });

    if (!captured) {
      throw new Error("connectors not captured");
    }

    return captured;
  }

  it("throws without apiRef or hyperformula", async () => {
    function ProbeMissingApiRef(): null {
      useFormulaBuilder({
        apiRef: undefined as unknown as MuiApiRef,
        columns,
        hyperformula: makeHyperformulaMock(),
      });

      return null;
    }

    function ProbeMissingHyperformula(): null {
      const { apiRef } = createFakeApiRef();

      useFormulaBuilder({
        apiRef,
        columns,
        hyperformula: undefined as unknown as HyperFormulaForMui,
      });

      return null;
    }

    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(
      act(async () => {
        root.render(createElement(ProbeMissingApiRef));
      }),
    ).rejects.toThrow(/apiRef/);

    await expect(
      act(async () => {
        root.render(createElement(ProbeMissingHyperformula));
      }),
    ).rejects.toThrow(/HyperFormula/);

    consoleError.mockRestore();
  });

  it("returns injected columns with renderEditCell", async () => {
    const { apiRef } = createFakeApiRef();
    const connectors = await mountProbe({ apiRef, columns, hyperformula: makeHyperformulaMock() });

    expect(connectors.columns).toHaveLength(2);
    expect(typeof connectors.columns[0]?.renderEditCell).toBe("function");
  });

  it("creates adapter+builder once the container mounts and the grid api is present", async () => {
    const { apiRef } = createFakeApiRef();
    const hyperformula = makeHyperformulaMock();

    function Probe(): ReturnType<typeof createElement> {
      const instance = useFormulaBuilder({ apiRef, columns, hyperformula });

      return createElement("div", { ref: instance.containerRef });
    }

    await act(async () => {
      root.render(createElement(Probe));
    });

    expect(vi.mocked(MuiDataGridAdapter)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(FormulaBuilder)).toHaveBeenCalledTimes(1);

    const adapterInstance = vi.mocked(MuiDataGridAdapter).mock.results[0]?.value as {
      connectGridEvents: ReturnType<typeof vi.fn>;
    };

    expect(adapterInstance.connectGridEvents).toHaveBeenCalledTimes(1);
  });

  it("passes the selection controller through to the adapter constructor", async () => {
    const { apiRef } = createFakeApiRef();
    const hyperformula = makeHyperformulaMock();
    const selection = {
      getSelection: vi.fn(() => null),
      setSelection: vi.fn(),
      onSelectionChange: vi.fn(() => () => {}),
    };

    await mountProbe({ apiRef, columns, hyperformula, selection });

    expect(vi.mocked(MuiDataGridAdapter).mock.calls[0]?.[0]).toMatchObject({ selection });
  });

  it("re-renders the host so rendered output reflects the adapter once the effect creates it", async () => {
    const { apiRef } = createFakeApiRef();
    const hyperformula = makeHyperformulaMock();
    const renderedAdapterFlags: boolean[] = [];

    function Probe(): ReturnType<typeof createElement> {
      const instance = useFormulaBuilder({ apiRef, columns, hyperformula });

      renderedAdapterFlags.push(instance.adapter !== null);

      return createElement("div", { ref: instance.containerRef });
    }

    await act(async () => {
      root.render(createElement(Probe));
    });

    expect(renderedAdapterFlags.at(-1)).toBe(true);
  });

  it("retries via microtask when apiRef.current is null on the first effect run", async () => {
    const { apiRef: readyApiRef } = createFakeApiRef();
    const apiRef: MuiApiRef = { current: null };
    const hyperformula = makeHyperformulaMock();

    function Probe(): ReturnType<typeof createElement> {
      const instance = useFormulaBuilder({ apiRef, columns, hyperformula });

      return createElement("div", { ref: instance.containerRef });
    }

    await act(async () => {
      root.render(createElement(Probe));
      apiRef.current = readyApiRef.current;
    });

    expect(vi.mocked(MuiDataGridAdapter)).toHaveBeenCalledTimes(1);
  });

  it("recovers on a later dep-triggered run after the retry also finds apiRef.current null", async () => {
    const microtasks: Array<() => void> = [];

    vi.mocked(scheduleApiRetry).mockImplementation((callback: () => void) => {
      microtasks.push(callback);
    });

    const { apiRef: readyApiRef } = createFakeApiRef();
    const apiRef: MuiApiRef = { current: null };
    let hyperformula = makeHyperformulaMock();

    function Probe(): ReturnType<typeof createElement> {
      const instance = useFormulaBuilder({ apiRef, columns, hyperformula });

      return createElement("div", { ref: instance.containerRef });
    }

    act(() => {
      root.render(createElement(Probe));
    });

    expect(microtasks).toHaveLength(1);

    act(() => {
      microtasks.shift()?.();
    });

    expect(vi.mocked(MuiDataGridAdapter)).not.toHaveBeenCalled();
    expect(microtasks).toHaveLength(0);

    hyperformula = makeHyperformulaMock();

    act(() => {
      root.render(createElement(Probe));
    });

    expect(microtasks).toHaveLength(1);
    expect(vi.mocked(MuiDataGridAdapter)).not.toHaveBeenCalled();

    apiRef.current = readyApiRef.current;

    act(() => {
      microtasks.shift()?.();
    });

    expect(vi.mocked(MuiDataGridAdapter)).toHaveBeenCalledTimes(1);
  });

  it("passes the theme class to FormulaBuilder and injects/removes the theme rule", async () => {
    const { apiRef } = createFakeApiRef();
    const hyperformula = makeHyperformulaMock();
    const theme = createTheme();
    let setShow: (show: boolean) => void = () => {};

    function Probe(): ReturnType<typeof createElement> {
      const instance = useFormulaBuilder({ apiRef, columns, hyperformula, theme });

      return createElement("div", { ref: instance.containerRef });
    }

    function Host(): ReturnType<typeof createElement> | null {
      const [show, updateShow] = useState(true);

      setShow = updateShow;

      return show ? createElement(Probe) : null;
    }

    await act(async () => {
      root.render(createElement(Host));
    });

    const builderOptions = vi.mocked(FormulaBuilder).mock.calls[0]?.[0] as { className?: string };

    expect(builderOptions.className).toBe(MUI_THEME_CLASS);

    const styleEl = document.head.querySelector("style[data-hfe-mui-theme]");

    expect(styleEl?.textContent).toContain(
      `.${MUI_THEME_CLASS}{--hfe-color-focus-ring:${theme.palette.primary.main};`,
    );
    expect(styleEl?.textContent).toContain(
      `--hfe-menu-background:${theme.palette.background.paper};`,
    );

    await act(async () => {
      setShow(false);
    });

    expect(document.head.querySelector("style[data-hfe-mui-theme]")).toBeNull();
  });

  it("does not recreate instances when a new columns array has the same fields", async () => {
    const { apiRef } = createFakeApiRef();
    const hyperformula = makeHyperformulaMock();

    function Probe({ cols }: { cols: GridColDef[] }): ReturnType<typeof createElement> {
      const instance = useFormulaBuilder({ apiRef, columns: cols, hyperformula });

      return createElement("div", { ref: instance.containerRef });
    }

    await act(async () => {
      root.render(createElement(Probe, { cols: [{ field: "a" }, { field: "b" }] }));
    });

    await act(async () => {
      root.render(createElement(Probe, { cols: [{ field: "a" }, { field: "b" }] }));
    });

    expect(vi.mocked(FormulaBuilder)).toHaveBeenCalledTimes(1);
  });

  it("keeps the injected columns identity for shallow-equal column defs and re-injects on a def change without rebuilding", async () => {
    const { apiRef } = createFakeApiRef();
    const hyperformula = makeHyperformulaMock();
    let connectors: MuiFormulaBuilderConnectors | null = null;

    function Probe({ cols }: { cols: GridColDef[] }): ReturnType<typeof createElement> {
      connectors = useFormulaBuilder({ apiRef, columns: cols, hyperformula });

      return createElement("div", { ref: connectors.containerRef });
    }

    await act(async () => {
      root.render(createElement(Probe, { cols: [{ field: "a", width: 100 }] }));
    });

    const firstInjected = (connectors as MuiFormulaBuilderConnectors | null)?.columns;

    await act(async () => {
      root.render(createElement(Probe, { cols: [{ field: "a", width: 100 }] }));
    });

    expect((connectors as MuiFormulaBuilderConnectors | null)?.columns).toBe(firstInjected);

    await act(async () => {
      root.render(createElement(Probe, { cols: [{ field: "a", width: 250 }] }));
    });

    const resized = (connectors as MuiFormulaBuilderConnectors | null)?.columns;

    expect(resized).not.toBe(firstInjected);
    expect(resized?.[0]).toMatchObject({ field: "a", width: 250 });
    expect(vi.mocked(FormulaBuilder)).toHaveBeenCalledTimes(1);
  });

  it("swaps the selection controller without recreating instances", async () => {
    const { apiRef } = createFakeApiRef();
    const hyperformula = makeHyperformulaMock();
    const makeController = () => ({
      getSelection: () => null,
      setSelection: vi.fn(),
      onSelectionChange: vi.fn(() => () => {}),
    });
    const first = makeController();
    const second = makeController();

    function Probe({
      selection,
    }: {
      selection: ReturnType<typeof makeController>;
    }): ReturnType<typeof createElement> {
      const instance = useFormulaBuilder({ apiRef, columns, hyperformula, selection });

      return createElement("div", { ref: instance.containerRef });
    }

    await act(async () => {
      root.render(createElement(Probe, { selection: first }));
    });

    await act(async () => {
      root.render(createElement(Probe, { selection: second }));
    });

    expect(vi.mocked(FormulaBuilder)).toHaveBeenCalledTimes(1);

    const adapter = vi.mocked(MuiDataGridAdapter).mock.results[0]?.value as {
      setSelectionController: ReturnType<typeof vi.fn>;
    };

    expect(adapter.setSelectionController).toHaveBeenLastCalledWith(second);
  });

  it("keeps the theme rule when a new theme object maps to equal tokens", async () => {
    const { apiRef } = createFakeApiRef();
    const hyperformula = makeHyperformulaMock();

    function Probe({ theme }: { theme: MuiThemeLike }): ReturnType<typeof createElement> {
      const instance = useFormulaBuilder({ apiRef, columns, hyperformula, theme });

      return createElement("div", { ref: instance.containerRef });
    }

    await act(async () => {
      root.render(createElement(Probe, { theme: createTheme() }));
    });

    const styleEl = document.head.querySelector("style[data-hfe-mui-theme]");

    expect(styleEl).not.toBeNull();

    await act(async () => {
      root.render(createElement(Probe, { theme: createTheme() }));
    });

    expect(document.head.querySelector("style[data-hfe-mui-theme]")).toBe(styleEl);
  });

  it("warns when giving up because apiRef stayed null after the retry", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const microtasks: Array<() => void> = [];

    vi.mocked(scheduleApiRetry).mockImplementation((callback: () => void) => {
      microtasks.push(callback);
    });
    const apiRef: MuiApiRef = { current: null };
    const hyperformula = makeHyperformulaMock();

    function Probe(): ReturnType<typeof createElement> {
      const instance = useFormulaBuilder({ apiRef, columns, hyperformula });

      return createElement("div", { ref: instance.containerRef });
    }

    act(() => {
      root.render(createElement(Probe));
    });

    act(() => {
      microtasks.shift()?.();
    });

    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining("apiRef.current is still null"));
    warnSpy.mockRestore();
  });

  it("gridProps.onCellEditStart seeds type-to-edit from printableKeyDown reason and registers the edit start", async () => {
    const { apiRef } = createFakeApiRef();
    const connectors = await mountProbe({ apiRef, columns, hyperformula: makeHyperformulaMock() });

    const adapterInstance = vi.mocked(MuiDataGridAdapter).mock.results[0]?.value as {
      setPendingSeed: ReturnType<typeof vi.fn>;
      registerEditStart: ReturnType<typeof vi.fn>;
    };

    const printableEvent = { key: "5", preventDefault: vi.fn() };

    connectors.gridProps.onCellEditStart(
      { id: 1, field: "a", reason: "printableKeyDown" },
      printableEvent,
    );

    expect(adapterInstance.setPendingSeed).toHaveBeenCalledWith("5");
    expect(adapterInstance.registerEditStart).toHaveBeenCalledWith(1, "a");
    expect(printableEvent.preventDefault).toHaveBeenCalledTimes(1);
  });

  it("gridProps.onCellEditStart does not prevent default when the edit is not a printableKeyDown seed", async () => {
    const { apiRef } = createFakeApiRef();
    const connectors = await mountProbe({ apiRef, columns, hyperformula: makeHyperformulaMock() });

    const adapterInstance = vi.mocked(MuiDataGridAdapter).mock.results[0]?.value as {
      setPendingSeed: ReturnType<typeof vi.fn>;
    };

    const doubleClickEvent = { preventDefault: vi.fn() };

    connectors.gridProps.onCellEditStart(
      { id: 1, field: "a", reason: "cellDoubleClick" },
      doubleClickEvent,
    );

    expect(adapterInstance.setPendingSeed).toHaveBeenCalledWith(null);
    expect(doubleClickEvent.preventDefault).not.toHaveBeenCalled();
  });

  it("gridProps.onCellEditStop marks the MUI event default-prevented", async () => {
    const { apiRef } = createFakeApiRef();
    const connectors = await mountProbe({
      apiRef,
      columns,
      hyperformula: makeHyperformulaMock(),
    });
    const event = { defaultMuiPrevented: false };

    connectors.gridProps.onCellEditStop({ id: 1, field: "a" }, event);

    expect(event.defaultMuiPrevented).toBe(true);
  });

  it("gridProps.onCellDoubleClick forwards to the adapter", async () => {
    const { apiRef } = createFakeApiRef();
    const connectors = await mountProbe({ apiRef, columns, hyperformula: makeHyperformulaMock() });

    const adapterInstance = vi.mocked(MuiDataGridAdapter).mock.results[0]?.value as {
      handleCellDoubleClick: ReturnType<typeof vi.fn>;
    };

    connectors.gridProps.onCellDoubleClick({ id: 2, field: "b" });

    expect(adapterInstance.handleCellDoubleClick).toHaveBeenCalledWith(2, "b");
  });

  it("destroys adapter and builder when containerRef detaches", async () => {
    const { apiRef } = createFakeApiRef();
    const hyperformula = makeHyperformulaMock();
    let setShow: (show: boolean) => void = () => {};

    function Host(): ReturnType<typeof createElement> {
      const [show, updateShow] = useState(true);
      const instance = useFormulaBuilder({ apiRef, columns, hyperformula });

      setShow = updateShow;

      return createElement(
        "div",
        null,
        show ? createElement("div", { ref: instance.containerRef }) : null,
      );
    }

    await act(async () => {
      root.render(createElement(Host));
    });

    const adapterInstance = vi.mocked(MuiDataGridAdapter).mock.results[0]?.value as {
      destroy: ReturnType<typeof vi.fn>;
    };
    const builderInstance = vi.mocked(FormulaBuilder).mock.results[0]?.value as {
      destroy: ReturnType<typeof vi.fn>;
    };

    await act(async () => {
      setShow(false);
    });

    expect(adapterInstance.destroy).toHaveBeenCalledTimes(1);
    expect(builderInstance.destroy).toHaveBeenCalledTimes(1);
  });
});
