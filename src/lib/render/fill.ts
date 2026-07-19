// Fill = completion (spec/habit-tracker-dev-brief.md §6). Partial fractions
// use color-mix shade steps; the three documented anchors (1/3, 1/2, 2/3)
// get their exact prescribed percentages, other fractions interpolate in
// the same spirit (P = 25 + 45*fraction) and are tuned by eye from there.

const EPSILON = 1e-9;

export function partialFillPercent(fraction: number): number {
  if (Math.abs(fraction - 1 / 3) < EPSILON) return 33;
  if (Math.abs(fraction - 1 / 2) < EPSILON) return 48;
  if (Math.abs(fraction - 2 / 3) < EPSILON) return 60;
  return Math.round(25 + 45 * fraction);
}

// CSS background value for a slot given its capped completion — the pure
// habit color at 100%, an empty socket at 0%, a color-mix shade between.
export function fillBackground(cappedSum: number, requiredCount: number): string {
  if (requiredCount <= 0 || cappedSum <= 0) return "var(--socket)";
  const fraction = cappedSum / requiredCount;
  if (fraction >= 1) return "var(--c)";
  const p = partialFillPercent(fraction);
  return `color-mix(in srgb, var(--c) ${p}%, var(--socket))`;
}
