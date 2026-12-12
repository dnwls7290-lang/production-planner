import { Unzip, UnzipInflate, type UnzipFile } from "fflate"

/**
 * 재고 엑셀(DAILY UPDATE STOCK 양식) 읽기
 *
 * 이 파일은 시트마다 빈 칸 서식이 아주 많아서(압축 풀면 수백 MB) 일반 엑셀 라이브러리로 열면
 * 브라우저가 멈춤. 그래서 zip을 조금씩 풀면서 필요한 시트의 앞쪽 열(품번, 재고)만 읽음.
 */

export interface StockSheet {
  name: string
  path: string
}

export interface StockRow {
  code: string
  description: string
  stock: number
}

export interface StockFile {
  sheets: StockSheet[]
  read: (sheet: StockSheet, onProgress?: (ratio: number) => void) => Promise<StockRow[]>
}

const decodeXml = (s: string) =>
  s.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-f]+);/gi, (_, e: string) => {
    const k = e.toLowerCase()
    if (k === "lt") return "<"
    if (k === "gt") return ">"
    if (k === "amp") return "&"
    if (k === "quot") return '"'
    if (k === "apos") return "'"
    return String.fromCodePoint(k.startsWith("#x") ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10))
  })

const attr = (tag: string, name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1]

/** zip을 흘려 읽으면서 원하는 파일만 꺼냄 (나머지는 압축을 풀지 않고 건너뜀) */
async function streamZip(
  blob: Blob,
  want: (name: string) => boolean,
  onData: (name: string, chunk: Uint8Array, final: boolean) => void,
  onProgress?: (ratio: number) => void,
) {
  const uz = new Unzip()
  uz.register(UnzipInflate)
  const pending: Promise<void>[] = []
  uz.onfile = (f: UnzipFile) => {
    if (!want(f.name)) return
    pending.push(
      new Promise<void>((resolve, reject) => {
        f.ondata = (err, chunk, final) => {
          if (err) return reject(err)
          onData(f.name, chunk, final)
          if (final) resolve()
        }
      }),
    )
    f.start()
  }
  const reader = blob.stream().getReader()
  let read = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) {
      uz.push(new Uint8Array(0), true)
      break
    }
    read += value.length
    uz.push(value)
    onProgress?.(read / blob.size)
  }
  await Promise.all(pending)
}

async function readSmallFiles(blob: Blob, names: string[]) {
  const parts = new Map<string, Uint8Array[]>()
  await streamZip(
    blob,
    (n) => names.includes(n),
    (n, chunk) => {
      const list = parts.get(n) ?? []
      list.push(chunk)
      parts.set(n, list)
    },
  )
  const out = new Map<string, string>()
  for (const [n, list] of parts) out.set(n, new TextDecoder().decode(concat(list)))
  return out
}

function concat(list: Uint8Array[]) {
  const total = list.reduce((s, c) => s + c.length, 0)
  const out = new Uint8Array(total)
  let o = 0
  for (const c of list) {
    out.set(c, o)
    o += c.length
  }
  return out
}

const colIndex = (letters: string) => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0)

const MAX_COL = 40
const norm = (s: string) => s.replace(/\s+/g, " ").trim().toUpperCase()

export async function openStockFile(blob: Blob): Promise<StockFile> {
  const files = await readSmallFiles(blob, ["xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/sharedStrings.xml"])
  const wb = files.get("xl/workbook.xml")
  if (!wb) throw new Error("엑셀(.xlsx) 파일이 아니에요")

  const rels = new Map<string, string>()
  for (const m of (files.get("xl/_rels/workbook.xml.rels") ?? "").matchAll(/<Relationship\b[^>]*>/g)) {
    const id = attr(m[0], "Id")
    const target = attr(m[0], "Target")
    if (id && target) rels.set(id, target.startsWith("/") ? target.slice(1) : `xl/${target}`)
  }
  const sheets: StockSheet[] = []
  for (const m of wb.matchAll(/<sheet\b[^>]*>/g)) {
    const name = decodeXml(attr(m[0], "name") ?? "")
    const path = rels.get(attr(m[0], "r:id") ?? "")
    const state = attr(m[0], "state")
    if (path && state !== "hidden" && state !== "veryHidden") sheets.push({ name: name.trim(), path })
  }

  const shared: string[] = []
  for (const m of (files.get("xl/sharedStrings.xml") ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)) {
    shared.push(decodeXml([...m[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join("")))
  }

  const read: StockFile["read"] = async (sheet, onProgress) => {
    const rows: (string | number | null)[][] = []
    let buf = ""
    const decoder = new TextDecoder()
    const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g

    const parseRow = (xml: string) => {
      const row: (string | number | null)[] = []
      cellRe.lastIndex = 0
      let m: RegExpExecArray | null
      while ((m = cellRe.exec(xml))) {
        const ref = attr(m[1], "r")
        const col = ref ? colIndex(/^[A-Z]+/.exec(ref)?.[0] ?? "A") : row.length + 1
        if (col > MAX_COL) break
        const body = m[2]
        if (!body) continue
        const t = attr(m[1], "t")
        const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1]
        let val: string | number | null = null
        if (t === "s" && v != null) val = shared[Number(v)] ?? null
        else if (t === "inlineStr") val = decodeXml([...body.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join(""))
        else if (t === "str" || t === "e") val = v != null ? decodeXml(v) : null
        else if (v != null) val = Number(v)
        row[col - 1] = val
      }
      rows.push(row)
    }

    const flush = () => {
      let end: number
      while ((end = buf.indexOf("</row>")) !== -1) {
        const start = buf.lastIndexOf("<row", end)
        parseRow(buf.slice(start, end))
        buf = buf.slice(end + 6)
      }
    }

    await streamZip(
      blob,
      (n) => n === sheet.path,
      (_, chunk, final) => {
        buf += decoder.decode(chunk, { stream: !final })
        flush()
      },
      onProgress,
    )

    // 머리글: Code No. / Stock
    let header = -1
    let codeCol = -1
    let stockCol = -1
    let descCol = -1
    for (let r = 0; r < Math.min(rows.length, 30) && header < 0; r++) {
      const cells = rows[r].map((v) => norm(String(v ?? "")))
      const c = cells.findIndex((x) => ["CODE NO.", "CODE NO", "CODE", "품번", "MÃ HÀNG"].includes(x))
      const s = cells.findIndex((x) => ["STOCK", "재고", "TỒN KHO", "CLOSING BALANCE"].includes(x))
      if (c >= 0 && s >= 0) {
        header = r
        codeCol = c
        stockCol = s
        descCol = cells.findIndex((x) => ["DESCRIPTION", "품명"].includes(x))
      }
    }
    if (header < 0) throw new Error(`'${sheet.name}' 시트에서 Code No. / Stock 머리글을 찾지 못했어요`)

    const out: StockRow[] = []
    for (const row of rows.slice(header + 1)) {
      const code = row[codeCol]
      const stock = row[stockCol]
      if (code == null || String(code).trim() === "") continue
      out.push({
        code: String(code).trim(),
        description: descCol >= 0 ? String(row[descCol] ?? "") : "",
        stock: typeof stock === "number" ? stock : Number(String(stock ?? "").replace(/,/g, "")) || 0,
      })
    }
    return out
  }

  return { sheets, read }
}

/** 품번 비교용: 공백·줄바꿈·하이픈·밑줄 무시, 대문자 */
export const matchKey = (code: string) => code.replace(/[\s_\-]/g, "").toUpperCase()
