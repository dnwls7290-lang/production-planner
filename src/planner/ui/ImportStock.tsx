import { useRef, useState } from "react"
import { matchKey, openStockFile, type StockFile, type StockRow } from "../stockFile"
import type { PlannerData } from "../types"
import { Button } from "./fields"

export interface StockMatch {
  sheet: string
  /** 제품 id → 재고 */
  stock: Map<string, number>
  matched: { code: string; by: "code" | "fg"; stock: number }[]
  /** 재고 파일에 없는 품번 */
  missing: string[]
  /** 같은 완제품 코드를 여러 사출품이 같이 써서 재고를 나눌 수 없음 → 0으로 두고 직접 입력 */
  manual: { code: string; fgCode: string }[]
}

/** 재고 파일의 품번을 제품에 맞춤: 사출 품번 → 없으면 완제품 코드 */
export function matchStock(data: PlannerData, sheet: string, rows: StockRow[]): StockMatch {
  const byKey = new Map<string, number>()
  for (const r of rows) byKey.set(matchKey(r.code), (byKey.get(matchKey(r.code)) ?? 0) + r.stock)
  const stock = new Map<string, number>()
  const matched: StockMatch["matched"] = []
  const missing: string[] = []
  const manual: StockMatch["manual"] = []
  const excluded = new Set(data.machines.filter((m) => m.excluded).map((m) => m.id))
  const fgUse = new Map<string, number>()
  for (const p of data.products) if (p.fgCode && !excluded.has(p.machineId)) fgUse.set(matchKey(p.fgCode), (fgUse.get(matchKey(p.fgCode)) ?? 0) + 1)
  for (const p of data.products) {
    if (excluded.has(p.machineId)) continue
    const k = matchKey(p.code)
    const fg = p.fgCode ? matchKey(p.fgCode) : ""
    if (byKey.has(k)) {
      stock.set(p.id, Math.max(0, byKey.get(k)!))
      matched.push({ code: p.code, by: "code", stock: byKey.get(k)! })
    } else if (fg && byKey.has(fg) && (fgUse.get(fg) ?? 0) > 1) {
      stock.set(p.id, 0)
      manual.push({ code: p.code, fgCode: p.fgCode! })
    } else if (fg && byKey.has(fg)) {
      stock.set(p.id, Math.max(0, byKey.get(fg)!))
      matched.push({ code: p.code, by: "fg", stock: byKey.get(fg)! })
    } else missing.push(p.code)
  }
  return { sheet, stock, matched, missing, manual }
}

/** 재고 파일(DAILY UPDATE STOCK) 불러오기 버튼 */
export function ImportStock({ data, onImport }: { data: PlannerData; onImport: (m: StockMatch) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<StockFile | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  const readSheet = async (f: StockFile, i: number) => {
    setFile(null)
    setProgress(0)
    try {
      const rows = await f.read(f.sheets[i], setProgress)
      onImport(matchStock(data, f.sheets[i].name, rows))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setProgress(null)
    }
  }

  return (
    <div className="relative">
      <input
        ref={input}
        type="file"
        accept=".xlsx"
        className="hidden"
        data-testid="stock-input"
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ""
          if (!f) return
          setError(null)
          setProgress(0)
          try {
            const sf = await openStockFile(f)
            if (!sf.sheets.length) throw new Error("시트가 없어요")
            if (sf.sheets.length === 1) await readSheet(sf, 0)
            else setFile(sf)
          } catch (err) {
            setError(`재고 파일을 읽지 못했어요: ${(err as Error).message}`)
          } finally {
            setProgress((p) => (p === 0 ? null : p))
          }
        }}
      />
      <Button variant="outline" onClick={() => input.current?.click()} disabled={progress !== null || data.products.length === 0}>
        {progress !== null ? `재고 읽는 중… ${Math.round(progress * 100)}%` : "📦 재고 파일 불러오기"}
      </Button>
      {file && (
        <div className="absolute right-0 z-30 mt-2 w-72 rounded-lg border bg-background p-3 shadow-lg">
          <p className="mb-2 text-sm font-medium">어느 달 시트의 재고를 쓸까요?</p>
          <div className="flex flex-wrap gap-1.5">
            {file.sheets.map((s, i) => (
              <Button key={s.path} variant={i === file.sheets.length - 1 ? "default" : "outline"} className="h-8" onClick={() => readSheet(file, i)}>
                {s.name}
              </Button>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">각 시트의 Stock 열(현재 재고)을 품번별 현재고로 넣어요.</p>
          <Button variant="ghost" className="mt-1 h-7" onClick={() => setFile(null)}>
            취소
          </Button>
        </div>
      )}
      {error && <p className="absolute right-0 z-30 mt-2 w-72 rounded-md bg-red-500/10 p-2 text-xs text-red-600">{error}</p>}
    </div>
  )
}
