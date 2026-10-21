import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("hyperformula-ui", async (importOriginal) => {
  const mod = await importOriginal<typeof import("hyperformula-ui")>();

  return {
    ...mod,
    FormulaBuilder: vi.fn().mockImplementation(() => ({
      attachSuggestionsHost: vi.fn(),
      detachSuggestionsHost: vi.fn(),
      attachFnHelpHost: vi.fn(),
      detachFnHelpHost: vi.fn(),
      destroy: vi.fn(),
    })),
  };
});

import type { FormulaBuilder } from "hyperformula-ui";
import { FormulaBuilder as MockedFormulaBuilder } from "hyperformula-ui";
import { FunctionHelpPopupHost, SuggestionsPopupHost } from "../../src/components/popupHosts";
import type { BuilderSource } from "../../src/components/types";

function makeBuilder(): FormulaBuilder {
  return new MockedFormulaBuilder({} as never);
}

describe("popup host components", () => {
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

  it("SuggestionsPopupHost attaches on mount and detaches on unmount", async () => {
    const builder = makeBuilder();
    const source: BuilderSource = { builder };

    await act(async () => {
      root.render(createElement(SuggestionsPopupHost, { formulaBuilder: source }));
    });

    expect(builder.attachSuggestionsHost).toHaveBeenCalledTimes(1);
    expect(vi.mocked(builder.attachSuggestionsHost).mock.calls[0]?.[0]).toBeInstanceOf(
      HTMLDivElement,
    );

    await act(async () => {
      root.unmount();
    });

    expect(builder.detachSuggestionsHost).toHaveBeenCalledTimes(1);
  });

  it("FunctionHelpPopupHost attaches on mount and detaches on unmount", async () => {
    const builder = makeBuilder();
    const source: BuilderSource = { builder };

    await act(async () => {
      root.render(createElement(FunctionHelpPopupHost, { formulaBuilder: source }));
    });

    expect(builder.attachFnHelpHost).toHaveBeenCalledTimes(1);
    expect(vi.mocked(builder.attachFnHelpHost).mock.calls[0]?.[0]).toBeInstanceOf(HTMLDivElement);

    await act(async () => {
      root.unmount();
    });

    expect(builder.detachFnHelpHost).toHaveBeenCalledTimes(1);
  });

  it("renders without throwing when builder is null", async () => {
    const source: BuilderSource = { builder: null };

    await act(async () => {
      root.render(createElement(SuggestionsPopupHost, { formulaBuilder: source }));
    });

    await act(async () => {
      root.render(createElement(FunctionHelpPopupHost, { formulaBuilder: source }));
    });

    expect(vi.mocked(MockedFormulaBuilder).mock.instances.length).toBe(0);
    expect(mountPoint.querySelector("div")).not.toBeNull();
  });

  it("passes className through to the rendered div", async () => {
    const builder = makeBuilder();
    const source: BuilderSource = { builder };

    await act(async () => {
      root.render(
        createElement(SuggestionsPopupHost, { formulaBuilder: source, className: "my-dock" }),
      );
    });

    expect(mountPoint.querySelector(".my-dock")).not.toBeNull();
  });
});
