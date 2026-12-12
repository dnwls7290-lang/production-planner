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

  const copy = async () => {
    // 엑셀에 바로 붙여넣을 수 있게 탭으로 구분
    const lines = [
      ["톤수", "대수", ...weeks.map(weekLabel)].join("\t"),
      ...tonnage.rows.map((r) => [r.name, r.sub ?? "", ...weeks.map((w) => pct(r.cells[w].rate))].join("\t")),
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
            </tr>
          </thead>
          <tbody>
            {tonnage.rows.map((r) => (
              <tr key={r.id}>
                <td className={cn(td, "py-2 font-medium")}>{r.name}</td>
                <td className={cn(td, "text-right text-muted-foreground")}>{r.sub}</td>
                {weeks.map((w) => {
                  const c = r.cells[w]
                  const tone = rateTone(c.rate)
                  return (
                    <td
                      key={w}
                      className={cn(td, "text-right text-base tabular-nums", tone.cell, tone.text, c.rate > 1 && "font-bold")}
                      title={`1대 평균 필요 ${fmt(c.load, 1)}h / CAPA ${fmt(c.capa, 1)}h`}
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
