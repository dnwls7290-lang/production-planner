/** 사출 설비 (호기) */
export interface Machine {
  id: string
  name: string
  /** 톤수 (모르면 0) */
  tonnage: number
  /** 설비별 가동률(%) — 비워두면 근무조건의 기본 가동률 사용 */
  efficiency?: number
}

/** 사출 후 공정 (조립, 검사, 포장 등) */
export interface Process {
  id: string
  name: string
  /** 동시에 작업 가능한 라인/작업자 수 */
  stations: number
}

/** 제품 + 금형 정보 */
export interface Product {
  id: string
  code: string
  name: string
  cycleSec: number
  cavity: number
  /** 기본 사용 설비 */
  machineId: string
  /** 설비 투입 인원 */
  workers?: number
  /** 같은 금형에서 동시에 나오는 품번이면 대표 품번 (설비 시간은 대표 품번에만 계산) */
  sharedWith?: string
  /** 사출 후 공정별 개당 작업시간(초) */
  routing: { processId: string; secPerPcs: number }[]
}

/** 생산계획 한 줄 */
export interface PlanRow {
  id: string
  /** ISO 주차, 예: 2026-W51 */
  week: string
  productId: string
  qty: number
  /** 비워두면 제품의 기본 설비 사용 */
  machineId?: string
}

/** 근무 조건 */
export interface Settings {
  daysPerWeek: number
  shiftsPerDay: number
  hoursPerShift: number
  /** 기본 가동률(%) */
  efficiency: number
}

export interface PlannerData {
  machines: Machine[]
  processes: Process[]
  products: Product[]
  plan: PlanRow[]
  settings: Settings
  /** 화면에 보여줄 주차 */
  weeks?: string[]
  /** 예시 데이터 상태인지 (엑셀을 불러오면 예시 설비·공정은 버림) */
  isSample?: boolean
}
