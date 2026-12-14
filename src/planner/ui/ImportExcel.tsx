import { useRef, useState } from "react"
import type { Worksheet } from "exceljs"
import { readPlanWorkbook } from "../excel"
import { Button } from "./fields"

/** 사출계획표 엑셀 불러오기: 고른 시트를 넘겨줌 */
export function ImportExcel({ onImport }: { onImport: (ws: Worksheet) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [sheets, setSheets] = useState<Worksheet[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const use = (ws: Worksheet) => {
    try {
      onImport(ws)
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
        {busy ? "읽는 중…" : "📂 사출계획표 엑셀 불러오기"}
      </Button>
      {sheets.length > 1 && (
        <div className="absolute right-0 z-30 mt-2 w-64 rounded-lg border bg-background p-3 shadow-lg">
          <p className="mb-2 text-sm font-medium">어느 시트를 불러올까요?</p>
          <div className="flex flex-wrap gap-1.5">
            {sheets.map((ws, i) => (
              <Button key={ws.name} variant={i === sheets.length - 1 ? "default" : "outline"} className="h-8" onClick={() => use(ws)}>
                {ws.name}
                {i === sheets.length - 1 && " (최신)"}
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

