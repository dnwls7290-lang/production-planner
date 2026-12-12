# Production Planner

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
