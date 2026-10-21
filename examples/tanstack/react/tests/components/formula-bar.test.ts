import { act, createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("hyperformula-ui", async (importOriginal) => {
  const mod = await importOriginal<typeof import("hyperformula-ui")>();

  return {
    ...mod,
    FormulaBuilder: vi.fn().mockImplementation(() => ({
      attachFormulaBar: vi.fn(),
      detachFormulaBar: vi.fn(),
      destroy: vi.fn(),
    })),
  };
});

import type { FormulaBuilder } from "hyperformula-ui";
import { FormulaBuilder as MockedFormulaBuilder } from "hyperformula-ui";
import { FormulaBar } from "../../src/components/formulaBar";
import type { BuilderSource } from "../../src/components/types";

function makeBuilder(): FormulaBuilder {
  return new MockedFormulaBuilder({} as never);
}

describe("FormulaBar", () => {
  let mountPoint: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    mountPoint = document.createElement("div");
    document.body.appendChild(mountPoint);
    root = createRoot(mountPoint);
    vi.mocked(MockedFormulaBuilder).mockClear();
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    mountPoint.remove();
  });

  it("attaches the bar on mount", async () => {
    const builder = makeBuilder();
    const source: BuilderSource = { builder };

    await act(async () => {
      root.render(createElement(FormulaBar, { formulaBuilder: source }));
    });

    expect(builder.attachFormulaBar).toHaveBeenCalledTimes(1);
    expect(vi.mocked(builder.attachFormulaBar).mock.calls[0]?.[0]).toBeInstanceOf(HTMLDivElement);
  });

  it("detaches the bar on unmount", async () => {
    const builder = makeBuilder();
    const source: BuilderSource = { builder };

    await act(async () => {
      root.render(createElement(FormulaBar, { formulaBuilder: source }));
    });

    await act(async () => {
      root.unmount();
    });

    expect(builder.detachFormulaBar).toHaveBeenCalledTimes(1);
  });

  it("re-attaches when formulaBuilder.builder changes identity", async () => {
    const firstBuilder = makeBuilder();
    const secondBuilder = makeBuilder();
    let setSource: (source: BuilderSource) => void = () => {};

    function Host(): ReturnType<typeof createElement> {
      const [source, updateSource] = useState<BuilderSource>({ builder: firstBuilder });

      setSource = updateSource;

      return createElement(FormulaBar, { formulaBuilder: source });
    }

    await act(async () => {
      root.render(createElement(Host));
    });

    expect(firstBuilder.attachFormulaBar).toHaveBeenCalledTimes(1);
    expect(firstBuilder.detachFormulaBar).not.toHaveBeenCalled();

    await act(async () => {
      setSource({ builder: secondBuilder });
    });

    expect(firstBuilder.detachFormulaBar).toHaveBeenCalledTimes(1);
    expect(secondBuilder.attachFormulaBar).toHaveBeenCalledTimes(1);
  });

  it("passes className through to the rendered div", async () => {
    const builder = makeBuilder();
    const source: BuilderSource = { builder };

    await act(async () => {
      root.render(createElement(FormulaBar, { formulaBuilder: source, className: "my-bar" }));
    });

    expect(mountPoint.querySelector(".my-bar")).not.toBeNull();
  });
});
