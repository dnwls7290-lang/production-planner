import type { Cell, Worksheet } from "exceljs"
import { withDefaultTonnage } from "./plant"
import type { Machine, PlannerData, PlanRow, Product } from "./types"
import { isoWeek } from "./weeks"

/**
 * 사출계획표(KẾ HOẠCH MÁY NHỰA)를 화면에 그대로 옮긴 표.
 * 엑셀처럼 빈 칸 규칙을 따름:
 * - 설비 칸이 비어 있으면 위 행과 같은 설비
 * - C/T 칸이 비어 있으면 위 행(같은 설비)과 같은 금형에서 동시에 나오는 품번
 */
export interface SheetRow {
  id: string
  customer: string
  name: string
  machine: string
  workers: number | null
  resin: string
  color: string
  weight: number | null
  ct: number | null
  cavity: number | null
  code: string
  fgCode: string
  /** ORDER 주차별 수량 (orderWeeks 순서) */
  order: (number | null)[]
  stock: number | null
  /** 구분 칸 (예: KẾ HOẠCH) */
  tag: string
  /** `${날짜}|D` = 주간, `${날짜}|N` = 야간. 숫자 또는 메모 글자 */
  cells: Record<string, number | string>
}

export interface PlanSheet {
  /** 불러온 엑셀 시트 이름 */
  source: string
  /** 날짜 (YYYY-MM-DD) */
  dates: string[]
  /** ORDER 열 머리글 (예: W50, W51, W52) */
  orderWeeks: string[]
  rows: SheetRow[]
}

export const SHIFTS = [
  { key: "D", label: "주간" },
  { key: "N", label: "야간" },
] as const

export const cellKey = (date: string, shift: "D" | "N") => `${date}|${shift}`

export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
export const parseYmd = (s: string) => {
  const [y, m, d] = s.split("-").map(Number)
  return new Date(y, m - 1, d)
}

export const newRowId = () => `r${Math.random().toString(36).slice(2, 9)}`

export const emptyRow = (orderLen: number): SheetRow => ({
  id: newRowId(),
  customer: "",
  name: "",
  machine: "",
  workers: null,
  resin: "",
  color: "",
  weight: null,
  ct: null,
  cavity: null,
  code: "",
  fgCode: "",
  order: Array.from({ length: orderLen }, () => null),
  stock: null,
  tag: "",
  cells: {},
})

/* ───────────── 엑셀에서 읽기 ───────────── */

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
const isMergedSlave = (cell: Cell) => cell.isMerged && cell.master !== cell
const norm = (v: Val) => (v == null ? "" : String(v).replace(/\s+/g, " ").trim().toUpperCase())
const num = (v: Val) => {
  if (typeof v === "number") return v
  if (typeof v === "string") {
    const n = Number(v.replace(/,/g, ""))
    return Number.isFinite(n) ? n : null
  }
  return null
}
const str = (v: Val) => (v == null ? "" : v instanceof Date ? ymd(v) : String(v))
const toLocalDate = (d: Date) => new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())

const HEAD = {
  customer: ["TÊN KHÁCH HÀNG", "고객", "고객사"],
  name: ["TÊN HÀNG", "품명"],
  machine: ["MÁY", "설비", "호기"],
  workers: ["SỐ NGƯỜI", "인원"],
  resin: ["MÃ NHỰA", "수지", "원료"],
  color: ["MÀU", "색상"],
  weight: ["TRỌNG LƯỢNG (G)", "TRỌNG LƯỢNG", "중량", "중량(G)"],
  ct: ["C/T", "CT"],
  cavity: ["CAVITY", "캐비티"],
  code: ["MÃ SẢN PHẨM", "INJECTION", "품번", "사출 품번"],
  fgCode: ["MÃ THÀNH PHẨM", "완제품 코드"],
  order: ["ORDER", "주문"],
  stock: ["TỒN KHO", "재고"],
} as const
const DAY = ["NGÀY", "주간"]
const NIGHT = ["ĐÊM", "야간"]

