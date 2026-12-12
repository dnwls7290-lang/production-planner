# 사출 주간 CAPA 계산기 (Production Planner)

사출 생산계획을 입력하면 **설비(호기)별·공정별 주간 부하율**을 자동으로 계산합니다.

- **엑셀 불러오기**: 현장 사출계획표(KẾ HOẠCH MÁY NHỰA 양식)를 그대로 올리면 설비·품번·C/T·캐비티·주간/야간 계획 수량을 읽어 주차별로 합칩니다. 시트가 여러 개면 고를 수 있어요.
- **생산 필요량 (선행생산 + 안전재고)**: 입력한 수량은 납품계획으로 보고, 제품별 현재고·안전재고로 주차별 생산 필요량을 계산해 CAPA에 씁니다.
  - 이번 주 생산 = 다음 N주 납품 + 안전재고 − (주초 재고 − 이번 주 납품), 0보다 작으면 0
  - N(몇 주 앞 납품분을 미리 생산)은 근무조건 탭에서 설정, "납품수량 그대로" 방식으로도 바꿀 수 있음
  - 엑셀의 TỒN KHO(재고) 열을 현재고로 불러옴
- **납품계획 불러오기 (주간 사용)**: LỊCH GIAO HÀNG 양식(MÃ HÀNG + 날짜별 납품수량)을 올리면 C/T·캐비티·설비는 그대로 두고 주차별 납품수량만 바꿔 CAPA를 계산합니다. 품번은 사출 품번 → 납품 품번(별칭) → 완제품 코드 → 품번 앞부분 순으로 연결합니다(`src/planner/delivery.ts`). 기준정보(C/T·캐비티·설비)는 사출계획표를 한 번 불러와 두면 브라우저에 저장됩니다.
- **재고 파일 불러오기**: DAILY UPDATE STOCK 양식(월별 시트, Code No. / Stock 열)에서 고른 달의 Stock을 품번별 현재고로 넣습니다. 사출 품번이 없으면 계획표의 완제품 코드(MÃ THÀNH PHẨM)로 찾고, 공백·하이픈·밑줄은 무시하고 비교합니다. 압축을 풀면 수백 MB인 파일이라 zip을 흘려 읽으면서 앞쪽 열만 읽습니다(`src/planner/stockFile.ts`).
- **계산식**
  - 설비 필요시간 = 수량 ÷ 캐비티 × C/T ÷ 3600 (C/T 칸이 위 품번과 병합된 L/R 등 동시생산 품번은 쇼트 수 중 큰 값만 한 번 계산)
  - 설비 CAPA = 주 근무일 × 교대 수 × 교대당 시간 × 가동률
  - 공정 필요시간 = 수량 × 개당 작업시간(초) ÷ 3600, 공정 CAPA = 주간 근무시간 × 가동률 × 라인 수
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
