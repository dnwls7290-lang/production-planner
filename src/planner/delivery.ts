import type { Worksheet, Cell } from "exceljs"
import type { PlannerData, PlanRow } from "./types"
import { isoWeek, nextWeek } from "./weeks"
import { DEFAULT_DELIVERY_ALIAS } from "./plant"
import { matchKey } from "./stockFile"

/** 납품계획(LỊCH GIAO HÀNG) 한 줄: 품번별 주차 납품수량 */
export interface DeliveryRow {
  row: number
  code: string
  name: string
  weeks: Map<string, number>
}

export interface DeliverySheet {
  sheet: string
  rows: DeliveryRow[]
  weeks: string[]
}

type Val = string | number | Date | null
function cellValue(cell: Cell): Val {
  let v: unknown = cell.value
  if (v && typeof v === "object" && !(v instanceof Date)) {
    const o = v as { result?: unknown; richText?: { text: string }[]; text?: string }
    if ("result" in o) v = o.result
    else if (o.richText) v = o.richText.map((t) => t.text).join("")
    else if (o.text) v = o.text
    else v = null
  }
  if (v instanceof Date || typeof v === "number") return v
  if (typeof v === "string") return v.trim() === "" ? null : v.trim()
  return null
}
const norm = (v: Val) => (v == null ? "" : String(v).replace(/\s+/g, " ").trim().toUpperCase())

/** 날짜 칸: 엑셀 날짜 또는 "20/1/2027" 같은 글자 */
function toDate(v: Val): Date | null {
  if (v instanceof Date) return new Date(v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate())
  if (typeof v === "string") {
    const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(v)
    if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]))
  }
  return null
}

/**
 * 납품계획 시트 읽기
 * - 'MÃ HÀNG'(품번) 열이 있는 행을 머리글로 보고, 머리글 행과 바로 아래 행에서 날짜 칸을 찾음
 * - 날짜 칸의 수량을 ISO 주차별로 합침
 */
export function readDeliverySheet(ws: Worksheet): DeliverySheet {
  const rowCount = Math.min(ws.rowCount, 3000)
  const colCount = Math.min(ws.columnCount, 300)
  let header = 0
  let codeCol = 0
  let nameCol = 0
  for (let r = 1; r <= Math.min(rowCount, 40) && !header; r++) {
    for (let c = 1; c <= colCount; c++) {
      const t = norm(cellValue(ws.getCell(r, c)))
      if (["MÃ HÀNG", "품번", "CODE", "CODE NO.", "MÃ SẢN PHẨM"].includes(t)) {
        header = r
        codeCol = c
      }
      if (["TÊN HÀNG", "품명", "DESCRIPTION"].includes(t)) nameCol = c
    }
  }
  if (!header) throw new Error("품번(MÃ HÀNG) 머리글을 찾지 못했어요")

  const dateCols: { c: number; week: string }[] = []
  for (let c = codeCol + 1; c <= colCount; c++) {
    const d = toDate(cellValue(ws.getCell(header + 1, c))) ?? toDate(cellValue(ws.getCell(header, c)))
    if (d) dateCols.push({ c, week: isoWeek(d) })
  }
  if (!dateCols.length) throw new Error("날짜별 납품수량 칸을 찾지 못했어요")

  const rows: DeliveryRow[] = []
  for (let r = header + 1; r <= rowCount; r++) {
    const code = cellValue(ws.getCell(r, codeCol))
    if (code == null || toDate(code)) continue
    const weeks = new Map<string, number>()
    for (const { c, week } of dateCols) {
      const v = cellValue(ws.getCell(r, c))
      const q = typeof v === "number" ? v : null
      if (q && q > 0) weeks.set(week, (weeks.get(week) ?? 0) + q)
    }
    rows.push({ row: r, code: String(code).replace(/\s+/g, " ").trim(), name: nameCol ? String(cellValue(ws.getCell(r, nameCol)) ?? "") : "", weeks })
  }
  // 중간에 빈 주차도 채움 (선행생산 계산에서 빈 주차에 미리 만들어야 하므로)
  const found = [...new Set(dateCols.map((d) => d.week))].sort()
  const weeks: string[] = []
  for (let w = found[0]; w <= found[found.length - 1] && weeks.length < 60; w = nextWeek(w)) weeks.push(w)
  return { sheet: ws.name, rows, weeks }
}

export interface DeliveryMatch {
  plan: PlanRow[]
  weeks: string[]
  /** 연결된 납품 품번 수 */
  matched: { code: string; products: string[]; by: "code" | "alias" | "fg" | "prefix" }[]
  /** 수량이 있는데 제품 목록에서 못 찾은 납품 품번 */
  unmatched: { code: string; name: string; qty: number }[]
  /** CAPA 계산에서 뺀 설비의 품번이라 건너뛴 것 */
  skipped: string[]
}

/**
 * 납품 품번 → 사출 품번 연결
 * 1) 사출 품번 또는 '납품 품번'(별칭)이 같음
 * 2) 완제품 코드가 같음 → 그 완제품에 들어가는 사출품 모두에 같은 수량 (예: Arm Rest L → PAD L, POST L)
 * 3) 한쪽이 다른 쪽의 앞부분과 같음 (예: OPPW006183-R000 ↔ OPPW006183-R000 WW), 후보가 하나일 때만
 */
export function matchDelivery(data: PlannerData, sheet: DeliverySheet): DeliveryMatch {
  const excluded = new Set(data.machines.filter((m) => m.excluded).map((m) => m.id))
  const products = data.products
  const qty = new Map<string, number>()
  const matched: DeliveryMatch["matched"] = []
  const unmatched: DeliveryMatch["unmatched"] = []
  const skipped: string[] = []

  for (const row of sheet.rows) {
    const total = [...row.weeks.values()].reduce((s, v) => s + v, 0)
    const k = matchKey(row.code)
    let by: DeliveryMatch["matched"][number]["by"] = "code"
    let hits = products.filter((p) => matchKey(p.code.replace(/#\d+$/, "")) === k)
    if (!hits.length) {
      by = "alias"
      const alias = (p: (typeof products)[number]) => p.deliveryCode ?? DEFAULT_DELIVERY_ALIAS[p.code.replace(/#\d+$/, "")]
      hits = products.filter((p) => alias(p) && matchKey(alias(p)!) === k)
    }
    if (!hits.length) {
      by = "fg"
      hits = products.filter((p) => p.fgCode && matchKey(p.fgCode) === k)
    }
    if (!hits.length && k.length >= 10) {
      by = "prefix"
      const cand = products.filter((p) => {
        const pk = matchKey(p.code.replace(/#\d+$/, ""))
        return pk.length >= 10 && (pk.startsWith(k) || k.startsWith(pk))
      })
      if (cand.length === 1) hits = cand
    }
    if (!hits.length) {
      if (total > 0) unmatched.push({ code: row.code, name: row.name, qty: total })
      continue
    }
    const used = hits.filter((p) => !excluded.has(p.machineId))
    if (!used.length) {
      if (total > 0) skipped.push(row.code)
      continue
    }
    matched.push({ code: row.code, products: used.map((p) => p.code), by })
    for (const p of used)
      for (const [w, q] of row.weeks) qty.set(`${p.id}|${w}`, (qty.get(`${p.id}|${w}`) ?? 0) + q)
  }

  const plan: PlanRow[] = []
  for (const [key, q] of qty) {
    const [productId, week] = key.split("|")
    plan.push({ id: `D${plan.length + 1}`, productId, week, qty: q })
  }
  return { plan, weeks: sheet.weeks, matched, unmatched, skipped }
}
