# 사출 주간 CAPA 계산기 (Production Planner)

사출계획표(KẾ HOẠCH MÁY NHỰA)를 화면에 **엑셀 표 그대로** 옮겨 두고, 주간·야간 칸에 생산수량을 직접 넣으면 **설비(호기)별·톤수별 주간 부하율**을 자동으로 계산합니다.

- **사출계획표 입력** (`src/planner/sheet.ts`, `ui/SheetGrid.tsx`): 고객·품명·설비·인원·수지·색상·중량·C/T·12H·CAVITY·사출 품번·완제품 코드·ORDER·재고·BALANCE·구분·날짜별 주간/야간·합계·부족 열을 엑셀과 같은 순서로 보여줍니다.
  - 칸에 바로 입력, 방향키·Enter로 이동, 엑셀에서 여러 칸을 복사해 붙여넣기, 행 추가/삭제, 다음 주 추가
  - 12H, BALANCE, 합계, 부족은 엑셀 수식처럼 자동 계산
  - 설비 칸이 비면 위 행과 같은 설비, C/T 칸이 비면 위 행과 같은 금형에서 동시에 나오는 품번(L/R)으로 봄 (엑셀 병합 칸과 같은 규칙)
  - 'CHỜ NHỰA' 같은 메모 글자도 칸에 그대로 남고, 수량 계산에서는 빠짐
- **사출계획표 엑셀 불러오기**: 시트를 고르면 표 전체를 그대로 옮깁니다.
- **납품계획 불러오기**: LỊCH GIAO HÀNG 양식의 주차별 납품수량을 표의 ORDER 칸에 넣습니다 (CAPA는 주간·야간 생산수량으로 계산).
- **재고 파일 불러오기**: DAILY UPDATE STOCK 양식에서 고른 달의 Stock을 표의 재고 칸에 넣습니다. 사출 품번이 없으면 완제품 코드로 찾고, 공백·하이픈·밑줄은 무시하고 비교합니다(`src/planner/stockFile.ts`).
- **계산식**
  - 설비 필요시간 = 그 주 주간·야간 수량 합 ÷ 캐비티 × C/T ÷ 3600 (C/T 칸이 위 품번과 병합된 L/R 등 동시생산 품번은 쇼트 수 중 큰 값만 한 번 계산)
  - 설비 CAPA = 주 근무일 × 교대 수 × 교대당 시간 × 가동률
- 부하율 85% 이상 주황, 100% 초과 빨강
- 입력한 내용은 브라우저에 자동 저장됩니다

코드: `src/planner/` (계산 `calc.ts`, 엑셀 읽기 `excel.ts`, 화면 `ui/`)


Vite + React + TypeScript + Tailwind CSS v4 프로젝트입니다.

## 설치된 툴

- [anime.js](https://github.com/juliangarnier/anime) (`animejs`)
- [Motion](https://github.com/motiondivision/motion) (`motion`)
- [Playwright](https://github.com/microsoft/playwright) (`@playwright/test`, E2E 테스트)
- [bklit-ui](https://github.com/bklit/bklit-ui) 차트 컴포넌트 전체 (`src/components/charts`, shadcn 레지스트리 방식으로 소스가 복사되어 있음)

## 실행

```bash
npm install
npm run dev
```

bklit-ui 차트를 새로 추가하거나 업데이트하려면 `npx shadcn@latest add @bklit/<차트이름>`을 쓰면 됩니다 (`components.json`에 `@bklit` 레지스트리가 등록되어 있음).

## 테스트

처음 한 번만 브라우저를 내려받습니다.

```bash
npx playwright install chromium
```

그다음 `npm run test:e2e`로 `e2e/` 폴더의 테스트를 실행합니다. 개발 서버는 자동으로 켜집니다.
