import type { PlannerData } from "./types"

/** CAPA 계산에 들어가는 주차별 생산 수량 */
export type QtyRow = { productId: string; week: string; qty: number; machineId?: string }

export interface LoadCell {
  /** 필요시간(h) */
  load: number
  /** 가용시간(h) */
  capa: number
  /** 부하율 (load / capa), capa 0이면 Infinity */
  rate: number
  /** 계획 수량 합계 */
  qty: number
}

export interface LoadTable {
  weeks: string[]
  rows: { id: string; name: string; sub?: string; tonnage?: number; cells: Record<string, LoadCell> }[]
}

const toRate = (load: number, capa: number) => (capa > 0 ? load / capa : load > 0 ? Infinity : 0)

/** 주간 근무시간 (h) */
export function weeklyHours(s: PlannerData["settings"]): number {
  return s.daysPerWeek * s.shiftsPerDay * s.hoursPerShift
}

/**
 * 설비별 주간 부하
 * 필요시간 = 수량 ÷ 캐비티 × 사이클타임 ÷ 3600 (같은 금형 동시생산 품번은 한 번만)
 * CAPA    = 주간 근무시간 × 가동률
 */
export function machineLoad(data: PlannerData, weeks: string[], qtyRows: QtyRow[] = data.plan): LoadTable {
  const hours = weeklyHours(data.settings)
  const products = new Map(data.products.map((p) => [p.id, p]))
  const byCode = new Map(data.products.map((p) => [p.code, p]))
  return {
    weeks,
    rows: data.machines.filter((m) => !m.excluded).map((m) => {
      const eff = (m.efficiency ?? data.settings.efficiency) / 100
      const capa = hours * eff
      const cells: Record<string, LoadCell> = {}
      for (const w of weeks) {
        // 같은 금형(동시생산) 품번끼리는 필요한 쇼트 수 중 큰 값만 계산
        const shots = new Map<string, { shots: number; cycleSec: number }>()
        let qty = 0
        for (const r of qtyRows) {
          if (r.week !== w) continue
          const p = products.get(r.productId)
          if (!p) continue
          if ((r.machineId || p.machineId) !== m.id) continue
          const master = (p.sharedWith && byCode.get(p.sharedWith)) || p
          const need = r.qty / Math.max(p.cavity, 1)
          const cur = shots.get(master.id)
          shots.set(master.id, { shots: Math.max(cur?.shots ?? 0, need), cycleSec: master.cycleSec })
          qty += r.qty
        }
        let load = 0
        for (const s of shots.values()) load += (s.shots * s.cycleSec) / 3600
        cells[w] = { load, capa, rate: toRate(load, capa), qty }
      }
      return { id: m.id, name: m.name, sub: m.tonnage ? `${m.tonnage}T` : undefined, tonnage: m.tonnage || 0, cells }
    }),
  }
}

/**
 * 공정별 주간 부하
 * 필요시간 = 수량 × 개당 작업시간 ÷ 3600
 * CAPA    = 주간 근무시간 × 가동률 × 라인(작업자) 수
 */
export function processLoad(data: PlannerData, weeks: string[], qtyRows: QtyRow[] = data.plan): LoadTable {
  const hours = weeklyHours(data.settings)
  const eff = data.settings.efficiency / 100
  const products = new Map(data.products.map((p) => [p.id, p]))
  return {
    weeks,
    rows: data.processes.map((proc) => {
      const capa = hours * eff * Math.max(proc.stations, 0)
      const cells: Record<string, LoadCell> = {}
      for (const w of weeks) {
        let load = 0
        let qty = 0
        for (const r of qtyRows) {
          if (r.week !== w) continue
          const step = products.get(r.productId)?.routing.find((x) => x.processId === proc.id)
          if (!step) continue
          load += (r.qty * step.secPerPcs) / 3600
          qty += r.qty
        }
        cells[w] = { load, capa, rate: toRate(load, capa), qty }
      }
      return { id: proc.id, name: proc.name, sub: `${proc.stations}라인`, cells }
    }),
  }
}

/** 계획에 등장하는 주차 + 앞으로의 기본 주차를 합쳐 정렬 */
export function weeksInPlan(data: PlannerData, defaults: string[]): string[] {
  return [...new Set([...defaults, ...data.plan.map((r) => r.week)])].sort()
}

/**
 * 톤수별 평균 (설비 1대 기준)
 * 필요시간·CAPA = 그 톤수 설비들의 평균, 부하율 = 필요시간 합 ÷ CAPA 합
 */
export function tonnageLoad(machines: LoadTable): LoadTable {
  const groups = new Map<number, LoadTable["rows"]>()
  for (const r of machines.rows) {
    const t = r.tonnage ?? 0
    groups.set(t, [...(groups.get(t) ?? []), r])
  }
  const order = [...groups.keys()].sort((a, b) => (a || Infinity) - (b || Infinity))
  return {
    weeks: machines.weeks,
    rows: order.map((t) => {
      const rows = groups.get(t)!
      const cells: Record<string, LoadCell> = {}
      for (const w of machines.weeks) {
        const load = rows.reduce((s, r) => s + r.cells[w].load, 0)
        const capa = rows.reduce((s, r) => s + r.cells[w].capa, 0)
        const qty = rows.reduce((s, r) => s + r.cells[w].qty, 0)
        cells[w] = { load: load / rows.length, capa: capa / rows.length, rate: toRate(load, capa), qty }
      }
      return { id: `t${t}`, name: t ? `${t}T` : "톤수 미입력", sub: `${rows.length}대`, tonnage: t, cells }
    }),
  }
}
