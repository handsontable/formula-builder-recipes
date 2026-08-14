import { createTheme } from "@mui/material/styles";
import { describe, expect, it } from "vitest";
import {
  arraysShallowEqual,
  columnDefsEqual,
  deepEqual,
  objectsShallowEqual,
  themeTokensEqual,
} from "../src/adapter/equality";

describe("arraysShallowEqual", () => {
  it("compares by length and item identity", () => {
    expect(arraysShallowEqual(["a", "b"], ["a", "b"])).toBe(true);
    expect(arraysShallowEqual(["a", "b"], ["a", "c"])).toBe(false);
    expect(arraysShallowEqual(["a"], ["a", "b"])).toBe(false);
    expect(arraysShallowEqual([], [])).toBe(true);
  });
});

describe("objectsShallowEqual", () => {
  it("compares own keys with Object.is values", () => {
    expect(objectsShallowEqual({ a: 1, b: "x" }, { a: 1, b: "x" })).toBe(true);
    expect(objectsShallowEqual({ a: 1 }, { a: 2 })).toBe(false);
    expect(objectsShallowEqual({ a: 1 }, { a: 1, b: 2 })).toBe(false);
  });
});

describe("columnDefsEqual", () => {
  it("treats per-def shallow-equal arrays as equal", () => {
    expect(
      columnDefsEqual([{ field: "a", editable: true }], [{ field: "a", editable: true }]),
    ).toBe(true);
    expect(columnDefsEqual([{ field: "a" }], [{ field: "b" }])).toBe(false);
    expect(columnDefsEqual([{ field: "a" }], [{ field: "a" }, { field: "b" }])).toBe(false);
  });
});

describe("themeTokensEqual", () => {
  it("treats distinct theme objects with equal tokens as equal", () => {
    expect(themeTokensEqual(createTheme(), createTheme())).toBe(true);
    expect(themeTokensEqual(createTheme(), createTheme({ palette: { mode: "dark" } }))).toBe(false);
    expect(themeTokensEqual(createTheme(), undefined)).toBe(false);
    expect(themeTokensEqual(undefined, undefined)).toBe(true);
  });
});

describe("deepEqual", () => {
  it("compares nested objects and arrays structurally", () => {
    expect(deepEqual({ a: { b: [1, 2] } }, { a: { b: [1, 2] } })).toBe(true);
    expect(deepEqual({ a: { b: [1, 2] } }, { a: { b: [1, 3] } })).toBe(false);
  });

  it("compares functions by identity", () => {
    const callback = () => {};

    expect(deepEqual({ onOpen: callback }, { onOpen: callback })).toBe(true);
    expect(deepEqual({ onOpen: () => {} }, { onOpen: () => {} })).toBe(false);
  });

  it("does not report equal when a shared left reference meets different right values", () => {
    const shared = { x: 1 };

    expect(deepEqual({ a: shared, b: shared }, { a: { x: 1 }, b: { x: 2 } })).toBe(false);
  });
});
