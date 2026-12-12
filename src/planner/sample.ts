import type { PlannerData } from "./types"
import { upcomingWeeks } from "./weeks"

/** 실제 데이터를 받기 전까지 쓰는 예시 데이터 */
export function sampleData(): PlannerData {
  const [w1, w2, w3, w4] = upcomingWeeks(4)
  const machines = [
    { id: "m1", name: "1호기", tonnage: 120 },
    { id: "m2", name: "2호기", tonnage: 220 },
    { id: "m3", name: "3호기", tonnage: 350 },
    { id: "m4", name: "4호기", tonnage: 450 },
  ]
  const processes = [
    { id: "p1", name: "조립", stations: 2 },
    { id: "p2", name: "검사", stations: 1 },
    { id: "p3", name: "포장", stations: 1 },
  ]
  const products = [
    { id: "a", code: "AB-1001", name: "커버 상", cycleSec: 32, cavity: 2, stock: 8000, safetyStock: 3000, machineId: "m1", routing: [{ processId: "p2", secPerPcs: 6 }, { processId: "p3", secPerPcs: 4 }] },
    { id: "b", code: "AB-1002", name: "커버 하", cycleSec: 35, cavity: 2, machineId: "m2", routing: [{ processId: "p1", secPerPcs: 18 }, { processId: "p2", secPerPcs: 6 }, { processId: "p3", secPerPcs: 4 }] },
    { id: "c", code: "HS-2001", name: "하우징", cycleSec: 48, cavity: 1, stock: 3000, safetyStock: 1000, machineId: "m3", routing: [{ processId: "p1", secPerPcs: 25 }, { processId: "p2", secPerPcs: 10 }, { processId: "p3", secPerPcs: 5 }] },
    { id: "d", code: "BR-3001", name: "브라켓", cycleSec: 28, cavity: 4, machineId: "m2", routing: [{ processId: "p2", secPerPcs: 3 }, { processId: "p3", secPerPcs: 2 }] },
    { id: "e", code: "PN-4001", name: "대형 패널", cycleSec: 65, cavity: 1, machineId: "m4", routing: [{ processId: "p1", secPerPcs: 30 }, { processId: "p2", secPerPcs: 12 }, { processId: "p3", secPerPcs: 8 }] },
  ]
  const rows: [string, string, number][] = [
    [w1, "a", 12000], [w1, "b", 9000], [w1, "c", 5500], [w1, "d", 20000], [w1, "e", 4500],
    [w2, "a", 15000], [w2, "b", 14000], [w2, "c", 7000], [w2, "d", 18000], [w2, "e", 6000],
    [w3, "a", 9000], [w3, "b", 8000], [w3, "c", 4000], [w3, "e", 3000],
    [w4, "a", 10000], [w4, "c", 6000], [w4, "d", 25000], [w4, "e", 5000],
  ]
  return {
    machines,
    processes,
    products,
    plan: rows.map(([week, productId, qty], i) => ({ id: `r${i}`, week, productId, qty })),
    settings: { daysPerWeek: 7, shiftsPerDay: 2, hoursPerShift: 12, efficiency: 85, basis: "production", leadWeeks: 1 },
    weeks: [w1, w2, w3, w4],
    isSample: true,
  }
}
