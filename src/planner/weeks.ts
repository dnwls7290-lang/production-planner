/** 날짜가 속한 ISO 주차 문자열 (예: 2026-W51) */
export function isoWeek(date: Date): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const day = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7)
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`
}

/** 오늘부터 count주 */
export function upcomingWeeks(count: number, from = new Date()): string[] {
  const out: string[] = []
  for (let i = 0; i < count; i++) {
    const d = new Date(from)
    d.setDate(d.getDate() + i * 7)
    out.push(isoWeek(d))
  }
  return out
}

/** "2026-W51" → "51주" */
export function weekLabel(week: string): string {
  const m = /W(\d+)/.exec(week)
  return m ? `${Number(m[1])}주` : week
}

/** 엑셀 등에서 입력된 주차 표기를 ISO 주차로 정규화: "51", "W51", "51주", "2026-W51" */
export function normalizeWeek(input: string, refYear = new Date().getFullYear()): string | null {
  const s = input.trim()
  const full = /^(\d{4})\s*-?\s*W?(\d{1,2})$/i.exec(s)
  if (full) return `${full[1]}-W${full[2].padStart(2, "0")}`
  const short = /^W?(\d{1,2})\s*주?$/i.exec(s)
  if (short) return `${refYear}-W${short[1].padStart(2, "0")}`
  return null
}

/** 다음 ISO 주차 (2026-W53 → 2027-W01) */
export function nextWeek(week: string, n = 1): string {
  const m = /^(\d{4})-W(\d{2})$/.exec(week)
  if (!m) return week
  const jan4 = new Date(Number(m[1]), 0, 4)
  const thursday = new Date(jan4)
  thursday.setDate(jan4.getDate() - ((jan4.getDay() || 7) - 1) + (Number(m[2]) - 1) * 7 + 3 + n * 7)
  return isoWeek(thursday)
}
