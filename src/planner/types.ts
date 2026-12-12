/** 사출 설비 (호기) */
export interface Machine {
  id: string
  name: string
  /** 톤수 (모르면 0) */
  tonnage: number
  /** CAPA 계산에서 뺀 설비 (계획·결과 화면에 안 보임) */
  excluded?: boolean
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
  /** 납품계획에서 쓰는 품번이 다를 때 적어 두는 별칭 */
  deliveryCode?: string
  /** 완제품 코드 (재고 파일에 사출 품번이 없을 때 이 코드로 찾음) */
  fgCode?: string
  /** 현재고 (계산 시작 주차 시작 시점) */
  stock?: number
  /** 안전재고 — 매주 말 이만큼은 남아 있도록 생산 */
  safetyStock?: number
  /** 설비 투입 인원 */
  workers?: number
  /** 같은 금형에서 동시에 나오는 품번이면 대표 품번 (설비 시간은 대표 품번에만 계산) */
  sharedWith?: string
  /** 사출 후 공정별 개당 작업시간(초) */
  routing: { processId: string; secPerPcs: number }[]
}

/** 납품계획 한 줄 (주차별 납품 수량) */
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
  /**
   * 계산 기준
   * - production: 납품계획 → 생산 필요량(선행생산 + 안전재고 − 재고)으로 바꿔서 CAPA 계산
   * - delivery: 입력한 납품수량을 그 주에 그대로 생산한다고 보고 계산
   */
  basis?: "production" | "delivery"
  /** 몇 주 앞 납품분을 미리 생산할지 (기본 1주) */
  leadWeeks?: number
}

export interface PlannerData {
  /** 사출계획표 (화면에서 엑셀처럼 입력하는 표). 있으면 이 표로 CAPA를 계산 */
  sheet?: import("./sheet").PlanSheet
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
