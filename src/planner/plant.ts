import type { Machine } from "./types"

/** 우리 공장 호기별 톤수 (엑셀에 톤수가 없어서 기본값으로 사용, 설비 탭에서 바꿀 수 있음) */
export const DEFAULT_TONNAGE: Record<string, number> = {
  "1호기": 450,
  "2호기": 450,
  "3호기": 450,
  "4호기": 450,
  "5호기": 450,
  "6호기": 450,
  "7호기": 650,
  "8호기": 650,
  "9호기": 650,
  "10호기": 650,
  "11호기": 650,
  "12호기": 1080,
  "13호기": 900,
  "14호기": 900,
}

/**
 * 톤수가 비어 있는 설비에 기본 톤수 채우기.
 * 위 목록에 없는 호기(15~20호기)는 사출 CAPA 대상이 아니라서 처음에는 계산에서 뺌 (설비 탭에서 다시 넣을 수 있음)
 */
export const withDefaultTonnage = (machines: Machine[]): Machine[] =>
  machines.map((m) => {
    const known = m.name.trim() in DEFAULT_TONNAGE
    return {
      ...m,
      tonnage: m.tonnage || DEFAULT_TONNAGE[m.name.trim()] || 0,
      excluded: m.excluded ?? !known,
    }
  })
