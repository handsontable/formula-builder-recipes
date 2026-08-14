import { describe, expect, it } from "vitest";
import { popupsOptionsEqual } from "../../src/hooks/useStablePopupsOptions";

describe("popupsOptionsEqual", () => {
  it("treats identical plain option bags as equal", () => {
    expect(
      popupsOptionsEqual(
        { showClose: true, suggestions: { showKeyboardHelp: false } },
        { showClose: true, suggestions: { showKeyboardHelp: false } },
      ),
    ).toBe(true);
  });

  it("detects a changed nested boolean", () => {
    expect(
      popupsOptionsEqual(
        { suggestions: { showKeyboardHelp: false } },
        { suggestions: { showKeyboardHelp: true } },
      ),
    ).toBe(false);
  });

  it("treats undefined and an empty bag as different", () => {
    expect(popupsOptionsEqual(undefined, {})).toBe(false);
  });

  it("compares function-valued options by reference", () => {
    const sharedHandler = (): void => {};
    const optionsWithHandler = { suggestions: { onPick: sharedHandler } };

    expect(popupsOptionsEqual(optionsWithHandler, { suggestions: { onPick: sharedHandler } })).toBe(
      true,
    );
    expect(
      popupsOptionsEqual(optionsWithHandler, { suggestions: { onPick: (): void => {} } }),
    ).toBe(false);
  });

  it("does not treat inherited prototype properties as own keys", () => {
    expect(
      popupsOptionsEqual(
        { toString: Object.prototype.toString },
        { constructor: Object.prototype.constructor },
      ),
    ).toBe(false);
  });

  it("detects a key present on one side only", () => {
    expect(popupsOptionsEqual({ showClose: true }, { showClose: true, fnHelp: {} })).toBe(false);
  });
});
