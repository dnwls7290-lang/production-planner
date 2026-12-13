import { motion } from "motion/react"
import { flushSync } from "react-dom"
import { useCallback, useEffect, useMemo, useState } from "react"
import { machineLoad, tonnageLoad, weeklyHours } from "@/planner/calc"
import { readSheetTable, sampleSheet, sheetToPlanner, type PlanSheet } from "@/planner/sheet"
import { usePlannerData } from "@/planner/store"
import { useUndo } from "@/planner/useUndo"
import type { PlannerData } from "@/planner/types"
import { LoadBars, LoadMatrix } from "@/planner/ui/LoadView"
import { SheetGrid } from "@/planner/ui/SheetGrid"
import { MachinesTable, SettingsForm } from "@/planner/ui/MasterTables"
import { ImportExcel } from "@/planner/ui/ImportExcel"
import { ImportStock } from "@/planner/ui/ImportStock"
import { ImportDelivery } from "@/planner/ui/ImportDelivery"
import { isoWeek, nextWeek, weekLabel } from "@/planner/weeks"
import { TonnageSummary } from "@/planner/ui/SummaryTable"
import { PrintReport } from "@/planner/ui/PrintReport"
import { Button } from "@/planner/ui/fields"
import { cn } from "@/lib/utils"

const TABS = [
  { id: "result", label: "주간 CAPA 결과" },
  { id: "sheet", label: "사출계획표 입력" },
  { id: "machines", label: "설비" },
  { id: "settings", label: "근무조건" },
] as const
type Tab = (typeof TABS)[number]["id"]

