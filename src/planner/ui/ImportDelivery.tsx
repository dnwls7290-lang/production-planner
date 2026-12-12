import { useRef, useState } from "react"
import { matchDelivery, readDeliverySheet, type DeliveryMatch } from "../delivery"
import type { PlannerData } from "../types"
import { Button } from "./fields"

/** 납품계획(LỊCH GIAO HÀNG) 엑셀 불러오기: 주차별 납품수량만 바꾸고 C/T·캐비티·설비는 그대로 */
export function ImportDelivery({ data, onImport }: { data: PlannerData; onImport: (m: DeliveryMatch & { sheet: string }) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <div className="relative">
      <input
        ref={input}
        type="file"
        accept=".xlsx"
        className="hidden"
        data-testid="delivery-input"
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ""
          if (!f) return
          setBusy(true)
          setError(null)
          try {
            const { default: ExcelJS } = await import("exceljs")
            const wb = new ExcelJS.Workbook()
            await wb.xlsx.load(await f.arrayBuffer())
            const ws = wb.worksheets.find((w) => w.state !== "hidden" && w.state !== "veryHidden")
            if (!ws) throw new Error("시트가 없어요")
            const sheet = readDeliverySheet(ws)
            onImport({ ...matchDelivery(data, sheet), sheet: sheet.sheet })
          } catch (err) {
            setError(`납품계획을 읽지 못했어요: ${(err as Error).message}`)
          } finally {
            setBusy(false)
          }
        }}
      />
      <Button onClick={() => input.current?.click()} disabled={busy || data.products.length === 0}>
        {busy ? "읽는 중…" : "🚚 납품계획 불러오기"}
      </Button>
      {error && <p className="absolute right-0 z-30 mt-2 w-72 rounded-md bg-red-500/10 p-2 text-xs text-red-600">{error}</p>}
    </div>
  )
}
