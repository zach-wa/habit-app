// The spoken confirmation's period phrase (brief §2's example: "Gym
// logged, 2 of 3 this week").
import type { ScheduleType } from "@/lib/types";

export function periodPhrase(type: ScheduleType): string {
  switch (type) {
    case "daily":
      return "today";
    case "weekly_any":
    case "weekly_days":
      return "this week";
    case "every_n":
      return "this period";
  }
}