export default function App() {
  const [data, setData, reset] = usePlannerData()
  const [tab, setTab] = useState<Tab>("result")
  const [confirmReset, setConfirmReset] = useState(false)
  const [notice, setNotice] = useState<{ text: string; warnings: string[] } | null>(null)

  // 처음 열면 예시 표를 만들어 둠
  useEffect(() => {
    if (!data.sheet) setData((d) => (d.sheet ? d : { ...d, sheet: sampleSheet(d) }))
  }, [data.sheet, setData])
  const sheet = data.sheet ?? EMPTY_SHEET
  const setSheet = (f: (s: PlanSheet) => PlanSheet) => setData((d) => ({ ...d, sheet: f(d.sheet ?? EMPTY_SHEET) }))
  const history = useUndo(
    data.sheet,
    useCallback((s: PlanSheet) => setData((d) => ({ ...d, sheet: s })), [setData]),
  )
  /** 표 → 계산용 데이터 (설비·품번·주차별 생산수량) */
  const eff = useMemo(() => sheetToPlanner(sheet, data), [sheet, data])
  const weeks = useMemo(() => eff.weeks ?? [], [eff])
  const machines = useMemo(() => machineLoad(eff, weeks), [eff, weeks])
  const tonnage = useMemo(() => tonnageLoad(machines), [machines])
  // 인쇄용: 오늘 기준 지난주 + 이번 주
  const [printWeeks, setPrintWeeks] = useState(recentWeeks)
  useEffect(() => {
    // Ctrl+P로 인쇄해도 그날 기준 주차로 맞춤
    const before = () => setPrintWeeks(recentWeeks())
    window.addEventListener("beforeprint", before)
    return () => window.removeEventListener("beforeprint", before)
  }, [])
  const printMachines = useMemo(() => machineLoad(eff, printWeeks), [eff, printWeeks])
  const printTonnage = useMemo(() => tonnageLoad(printMachines), [printMachines])
  const over = machines.rows.filter((r) => weeks.some((w) => r.cells[w].rate > 1)).length
  // 설비 탭: 표에서 나온 설비 목록을 보여주고, 바꾼 톤수·가동률은 이름으로 저장
  const setMachines = (f: (d: PlannerData) => PlannerData) =>
    setData((d) => {
      const next = f(sheetToPlanner(d.sheet ?? EMPTY_SHEET, d))
      const changed = new Map(next.machines.map((m) => [m.name, m]))
      const kept = d.machines.filter((m) => !changed.has(m.name))
      return { ...d, machines: [...kept, ...next.machines], settings: next.settings }
    })

  return (
    <>
    <main className="mx-auto flex min-h-svh w-full max-w-7xl flex-col gap-5 p-4 md:p-8 print:hidden">
      <header className="flex flex-wrap items-end gap-3">
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mr-auto">
          <h1 className="text-2xl font-semibold">사출 주간 CAPA 계산기</h1>
          <p className="text-sm text-muted-foreground">
            사출계획표에 주간·야간 생산수량을 넣으면 설비별 주간 부하율이 자동 계산돼요 · 주간 근무 {weeklyHours(data.settings)}h, 가동률 {data.settings.efficiency}%
          </p>
        </motion.div>
        <ImportExcel
          onImport={(ws) => {
            const next = readSheetTable(ws)
            setData((d) => ({ ...d, sheet: next, machines: d.isSample ? [] : d.machines, isSample: false }))
            const e = sheetToPlanner(next, { ...data, machines: data.isSample ? [] : data.machines })
            const out = e.machines.filter((m) => m.excluded)
            setNotice({
              text:
                `'${ws.name}' 시트의 표를 그대로 옮겼어요: ${next.rows.length}행, 설비 ${e.machines.length - out.length}대, ${dayLabel(next.dates[0])}~${dayLabel(next.dates[next.dates.length - 1])}.` +
                (out.length ? ` ${out.map((m) => m.name).join(", ")}는 CAPA 계산에서 뺐어요.` : ""),
              warnings: [],
            })
            setTab("sheet")
          }}
        />
        <ImportDelivery
          data={eff}
          onImport={(m) => {
            const labels = m.weeks.map((w) => `W${Number(w.slice(6))}`)
            setSheet((s) => ({
              ...s,
              orderWeeks: labels,
              rows: s.rows.map((r) => ({ ...r, order: m.weeks.map((w) => m.plan.filter((x) => x.productId === r.id && x.week === w).reduce((t, x) => t + x.qty, 0) || null) })),
            }))
            setNotice({
              text: `납품계획 '${m.sheet}'의 ${weekLabel(m.weeks[0])}~${weekLabel(m.weeks[m.weeks.length - 1])} 납품수량을 표의 ORDER 칸에 넣었어요 (품번 ${m.matched.length}개).${m.unmatched.length ? ` 표에 없는 품번 ${m.unmatched.length}개는 뺐어요.` : ""} CAPA는 표의 주간·야간 생산수량으로 계산해요.`,
              warnings: [
                ...m.unmatched.map((u) => `표에 없음: ${u.code} ${u.name} (${u.qty.toLocaleString("ko-KR")}개)`),
                ...m.matched.filter((x) => x.by !== "code").map((x) => `${x.code} → ${x.products.join(", ")} (${x.by === "fg" ? "완제품 코드" : x.by === "alias" ? "납품 품번" : "품번 앞부분"}로 연결)`),
              ],
            })
            setTab("sheet")
          }}
        />
        <ImportStock
          data={eff}
          onImport={(m) => {
            setSheet((s) => ({ ...s, rows: s.rows.map((r) => (m.stock.has(r.id) ? { ...r, stock: m.stock.get(r.id)! } : r)) }))
            const byFg = m.matched.filter((x) => x.by === "fg").length
            setNotice({
              text: `재고 파일 '${m.sheet}' 시트에서 품번 ${m.matched.length}개의 재고를 표의 TỒN KHO 칸에 넣었어요${byFg ? ` (그중 ${byFg}개는 완제품 코드로 찾음)` : ""}.${m.manual.length ? ` 완제품 코드가 겹치는 ${m.manual.length}개는 0으로 뒀으니 직접 입력해 주세요.` : ""}${m.missing.length ? ` ${m.missing.length}개는 재고 파일에 없어 그대로 뒀어요.` : ""}`,
              warnings: [
                ...m.manual.map((x) => `직접 입력 필요 (완제품 코드 ${x.fgCode}를 여러 품번이 같이 씀): ${x.code}`),
                ...m.missing.map((c) => `재고 파일에 없는 품번: ${c}`),
                ...m.matched.filter((x) => x.by === "fg").map((x) => `${x.code}: 완제품 코드 재고 ${x.stock.toLocaleString("ko-KR")}개를 사용`),
              ],
            })
            setTab("sheet")
          }}
        />
        <Button
          variant="outline"
          onClick={() => {
            if (!confirmReset) return setConfirmReset(true)
            reset()
            setNotice(null)
            setConfirmReset(false)
          }}
          onBlur={() => setConfirmReset(false)}
          className={cn(confirmReset && "border-red-500 text-red-600")}
        >
          {confirmReset ? "정말 지울까요? 한 번 더 누르세요" : "예시 데이터로 초기화"}
        </Button>
      </header>

      {notice && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm" role="status">
          <div className="flex items-start gap-2">
            <p className="mr-auto">✅ {notice.text}</p>
            <button type="button" className="text-muted-foreground" onClick={() => setNotice(null)} aria-label="닫기">
              ×
            </button>
          </div>
          {notice.warnings.length > 0 && (
            <details className="mt-1 text-xs text-muted-foreground">
              <summary>확인할 것 {notice.warnings.length}건</summary>
              <ul className="mt-1 list-disc pl-5">
                {notice.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}

      <nav className="flex flex-wrap gap-1 border-b">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm",
              tab === t.id ? "border-primary font-semibold" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
            {t.id === "result" && over > 0 && <span className="ml-1.5 rounded-full bg-red-500 px-1.5 text-xs text-white">{over}</span>}
          </button>
        ))}
      </nav>

      {tab === "result" && (
        <div className="grid gap-5">
          <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-muted/40 px-4 py-2.5 text-sm">
            <span className="mr-auto text-muted-foreground">지난주·이번 주({printWeeks.map(weekLabel).join(", ")}) 톤수별 요약, 호기별 부하율, 확인할 설비를 A4 한 장으로 뽑아요.</span>
            <Button
              onClick={() => {
                flushSync(() => setPrintWeeks(recentWeeks()))
                window.print()
              }}
            >🖨️ A4 요약 인쇄</Button>
          </div>
          <TonnageSummary tonnage={tonnage} machines={machines} efficiency={data.settings.efficiency} />
          <div className="grid gap-5 lg:grid-cols-2">
            <LoadBars table={machines} title="설비별 부하 vs CAPA" />
            <LoadBars table={tonnage} title="톤수별 평균 부하 vs CAPA (설비 1대 평균)" />
          </div>
          <LoadMatrix table={machines} title="설비별 주간 부하율" unit="설비" />
          <p className="text-xs text-muted-foreground">
            계산 방법: 사출계획표의 주간·야간 수량을 주차별로 더해 쇼트 수(수량 ÷ 캐비티) × C/T로 설비 사용시간을 구해요. C/T 칸이 빈 행은 위 행과 같은 금형에서 동시에 나오는 품번이라 시간을 따로 더하지 않아요.
          </p>
        </div>
      )}
      {tab === "sheet" && <SheetGrid sheet={sheet} onChange={setSheet} history={history} />}
      {tab === "machines" && <MachinesTable data={eff} setData={setMachines} fromSheet />}
      {tab === "settings" && <SettingsForm data={data} setData={setData} fromSheet />}
    </main>
    <div className="hidden print:block">
      <PrintReport
        machines={printMachines}
        tonnage={printTonnage}
        hours={weeklyHours(data.settings)}
        efficiency={data.settings.efficiency}
        source={sheet.source}
      />
    </div>
    </>
  )
}

/** 오늘 기준 지난주 + 이번 주 */
function recentWeeks() {
  const cur = isoWeek(new Date())
  return [nextWeek(cur, -1), cur]
}

const EMPTY_SHEET: PlanSheet = { source: "", dates: [], orderWeeks: [], rows: [] }
const dayLabel = (d?: string) => (d ? `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}` : "")
