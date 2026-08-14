import { describe, expect, it } from "vitest";
import { buildColMaps } from "../../src/adapter/bridge/colMapping";

describe("buildColMaps", () => {
  it("maps visual index to field from visible order", () => {
    const maps = buildColMaps(["a", "b", "c"], ["c", "a"]);

    expect(maps.fieldByVisualIndex).toEqual(["c", "a"]);
    expect(maps.visualIndexByField.get("c")).toBe(0);
    expect(maps.visualIndexByField.get("b")).toBeUndefined();
  });

  it("maps field to HF col from the full column order", () => {
    const maps = buildColMaps(["a", "b", "c"], ["c", "a"]);

    expect(maps.hfColByField.get("c")).toBe(2);
    expect(maps.fieldByHfCol).toEqual(["a", "b", "c"]);
  });
});
