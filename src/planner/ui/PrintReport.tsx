import { Fragment, useState } from "react"
import type { LoadCell, LoadTable } from "../calc"
import { weekLabel } from "../weeks"
import { fmt } from "./fields"

/**
 * A4 한 장 인쇄용 주간 CAPA 요약 (화면에는 안 보이고 인쇄할 때만 나옴)
 */
export function PrintReport({
  machines,
  tonnage,
  hours,
  efficiency,
  source,
}: {
  machines: LoadTable
  tonnage: LoadTable
  hours: number
  efficiency: number
  source: string
}) {
  const weeks = machines.weeks
  // 평균은 계획이 있는 주차만
  const active = weeks.filter((w) => machines.rows.some((r) => r.cells[w].load > 0))
  const avg = (cell: (w: string) => LoadCell) => {
    let load = 0
    let capa = 0
    for (const w of active) {
      load += cell(w).load
      capa += cell(w).capa
    }
    return { load, capa, rate: capa ? load / capa : 0, qty: 0 }
  }
  const allCell = (w: string): LoadCell => {
    const n = Math.max(machines.rows.length, 1)
    const load = machines.rows.reduce((s, r) => s + r.cells[w].load, 0)
    const capa = machines.rows.reduce((s, r) => s + r.cells[w].capa, 0)
    return { load: load / n, capa: capa / n, rate: capa ? load / capa : 0, qty: 0 }
  }
  const pct = (r: number) => (Number.isFinite(r) ? `${fmt(r * 100)}%` : "∞")
  const tone = (r: number) => (r > 1 ? "#b91c1c" : r >= 0.85 ? "#c2410c" : "#111")
  const bg = (r: number) => (r > 1 ? "#fee2e2" : r >= 0.85 ? "#ffedd5" : "transparent")
  // 주차의 월~일 날짜
  const range = (w: string) => {
    const [y, n] = w.split("-W").map(Number)
    const jan4 = new Date(y, 0, 4)
    const mon = new Date(y, 0, 4 - ((jan4.getDay() || 7) - 1) + (n - 1) * 7)
    const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6)
    return `${mon.getMonth() + 1}/${mon.getDate()}~${sun.getMonth() + 1}/${sun.getDate()}`
  }
  const [today] = useState(() => new Date())
  const printed = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`
  // 85% 이상인 주가 있는 설비 (100% 초과가 있으면 빨강)
  const check = machines.rows
    .map((r) => ({ name: r.name, sub: r.sub, cells: active.filter((w) => r.cells[w].rate >= 0.85).map((w) => ({ w, rate: r.cells[w].rate })) }))
    .filter((x) => x.cells.length)
    .sort((a, b) => Math.max(...b.cells.map((c) => c.rate)) - Math.max(...a.cells.map((c) => c.rate)))

  const th: React.CSSProperties = { border: "1px solid #999", background: "#eee", padding: "3px 6px", fontWeight: 600, textAlign: "center" }
  const td: React.CSSProperties = { border: "1px solid #999", padding: "3px 6px" }
  const rateCell = (c: LoadCell, detail = false) => (
    <td style={{ ...td, textAlign: "right", color: tone(c.rate), background: bg(c.rate), fontWeight: c.rate > 1 ? 700 : 400 }}>
      {c.load > 0 || c.capa > 0 ? pct(c.rate) : "-"}
      {detail && c.load > 0 && <div style={{ fontSize: 8, color: "#555", fontWeight: 400 }}>{fmt(c.load, 1)}/{fmt(c.capa, 0)}h</div>}
    </td>
  )

  return (
    <div className="print-report" data-testid="print-report" style={{ color: "#111", fontSize: 10, lineHeight: 1.35, fontFamily: "inherit" }}>
      <div style={{ display: "flex", alignItems: "flex-end", borderBottom: "2px solid #111", paddingBottom: 4, marginBottom: 8 }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 18, fontWeight: 700 }}>사출 주간 CAPA 요약</div>
          <div>
            {weeks.map((w) => `${weekLabel(w)} (${range(w)})`).join(" · ")}{source ? ` · 계획표 ${source}` : ""}
          </div>
        </div>
        <div style={{ textAlign: "right", fontSize: 9 }}>
          출력일 {printed}
          <br />
          설비 1대 주간 CAPA = {fmt(hours)}h × 가동률 {efficiency}% = {fmt((hours * efficiency) / 100, 1)}h
        </div>
      </div>

      <div style={{ fontWeight: 700, fontSize: 12, margin: "6px 0 3px" }}>1. 톤수별 평균 부하율 (설비 1대 평균)</div>
      <table style={{ borderCollapse: "collapse", width: "100%" }}>
        <thead>
          <tr>
            <th style={th}>톤수</th>
            <th style={th}>대수</th>
            {weeks.map((w) => (
              <th key={w} style={th}>
                {weekLabel(w)}
              </th>
            ))}
            <th style={th}>주차 평균</th>
          </tr>
        </thead>
        <tbody>
          {tonnage.rows.map((r) => (
            <tr key={r.id}>
              <td style={{ ...td, fontWeight: 600 }}>{r.name}</td>
              <td style={{ ...td, textAlign: "right" }}>{r.sub}</td>
              {weeks.map((w) => (
                <Fragment key={w}>{rateCell(r.cells[w], true)}</Fragment>
              ))}
              {rateCell(avg((w) => r.cells[w]))}
            </tr>
          ))}
          <tr style={{ fontWeight: 700 }}>
            <td style={{ ...td, background: "#f5f5f5" }}>전체 평균</td>
            <td style={{ ...td, textAlign: "right", background: "#f5f5f5" }}>{machines.rows.length}대</td>
            {weeks.map((w) => (
              <Fragment key={w}>{rateCell(allCell(w))}</Fragment>
            ))}
            {rateCell(avg(allCell))}
          </tr>
        </tbody>
      </table>

      <div style={{ fontWeight: 700, fontSize: 12, margin: "10px 0 3px" }}>2. 호기별 부하율</div>
      <table style={{ borderCollapse: "collapse", width: "100%" }}>
        <thead>
          <tr>
            <th style={th}>호기</th>
            {weeks.map((w) => (
              <th key={w} style={th}>
                {weekLabel(w)} (필요/CAPA)
              </th>
            ))}
            <th style={th}>주차 평균</th>
            <th style={{ ...th, width: "28%" }}>평균 부하</th>
          </tr>
        </thead>
        <tbody>
          {machines.rows.map((r) => {
            const a = avg((w) => r.cells[w])
            return (
              <tr key={r.id}>
                <td style={{ ...td, fontWeight: 600, whiteSpace: "nowrap" }}>
                  {r.name} {r.tonnage ? <span style={{ fontWeight: 400, color: "#555" }}>({r.tonnage}T)</span> : null}
                </td>
                {weeks.map((w) => (
                  <Fragment key={w}>{rateCell(r.cells[w], true)}</Fragment>
                ))}
                {rateCell(a)}
                <td style={td}>
                  <div style={{ position: "relative", height: 9, background: "#eee" }}>
                    <div style={{ position: "absolute", inset: 0, width: `${Math.min(a.rate, 1.2) / 1.2 * 100}%`, background: a.rate > 1 ? "#dc2626" : a.rate >= 0.85 ? "#f97316" : "#64748b" }} />
                    <div style={{ position: "absolute", top: -2, bottom: -2, left: `${(1 / 1.2) * 100}%`, borderLeft: "1px dashed #111" }} />
                  </div>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <div style={{ fontSize: 8, color: "#555", marginTop: 2 }}>막대의 점선 = 100%. 85% 이상 주황, 100% 초과 빨강. 주차 평균은 생산계획이 있는 주차만 계산.</div>

      <div style={{ fontWeight: 700, fontSize: 12, margin: "10px 0 3px" }}>3. 확인할 설비</div>
      <ul style={{ margin: 0, paddingLeft: 16 }}>
        {check.map((x) => {
          const worst = Math.max(...x.cells.map((c) => c.rate))
          return (
            <li key={x.name} style={{ color: tone(worst) }}>
              <b>{x.name}</b>
              {x.sub ? ` (${x.sub})` : ""}: {x.cells.map((c) => `${weekLabel(c.w)} ${pct(c.rate)}`).join(", ")} — {worst > 1 ? "CAPA 초과" : "85% 이상"}
            </li>
          )
        })}
        {!check.length && <li>85% 넘는 설비 없음</li>}
      </ul>
    </div>
  )
}
