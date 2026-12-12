import type { Cell, Worksheet } from "exceljs"
import type { Machine, PlanRow, Product } from "./types"
import { isoWeek } from "./weeks"

export interface ImportResult {
  sheet: string
  machines: Machine[]
  products: Product[]
  plan: PlanRow[]
  /** ORDER 열에서 채운 주차 */
  orderWeeks: string[]
  warnings: string[]
  /** 읽어온 날짜 범위 */
  from?: Date
  to?: Date
}

type Val = string | number | Date | null

function cellValue(cell: Cell): Val {
  let v: unknown = cell.value
  if (v && typeof v === "object" && !(v instanceof Date)) {
    const o = v as { result?: unknown; richText?: { text: string }[]; text?: string; error?: string }
    if ("result" in o) v = o.result
    else if (o.richText) v = o.richText.map((t) => t.text).join("")
    else if (o.text) v = o.text
    else v = null
  }
  if (v instanceof Date || typeof v === "number") return v
  if (typeof v === "string") return v.trim() === "" ? null : v.trim()
  return null
}

/** 병합된 셀의 첫 칸이 아닌 칸인지 */
const isMergedSlave = (cell: Cell) => cell.isMerged && cell.master !== cell

const norm = (v: Val) => (v == null ? "" : String(v).replace(/\s+/g, " ").trim().toUpperCase())

const HEADERS = {
  name: ["TÊN HÀNG", "품명", "제품명"],
  machine: ["MÁY", "설비", "호기"],
  workers: ["SỐ NGƯỜI", "인원"],
  cycle: ["C/T", "CT", "사이클타임", "사이클"],
  cavity: ["CAVITY", "캐비티", "CAV"],
  code: ["MÃ SẢN PHẨM", "품번"],
  stock: ["TỒN KHO", "재고", "현재고"],
}
const DAY = ["NGÀY", "주간", "DAY"]
const NIGHT = ["ĐÊM", "야간", "NIGHT"]

const num = (v: Val) => {
  if (typeof v === "number") return v
  if (typeof v === "string") {
    const n = Number(v.replace(/,/g, ""))
    return Number.isFinite(n) ? n : null
  }
  return null
}

/** 엑셀 날짜 셀 → 로컬 날짜 (exceljs는 UTC 자정으로 읽음) */
const toLocalDate = (d: Date) => new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())

/**
 * 사출 계획표 시트 읽기
 * - 머리글 행에서 품명/설비/C/T/캐비티/품번 열과, 주간·야간 계획 열을 찾음
 * - 그 위 행들에서 날짜를 찾아 각 계획 열의 날짜를 정함
 * - 설비 칸이 병합돼 있으면 위 품번의 설비를 이어받음
 * - C/T 칸이 위 품번과 병합돼 있으면 같은 금형 동시생산으로 보고 설비 시간을 한 번만 계산
 */
