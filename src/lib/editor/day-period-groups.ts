// Pure logic behind the day/period editor (brief §9's "hardest component").
// Internal editor state is NOT the groups array directly — it's two flat
// arrays that map 1:1 onto the 7 cells and 7 gaps the UI actually renders:
//
//   dayOn[i]  (i=0..6, Mo..Su): is this day scheduled at all
//   merged[i] (i=0..6): is the gap AFTER day i joined (no dash) —
//              merged[6] is the wrap gap, Su joined to the following Mo
//
// `groups` (the schema's actual weekly_days representation) is derived
// from this state for saving/preview, and the reverse conversion seeds the
// editor when opening an existing habit. Round-tripping through both
// directions must be lossless for any state the UI can actually produce
// (verified in the test suite).

import type { DayIndex } from "@/lib/types";

export interface EditorDayState {
  dayOn: boolean[]; // length 7
  merged: boolean[]; // length 7
}

export function initialEditorState(): EditorDayState {
  // Brief §9: "Initial state: all seven on, a small vertical dash... in
  // all seven gaps" — every day on, nothing merged, i.e. seven separate
  // one-day periods.
  return { dayOn: Array(7).fill(true), merged: Array(7).fill(false) };
}

// groups -> editor state (populating the editor for an existing habit).
export function editorStateFromGroups(groups: DayIndex[][]): EditorDayState {
  const dayOn = Array(7).fill(false);
  const merged = Array(7).fill(false);
  for (const group of groups) {
    for (const d of group) dayOn[d - 1] = true;
    for (let i = 0; i < group.length - 1; i++) {
      const a = group[i];
      merged[a - 1] = true; // gap AFTER day `a` is merged, joining it to group[i+1]
    }
  }
  return { dayOn, merged };
}

// editor state -> groups (what actually gets saved). Walks the 7-day
// circle starting from a position that's guaranteed not to be mid-group,
// so the wrap never gets fence-posted.
export function deriveGroups(dayOn: boolean[], merged: boolean[]): DayIndex[][] {
  const n = 7;
  if (!dayOn.some(Boolean)) return [];

  let startPos = -1;
  for (let k = 0; k < n; k++) {
    if (!dayOn[k]) continue;
    const prevPos = (k + n - 1) % n;
    if (!dayOn[prevPos] || !merged[prevPos]) {
      startPos = k;
      break;
    }
  }
  // No break point found means every day is on and every gap is merged —
  // the whole week is one loop; break arbitrarily at Monday.
  if (startPos === -1) startPos = 0;

  const groups: DayIndex[][] = [];
  let pos = startPos;
  let visited = 0;
  while (visited < n) {
    if (!dayOn[pos]) {
      pos = (pos + 1) % n;
      visited++;
      continue;
    }
    const group: DayIndex[] = [];
    while (visited < n && dayOn[pos]) {
      group.push((pos + 1) as DayIndex);
      visited++;
      const gapAfterThisDay = merged[pos];
      const nextPos = (pos + 1) % n;
      pos = nextPos;
      if (!(gapAfterThisDay && dayOn[nextPos] && visited < n)) break;
    }
    groups.push(group);
  }
  return groups;
}

export interface EditorSegment {
  kind: "cell" | "pill" | "rest";
  startCol: number; // 0-6
  span: number;
  fadeL: boolean;
  fadeR: boolean;
}

// Lays out the abstract weekly pattern for rendering — the editor's own
// "preview idiom" (brief §9: "what it shows is what the week renders"). A
// group that wraps Su->Mo splits into two fade fragments at the row's
// edges, exactly like the main view's wrap rendering (week-segments.ts),
// just with no calendar dates or completion data involved.
export function layoutEditorSegments(dayOn: boolean[], merged: boolean[]): EditorSegment[] {
  const groups = deriveGroups(dayOn, merged);
  const segments: EditorSegment[] = [];

  for (const group of groups) {
    const isPill = group.length > 1;
    const wrapIdx = group.findIndex((d, i) => i > 0 && group[i - 1] === 7 && d === 1);
    if (wrapIdx === -1) {
      segments.push({ kind: isPill ? "pill" : "cell", startCol: group[0] - 1, span: group.length, fadeL: false, fadeR: false });
    } else {
      const head = group.slice(0, wrapIdx);
      const tail = group.slice(wrapIdx);
      segments.push({ kind: "pill", startCol: head[0] - 1, span: head.length, fadeL: false, fadeR: true });
      segments.push({ kind: "pill", startCol: tail[0] - 1, span: tail.length, fadeL: true, fadeR: false });
    }
  }

  const covered = new Set<number>();
  for (const seg of segments) {
    for (let c = seg.startCol; c < seg.startCol + seg.span; c++) covered.add(c);
  }
  for (let c = 0; c < 7; c++) {
    if (!covered.has(c)) segments.push({ kind: "rest", startCol: c, span: 1, fadeL: false, fadeR: false });
  }

  segments.sort((a, b) => a.startCol - b.startCol);
  return segments;
}

// A gap is only ever shown/tappable when both its neighboring days are
// scheduled — merging an on-day into an off-day isn't a meaningful action.
export function isGapActive(dayOn: boolean[], gapIndex: number): boolean {
  const next = (gapIndex + 1) % 7;
  return dayOn[gapIndex] && dayOn[next];
}
