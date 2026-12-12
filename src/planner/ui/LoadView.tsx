import { motion } from "motion/react"
import { useState } from "react"
import type { LoadCell, LoadTable } from "../calc"
import { weekLabel } from "../weeks"
import { cn } from "@/lib/utils"
import { fmt, td, th } from "./fields"

export function rateTone(rate: number) {
  if (rate > 1) return { bar: "bg-red-500", text: "text-red-600 dark:text-red-400", cell: "bg-red-500/10" }
  if (rate >= 0.85) return { bar: "bg-amber-500", text: "text-amber-600 dark:text-amber-400", cell: "bg-amber-500/10" }
  if (rate > 0) return { bar: "bg-emerald-500", text: "text-emerald-700 dark:text-emerald-400", cell: "" }
  return { bar: "bg-muted", text: "text-muted-foreground", cell: "" }
}

function Cell({ c }: { c: LoadCell }) {
  const tone = rateTone(c.rate)
  return (
    <td className={cn(td, "min-w-28 py-1.5 align-top", tone.cell)} title={`필요 ${fmt(c.load, 1)}h / 가용 ${fmt(c.capa, 1)}h · ${fmt(c.qty)}개`}>
      <div className={cn("text-right text-sm font-semibold tabular-nums", tone.text)}>{c.load || c.capa ? `${fmt(c.rate * 100)}%` : "-"}</div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
        <div className={cn("h-full rounded-full", tone.bar)} style={{ width: `${Math.min(c.rate, 1) * 100}%` }} />
      </div>
      <div className="mt-0.5 text-right text-[11px] text-muted-foreground tabular-nums">
        {fmt(c.load, 1)} / {fmt(c.capa, 0)}h
      </div>
    </td>
  )
}

/** 주차 × 설비(공정) 부하율 표 */
export function LoadMatrix({ table, title, unit, totalRow = true }: { table: LoadTable; title: string; unit: string; totalRow?: boolean }) {
  const total = (w: string) => {
    const load = table.rows.reduce((s, r) => s + r.cells[w].load, 0)
    const capa = table.rows.reduce((s, r) => s + r.cells[w].capa, 0)
    const qty = table.rows.reduce((s, r) => s + r.cells[w].qty, 0)
    return { load, capa, qty, rate: capa ? load / capa : 0 }
  }
  return (
    <section className="rounded-xl border">
      <h2 className="border-b px-4 py-3 font-semibold">{title}</h2>
      {table.rows.length === 0 ? (
        <p className="p-4 text-sm text-muted-foreground">{unit}이(가) 아직 없어요. 왼쪽 탭에서 추가해 주세요.</p>
      ) : (
        <div className="max-h-[70vh] overflow-auto">
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th className={cn(th, "left-0 z-20")}>{unit}</th>
                {table.weeks.map((w) => (
                  <th key={w} className={cn(th, "text-right")}>
                    {weekLabel(w)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((r) => (
                <tr key={r.id}>
                  <td className={cn(td, "sticky left-0 bg-background font-medium")}>
                    {r.name}
                    {r.sub && <span className="ml-1 text-xs text-muted-foreground">({r.sub})</span>}
                  </td>
                  {table.weeks.map((w) => (
                    <Cell key={w} c={r.cells[w]} />
                  ))}
                </tr>
              ))}
              {totalRow && (
                <tr className="font-semibold">
                  <td className={cn(td, "sticky left-0 bg-muted")}>합계</td>
                  {table.weeks.map((w) => (
                    <Cell key={w} c={total(w)} />
                  ))}
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

/** 선택한 주차의 부하 vs CAPA 막대 그래프 */
export function LoadBars({ table, title }: { table: LoadTable; title: string }) {
  const [week, setWeek] = useState(table.weeks[0])
  const w = table.weeks.includes(week) ? week : table.weeks[0]
  if (!w || table.rows.length === 0) return null
  const max = Math.max(1, ...table.rows.map((r) => Math.max(r.cells[w].load, r.cells[w].capa)))
  return (
    <section className="rounded-xl border p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        <div className="flex flex-wrap gap-1">
          {table.weeks.map((x) => (
            <button
              type="button"
              key={x}
              onClick={() => setWeek(x)}
              className={cn("rounded-full border px-2.5 py-0.5 text-xs", x === w ? "bg-primary text-primary-foreground" : "hover:bg-muted")}
            >
              {weekLabel(x)}
            </button>
          ))}
        </div>
      </div>
      <div className="space-y-1.5">
        {table.rows.map((r, i) => {
          const c = r.cells[w]
          const tone = rateTone(c.rate)
          return (
            <div key={r.id} className="grid grid-cols-[7.5rem_1fr_4rem] items-center gap-2 text-sm">
              <span className="truncate font-medium">
                {r.name}
                {r.sub && <span className="ml-1 text-xs font-normal text-muted-foreground">({r.sub})</span>}
              </span>
              <div className="relative h-5 rounded bg-muted/60">
                <div className="absolute inset-y-0 left-0 rounded border border-dashed border-foreground/30" style={{ width: `${(c.capa / max) * 100}%` }} />
                <motion.div
                  className={cn("absolute inset-y-0.5 left-0 rounded-sm", tone.bar)}
                  initial={{ width: 0 }}
                  animate={{ width: `${(c.load / max) * 100}%` }}
                  transition={{ duration: 0.5, delay: i * 0.02 }}
                />
              </div>
              <span className={cn("text-right font-semibold tabular-nums", tone.text)}>{fmt(c.rate * 100)}%</span>
            </div>
          )
        })}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">색 막대 = 필요시간, 점선 = 가용시간(CAPA). 85% 이상 주황, 100% 초과 빨강.</p>
    </section>
  )
}
