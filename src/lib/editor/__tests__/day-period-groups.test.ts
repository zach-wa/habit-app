import { describe, expect, it } from "vitest";
import { deriveGroups, editorStateFromGroups, initialEditorState, isGapActive, layoutEditorSegments } from "@/lib/editor/day-period-groups";
import type { DayIndex } from "@/lib/types";

describe("initialEditorState", () => {
  it("all seven days on, nothing merged -> seven separate one-day periods", () => {
    const { dayOn, merged } = initialEditorState();
    expect(deriveGroups(dayOn, merged)).toEqual([[1], [2], [3], [4], [5], [6], [7]]);
  });
});

describe("deriveGroups / editorStateFromGroups round-trip", () => {
  it("Call parents (Mon & Wed, non-wrapping singletons)", () => {
    const groups: DayIndex[][] = [[1], [3]];
    const state = editorStateFromGroups(groups);
    expect(deriveGroups(state.dayOn, state.merged)).toEqual(groups);
  });

  it("Shave (Tue-We / Th-Fr / Sa-Mo wrap) — the reference example, by hand-trace", () => {
    const groups: DayIndex[][] = [
      [2, 3],
      [4, 5],
      [6, 7, 1],
    ];
    const state = editorStateFromGroups(groups);
    expect(state.dayOn).toEqual([true, true, true, true, true, true, true]);
    expect(state.merged).toEqual([false, true, false, true, false, true, true]);
    expect(deriveGroups(state.dayOn, state.merged)).toEqual(groups);
  });

  it("a single group spanning the entire week (every gap merged)", () => {
    const groups: DayIndex[][] = [[1, 2, 3, 4, 5, 6, 7]];
    const state = editorStateFromGroups(groups);
    expect(deriveGroups(state.dayOn, state.merged)).toEqual(groups);
  });

  it("no days on at all", () => {
    expect(deriveGroups(Array(7).fill(false), Array(7).fill(false))).toEqual([]);
  });
});

describe("deriveGroups — direct interaction scenarios", () => {
  it("toggling a day off breaks a pill naturally, even if the gap is still 'merged'", () => {
    // Mo-Tu-We merged as one pill, then Tuesday gets toggled off.
    const dayOn = [true, false, true, false, false, false, false];
    const merged = [true, true, false, false, false, false, false]; // Mo-Tu and Tu-We both "merged" but Tu is off
    expect(deriveGroups(dayOn, merged)).toEqual([[1], [3]]);
  });

  it("tapping a gap merges two adjacent single-day periods into one", () => {
    const dayOn = Array(7).fill(true);
    const merged = Array(7).fill(false);
    merged[0] = true; // merge the Mo-Tu gap
    expect(deriveGroups(dayOn, merged)).toEqual([[1, 2], [3], [4], [5], [6], [7]]);
  });

  it("tapping inside a pill at a boundary splits it (un-merging that one gap only)", () => {
    // Mo-Tu-We merged as one pill; splitting the Tu-We boundary yields
    // [Mo-Tu] and [We] as two separate groups.
    const dayOn = [true, true, true, false, false, false, false];
    const merged = [true, false, false, false, false, false, false]; // Mo-Tu merged, Tu-We split
    expect(deriveGroups(dayOn, merged)).toEqual([[1, 2], [3]]);
  });

  it("a single cut in an otherwise fully-merged loop re-anchors it to one group, not two", () => {
    // Cutting one link in a closed loop produces one open chain, not two —
    // this is the correct topological behavior, not a bug: two separate
    // groups requires two cuts (two non-merged gaps), not one.
    const dayOn = Array(7).fill(true);
    const merged = Array(7).fill(true);
    merged[3] = false; // the only cut: right after Thursday
    expect(deriveGroups(dayOn, merged)).toEqual([[5, 6, 7, 1, 2, 3, 4]]);
  });
});

describe("isGapActive", () => {
  it("is active only when both neighboring days are on", () => {
    const dayOn = [true, true, false, true, true, true, true];
    expect(isGapActive(dayOn, 0)).toBe(true); // Mo-Tu, both on
    expect(isGapActive(dayOn, 1)).toBe(false); // Tu-We, We is off
    expect(isGapActive(dayOn, 2)).toBe(false); // We-Th, We is off
    expect(isGapActive(dayOn, 6)).toBe(true); // Su-Mo wrap, both on
  });
});

describe("layoutEditorSegments", () => {
  it("initial state renders as seven separate cells", () => {
    const { dayOn, merged } = initialEditorState();
    const segments = layoutEditorSegments(dayOn, merged);
    expect(segments).toHaveLength(7);
    expect(segments.every((s) => s.kind === "cell")).toBe(true);
  });

  it("Shave's configuration matches the design reference's exact segment shape", () => {
    const groups: DayIndex[][] = [
      [2, 3],
      [4, 5],
      [6, 7, 1],
    ];
    const { dayOn, merged } = editorStateFromGroups(groups);
    const segments = layoutEditorSegments(dayOn, merged);

    expect(segments).toHaveLength(4);
    expect(segments[0]).toMatchObject({ kind: "pill", startCol: 0, span: 1, fadeL: true, fadeR: false }); // Mo tail fragment
    expect(segments[1]).toMatchObject({ kind: "pill", startCol: 1, span: 2, fadeL: false, fadeR: false }); // Tu-We
    expect(segments[2]).toMatchObject({ kind: "pill", startCol: 3, span: 2, fadeL: false, fadeR: false }); // Th-Fr
    expect(segments[3]).toMatchObject({ kind: "pill", startCol: 5, span: 2, fadeL: false, fadeR: true }); // Sa-Su head fragment
  });

  it("a rest day (toggled off) renders as its own rest segment", () => {
    const dayOn = [true, false, true, true, true, true, true];
    const merged = Array(7).fill(false);
    const segments = layoutEditorSegments(dayOn, merged);
    const restSeg = segments.find((s) => s.startCol === 1);
    expect(restSeg).toMatchObject({ kind: "rest", span: 1 });
  });

  it("single-day groups render as cells, not pills, even with fully-off neighbors", () => {
    const dayOn = [true, false, true, false, false, false, false];
    const merged = Array(7).fill(false);
    const segments = layoutEditorSegments(dayOn, merged);
    expect(segments.filter((s) => s.kind === "cell")).toHaveLength(2);
  });

  it("a whole-week single group (everything merged) has no fades — it's not a wrap, just one big pill", () => {
    const groups: DayIndex[][] = [[1, 2, 3, 4, 5, 6, 7]];
    const { dayOn, merged } = editorStateFromGroups(groups);
    const segments = layoutEditorSegments(dayOn, merged);
    expect(segments).toEqual([{ kind: "pill", startCol: 0, span: 7, fadeL: false, fadeR: false }]);
  });
});