export function readPlanSheet(ws: Worksheet): ImportResult {
  const warnings: string[] = []
  const rowCount = Math.min(ws.rowCount, 2000)
  const colCount = Math.min(ws.columnCount, 300)

  let headerRow = 0
  const col: Partial<Record<keyof typeof HEADERS, number>> = {}
  for (let r = 1; r <= Math.min(rowCount, 30) && !headerRow; r++) {
    const found: typeof col = {}
    for (let c = 1; c <= colCount; c++) {
      const t = norm(cellValue(ws.getCell(r, c)))
      if (!t) continue
      for (const [k, names] of Object.entries(HEADERS) as [keyof typeof HEADERS, string[]][]) {
        if (found[k] == null && names.includes(t)) found[k] = c
      }
    }
    if (found.machine && found.cycle) {
      headerRow = r
      Object.assign(col, found)
    }
  }
  if (!headerRow) throw new Error("머리글(설비 / C/T 열)을 찾지 못했어요")

  // 완제품 코드(MÃ THÀNH PHẨM)는 2단 머리글 아래쪽에 있는 경우가 많음
  let fgCol = 0
  for (let r = headerRow; r <= headerRow + 2 && !fgCol; r++)
    for (let c = 1; c <= colCount; c++) {
      if (["MÃ THÀNH PHẨM", "완제품 코드", "완제품"].includes(norm(cellValue(ws.getCell(r, c))))) {
        fgCol = c
        break
      }
    }

  // 계획 열: 주간/야간 칸. 머리글 행 또는 바로 아래 행에 있을 수 있음
  const shiftCols: { c: number; date: Date }[] = []
  for (const shiftRow of [headerRow, headerRow + 1]) {
    let lastDate: Date | null = null
    for (let c = 1; c <= colCount; c++) {
      for (let r = shiftRow - 1; r >= Math.max(1, shiftRow - 3); r--) {
        const v = cellValue(ws.getCell(r, c))
        if (v instanceof Date) {
          lastDate = toLocalDate(v)
          break
        }
      }
      const t = norm(cellValue(ws.getCell(shiftRow, c)))
      if (lastDate && (DAY.includes(t) || NIGHT.includes(t))) shiftCols.push({ c, date: lastDate })
    }
    if (shiftCols.length) break
  }
  if (!shiftCols.length) throw new Error("주간/야간 계획 열(NGÀY / ĐÊM)을 찾지 못했어요")

  // 일일 칸이 덮는 주차
  const dailyWeeks = new Set(shiftCols.map((s) => isoWeek(s.date)))

  // ORDER 열: 머리글 'ORDER' 오른쪽으로 W49, W50, W51 … (머리글 아래 1~2행에 주차가 있음)
  // 일일 칸에 없는 주차(보통 그다음 주)는 ORDER 수량을 납품으로 씀
  const orderCols: { c: number; week: string }[] = []
  {
    let orderCol = 0
    for (let c = 1; c <= colCount && !orderCol; c++) if (norm(cellValue(ws.getCell(headerRow, c))) === "ORDER") orderCol = c
    if (orderCol) {
      const firstDaily = [...dailyWeeks].sort()[0]
      const baseYear = Number(firstDaily.slice(0, 4))
      const baseWeek = Number(firstDaily.slice(6))
      for (let r = headerRow; r <= headerRow + 2 && !orderCols.length; r++) {
        for (let c = orderCol; c <= colCount; c++) {
          const m = /^W\s*(\d{1,2})$/.exec(norm(cellValue(ws.getCell(r, c))))
          if (!m) {
            if (orderCols.length || c > orderCol + 1) break
            continue
          }
          const n = Number(m[1])
          // 연말 → 연초로 넘어가면 다음 해 (예: W52 다음 W01)
          const year = n < baseWeek - 26 ? baseYear + 1 : baseYear
          orderCols.push({ c, week: `${year}-W${String(n).padStart(2, "0")}` })
        }
      }
    }
  }
  const orderFill = orderCols.filter((o) => !dailyWeeks.has(o.week))

  const machines = new Map<string, Machine>()
  const products: Product[] = []
  const qtyByKey = new Map<string, number>()
  const codes = new Set<string>()

  let machineName = ""
  let prevName = ""
  let prevWorkers = 0
  let prevProduct: Product | null = null

  for (let r = headerRow + 1; r <= rowCount; r++) {
    const get = (k: keyof typeof HEADERS) => (col[k] ? ws.getCell(r, col[k]!) : null)
    const machineCell = get("machine")
    // 머리글이 아래로 병합된 칸(2단 머리글)은 건너뜀
    if (machineCell && isMergedSlave(machineCell) && Number(machineCell.master.row) <= headerRow) continue
    const mv = machineCell ? cellValue(machineCell) : null
    if (mv != null && !(machineCell && isMergedSlave(machineCell))) machineName = String(mv)
    else if (machineCell && isMergedSlave(machineCell)) machineName = String(cellValue(machineCell.master) ?? machineName)

    const nameV = get("name") ? cellValue(get("name")!) : null
    const codeV = get("code") ? cellValue(get("code")!) : null
    if (nameV == null && codeV == null) continue
    const name = nameV != null ? String(nameV) : prevName
    prevName = name
    if (!machineName) continue

    const workersCell = get("workers")
    const w = workersCell ? num(cellValue(workersCell)) : null
    const workers = w ?? (workersCell && isMergedSlave(workersCell) ? prevWorkers : 0)
    prevWorkers = workers

    let code = codeV != null ? String(codeV).replace(/\s+/g, "") : name
    if (codes.has(code)) code = `${code}#${r}`
    codes.add(code)

    const ctCell = get("cycle")
    const cavCell = get("cavity")
    const shared = ctCell && isMergedSlave(ctCell) && prevProduct && prevProduct.machineId === `M${machineName}`
    let cycleSec = num(ctCell ? cellValue(ctCell) : null) ?? 0
    let cavity = num(cavCell ? cellValue(cavCell) : null) ?? 0
    if (shared && prevProduct) {
      cycleSec = 0
      cavity = prevProduct.cavity
    }

    const machineId = `M${machineName}`
    if (!machines.has(machineId)) machines.set(machineId, { id: machineId, name: `${machineName}호기`, tonnage: 0 })

    const product: Product = {
      id: `P${products.length + 1}`,
      code,
      name,
      cycleSec,
      cavity: cavity || 1,
      machineId,
      workers,
      fgCode: fgCol ? String(cellValue(ws.getCell(r, fgCol)) ?? "").replace(/\s+/g, "") || undefined : undefined,
      stock: Math.max(0, num(get("stock") ? cellValue(get("stock")!) : null) ?? 0),
      sharedWith: shared && prevProduct ? (prevProduct.sharedWith ?? prevProduct.code) : undefined,
      routing: [],
    }

    let hasQty = false
    let notes = 0
    for (const { c, date } of shiftCols) {
      const v = cellValue(ws.getCell(r, c))
      if (v == null) continue
      const q = num(v)
      if (q == null) {
        notes++
        continue
      }
      if (q <= 0) continue
      hasQty = true
      const key = `${product.id}|${isoWeek(date)}`
      qtyByKey.set(key, (qtyByKey.get(key) ?? 0) + q)
    }
    for (const { c, week } of orderFill) {
      const q = num(cellValue(ws.getCell(r, c)))
      if (q && q > 0) {
        const key = `${product.id}|${week}`
        qtyByKey.set(key, (qtyByKey.get(key) ?? 0) + q)
      }
    }
    if (notes) warnings.push(`${r}행 ${code}: 숫자가 아닌 메모 ${notes}칸은 건너뛰었어요`)
    if (!cycleSec && !product.sharedWith && hasQty) warnings.push(`${r}행 ${code}: C/T가 비어 있어 설비 시간을 계산하지 못했어요`)

    products.push(product)
    if (!shared) prevProduct = product
  }

  const plan: PlanRow[] = []
  for (const [key, qty] of qtyByKey) {
    const [productId, week] = key.split("|")
    plan.push({ id: `R${plan.length + 1}`, week, productId, qty })
  }
  plan.sort((a, b) => a.week.localeCompare(b.week))

  const sortedMachines = [...machines.values()].sort(
    (a, b) => (parseFloat(a.name) || 0) - (parseFloat(b.name) || 0) || a.name.localeCompare(b.name),
  )
  const dates = shiftCols.map((s) => s.date.getTime())
  return {
    sheet: ws.name,
    machines: sortedMachines,
    products,
    plan,
    orderWeeks: orderFill.map((o) => o.week),
    warnings,
    from: new Date(Math.min(...dates)),
    to: new Date(Math.max(...dates)),
  }
}

export async function readPlanWorkbook(file: ArrayBuffer) {
  const { default: ExcelJS } = await import("exceljs")
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(file)
  return wb.worksheets.filter((ws) => ws.state !== "hidden" && ws.state !== "veryHidden")
}