/** 사출계획표 시트 → 화면 표 */
export function readSheetTable(ws: Worksheet): PlanSheet {
  const rowCount = Math.min(ws.rowCount, 3000)
  const colCount = Math.min(ws.columnCount, 300)

  let header = 0
  for (let r = 1; r <= Math.min(rowCount, 30) && !header; r++) {
    const t = Array.from({ length: colCount }, (_, i) => norm(cellValue(ws.getCell(r, i + 1))))
    if (t.some((x) => HEAD.machine.includes(x as never)) && t.some((x) => HEAD.ct.includes(x as never))) header = r
  }
  if (!header) throw new Error("머리글(MÁY / C/T)을 찾지 못했어요")

  // 머리글은 2단일 수 있음 (header, header+1)
  const col: Partial<Record<keyof typeof HEAD, number>> = {}
  for (const r of [header, header + 1])
    for (let c = 1; c <= colCount; c++) {
      const t = norm(cellValue(ws.getCell(r, c)))
      for (const [k, names] of Object.entries(HEAD) as [keyof typeof HEAD, readonly string[]][])
        if (col[k] == null && names.includes(t)) col[k] = c
    }
  // 주간/야간 칸과 날짜
  const shiftCols: { c: number; key: string }[] = []
  const dates: string[] = []
  for (const shiftRow of [header, header + 1]) {
    let lastDate: string | null = null
    for (let c = 1; c <= colCount; c++) {
      for (let r = shiftRow - 1; r >= Math.max(1, shiftRow - 3); r--) {
        const v = cellValue(ws.getCell(r, c))
        if (v instanceof Date) {
          lastDate = ymd(toLocalDate(v))
          break
        }
      }
      const t = norm(cellValue(ws.getCell(shiftRow, c)))
      if (lastDate && (DAY.includes(t) || NIGHT.includes(t))) {
        shiftCols.push({ c, key: cellKey(lastDate, DAY.includes(t) ? "D" : "N") })
        if (!dates.includes(lastDate)) dates.push(lastDate)
      }
    }
    if (shiftCols.length) break
  }
  if (!shiftCols.length) throw new Error("주간/야간(NGÀY / ĐÊM) 칸을 찾지 못했어요")

  // ORDER 주차 머리글 (ORDER 칸 바로 아래 행부터 W50, W51 …)
  const orderCols: { c: number; label: string }[] = []
  if (col.order) {
    for (let r = header; r <= header + 2 && !orderCols.length; r++)
      for (let c = col.order; c <= colCount; c++) {
        const t = norm(cellValue(ws.getCell(r, c)))
        if (/^W\s*\d{1,3}$/.test(t)) orderCols.push({ c, label: t.replace(/\s+/g, "") })
        else if (orderCols.length || c > col.order + 1) break
      }
  }

  // 구분 칸(KẾ HOẠCH): BALANCE 열들 바로 오른쪽
  const tagCol = col.stock ? col.stock + orderCols.length + 1 : 0
  // 머리글 아랫줄이 2단 머리글인지 (W50, MÃ THÀNH PHẨM, NGÀY 같은 글자가 있으면)
  const allNames = [...Object.values(HEAD).flat(), ...DAY, ...NIGHT] as string[]
  const subHeader = Array.from({ length: colCount }, (_, i) => norm(cellValue(ws.getCell(header + 1, i + 1)))).some(
    (t) => allNames.includes(t) || /^W\s*\d{1,3}$/.test(t),
  )
  const dataStart = subHeader ? header + 2 : header + 1
  const rows: SheetRow[] = []
  for (let r = dataStart; r <= rowCount; r++) {
    const get = (k: keyof typeof HEAD) => (col[k] ? ws.getCell(r, col[k]!) : null)
    // 머리글이 아래로 병합된 행(2단 머리글)은 건너뜀
    const mc = get("machine")
    if (mc && isMergedSlave(mc) && Number(mc.master.row) < dataStart) continue
    const own = (k: keyof typeof HEAD) => {
      const c = get(k)
      if (!c || isMergedSlave(c)) return null
      return cellValue(c)
    }
    const row: SheetRow = {
      id: newRowId(),
      customer: str(own("customer")),
      name: str(own("name")),
      machine: str(own("machine")),
      workers: num(own("workers")),
      resin: str(own("resin")),
      color: str(own("color")),
      weight: num(own("weight")),
      ct: num(own("ct")),
      cavity: num(own("cavity")),
      code: str(own("code")).replace(/\s*\n\s*/g, ""),
      fgCode: str(own("fgCode")).replace(/\s*\n\s*/g, ""),
      order: orderCols.map((o) => num(cellValue(ws.getCell(r, o.c)))),
      stock: num(own("stock")),
      tag: tagCol ? str(cellValue(ws.getCell(r, tagCol))) : "",
      cells: {},
    }
    if (row.code.toUpperCase() === "INJECTION") continue
    for (const { c, key } of shiftCols) {
      const v = cellValue(ws.getCell(r, c))
      if (v == null) continue
      const n = num(v)
      row.cells[key] = n ?? str(v)
    }
    const empty = !row.name && !row.code && !row.machine && !row.ct && Object.keys(row.cells).length === 0
    if (empty) continue
    rows.push(row)
  }
  // 이름이 비어 있으면 위 행 이름 (병합)
  for (let i = 1; i < rows.length; i++) if (!rows[i].name && rows[i].code) rows[i].name = rows[i - 1].name

  return { source: ws.name, dates, orderWeeks: orderCols.map((o) => o.label), rows }
}

