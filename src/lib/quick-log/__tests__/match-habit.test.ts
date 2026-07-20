import { describe, expect, it } from "vitest";
import { matchHabitName } from "@/lib/quick-log/match-habit";

const HABITS = [
  { id: "1", name: "Brush teeth" },
  { id: "2", name: "Gym" },
  { id: "3", name: "Call parents" },
  { id: "4", name: "Shave" },
];

describe("matchHabitName", () => {
  it("matches exactly, case-insensitively", () => {
    expect(matchHabitName("gym", HABITS)?.id).toBe("2");
    expect(matchHabitName("GYM", HABITS)?.id).toBe("2");
  });

  it("matches a unique substring either direction", () => {
    expect(matchHabitName("brush", HABITS)?.id).toBe("1");
    expect(matchHabitName("call parents extra words", HABITS)?.id).toBe("3");
  });

  it("forgives a small dictation slip via edit distance", () => {
    expect(matchHabitName("brush teath", HABITS)?.id).toBe("1");
    expect(matchHabitName("shav", HABITS)?.id).toBe("4");
  });

  it("returns null rather than guessing when nothing is close enough", () => {
    expect(matchHabitName("quantum physics", HABITS)).toBeNull();
  });

  it("returns null for an ambiguous substring match against multiple habits", () => {
    const habits = [
      { id: "1", name: "Morning run" },
      { id: "2", name: "Morning stretch" },
    ];
    expect(matchHabitName("morning", habits)).toBeNull();
  });

  it("returns null for an empty query or empty habit list", () => {
    expect(matchHabitName("", HABITS)).toBeNull();
    expect(matchHabitName("gym", [])).toBeNull();
  });
});
