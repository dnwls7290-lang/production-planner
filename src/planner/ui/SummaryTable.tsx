import { useState } from "react"
import type { LoadTable } from "../calc"
import { weekLabel } from "../weeks"
import { cn } from "@/lib/utils"
import { Button, fmt, td, th } from "./fields"
import { rateTone } from "./LoadView"

/**
 * 톤수별 평균 부하율 요약표 (보고용)
 * 행 = 톤수, 열 = 주차, 칸 = 부하율. 아래에 주차별 100% 넘는 설비를 적음
 */
export function TonnageSummary({ tonnage, machines, efficiency }: { tonnage: LoadTable; machines: LoadTable; efficiency: number }) {
  const [copied, setCopied] = useState(false)
  const weeks = tonnage.weeks
  const pct = (r: number) => (Number.isFinite(r) ? `${fmt(r * 100)}%` : "∞")
  const over = weeks
    .map((w) => ({
      w,
      list: machines.rows.filter((r) => r.cells[w].rate > 1).map((r) => `${r.name}(${pct(r.cells[w].rate)})`),
    }))
    .filter((x) => x.list.length)

  // 평균은 계획이 있는 주차만 (부하가 하나도 없는 주차는 평균을 끌어내리므로 뺌)
  const activeWeeks = weeks.filter((w) => machines.rows.some((r) => r.cells[w].load > 0))
  const avgRate = (cells: (w: string) => { load: number; capa: number }) => {
    let load = 0
    let capa = 0
    for (const w of activeWeeks) {
      load += cells(w).load
      capa += cells(w).capa
    }
    return capa ? load / capa : 0
  }
  const totalCell = (w: string) => {
    const load = machines.rows.reduce((s, r) => s + r.cells[w].load, 0)
    const capa = machines.rows.reduce((s, r) => s + r.cells[w].capa, 0)
    return { load: load / Math.max(machines.rows.length, 1), capa: capa / Math.max(machines.rows.length, 1), rate: capa ? load / capa : 0 }
  }
  const rows = [
    ...tonnage.rows.map((r) => ({ id: r.id, name: r.name, sub: r.sub ?? "", cell: (w: string) => r.cells[w], total: false })),
    { id: "all", name: "전체 평균", sub: `${machines.rows.length}대`, cell: totalCell, total: true },
  ]

  const copy = async () => {
    // 엑셀에 바로 붙여넣을 수 있게 탭으로 구분
    const lines = [
      ["톤수", "대수", ...weeks.map(weekLabel), "주차 평균"].join("\t"),
      ...rows.map((r) => [r.name, r.sub, ...weeks.map((w) => pct(r.cell(w).rate)), pct(avgRate(r.cell))].join("\t")),
    ]
    try {
      await navigator.clipboard.writeText(lines.join("\n"))
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <section className="rounded-xl border">
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <div className="mr-auto">
          <h2 className="font-semibold">톤수별 평균 부하율</h2>
          <p className="text-xs text-muted-foreground">설비 1대 평균 · 가동률 {efficiency}% 기준 · 85% 이상 주황, 100% 초과 빨강</p>
        </div>
        <Button variant="outline" onClick={copy}>
          {copied ? "복사했어요 ✓" : "엑셀로 복사"}
        </Button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-0 text-sm" data-testid="tonnage-summary">
          <thead>
            <tr>
              <th className={th}>톤수</th>
              <th className={cn(th, "text-right")}>대수</th>
              {weeks.map((w) => (
                <th key={w} className={cn(th, "text-right")}>
                  {weekLabel(w)}
                </th>
              ))}
              <th className={cn(th, "border-l text-right")} title={`계획이 있는 주차(${activeWeeks.map(weekLabel).join("·")}) 평균`}>
                주차 평균
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={cn(r.total && "[&>td]:border-t-2 [&>td]:border-t-foreground/15 [&>td]:bg-muted/50 font-semibold")}>
                <td className={cn(td, "py-2 font-medium")}>{r.name}</td>
                <td className={cn(td, "text-right text-muted-foreground")}>{r.sub}</td>
                {[...weeks, "avg"].map((w) => {
                  const c = w === "avg" ? { load: 0, capa: 0, rate: avgRate(r.cell) } : r.cell(w)
                  const tone = rateTone(c.rate)
                  return (
                    <td
                      key={w}
                      className={cn(td, "text-right text-base tabular-nums", !r.total && tone.cell, tone.text, c.rate > 1 && "font-bold", w === "avg" && "border-l font-semibold")}
                      title={w === "avg" ? "계획이 있는 주차 평균" : `1대 평균 필요 ${fmt(c.load, 1)}h / CAPA ${fmt(c.capa, 1)}h`}
                    >
                      {pct(c.rate)}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {over.length > 0 && (
        <ul className="space-y-0.5 px-4 py-3 text-sm">
          {over.map(({ w, list }) => (
            <li key={w}>
              <span className="font-medium">{weekLabel(w)} 초과:</span> <span className="text-red-600 dark:text-red-400">{list.join(", ")}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
