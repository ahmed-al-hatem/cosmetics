/**
 * قص نص لـ `max` حرف (code points، فما بيقسم emoji أو حرف مركّب لنصّين) مع الـ suffix.
 * الطول النهائي ما بيتجاوز `max`.
 */
export function truncate(text: string, max: number, suffix = "…"): string {
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  const keep = Math.max(0, max - Array.from(suffix).length);
  return chars.slice(0, keep).join("").trimEnd() + suffix;
}
