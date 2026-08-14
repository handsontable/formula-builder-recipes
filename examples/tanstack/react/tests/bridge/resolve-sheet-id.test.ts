import { describe, expect, it } from "vitest";
import type { HyperFormulaForTanStack } from "../../src/adapter/tanStackTableAdapter";
import { resolveSheetId } from "../../src/bridge/resolveSheetId";

function makeEngine(getSheetId?: (name: string) => number): HyperFormulaForTanStack {
  return {
    getSheetId,
  } as unknown as HyperFormulaForTanStack;
}

describe("resolveSheetId", () => {
  it("returns the sheet id from the engine when getSheetId resolves it", () => {
    const engine = makeEngine((name) => (name === "Sheet1" ? 3 : 0));

    expect(resolveSheetId(engine, "Sheet1")).toBe(3);
  });

  it("returns 0 when getSheetId is missing", () => {
    const engine = makeEngine(undefined);

    expect(resolveSheetId(engine, "Sheet1")).toBe(0);
  });

  it("returns 0 when getSheetId returns undefined for an unknown sheet", () => {
    const engine = makeEngine(() => undefined as unknown as number);

    expect(resolveSheetId(engine, "Unknown")).toBe(0);
  });

  it("passes an empty string when sheetName is undefined", () => {
    let receivedName: string | undefined;
    const engine = makeEngine((name) => {
      receivedName = name;

      return 0;
    });

    resolveSheetId(engine, undefined);

    expect(receivedName).toBe("");
  });
});
