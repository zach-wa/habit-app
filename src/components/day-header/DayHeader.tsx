import { buildDayColumns } from "@/lib/render/day-columns";
import styles from "./day-header.module.css";

export function DayHeader({
  weekStart,
  today,
  showToday = true,
  offsetLabel = true,
}: {
  weekStart: string;
  today: string;
  showToday?: boolean;
  offsetLabel?: boolean; // false when rendered inside a labelless page beside a frozen HabitLabelColumn
}) {
  const columns = buildDayColumns(weekStart, today);
  return (
    <div className={styles.hdr} style={offsetLabel ? undefined : { marginLeft: 0 }}>
      {columns.map((col) => (
        <div key={col.date} className={`${styles.hd} ${showToday && col.isToday ? styles.today : ""}`}>
          <span className={styles.dl}>{col.weekdayLabel}</span>
          <span className={styles.dn}>{col.dateLabel}</span>
        </div>
      ))}
    </div>
  );
}

// Detail view: faint letter-only labels, no dates, no today chip. Offset by
// 70px (the week-label column's width there), not the main view's 60px.
export function FaintDayHeader() {
  const labels = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
  return (
    <div className={styles.hdr} style={{ marginLeft: 70 }}>
      {labels.map((label) => (
        <div key={label} className={`${styles.hd} ${styles.faint}`}>
          <span className={styles.dl}>{label}</span>
        </div>
      ))}
    </div>
  );
}
