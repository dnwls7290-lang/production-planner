import type { Machine, PlannerData, Process, Product } from "../types"
import { newId } from "../store"
import { weeklyHours } from "../calc"
import { DEFAULT_DELIVERY_ALIAS } from "../plant"
import { cn } from "@/lib/utils"
import { Button, NumInput, TextInput, fmt, td, th } from "./fields"

type SetData = (f: (d: PlannerData) => PlannerData) => void

const patch = <T extends { id: string }>(list: T[], id: string, p: Partial<T>) => list.map((x) => (x.id === id ? { ...x, ...p } : x))

export function MachinesTable({ data, setData, fromSheet = false }: { data: PlannerData; setData: SetData; fromSheet?: boolean }) {
  const set = (id: string, p: Partial<Machine>) => setData((d) => ({ ...d, machines: patch(d.machines, id, p) }))
  return (
    <section className="rounded-xl border">
      <div className="flex items-center border-b px-4 py-3">
        <h2 className="mr-auto font-semibold">
          설비 (사출기)
          {fromSheet && <span className="ml-2 text-xs font-normal text-muted-foreground">사출계획표의 설비 칸에서 자동으로 만들어져요. 톤수·가동률·CAPA 포함 여부만 여기서 바꿔요.</span>}
        </h2>
        {!fromSheet && <Button
          variant="outline"
          onClick={() => setData((d) => ({ ...d, machines: [...d.machines, { id: newId(), name: `${d.machines.length + 1}호기`, tonnage: 0 }] }))}
        >
          + 설비 추가
        </Button>}
      </div>
      <table className="w-full border-separate border-spacing-0 text-sm">
        <thead>
          <tr>
            <th className={th}>CAPA 계산</th>
            <th className={th}>호기</th>
            <th className={th}>톤수(T)</th>
            <th className={th}>가동률(%) — 비우면 기본값 {data.settings.efficiency}%</th>
            <th className={th}>주간 CAPA(h)</th>
            <th className={th} />
          </tr>
        </thead>
        <tbody>
          {data.machines.map((m) => (
            <tr key={m.id} className={cn(m.excluded && "opacity-50")}>
              <td className={td}>
                <input type="checkbox" aria-label={`${m.name} CAPA 계산 포함`} checked={!m.excluded} onChange={(e) => set(m.id, { excluded: !e.target.checked })} />
              </td>
              <td className={td}>
                {fromSheet ? <span className="font-medium">{m.name}</span> : <TextInput value={m.name} onValue={(v) => set(m.id, { name: v })} />}
              </td>
              <td className={td}>
                <NumInput value={m.tonnage || undefined} onValue={(v) => set(m.id, { tonnage: v })} placeholder="-" />
              </td>
              <td className={td}>
                <input
                  type="number"
                  value={m.efficiency ?? ""}
                  placeholder={String(data.settings.efficiency)}
                  onChange={(e) => set(m.id, { efficiency: e.target.value === "" ? undefined : Number(e.target.value) })}
                  className="h-8 w-20 rounded-md border bg-background px-2 text-right"
                />
              </td>
              <td className={cn(td, "tabular-nums")}>{fmt((weeklyHours(data.settings) * (m.efficiency ?? data.settings.efficiency)) / 100, 1)}</td>
              <td className={cn(td, "text-right")}>
                {!fromSheet && (
                  <Button variant="ghost" onClick={() => setData((d) => ({ ...d, machines: d.machines.filter((x) => x.id !== m.id) }))}>
                    삭제
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

export function ProcessesTable({ data, setData }: { data: PlannerData; setData: SetData }) {
  const set = (id: string, p: Partial<Process>) => setData((d) => ({ ...d, processes: patch(d.processes, id, p) }))
  return (
    <section className="rounded-xl border">
      <div className="flex items-center border-b px-4 py-3">
        <h2 className="mr-auto font-semibold">사출 후 공정</h2>
        <Button variant="outline" onClick={() => setData((d) => ({ ...d, processes: [...d.processes, { id: newId(), name: "새 공정", stations: 1 }] }))}>
          + 공정 추가
        </Button>
      </div>
      <p className="px-4 pt-3 text-xs text-muted-foreground">
        공정별 개당 작업시간은 '제품·금형' 탭에서 품번마다 입력해요. CAPA = 주간 근무시간 × 가동률 × 라인 수.
      </p>
      <table className="w-full border-separate border-spacing-0 text-sm">
        <thead>
          <tr>
            <th className={th}>공정명</th>
            <th className={th}>라인(작업자) 수</th>
            <th className={th}>주간 CAPA(h)</th>
            <th className={th} />
          </tr>
        </thead>
        <tbody>
          {data.processes.map((p) => (
            <tr key={p.id}>
              <td className={td}>
                <TextInput value={p.name} onValue={(v) => set(p.id, { name: v })} />
              </td>
              <td className={td}>
                <NumInput value={p.stations} onValue={(v) => set(p.id, { stations: v })} />
              </td>
              <td className={cn(td, "tabular-nums")}>{fmt((weeklyHours(data.settings) * data.settings.efficiency * p.stations) / 100, 1)}</td>
              <td className={cn(td, "text-right")}>
                <Button
                  variant="ghost"
                  onClick={() =>
                    setData((d) => ({
                      ...d,
                      processes: d.processes.filter((x) => x.id !== p.id),
                      products: d.products.map((pr) => ({ ...pr, routing: pr.routing.filter((r) => r.processId !== p.id) })),
                    }))
                  }
                >
                  삭제
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

export function ProductsTable({ data, setData }: { data: PlannerData; setData: SetData }) {
  const set = (id: string, p: Partial<Product>) => setData((d) => ({ ...d, products: patch(d.products, id, p) }))
  const setStep = (pr: Product, processId: string, sec: number) => {
    const routing = pr.routing.filter((r) => r.processId !== processId)
    if (sec > 0) routing.push({ processId, secPerPcs: sec })
    set(pr.id, { routing })
  }
  return (
    <section className="rounded-xl border">
      <div className="flex items-center border-b px-4 py-3">
        <h2 className="mr-auto font-semibold">제품 · 금형</h2>
        <Button
          variant="outline"
          onClick={() =>
            setData((d) => ({
              ...d,
              products: [...d.products, { id: newId(), code: "새 품번", name: "", cycleSec: 30, cavity: 1, machineId: d.machines[0]?.id ?? "", routing: [] }],
            }))
          }
        >
          + 제품 추가
        </Button>
      </div>
      <div className="max-h-[70vh] overflow-auto">
        <table className="w-full border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              <th className={th}>품번</th>
              <th className={th}>품명</th>
              <th className={th} title="납품계획 파일에 다른 품번으로 적혀 있으면 여기에 적어요">납품 품번</th>
              <th className={th}>기본 설비</th>
              <th className={th}>C/T(초)</th>
              <th className={th}>캐비티</th>
              <th className={th}>인원</th>
              <th className={th}>현재고</th>
              <th className={th}>안전재고</th>
              {data.processes.map((p) => (
                <th key={p.id} className={th}>
                  {p.name}(초/개)
                </th>
              ))}
              <th className={th} />
            </tr>
          </thead>
          <tbody>
            {data.products.map((p) => (
              <tr key={p.id}>
                <td className={td}>
                  <TextInput value={p.code} onValue={(v) => set(p.id, { code: v })} className="w-40" />
                </td>
                <td className={td}>
                  <TextInput value={p.name} onValue={(v) => set(p.id, { name: v })} className="w-44" />
                </td>
                <td className={td}>
                  <TextInput
                    value={p.deliveryCode ?? DEFAULT_DELIVERY_ALIAS[p.code.replace(/#\d+$/, "")] ?? ""}
                    onValue={(v) => set(p.id, { deliveryCode: v })}
                    placeholder={p.fgCode && p.fgCode !== p.code ? p.fgCode : "같음"}
                    className="w-40"
                    aria-label={`${p.code} 납품 품번`}
                  />
                </td>
                <td className={td}>
                  <select value={p.machineId} onChange={(e) => set(p.id, { machineId: e.target.value })} className="h-8 rounded-md border bg-background px-1">
                    {data.machines.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td className={td}>
                  {p.sharedWith ? (
                    <span className="text-xs text-muted-foreground" title="같은 금형에서 동시에 나오는 품번이라 설비 시간은 대표 품번으로 계산해요">
                      {p.sharedWith}와 동시생산
                    </span>
                  ) : (
                    <NumInput value={p.cycleSec} onValue={(v) => set(p.id, { cycleSec: v })} />
                  )}
                </td>
                <td className={td}>
                  <NumInput value={p.cavity} onValue={(v) => set(p.id, { cavity: v })} className="w-16" />
                </td>
                <td className={td}>
                  <NumInput value={p.workers} onValue={(v) => set(p.id, { workers: v })} className="w-16" />
                </td>
                <td className={td}>
                  <NumInput value={p.stock || undefined} onValue={(v) => set(p.id, { stock: v })} placeholder="0" className="w-24" />
                </td>
                <td className={td}>
                  <NumInput value={p.safetyStock || undefined} onValue={(v) => set(p.id, { safetyStock: v })} placeholder="0" className="w-24" />
                </td>
                {data.processes.map((proc) => (
                  <td key={proc.id} className={td}>
                    <NumInput
                      value={p.routing.find((r) => r.processId === proc.id)?.secPerPcs || undefined}
                      onValue={(v) => setStep(p, proc.id, v)}
                      placeholder="-"
                      className="w-16"
                    />
                  </td>
                ))}
                <td className={cn(td, "text-right")}>
                  <Button
                    variant="ghost"
                    onClick={() => setData((d) => ({ ...d, products: d.products.filter((x) => x.id !== p.id), plan: d.plan.filter((r) => r.productId !== p.id) }))}
                  >
                    삭제
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export function SettingsForm({ data, setData, fromSheet = false }: { data: PlannerData; setData: SetData; fromSheet?: boolean }) {
  const s = data.settings
  const set = (p: Partial<PlannerData["settings"]>) => setData((d) => ({ ...d, settings: { ...d.settings, ...p } }))
  const field = (label: string, key: "daysPerWeek" | "shiftsPerDay" | "hoursPerShift" | "efficiency" | "leadWeeks", unit: string) => (
    <label className="flex items-center justify-between gap-4 py-2">
      <span>{label}</span>
      <span className="flex items-center gap-2">
        <NumInput value={s[key] ?? (key === "leadWeeks" ? 1 : 0)} onValue={(v) => set({ [key]: v })} aria-label={label} />
        <span className="w-8 text-sm whitespace-nowrap text-muted-foreground">{unit}</span>
      </span>
    </label>
  )
  return (
    <section className="max-w-md rounded-xl border p-4">
      <h2 className="mb-2 font-semibold">근무 조건</h2>
      <div className="divide-y text-sm">
        {field("주 근무일", "daysPerWeek", "일")}
        {field("하루 교대 수", "shiftsPerDay", "교대")}
        {field("교대당 근무시간", "hoursPerShift", "시간")}
        {field("기본 가동률", "efficiency", "%")}
      </div>
      {!fromSheet && <>
      <h2 className="mt-6 mb-2 font-semibold">생산 필요량 계산 기준</h2>
      <div className="space-y-2 text-sm">
        <label className="flex items-start gap-2">
          <input type="radio" name="basis" className="mt-1" checked={s.basis !== "delivery"} onChange={() => set({ basis: "production" })} />
          <span>
            <b>선행생산 + 안전재고</b> (추천)
            <br />
            <span className="text-muted-foreground">이번 주 생산 = 다음 N주 납품 + 안전재고 − 예상 재고. 납품 전에 미리 만들어 두는 방식이에요.</span>
          </span>
        </label>
        <label className="flex items-start gap-2">
          <input type="radio" name="basis" className="mt-1" checked={s.basis === "delivery"} onChange={() => set({ basis: "delivery" })} />
          <span>
            <b>납품수량 그대로</b>
            <br />
            <span className="text-muted-foreground">납품하는 주에 그 수량만큼 생산한다고 보고 계산해요.</span>
          </span>
        </label>
        {s.basis !== "delivery" && <div className="divide-y">{field("몇 주 앞 납품분을 미리 생산", "leadWeeks", "주")}</div>}
      </div>
      </>}
      <p className="mt-3 rounded-md bg-muted p-3 text-sm">
        주간 근무시간 <b>{fmt(weeklyHours(s))}h</b> × 가동률 {s.efficiency}% = 설비 1대 주간 CAPA <b>{fmt((weeklyHours(s) * s.efficiency) / 100, 1)}h</b>
      </p>
    </section>
  )
}
