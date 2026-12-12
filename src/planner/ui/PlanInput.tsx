import { useMemo, useState } from "react"
import type { ProductionPlan } from "../production"
import type { PlannerData, PlanRow, Product } from "../types"
import { newId } from "../store"
import { isoWeek, nextWeek, normalizeWeek, weekLabel } from "../weeks"
import { cn } from "@/lib/utils"
import { Button, fmt, td, th } from "./fields"

/**
 * 사출계획표와 같은 모양의 입력 표
 * 행 = 설비별 품번, 열 = 주차, 칸 = 납품 수량 (아래에 생산 필요량·주말 재고 표시)
 */
export function PlanInput({
  data,
  setData,
  weeks,
  setWeeks,
  prodPlan,
}: {
  data: PlannerData
  setData: (f: (d: PlannerData) => PlannerData) => void
  weeks: string[]
  setWeeks: (w: string[]) => void
  prodPlan: ProductionPlan
}) {
  const showFlow = data.settings.basis !== "delivery"
  const setProduct = (id: string, patch: Partial<Product>) =>
    setData((d) => ({ ...d, products: d.products.map((p) => (p.id === id ? { ...p, ...patch } : p)) }))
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

  const excluded = new Set(data.machines.filter((m) => m.excluded).map((m) => m.id))
  const products = data.products
    .filter((p) => !excluded.has(p.machineId))
    .sort((a, b) => data.machines.findIndex((m) => m.id === a.machineId) - data.machines.findIndex((m) => m.id === b.machineId))
    .filter((p) => !onlyPlanned || weeks.some((w) => qty.get(`${p.id}|${w}`)))

  const addWeek = () => {
    const last = weeks.at(-1)
    const next = last ? nextWeek(last) : isoWeek(new Date())
    if (!weeks.includes(next)) setWeeks([...weeks, next].sort())
  }

  const [weekText, setWeekText] = useState("")

  return (
    <section className="rounded-xl border">
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <div className="mr-auto">
          <h2 className="font-semibold">납품계획 입력 (주차별 납품 수량)</h2>
          {showFlow && (
            <p className="text-xs text-muted-foreground">
              칸 아래 숫자 = <span className="font-medium text-primary">생산 필요량</span> · 주말 예상 재고. 다음 {data.settings.leadWeeks ?? 1}주 납품분 + 안전재고를 미리 만들어 둔다고 보고 계산해요. 마지막 주는 그다음 주 납품계획을 넣어야 정확해요.
            </p>
          )}
        </div>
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
                <th className={cn(th, "text-right")}>현재고</th>
                <th className={cn(th, "text-right")}>안전재고</th>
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
                    <td className={cn(td, "p-0.5")}>
                      <QtyInput label={`${p.code} 현재고`} value={p.stock} onValue={(v) => setProduct(p.id, { stock: v })} />
                    </td>
                    <td className={cn(td, "p-0.5")}>
                      <QtyInput label={`${p.code} 안전재고`} value={p.safetyStock} onValue={(v) => setProduct(p.id, { safetyStock: v })} />
                    </td>
                    {weeks.map((w) => {
                      const v = qty.get(`${p.id}|${w}`)
                      const f = prodPlan.get(p.id)?.get(w)
                      return (
                        <td key={w} className={cn(td, "p-0.5 align-top")}>
                          <QtyInput label={`${p.code} ${weekLabel(w)} 수량`} value={v} onValue={(n) => setQty(p.id, w, n)} highlight />
                          {showFlow && f && (f.production > 0 || f.endStock !== 0) && (
                            <div
                              className="px-2 text-right text-[11px] leading-tight tabular-nums"
                              title={`생산 필요량 ${fmt(f.production)} · 주말 예상 재고 ${fmt(f.endStock)}${f.short ? " · 주초 재고가 이번 주 납품보다 적어요" : ""}`}
                              data-testid={`flow-${p.code}-${w}`}
                            >
                              <span className="font-medium text-primary">{f.production ? fmt(f.production) : "-"}</span>
                              <span className="ml-1 text-muted-foreground">· {fmt(f.endStock)}</span>
                            </div>
                          )}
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

function QtyInput({ label, value, onValue, highlight }: { label: string; value: number | undefined; onValue: (v: number) => void; highlight?: boolean }) {
  return (
    <input
      aria-label={label}
      inputMode="numeric"
      value={value ? value.toLocaleString("ko-KR") : ""}
      onChange={(e) => onValue(Number(e.target.value.replace(/[^\d.]/g, "")) || 0)}
      className={cn(
        "h-8 w-24 rounded border border-transparent bg-transparent px-2 text-right tabular-nums outline-none hover:border-border focus:border-primary focus:bg-background",
        highlight && value && "bg-primary/5 font-medium",
      )}
    />
  )
}