/* ───────────── 계산용 데이터로 바꾸기 ───────────── */

export interface SheetRowInfo {
  /** 빈 칸을 위에서 이어받은 실제 설비 */
  machine: string
  /** 동시생산이면 대표 행 id */
  sharedWith?: string
  /** 계산에 쓰는 C/T (동시생산이면 대표 행 값) */
  ct: number | null
  cavity: number
}

/** 엑셀 빈 칸 규칙을 적용한 행 정보 */
export function rowInfo(sheet: PlanSheet): Map<string, SheetRowInfo> {
  const out = new Map<string, SheetRowInfo>()
  let machine = ""
  let lastWithCt: { id: string; machine: string; ct: number; cavity: number } | null = null
  for (const r of sheet.rows) {
    if (r.machine.trim()) machine = r.machine.trim()
    const cavity = r.cavity || 1
    if (r.ct) {
      lastWithCt = { id: r.id, machine, ct: r.ct, cavity }
      out.set(r.id, { machine, ct: r.ct, cavity })
    } else if (lastWithCt && lastWithCt.machine === machine) {
      out.set(r.id, { machine, ct: lastWithCt.ct, cavity: r.cavity || lastWithCt.cavity, sharedWith: lastWithCt.id })
    } else out.set(r.id, { machine, ct: null, cavity })
  }
  return out
}

export const machineName = (m: string) => (/^\d+$/.test(m) ? `${m}호기` : m)

/**
 * 표 → 설비/제품/생산수량. 표에 적은 주간·야간 수량을 그 주에 생산한다고 보고 CAPA를 계산함
 */
