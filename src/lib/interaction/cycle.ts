// Tap-to-cycle (spec/habit-tracker-dev-brief.md §5): 0 -> 1 -> ... ->
// required -> 0. There is no way to log more than the requirement.
export function nextCount(current: number, required: number): number {
  if (required <= 0) return 0;
  return current >= required ? 0 : current + 1;
}
