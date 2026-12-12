import { useEffect, useState } from "react"
import { withDefaultTonnage } from "./plant"
import { sampleData } from "./sample"
import type { PlannerData } from "./types"

const KEY = "production-planner:v1"

function load(): PlannerData {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const d = JSON.parse(raw) as PlannerData
      return d.isSample ? d : { ...d, machines: withDefaultTonnage(d.machines) }
    }
  } catch {
    // 저장된 값이 깨졌으면 샘플로 시작
  }
  return sampleData()
}

/** 입력한 데이터를 브라우저에 자동 저장 */
export function usePlannerData() {
  const [data, setData] = useState<PlannerData>(load)
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(data))
    } catch {
      // 저장이 막힌 환경(미리보기 등)에서는 저장 없이 동작
    }
  }, [data])
  return [data, setData, () => setData(sampleData())] as const
}

export const newId = () => Math.random().toString(36).slice(2, 10)