export function sheetToPlanner(sheet: PlanSheet, base: PlannerData): PlannerData {
  const info = rowInfo(sheet)
  const machineNames = [...new Set([...info.values()].map((i) => i.machine).filter(Boolean))]
  const old = new Map(base.machines.map((m) => [m.name, m]))
  const machines: Machine[] = withDefaultTonnage(
    machineNames
      .map((m) => {
        const name = machineName(m)
        const prev = old.get(name)
        return { id: `M${m}`, name, tonnage: prev?.tonnage ?? 0, efficiency: prev?.efficiency, excluded: prev?.excluded }
      })
      .sort((a, b) => (parseFloat(a.name) || 0) - (parseFloat(b.name) || 0)),
  )
  const codeOf = new Map(sheet.rows.map((r) => [r.id, r.code || r.name || r.id]))
  const products: Product[] = sheet.rows
    .filter((r) => info.get(r.id)?.machine)
    .map((r) => {
      const i = info.get(r.id)!
      return {
        id: r.id,
        code: codeOf.get(r.id)!,
        name: r.name,
        cycleSec: i.sharedWith ? 0 : (i.ct ?? 0),
        cavity: i.cavity,
        machineId: `M${i.machine}`,
        workers: r.workers ?? undefined,
        fgCode: r.fgCode || undefined,
        stock: r.stock ?? undefined,
        sharedWith: i.sharedWith ? codeOf.get(i.sharedWith) : undefined,
        routing: [],
      }
    })
  // 대표 품번 코드가 겹치면 동시생산 연결이 틀어지므로 행 id를 코드로 씀
  const seen = new Map<string, number>()
  for (const p of products) {
    const n = seen.get(p.code) ?? 0
    seen.set(p.code, n + 1)
    if (n) p.code = `${p.code}#${n + 1}`
  }
  const codeById = new Map(products.map((p) => [p.id, p.code]))
  for (const p of products) {
    const sh = info.get(p.id)?.sharedWith
    if (sh) p.sharedWith = codeById.get(sh)
  }

  const qty = new Map<string, number>()
  for (const r of sheet.rows)
    for (const [k, v] of Object.entries(r.cells)) {
      if (typeof v !== "number" || v <= 0) continue
      const w = isoWeek(parseYmd(k.split("|")[0]))
      qty.set(`${r.id}|${w}`, (qty.get(`${r.id}|${w}`) ?? 0) + v)
    }
  const plan: PlanRow[] = [...qty].map(([k, q], i) => {
    const [productId, week] = k.split("|")
    return { id: `S${i}`, productId, week, qty: q }
  })
  const weeks = [...new Set(sheet.dates.map((d) => isoWeek(parseYmd(d))))].sort()
  return {
    ...base,
    machines,
    products,
    plan,
    weeks,
    settings: { ...base.settings, basis: "delivery" },
    isSample: false,
  }
}

/** 날짜 7일 추가 */
export function addWeekDates(dates: string[]): string[] {
  const last = dates.length ? parseYmd(dates[dates.length - 1]) : new Date()
  const out = [...dates]
  for (let i = 1; i <= 7; i++) {
    const d = new Date(last)
    d.setDate(last.getDate() + i)
    out.push(ymd(d))
  }
  return out
}

/** 예시 표 (실제 계획표를 불러오기 전) */
export function sampleSheet(base: PlannerData): PlanSheet {
  const monday = new Date()
  monday.setHours(0, 0, 0, 0)
  monday.setDate(monday.getDate() - ((monday.getDay() || 7) - 1))
  const dates = addWeekDates([ymd(new Date(monday.getTime() - 86400000))]).slice(1)
  const all = addWeekDates(dates)
  const machines = new Map(base.machines.map((m) => [m.id, m.name.replace(/호기$/, "")]))
  const weeks = [...new Set(all.map((d) => isoWeek(parseYmd(d))))]
  const rows: SheetRow[] = base.products.map((p) => {
    const row = { ...emptyRow(2), name: p.name, machine: machines.get(p.machineId) ?? "", ct: p.cycleSec, cavity: p.cavity, code: p.code, stock: p.stock ?? null, tag: "KẾ HOẠCH" }
    weeks.forEach((w, i) => {
      const q = base.plan.filter((r) => r.productId === p.id && r.week === w).reduce((s, r) => s + r.qty, 0)
      row.order[i] = q || null
      if (!q) return
      // 월~금 주간·야간 10교대에 나눠 넣음
      const days = all.filter((d) => isoWeek(parseYmd(d)) === w).slice(0, 5)
      const per = Math.round(q / (days.length * 2))
      for (const d of days) {
        row.cells[cellKey(d, "D")] = per
        row.cells[cellKey(d, "N")] = per
      }
    })
    return row
  })
  // 같은 설비끼리 붙이고, 위와 같은 설비 칸은 비움 (엑셀 병합처럼)
  rows.sort((a, b) => Number(a.machine) - Number(b.machine))
  for (let i = rows.length - 1; i > 0; i--) if (rows[i].machine === rows[i - 1].machine) rows[i].machine = ""
  return { source: "예시", dates: all, orderWeeks: weeks.map((w) => `W${Number(w.slice(6))}`), rows }
}
