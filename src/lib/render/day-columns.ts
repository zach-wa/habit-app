import { weekDates, weekdayLabel } from "@/lib/date";

export interface DayColumn {
  date: string;
  weekdayLabel: string; // "Mo".."Su"
  dateLabel: string; // zero-padded day-of-month, e.g. "06"
  isToday: boolean;
}

export function buildDayColumns(weekStart: string, today: string): DayColumn[] {
  return weekDates(weekStart).map((date) => ({
    date,
    weekdayLabel: weekdayLabel(date),
    dateLabel: date.slice(-2),
    isToday: date === today,
  }));
}

export function todayColumnIndex(weekStart: string, today: string): number | null {
  const dates = weekDates(weekStart);
  const idx = dates.indexOf(today);
  return idx === -1 ? null : idx;
}

export function formatMonthYear(weekStart: string): { month: string; year: string } {
  const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const [y, m] = weekStart.split("-");
  return { month: monthNames[Number(m) - 1], year: y };
}
