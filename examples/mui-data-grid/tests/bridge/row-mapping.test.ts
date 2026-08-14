import { describe, expect, it } from "vitest";
import { buildRowMaps } from "../../src/adapter/bridge/rowMapping";

const dataIds = ["r0", "r1", "r2", "r3", "r4"];

describe("buildRowMaps", () => {
  it("hf rows follow data order regardless of sort", () => {
    const maps = buildRowMaps(dataIds, ["r4", "r2", "r0"], null);

    expect(maps.hfRowById.get("r4")).toBe(4);
    expect(maps.idByHfRow[0]).toBe("r0");
  });

  it("visual index follows sorted+filtered order", () => {
    const maps = buildRowMaps(dataIds, ["r4", "r2", "r0"], null);

    expect(maps.idByVisualIndex).toEqual(["r4", "r2", "r0"]);
    expect(maps.visualIndexById.get("r2")).toBe(1);
    expect(maps.visualIndexById.get("r1")).toBeUndefined();
  });

  it("pagination slices the visual window inclusively", () => {
    const maps = buildRowMaps(dataIds, ["r4", "r2", "r0", "r1"], {
      firstRowIndex: 2,
      lastRowIndex: 3,
    });

    expect(maps.idByVisualIndex).toEqual(["r0", "r1"]);
    expect(maps.visualIndexById.get("r0")).toBe(0);
    expect(maps.hfRowById.get("r0")).toBe(0);
  });

  it("indexes every row by its position in the full (unsliced) sorted order", () => {
    const maps = buildRowMaps(dataIds, ["r4", "r2", "r0", "r1"], {
      firstRowIndex: 2,
      lastRowIndex: 3,
    });

    expect(maps.fullIndexById.get("r4")).toBe(0);
    expect(maps.fullIndexById.get("r2")).toBe(1);
    expect(maps.fullIndexById.get("r0")).toBe(2);
    expect(maps.fullIndexById.get("r1")).toBe(3);
  });

  it("carries the page range through unchanged for callers that need it", () => {
    const pageRange = { firstRowIndex: 2, lastRowIndex: 3 };
    const maps = buildRowMaps(dataIds, ["r4", "r2", "r0", "r1"], pageRange);

    expect(maps.pageRange).toEqual(pageRange);
    expect(buildRowMaps(dataIds, ["r4", "r2", "r0", "r1"], null).pageRange).toBeNull();
  });
});
