import { describe, expect, it } from "vitest";
import {
  detectSingleMove,
  planOrderMoves,
  replayOrderMoves,
  toHfMoveTarget,
} from "../../src/hooks/useTableOrderSync";

describe("detectSingleMove", () => {
  it("detects a single forward relocation", () => {
    expect(detectSingleMove(["a", "b", "c", "d"], ["b", "c", "d", "a"])).toEqual({
      from: 0,
      to: 3,
    });
  });

  it("detects a single backward relocation", () => {
    expect(detectSingleMove(["a", "b", "c", "d"], ["d", "a", "b", "c"])).toEqual({
      from: 3,
      to: 0,
    });
  });

  it("returns null when nothing moved", () => {
    expect(detectSingleMove(["a", "b", "c"], ["a", "b", "c"])).toBeNull();
  });

  it("returns null for a non-single-item permutation", () => {
    expect(detectSingleMove(["a", "b", "c", "d"], ["d", "c", "b", "a"])).toBeNull();
  });
});

describe("planOrderMoves", () => {
  it("plans a single move as one step", () => {
    expect(planOrderMoves(["a", "b", "c", "d"], ["b", "c", "d", "a"])).toEqual([
      { from: 0, to: 3 },
    ]);
  });

  it("decomposes an arbitrary permutation into a sequence of moves", () => {
    const prev = ["a", "b", "c", "d"];
    const next = ["d", "c", "b", "a"];
    const moves = planOrderMoves(prev, next);
    const replayed = replayOrderMoves(prev, next, () => true);

    expect(moves.length).toBeGreaterThan(0);
    expect(replayed.ids).toEqual(next);
    expect(replayed.moved).toBe(true);
  });

  it("returns no moves for identical order", () => {
    expect(planOrderMoves(["a", "b"], ["a", "b"])).toEqual([]);
  });
});

describe("toHfMoveTarget", () => {
  it("uses the raw target when moving earlier", () => {
    expect(toHfMoveTarget(5, 2)).toBe(2);
  });

  it("adds one when moving later, to land after removal", () => {
    expect(toHfMoveTarget(2, 5)).toBe(6);
  });
});

describe("replayOrderMoves", () => {
  it("stops at the first rejected move and reports the actually-applied prefix", () => {
    const prev = ["a", "b", "c", "d"];
    const next = ["d", "c", "b", "a"];
    let callCount = 0;
    const result = replayOrderMoves(prev, next, () => {
      callCount += 1;

      return callCount === 1;
    });

    expect(result.moved).toBe(true);
    expect(result.ids).not.toEqual(prev);
    expect(result.ids).not.toEqual(next);
  });

  it("reports moved:false when the very first move is rejected", () => {
    const result = replayOrderMoves(["a", "b"], ["b", "a"], () => false);

    expect(result.moved).toBe(false);
    expect(result.ids).toEqual(["a", "b"]);
  });
});
