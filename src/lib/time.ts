const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * The relative time label shown on each inbox row:
 * 刚刚 · N 分钟前 · 半小时前 · N 小时前 · 很久
 */
export function relativeTime(timestamp: number, now: number): string {
  const diff = Math.max(0, now - timestamp);
  if (diff < MINUTE) return "刚刚";
  if (diff < 30 * MINUTE) return `${Math.max(1, Math.floor(diff / MINUTE))} 分钟前`;
  if (diff < HOUR) return "半小时前";
  if (diff < DAY) return `${Math.floor(diff / HOUR)} 小时前`;
  return "很久";
}

/** "刚刚" and "5 分钟前" style labels, also used for "last synced" lines. */
export function shortRelativeTime(timestamp: number | null, now: number): string {
  if (timestamp === null) return "尚未同步";
  return relativeTime(timestamp, now);
}
