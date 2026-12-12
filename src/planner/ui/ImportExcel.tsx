import { useRef, useState } from "react"
import type { Worksheet } from "exceljs"
import { readPlanSheet, readPlanWorkbook, type ImportResult } from "../excel"
import { withDefaultTonnage } from "../plant"
import type { PlannerData } from "../types"
import { weekLabel } from "../weeks"
import { Button } from "./fields"

/** 사출계획표 엑셀 불러오기 */
export function ImportExcel({ onImport }: { onImport: (r: ImportResult) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [sheets, setSheets] = useState<Worksheet[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const use = (ws: Worksheet) => {
    try {
      onImport(readPlanSheet(ws))
      setSheets([])
      setError(null)
    } catch (e) {
      setError(`'${ws.name}' 시트: ${(e as Error).message}`)
    }
  }

  return (
    <div className="relative">
      <input
        ref={input}
        type="file"
        accept=".xlsx"
        className="hidden"
        data-testid="excel-input"
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ""
          if (!f) return
          setBusy(true)
          setError(null)
          try {
            const list = await readPlanWorkbook(await f.arrayBuffer())
            if (list.length === 1) use(list[0])
            else setSheets(list)
          } catch (err) {
            setError(`엑셀을 읽지 못했어요: ${(err as Error).message}`)
          } finally {
            setBusy(false)
          }
        }}
      />
      <Button variant="outline" onClick={() => input.current?.click()} disabled={busy}>
        {busy ? "읽는 중…" : "📂 사출계획표(기준정보) 불러오기"}
      </Button>
      {sheets.length > 1 && (
        <div className="absolute right-0 z-30 mt-2 w-64 rounded-lg border bg-background p-3 shadow-lg">
          <p className="mb-2 text-sm font-medium">어느 시트를 불러올까요?</p>
          <div className="flex flex-wrap gap-1.5">
            {sheets.map((ws, i) => (
              <Button key={ws.name} variant={i === sheets.length - 1 ? "default" : "outline"} className="h-8" onClick={() => use(ws)}>
                {ws.name}
              </Button>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">보통 가장 최근 업데이트한 시트(맨 오른쪽)를 고르면 돼요.</p>
          <Button variant="ghost" className="mt-1 h-7" onClick={() => setSheets([])}>
            취소
          </Button>
        </div>
      )}
      {error && <p className="absolute right-0 mt-2 w-72 rounded-md bg-red-500/10 p-2 text-xs text-red-600">{error}</p>}
    </div>
  )
}

/** 불러온 결과를 기존 데이터에 반영 (공정·근무조건은 유지, 설비 톤수/가동률은 같은 이름이면 유지) */
export function applyImport(d: PlannerData, r: ImportResult): PlannerData {
  const old = new Map(d.isSample ? [] : d.machines.map((m) => [m.name, m]))
  const oldProducts = new Map(d.isSample ? [] : d.products.map((p) => [p.code, p]))
  return {
    ...d,
    machines: withDefaultTonnage(r.machines.map((m) => ({ ...m, tonnage: old.get(m.name)?.tonnage ?? 0, efficiency: old.get(m.name)?.efficiency, excluded: old.get(m.name)?.excluded }))),
    products: r.products.map((p) => ({
      ...p,
      routing: oldProducts.get(p.code)?.routing ?? [],
      safetyStock: oldProducts.get(p.code)?.safetyStock,
      deliveryCode: oldProducts.get(p.code)?.deliveryCode,
    })),
    plan: r.plan,
    weeks: [...new Set(r.plan.map((x) => x.week))].sort(),
    processes: d.isSample ? [] : d.processes,
    settings: d.isSample ? { ...d.settings, daysPerWeek: 7, shiftsPerDay: 2, hoursPerShift: 12 } : d.settings,
    isSample: false,
  }
}

export function importSummary(r: ImportResult, d: PlannerData) {
  const weeks = [...new Set(r.plan.map((x) => x.week))].sort()
  const out = d.machines.filter((m) => m.excluded)
  const outIds = new Set(out.map((m) => m.id))
  const used = d.machines.length - out.length
  const products = d.products.filter((p) => !outIds.has(p.machineId)).length
  return (
    `'${r.sheet}' 시트에서 설비 ${used}대, 품번 ${products}개, 납품계획 ${weeks.map(weekLabel).join("·")}를 불러왔어요.` +
    (r.orderWeeks.length ? ` ${r.orderWeeks.map(weekLabel).join("·")}는 일일 칸이 없어 ORDER 열 수량을 썼어요.` : "") +
    (out.length ? ` ${out.map((m) => m.name).join(", ")}는 CAPA 계산에서 뺐어요 (설비 탭에서 다시 넣을 수 있어요).` : "")
  )
}
