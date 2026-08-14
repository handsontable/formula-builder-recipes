import { act, createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useMergedRef } from "../../src/hooks/useMergedRef";

describe("useMergedRef", () => {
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

  it("feeds the element to every ref, and null on unmount", async () => {
    const objectRef: { current: HTMLDivElement | null } = { current: null };
    const callbackRef = vi.fn();

    function Probe(): ReturnType<typeof createElement> {
      const merged = useMergedRef(objectRef, callbackRef);

      return createElement("div", { ref: merged, "data-probe": true });
    }

    await act(async () => {
      root.render(createElement(Probe));
    });

    expect(objectRef.current?.dataset.probe).toBe("true");
    expect(callbackRef).toHaveBeenLastCalledWith(objectRef.current);

    await act(async () => {
      root.unmount();
    });

    expect(objectRef.current).toBeNull();
    expect(callbackRef).toHaveBeenLastCalledWith(null);
  });

  it("keeps identity across rerenders while inputs hold (no detach churn)", async () => {
    const objectRef: { current: HTMLDivElement | null } = { current: null };
    const callbackRef = vi.fn();
    let forceRender: () => void = () => {};

    function Probe(): ReturnType<typeof createElement> {
      const [, setTick] = useState(0);

      forceRender = () => setTick((tick) => tick + 1);

      const merged = useMergedRef(objectRef, callbackRef);

      return createElement("div", { ref: merged });
    }

    await act(async () => {
      root.render(createElement(Probe));
    });

    const callsAfterMount = callbackRef.mock.calls.length;

    await act(async () => {
      forceRender();
    });

    expect(callbackRef.mock.calls.length).toBe(callsAfterMount);
  });

  it("skips null and undefined refs", async () => {
    const callbackRef = vi.fn();

    function Probe(): ReturnType<typeof createElement> {
      const merged = useMergedRef(null, undefined, callbackRef);

      return createElement("div", { ref: merged });
    }

    await act(async () => {
      root.render(createElement(Probe));
    });

    expect(callbackRef).toHaveBeenCalledTimes(1);
  });
});
