import { act, createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MuiDataGridAdapter } from "../../src/adapter/muiDataGridAdapter";
import { FormulaEditCell } from "../../src/components/formulaEditCell";

function makeAdapterStub(): MuiDataGridAdapter {
  return {
    notifyEditMount: vi.fn(),
    notifyEditUnmount: vi.fn(),
  } as unknown as MuiDataGridAdapter;
}

describe("FormulaEditCell", () => {
  let mountPoint: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    mountPoint = document.createElement("div");
    document.body.appendChild(mountPoint);
    root = createRoot(mountPoint);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    mountPoint.remove();
  });

  it("calls notifyEditMount with the mount div on mount", async () => {
    const adapter = makeAdapterStub();

    await act(async () => {
      root.render(createElement(FormulaEditCell, { adapter }));
    });

    expect(adapter.notifyEditMount).toHaveBeenCalledTimes(1);
    expect(adapter.notifyEditMount).toHaveBeenCalledWith(
      mountPoint.querySelector(".hfe-mui-edit-mount"),
    );
  });

  it("calls notifyEditUnmount on unmount", async () => {
    const adapter = makeAdapterStub();
    let setShow: (show: boolean) => void = () => {};

    function Host() {
      const [show, updateShow] = useState(true);

      setShow = updateShow;

      return show ? createElement(FormulaEditCell, { adapter }) : null;
    }

    await act(async () => {
      root.render(createElement(Host));
    });

    expect(adapter.notifyEditUnmount).not.toHaveBeenCalled();

    await act(async () => {
      setShow(false);
    });

    expect(adapter.notifyEditUnmount).toHaveBeenCalledTimes(1);
  });
});
