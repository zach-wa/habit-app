import { formatMonthYear } from "@/lib/render/day-columns";
import styles from "./app-header.module.css";

export function AppHeader({ weekStart, onPlusClick, onTitleLongPress }: { weekStart: string; onPlusClick?: () => void; onTitleLongPress?: () => void }) {
  const { month, year } = formatMonthYear(weekStart);
  return (
    <div className={styles.apphdr}>
      <div className={styles.month} onContextMenu={onTitleLongPress}>
        {month} <span>{year}</span>
      </div>
      <button className={styles.plus} onClick={onPlusClick} aria-label="Add habit">
        +
      </button>
    </div>
  );
}
