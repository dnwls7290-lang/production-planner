import type { PlannerData } from "./types"
import { nextWeek } from "./weeks"

export interface WeekFlow {
  /** 납품 수량 */
  demand: number
  /** 생산 필요량 */
  production: number
  /** 주말 예상 재고 */
  endStock: number
  /** 안전재고 미달 (재고가 납품을 못 받쳐주는 경우 포함) */
  short: boolean
}

/** 제품 id → 주차 → 납품/생산/재고 */
export type ProductionPlan = Map<string, Map<string, WeekFlow>>

/**
 * 납품계획을 생산 필요량으로 바꿈
 *
 * 주차 W의 목표 주말재고 = 다음 leadWeeks주 납품 합계 + 안전재고
 * 생산 필요량(W)      = max(0, 목표 주말재고 − (주초 재고 − W 납품))
 * 다음 주 주초 재고    = 주초 재고 − W 납품 + 생산 필요량(W)
 *
 * leadWeeks = 1이면 다음 주 납품분을 이번 주에 미리 만들어 둠.
 * 첫 주차의 주초 재고 = 제품의 현재고.
 */
export function productionPlan(data: PlannerData, weeks: string[]): ProductionPlan {
  const lead = Math.max(0, data.settings.leadWeeks ?? 1)
  const demand = new Map<string, number>()
  for (const r of data.plan) demand.set(`${r.productId}|${r.week}`, (demand.get(`${r.productId}|${r.week}`) ?? 0) + r.qty)
  const get = (pid: string, w: string) => demand.get(`${pid}|${w}`) ?? 0
  const sorted = [...weeks].sort()

  const out: ProductionPlan = new Map()
  for (const p of data.products) {
    const flows = new Map<string, WeekFlow>()
    let stock = p.stock ?? 0
    const safety = p.safetyStock ?? 0
    for (const w of sorted) {
      const d = get(p.id, w)
      if (data.settings.basis === "delivery") {
        flows.set(w, { demand: d, production: d, endStock: stock, short: false })
        continue
      }
      let ahead = 0
      for (let i = 1; i <= lead; i++) ahead += get(p.id, nextWeek(w, i))
      const target = ahead + safety
      const production = Math.max(0, Math.ceil(target - (stock - d)))
      const endStock = stock - d + production
      flows.set(w, { demand: d, production, endStock, short: stock < d })
      stock = endStock
    }
    out.set(p.id, flows)
  }
  return out
}

/** CAPA 계산에 쓸 주차별 생산 수량 목록 */
export function productionRows(data: PlannerData, plan: ProductionPlan) {
  const rows: { productId: string; week: string; qty: number; machineId?: string }[] = []
  for (const [productId, flows] of plan)
    for (const [week, f] of flows) if (f.production > 0) rows.push({ productId, week, qty: f.production })
  return rows
}
