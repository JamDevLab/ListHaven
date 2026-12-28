const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Local dates (YYYY-MM-DD) for the quick picks; "next week" is the next Monday, never today; "next weekend" the next Saturday after tomorrow. */
export function quickDates(today: Date): { today: string; tomorrow: string; nextWeekend: string; nextWeek: string } {
  const at = (days: number) => iso(new Date(today.getFullYear(), today.getMonth(), today.getDate() + days))
  return { today: at(0), tomorrow: at(1), nextWeekend: at(((11 - today.getDay()) % 7) + 2), nextWeek: at(((8 - today.getDay()) % 7) || 7) }
}
