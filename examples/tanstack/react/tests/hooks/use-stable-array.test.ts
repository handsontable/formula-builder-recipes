import type { ReactNode } from "react";
import { act, createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { arraysEqual, useStableArray } from "../../src/hooks/useStableArray";

describe("arraysEqual", () => {
  it("returns true for identical contents regardless of order-building cost", () => {
    expect(arraysEqual(["a", "b", "c"], ["a", "b", "c"])).toBe(true);
  });

  it("returns false when lengths differ", () => {
    expect(arraysEqual(["a", "b"], ["a", "b", "c"])).toBe(false);
  });

  it("returns false when an element differs", () => {
    expect(arraysEqual(["a", "b", "c"], ["a", "x", "c"])).toBe(false);
  });
});

describe("useStableArray", () => {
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

  it("keeps the same reference across renders that pass equal-content arrays", async () => {
    const seen: string[][] = [];
    let forceRerender: () => void = () => {};

    function Host(): ReactNode {
      const [, setTick] = useState(0);
      const stable = useStableArray(["a", "b", "c"]);

      seen.push(stable);
      forceRerender = () => setTick((count) => count + 1);

      return null;
    }

    await act(async () => {
      root.render(createElement(Host));
    });

    await act(async () => {
      forceRerender();
    });

    expect(seen).toHaveLength(2);
    expect(seen[0]).toBe(seen[1]);
  });

  it("returns a new reference once the array's contents change", async () => {
    const seen: string[][] = [];
    let setIds: (ids: string[]) => void = () => {};

    function Host(): ReactNode {
      const [ids, setter] = useState<string[]>(["a", "b", "c"]);
      const stable = useStableArray(ids);

      seen.push(stable);
      setIds = setter;

      return null;
    }

    await act(async () => {
      root.render(createElement(Host));
    });

    await act(async () => {
      setIds(["b", "c", "a"]);
    });

    expect(seen).toHaveLength(2);
    expect(seen[0]).not.toBe(seen[1]);
    expect(seen[1]).toEqual(["b", "c", "a"]);
  });
});
