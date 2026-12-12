import { memo, useCallback, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react"
import { addWeekDates, cellKey, emptyRow, parseYmd, rowInfo, type PlanSheet, type SheetRow, type SheetRowInfo } from "../sheet"
import { isoWeek, weekLabel } from "../weeks"
import { cn } from "@/lib/utils"
import { Button, fmt } from "./fields"

/**
 * 사출계획표를 엑셀처럼 보여주고 입력하는 표
 * - 방향키·Enter로 칸 이동, 엑셀에서 복사한 여러 칸을 그대로 붙여넣기
 * - 12H·BALANCE·합계·부족은 엑셀 수식처럼 자동 계산
 */

type Kind = "text" | "num" | "cell" | "calc"
interface Col {
  id: string
  label: string
  group?: string
  width: number
  kind: Kind
  sticky?: number
  get: (r: SheetRow, info: SheetRowInfo | undefined) => string | number | null
  set?: (r: SheetRow, v: string) => SheetRow
  /** 빈 칸일 때 회색으로 보여줄 값 (위에서 이어받은 값) */
  hint?: (r: SheetRow, info: SheetRowInfo | undefined) => string
  align?: "right"
  title?: string
}

const toNum = (v: string): number | null => {
  const t = v.replace(/,/g, "").trim()
  if (t === "") return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}
const DOW = ["일", "월", "화", "수", "목", "금", "토"]

function buildCols(sheet: PlanSheet): Col[] {
  const text = (id: keyof SheetRow, label: string, width: number, extra: Partial<Col> = {}): Col => ({
    id,
    label,
    width,
    kind: "text",
    get: (r) => r[id] as string,
    set: (r, v) => ({ ...r, [id]: v }),
    ...extra,
  })
  const number = (id: keyof SheetRow, label: string, width: number, extra: Partial<Col> = {}): Col => ({
    id,
    label,
    width,
    kind: "num",
    align: "right",
    get: (r) => r[id] as number | null,
    set: (r, v) => ({ ...r, [id]: toNum(v) }),
    ...extra,
  })
  const cols: Col[] = [
    text("customer", "고객", 80),
    text("name", "품명", 170, { sticky: 0 }),
    text("machine", "설비", 46, { sticky: 170, hint: (_r, i) => i?.machine ?? "", title: "비워두면 위 행과 같은 설비" }),
    number("workers", "인원", 40),
    text("resin", "수지", 110),
    text("color", "색상", 64),
    number("weight", "중량(g)", 58),
    number("ct", "C/T", 50, { hint: (_r, i) => (i?.sharedWith ? "동시" : ""), title: "비워두면 위 행과 같은 금형(동시생산)" }),
    {
      id: "h12",
      label: "12H",
      width: 58,
      kind: "calc",
      align: "right",
      get: (r, i) => (r.ct && i ? Math.round((43200 / r.ct) * (r.cavity || 1)) : null),
      title: "= 43200 ÷ C/T × 캐비티",
    },
    number("cavity", "CAV", 40),
    text("code", "사출 품번", 150),
    text("fgCode", "완제품 코드", 150),
    ...sheet.orderWeeks.map(
      (w, i): Col => ({
        id: `order${i}`,
        label: w,
        group: "ORDER",
        width: 58,
        kind: "num",
        align: "right",
        get: (r) => r.order[i] ?? null,
        set: (r, v) => {
          const order = [...r.order]
          order[i] = toNum(v)
          return { ...r, order }
        },
      }),
    ),
    number("stock", "재고", 60),
    ...sheet.orderWeeks.map(
      (w, i): Col => ({
        id: `bal${i}`,
        label: w,
        group: "BALANCE",
        width: 58,
        kind: "calc",
        align: "right",
        get: (r) => {
          let b = r.stock ?? 0
          for (let j = 0; j <= i; j++) b -= r.order[j] ?? 0
          return r.stock == null && r.order.slice(0, i + 1).every((x) => x == null) ? null : b
        },
        title: "= 재고 − ORDER 누계",
      }),
    ),
    text("tag", "구분", 70),
    ...sheet.dates.flatMap((d) =>
      (["D", "N"] as const).map(
        (s): Col => ({
          id: cellKey(d, s),
          label: s === "D" ? "주간" : "야간",
          group: d,
          width: 54,
          kind: "cell",
          align: "right",
          get: (r) => r.cells[cellKey(d, s)] ?? null,
          set: (r, v) => {
            const cells = { ...r.cells }
            const t = v.trim()
            if (t === "") delete cells[cellKey(d, s)]
            else cells[cellKey(d, s)] = toNum(t) ?? t
            return { ...r, cells }
          },
        }),
      ),
    ),
    {
      id: "total",
      label: "합계",
      width: 66,
      kind: "calc",
      align: "right",
      get: (r) => {
        const t = Object.values(r.cells).reduce<number>((s, v) => s + (typeof v === "number" ? v : 0), 0)
        return t || null
      },
    },
    {
      id: "short",
      label: "부족",
      width: 66,
      kind: "calc",
      align: "right",
      get: (r) => (r.stock == null && r.order.every((x) => x == null) ? null : (r.stock ?? 0) - (r.order[0] ?? 0) - (r.order[1] ?? 0)),
      title: "THIẾU ĐƠN = 재고 − (ORDER 1주 + 2주)",
    },
  ]
  return cols
}

const show = (v: string | number | null) => (v == null ? "" : typeof v === "number" ? fmt(v, Number.isInteger(v) ? 0 : 2) : v)

const Row = memo(function Row({
  row,
  r,
  cols,
  info,
  newMachine,
  onCell,
  onKey,
  onPaste,
  onInsert,
  onDelete,
}: {
  row: SheetRow
  r: number
  cols: Col[]
  info: SheetRowInfo | undefined
  newMachine: boolean
  onCell: (r: number, c: number, v: string) => void
  onKey: (e: KeyboardEvent<HTMLInputElement>) => void
  onPaste: (e: ClipboardEvent<HTMLInputElement>) => void
  onInsert: (r: number) => void
  onDelete: (r: number) => void
}) {
  return (
    <tr className={cn("group", newMachine && r > 0 && "[&>td]:border-t-2 [&>td]:border-t-foreground/20")}>
      <td className="sticky left-0 z-10 w-12 border-r border-b bg-muted px-1 text-right text-[11px] text-muted-foreground">
        <span className="group-hover:hidden">{r + 1}</span>
        <span className="hidden gap-0.5 group-hover:inline-flex">
          <button type="button" title="아래에 행 추가" className="hover:text-foreground" onClick={() => onInsert(r)}>
            +
          </button>
          <button type="button" title="행 삭제" aria-label={`${r + 1}행 삭제`} className="hover:text-red-600" onClick={() => onDelete(r)}>
            ×
          </button>
        </span>
      </td>
      {cols.map((col, c) => {
        const v = col.get(row, info)
        const sticky = col.sticky != null ? { left: col.sticky + 48 } : undefined
        const isWeekStart = col.kind === "cell" && col.id.endsWith("|D") && parseYmd(col.group!).getDay() === 1
        const base = cn(
          "h-7 border-r border-b p-0 text-[13px]",
          sticky && "sticky z-10 bg-background",
          isWeekStart && "border-l-2 border-l-foreground/25",
        )
        if (col.kind === "calc")
          return (
            <td key={col.id} className={cn(base, "bg-muted/40 px-1.5 text-right tabular-nums text-muted-foreground", typeof v === "number" && v < 0 && "text-red-600")} style={sticky}>
              {show(v)}
            </td>
          )
        const isText = col.kind === "cell" && typeof v === "string"
        return (
          <td key={col.id} className={cn(base, col.kind === "cell" && typeof v === "number" && v > 0 && "bg-primary/5")} style={sticky}>
            <input
              data-r={r}
              data-c={c}
              aria-label={`${row.code || row.name || r + 1} ${col.group ? `${col.group} ` : ""}${col.label}`}
              value={v == null ? "" : typeof v === "number" && col.kind !== "text" ? String(v) : String(v)}
              placeholder={col.hint?.(row, info) ?? ""}
              onChange={(e) => onCell(r, c, e.target.value)}
              onKeyDown={onKey}
              onPaste={onPaste}
              title={isText ? String(v) : undefined}
              className={cn(
                "h-full w-full bg-transparent px-1.5 outline-none placeholder:text-muted-foreground/50 focus:bg-background focus:ring-2 focus:ring-primary/40",
                col.align === "right" && "text-right tabular-nums",
                isText && "text-[11px] text-amber-700 dark:text-amber-400",
              )}
            />
          </td>
        )
      })}
    </tr>
  )
})

interface History {
  undo: () => void
  redo: () => void
  canUndo: boolean
  canRedo: boolean
}

export function SheetGrid({ sheet, onChange, history }: { sheet: PlanSheet; onChange: (f: (s: PlanSheet) => PlanSheet) => void; history?: History }) {
  const [confirmDrop, setConfirmDrop] = useState(false)
  const cols = useMemo(() => buildCols(sheet), [sheet.dates, sheet.orderWeeks]) // eslint-disable-line react-hooks/exhaustive-deps
  const info = useMemo(() => rowInfo(sheet), [sheet])
  const ref = useRef<HTMLDivElement>(null)

  const onCell = useCallback(
    (r: number, c: number, v: string) =>
      onChange((s) => {
        const col = buildColsCache(s)[c]
        if (!col?.set) return s
        const rows = [...s.rows]
        rows[r] = col.set(rows[r], v)
        return { ...s, rows }
      }),
    [onChange],
  )

  const focus = (r: number, c: number) => {
    const el = ref.current?.querySelector<HTMLInputElement>(`input[data-r="${r}"][data-c="${c}"]`)
    if (el) {
      el.focus()
      el.select()
    }
  }
  const editableAt = (from: number, step: number) => {
    let c = from
    while (c >= 0 && c < cols.length && cols[c].kind === "calc") c += step
    return c
  }

  const onKey = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      const el = e.currentTarget
      const r = Number(el.dataset.r)
      const c = Number(el.dataset.c)
      const atStart = el.selectionStart === 0 && el.selectionEnd === 0
      const atEnd = el.selectionStart === el.value.length
      const whole = el.selectionStart === 0 && el.selectionEnd === el.value.length
      if (e.key === "ArrowDown" || e.key === "Enter") {
        e.preventDefault()
        focus(r + (e.shiftKey && e.key === "Enter" ? -1 : 1), c)
      } else if (e.key === "ArrowUp") {
        e.preventDefault()
        focus(r - 1, c)
      } else if (e.key === "ArrowRight" && (atEnd || whole)) {
        e.preventDefault()
        focus(r, editableAt(c + 1, 1))
      } else if (e.key === "ArrowLeft" && (atStart || whole)) {
        e.preventDefault()
        focus(r, editableAt(c - 1, -1))
      }
    },
    [cols], // eslint-disable-line react-hooks/exhaustive-deps
  )

  const onPaste = useCallback(
    (e: ClipboardEvent<HTMLInputElement>) => {
      const text = e.clipboardData.getData("text/plain")
      if (!/[\t\n]/.test(text.replace(/\r?\n$/, ""))) return // 한 칸이면 기본 붙여넣기
      e.preventDefault()
      const r0 = Number(e.currentTarget.dataset.r)
      const c0 = Number(e.currentTarget.dataset.c)
      const lines = text.replace(/\r/g, "").replace(/\n$/, "").split("\n").map((l) => l.split("\t"))
      onChange((s) => {
        const all = buildColsCache(s)
        const rows = [...s.rows]
        lines.forEach((vals, i) => {
          const r = r0 + i
          while (r >= rows.length) rows.push(emptyRow(s.orderWeeks.length))
          let row = rows[r]
          vals.forEach((v, j) => {
            const col = all[c0 + j]
            if (col?.set) row = col.set(row, v)
          })
          rows[r] = row
        })
        return { ...s, rows }
      })
    },
    [onChange],
  )

  const onInsert = useCallback(
    (r: number) =>
      onChange((s) => {
        const rows = [...s.rows]
        rows.splice(r + 1, 0, emptyRow(s.orderWeeks.length))
        return { ...s, rows }
      }),
    [onChange],
  )
  const onDelete = useCallback((r: number) => onChange((s) => ({ ...s, rows: s.rows.filter((_, i) => i !== r) })), [onChange])

  // 머리글: 1단 = 묶음(ORDER, BALANCE, 날짜), 2단 = 칸 이름
  const groups: { label: string; span: number; date?: string; start: number }[] = []
  cols.forEach((col, i) => {
    const g = col.group ?? ""
    const last = groups[groups.length - 1]
    if (last && g && last.label === g) last.span++
    else groups.push({ label: g, span: 1, date: col.kind === "cell" ? col.group : undefined, start: i })
  })

  const weekTotals = useMemo(() => {
    const t = new Map<string, number>()
    for (const r of sheet.rows)
      for (const [k, v] of Object.entries(r.cells)) if (typeof v === "number") t.set(k, (t.get(k) ?? 0) + v)
    return t
  }, [sheet])

  return (
    <section className="rounded-xl border">
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <div className="mr-auto">
          <h2 className="font-semibold">사출계획표 {sheet.source && <span className="text-sm font-normal text-muted-foreground">· {sheet.source}</span>}</h2>
          <p className="text-xs text-muted-foreground">
            엑셀처럼 칸에 바로 입력하세요. 방향키·Enter로 이동, 엑셀에서 여러 칸을 복사해 붙여넣을 수 있어요. 설비·C/T 칸을 비우면 위 행과 같은 설비·같은 금형(동시생산)으로 봐요.
          </p>
        </div>
        {history && (
          <>
            <Button variant="outline" onClick={history.undo} disabled={!history.canUndo} title="Ctrl+Z">
              ↶ 되돌리기
            </Button>
            <Button variant="outline" onClick={history.redo} disabled={!history.canRedo} title="Ctrl+Y">
              ↷ 다시 실행
            </Button>
          </>
        )}
        <Button variant="outline" onClick={() => onChange((s) => ({ ...s, rows: [...s.rows, emptyRow(s.orderWeeks.length)] }))}>
          + 행 추가
        </Button>
        <Button variant="outline" onClick={() => onChange((s) => ({ ...s, dates: addWeekDates(s.dates) }))}>
          + 다음 주 추가
        </Button>
        {sheet.dates.length > 7 && (
          <Button
            variant="ghost"
            title="가장 앞 7일을 지워요"
            className={cn(confirmDrop && "border border-red-500 text-red-600")}
            onBlur={() => setConfirmDrop(false)}
            onClick={() => {
              if (!confirmDrop) return setConfirmDrop(true)
              setConfirmDrop(false)
              onChange((s) => {
                const drop = new Set(s.dates.slice(0, 7))
                return {
                  ...s,
                  dates: s.dates.slice(7),
                  rows: s.rows.map((r) => ({ ...r, cells: Object.fromEntries(Object.entries(r.cells).filter(([k]) => !drop.has(k.split("|")[0]))) })),
                }
              })
            }}
          >
            {confirmDrop ? "정말 지울까요? 한 번 더 누르세요" : "앞 주 지우기"}
          </Button>
        )}
      </div>
      <div ref={ref} className="max-h-[75vh] overflow-auto" data-testid="sheet-grid">
        <table className="border-separate border-spacing-0 text-sm" style={{ width: 48 + cols.reduce((s, c) => s + c.width, 0) }}>
          <colgroup>
            <col style={{ width: 48 }} />
            {cols.map((c) => (
              <col key={c.id} style={{ width: c.width }} />
            ))}
          </colgroup>
          <thead className="sticky top-0 z-20">
            <tr>
              <th className="sticky left-0 z-30 border-r border-b bg-muted" rowSpan={2} />
              {groups.map((g) => {
                const first = cols[g.start]
                if (!g.label)
                  return (
                    <th
                      key={first.id}
                      rowSpan={2}
                      title={first.title}
                      className={cn("border-r border-b bg-muted px-1.5 text-left text-xs font-medium text-muted-foreground", first.sticky != null && "sticky z-30")}
                      style={first.sticky != null ? { left: first.sticky + 48 } : undefined}
                    >
                      {first.label}
                    </th>
                  )
                const d = g.date ? parseYmd(g.date) : null
                return (
                  <th
                    key={`${g.label}-${g.start}`}
                    colSpan={g.span}
                    className={cn("border-r border-b bg-muted px-1 text-center text-xs font-medium", d?.getDay() === 1 && "border-l-2 border-l-foreground/25", d && (d.getDay() === 0 ? "text-red-600" : ""))}
                  >
                    {d ? (
                      <>
                        {d.getMonth() + 1}/{d.getDate()} ({DOW[d.getDay()]})
                        {d.getDay() === 1 && <span className="ml-1 text-[10px] text-muted-foreground">{weekLabel(isoWeek(d))}</span>}
                      </>
                    ) : (
                      g.label
                    )}
                  </th>
                )
              })}
            </tr>
            <tr>
              {cols.map((c) =>
                c.group ? (
                  <th key={c.id} title={c.title} className={cn("border-r border-b bg-muted px-1 text-center text-[11px] font-normal text-muted-foreground", c.kind === "cell" && c.id.endsWith("|D") && parseYmd(c.group).getDay() === 1 && "border-l-2 border-l-foreground/25")}>
                    {c.label}
                  </th>
                ) : null,
              )}
            </tr>
          </thead>
          <tbody>
            {sheet.rows.map((row, r) => (
              <Row
                key={row.id}
                row={row}
                r={r}
                cols={cols}
                info={info.get(row.id)}
                newMachine={!!row.machine.trim()}
                onCell={onCell}
                onKey={onKey}
                onPaste={onPaste}
                onInsert={onInsert}
                onDelete={onDelete}
              />
            ))}
          </tbody>
          <tfoot className="sticky bottom-0 z-20">
            <tr>
              <td className="sticky left-0 z-30 border-t-2 border-r bg-muted" />
              {cols.map((c) => (
                <td
                  key={c.id}
                  className={cn("border-t-2 border-r bg-muted px-1.5 text-right text-[12px] font-semibold tabular-nums", c.sticky != null && "sticky z-30 text-left")}
                  style={c.sticky != null ? { left: c.sticky + 48 } : undefined}
                >
                  {c.id === "name" ? "합계" : c.kind === "cell" ? show(weekTotals.get(c.id) || null) : ""}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  )
}

/** 붙여넣기·입력 시점의 표 기준 열 목록 (날짜가 바뀌어도 맞게) */
const cache = new WeakMap<PlanSheet, Col[]>()
function buildColsCache(s: PlanSheet) {
  let c = cache.get(s)
  if (!c) {
    c = buildCols(s)
    cache.set(s, c)
  }
  return c
}
