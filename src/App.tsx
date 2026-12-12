import { motion } from "motion/react"
import { useMemo, useState } from "react"
import { machineLoad, processLoad, tonnageLoad, weeklyHours } from "@/planner/calc"
import { productionPlan, productionRows } from "@/planner/production"
import { usePlannerData } from "@/planner/store"
import { upcomingWeeks } from "@/planner/weeks"
import { LoadBars, LoadMatrix } from "@/planner/ui/LoadView"
import { PlanInput } from "@/planner/ui/PlanInput"
import { MachinesTable, ProcessesTable, ProductsTable, SettingsForm } from "@/planner/ui/MasterTables"
import { ImportExcel, applyImport, importSummary } from "@/planner/ui/ImportExcel"
import { ImportStock } from "@/planner/ui/ImportStock"
import { ImportDelivery } from "@/planner/ui/ImportDelivery"
import { weekLabel } from "@/planner/weeks"
import { TonnageSummary } from "@/planner/ui/SummaryTable"
import { Button } from "@/planner/ui/fields"
import { cn } from "@/lib/utils"

const TABS = [
  { id: "result", label: "주간 CAPA 결과" },
  { id: "plan", label: "납품계획 입력" },
  { id: "products", label: "제품·금형" },
  { id: "machines", label: "설비" },
  { id: "processes", label: "공정" },
  { id: "settings", label: "근무조건" },
] as const
type Tab = (typeof TABS)[number]["id"]

export default function App() {
  const [data, setData, reset] = usePlannerData()
  const [tab, setTab] = useState<Tab>("result")
  const [confirmReset, setConfirmReset] = useState(false)
  const [notice, setNotice] = useState<{ text: string; warnings: string[] } | null>(null)

  const weeks = data.weeks?.length ? data.weeks : upcomingWeeks(4)
  const setWeeks = (w: string[]) => setData((d) => ({ ...d, weeks: w }))
  const prodPlan = useMemo(() => productionPlan(data, weeks), [data, weeks])
  const qtyRows = useMemo(() => productionRows(data, prodPlan), [data, prodPlan])
  const machines = useMemo(() => machineLoad(data, weeks, qtyRows), [data, weeks, qtyRows])
  const processes = useMemo(() => processLoad(data, weeks, qtyRows), [data, weeks, qtyRows])
  const tonnage = useMemo(() => tonnageLoad(machines), [machines])
  const byDelivery = data.settings.basis === "delivery"
  const over = machines.rows.filter((r) => weeks.some((w) => r.cells[w].rate > 1)).length

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-7xl flex-col gap-5 p-4 md:p-8">
      <header className="flex flex-wrap items-end gap-3">
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mr-auto">
          <h1 className="text-2xl font-semibold">사출 주간 CAPA 계산기</h1>
          <p className="text-sm text-muted-foreground">
            납품계획을 넣으면 설비·공정별 주간 부하율이 자동 계산돼요 · 주간 근무 {weeklyHours(data.settings)}h, 가동률 {data.settings.efficiency}% ·{" "}
            {byDelivery ? "납품수량 그대로 생산" : `${data.settings.leadWeeks ?? 1}주 앞 납품분 선행생산 + 안전재고`}
          </p>
        </motion.div>
        <ImportDelivery
          data={data}
          onImport={(m) => {
            setData((d) => ({ ...d, plan: m.plan, weeks: m.weeks }))
            const linked = m.matched.length
            setNotice({
              text: `납품계획 '${m.sheet}'에서 ${weekLabel(m.weeks[0])}~${weekLabel(m.weeks[m.weeks.length - 1])} 납품수량을 품번 ${linked}개에 넣었어요 (C/T·캐비티·설비는 그대로).${m.unmatched.length ? ` 제품 목록에 없는 납품 품번 ${m.unmatched.length}개는 뺐어요.` : ""}`,
              warnings: [
                ...m.unmatched.map((u) => `제품 목록에 없음: ${u.code} ${u.name} (${u.qty.toLocaleString("ko-KR")}개) — 사출품이면 제품·금형 탭의 '납품 품번'에 적어 주세요`),
                ...m.matched.filter((x) => x.by !== "code").map((x) => `${x.code} → ${x.products.join(", ")} (${x.by === "fg" ? "완제품 코드" : x.by === "alias" ? "납품 품번" : "품번 앞부분"}로 연결)`),
                ...m.skipped.map((c) => `CAPA 계산에서 뺀 설비의 품번이라 건너뜀: ${c}`),
              ],
            })
            setTab("plan")
          }}
        />
        <ImportExcel
          onImport={(r) => {
            const next = applyImport(data, r)
            setData(next)
            setNotice({ text: importSummary(r, next), warnings: r.warnings })
            setTab("plan")
          }}
        />
        <ImportStock
          data={data}
          onImport={(m) => {
            setData((d) => ({ ...d, products: d.products.map((p) => (m.stock.has(p.id) ? { ...p, stock: m.stock.get(p.id) } : p)) }))
            const byFg = m.matched.filter((x) => x.by === "fg").length
            setNotice({
              text: `재고 파일 '${m.sheet}' 시트에서 품번 ${m.matched.length}개의 현재고를 넣었어요${byFg ? ` (그중 ${byFg}개는 완제품 코드로 찾음)` : ""}.${m.manual.length ? ` 완제품 코드가 겹치는 ${m.manual.length}개는 0으로 뒀으니 직접 입력해 주세요.` : ""}${m.missing.length ? ` ${m.missing.length}개는 재고 파일에 없어 그대로 뒀어요.` : ""}`,
              warnings: [
                ...m.manual.map((x) => `직접 입력 필요 (완제품 코드 ${x.fgCode}를 여러 품번이 같이 씀): ${x.code}`),
                ...m.missing.map((c) => `재고 파일에 없는 품번: ${c}`),
                ...m.matched.filter((x) => x.by === "fg").map((x) => `${x.code}: 완제품 코드 재고 ${x.stock.toLocaleString("ko-KR")}개를 사용`),
              ],
            })
            setTab("plan")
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
          <TonnageSummary tonnage={tonnage} machines={machines} efficiency={data.settings.efficiency} />
          <div className="grid gap-5 lg:grid-cols-2">
            <LoadBars table={machines} title="설비별 부하 vs CAPA" />
            <div className="grid content-start gap-5">
              <LoadBars table={tonnage} title="톤수별 평균 부하 vs CAPA (설비 1대 평균)" />
              <LoadBars table={processes} title="공정별 부하 vs CAPA" />
            </div>
          </div>
          <LoadMatrix table={machines} title="설비별 주간 부하율" unit="설비" />
          <LoadMatrix table={processes} title="공정별 주간 부하율" unit="공정" />
        </div>
      )}
      {tab === "plan" && <PlanInput data={data} setData={setData} weeks={weeks} setWeeks={setWeeks} prodPlan={prodPlan} />}
      {tab === "products" && <ProductsTable data={data} setData={setData} />}
      {tab === "machines" && <MachinesTable data={data} setData={setData} />}
      {tab === "processes" && <ProcessesTable data={data} setData={setData} />}
      {tab === "settings" && <SettingsForm data={data} setData={setData} />}
    </main>
  )
}
