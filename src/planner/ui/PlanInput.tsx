import { useMemo, useState } from "react"
import type { PlannerData, PlanRow } from "../types"
import { newId } from "../store"
import { isoWeek, normalizeWeek, weekLabel } from "../weeks"
import { cn } from "@/lib/utils"
import { Button, fmt, td, th } from "./fields"

/**
 * 사출계획표와 같은 모양의 입력 표
 * 행 = 설비별 품번, 열 = 주차, 칸 = 계획 수량
 */
export function PlanInput({
  data,
  setData,
  weeks,
  setWeeks,
}: {
  data: PlannerData
  setData: (f: (d: PlannerData) => PlannerData) => void
  weeks: string[]
  setWeeks: (w: string[]) => void
}) {
  const [onlyPlanned, setOnlyPlanned] = useState(false)
  const machines = new Map(data.machines.map((m) => [m.id, m]))
  const qty = useMemo(() => {
    const map = new Map<string, number>()
    for (const r of data.plan) {
      const k = `${r.productId}|${r.week}`
      map.set(k, (map.get(k) ?? 0) + r.qty)
    }
    return map
  }, [data.plan])

  const setQty = (productId: string, week: string, value: number) =>
    setData((d) => {
      const rest = d.plan.filter((r) => !(r.productId === productId && r.week === week))
      const next: PlanRow[] = value > 0 ? [...rest, { id: newId(), productId, week, qty: value }] : rest
      return { ...d, plan: next }
    })

  const products = [...data.products]
    .sort((a, b) => data.machines.findIndex((m) => m.id === a.machineId) - data.machines.findIndex((m) => m.id === b.machineId))
    .filter((p) => !onlyPlanned || weeks.some((w) => qty.get(`${p.id}|${w}`)))

  const addWeek = () => {
    const last = weeks.at(-1)
    const m = last ? /^(\d{4})-W(\d{2})$/.exec(last) : null
    let next = isoWeek(new Date())
    if (m) {
      // 마지막 주차의 목요일 + 7일
      const jan4 = new Date(Number(m[1]), 0, 4)
      const d = new Date(jan4)
      d.setDate(jan4.getDate() - ((jan4.getDay() || 7) - 1) + (Number(m[2]) - 1) * 7 + 3 + 7)
      next = isoWeek(d)
    }
    if (!weeks.includes(next)) setWeeks([...weeks, next].sort())
  }

  const [weekText, setWeekText] = useState("")

  return (
    <section className="rounded-xl border">
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <h2 className="mr-auto font-semibold">생산계획 입력 (주차별 수량)</h2>
        <label className="flex items-center gap-1.5 text-sm">
          <input type="checkbox" checked={onlyPlanned} onChange={(e) => setOnlyPlanned(e.target.checked)} />
          계획 있는 품번만
        </label>
        <input
          placeholder="주차 추가 (예: 52)"
          value={weekText}
          onChange={(e) => setWeekText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return
            const w = normalizeWeek(weekText)
            if (w && !weeks.includes(w)) setWeeks([...weeks, w].sort())
            setWeekText("")
          }}
          className="h-9 w-36 rounded-md border bg-background px-2 text-sm"
        />
        <Button variant="outline" onClick={addWeek}>
          + 다음 주
        </Button>
      </div>
      {data.products.length === 0 ? (
        <p className="p-4 text-sm text-muted-foreground">제품이 없어요. 엑셀을 불러오거나 '제품·금형' 탭에서 추가해 주세요.</p>
      ) : (
        <div className="max-h-[70vh] overflow-auto">
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th className={th}>설비</th>
                <th className={th}>품명</th>
                <th className={th}>품번</th>
                <th className={cn(th, "text-right")}>C/T(초)</th>
                <th className={cn(th, "text-right")}>캐비티</th>
                <th className={cn(th, "text-right")}>12H 생산량</th>
                {weeks.map((w) => (
                  <th key={w} className={cn(th, "text-right")}>
                    <span className="inline-flex items-center gap-1">
                      {weekLabel(w)}
                      <button
                        type="button"
                        aria-label={`${weekLabel(w)} 열 숨기기`}
                        className="text-muted-foreground/60 hover:text-foreground"
                        onClick={() => setWeeks(weeks.filter((x) => x !== w))}
                      >
                        ×
                      </button>
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {products.map((p, i) => {
                const prev = products[i - 1]
                const newMachine = !prev || prev.machineId !== p.machineId
                const cap12 = p.cycleSec ? (43200 / p.cycleSec) * p.cavity : 0
                return (
                  <tr key={p.id} className={cn(newMachine && i > 0 && "[&>td]:border-t-2 [&>td]:border-t-foreground/15")}>
                    <td className={cn(td, "font-medium")}>{newMachine ? machines.get(p.machineId)?.name ?? "-" : ""}</td>
                    <td className={cn(td, "max-w-48 truncate")} title={p.name}>
                      {p.name}
                    </td>
                    <td className={cn(td, "text-xs text-muted-foreground")}>{p.code}</td>
                    <td className={cn(td, "text-right tabular-nums")}>
                      {p.sharedWith ? <span className="text-xs text-muted-foreground" title={`${p.sharedWith}와 같은 금형에서 동시 생산`}>동시생산</span> : p.cycleSec || <span className="text-red-600">없음</span>}
                    </td>
                    <td className={cn(td, "text-right tabular-nums")}>{p.cavity}</td>
                    <td className={cn(td, "text-right text-muted-foreground tabular-nums")}>{cap12 ? fmt(cap12) : ""}</td>
                    {weeks.map((w) => {
                      const v = qty.get(`${p.id}|${w}`)
                      return (
                        <td key={w} className={cn(td, "p-0.5")}>
                          <input
                            aria-label={`${p.code} ${weekLabel(w)} 수량`}
                            inputMode="numeric"
                            value={v ? v.toLocaleString("ko-KR") : ""}
                            onChange={(e) => setQty(p.id, w, Number(e.target.value.replace(/[^\d.]/g, "")) || 0)}
                            className={cn(
                              "h-8 w-24 rounded border border-transparent bg-transparent px-2 text-right tabular-nums outline-none hover:border-border focus:border-primary focus:bg-background",
                              v && "bg-primary/5 font-medium",
                            )}
                          />
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
