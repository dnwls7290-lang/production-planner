import { expect, test } from '@playwright/test'

test('첫 화면에 제목과 간트 차트 작업이 보인다', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))

  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Production Planner' })).toBeVisible()
  await expect(page.getByText('A라인 생산')).toBeVisible()
  expect(errors).toEqual([])
})
