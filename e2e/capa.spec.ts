import { expect, test } from '@playwright/test'
import ExcelJS from 'exceljs'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.clear())
})

test('예시 데이터로 설비별·공정별 주간 부하율이 보인다', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '사출 주간 CAPA 계산기' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '설비별 주간 부하율' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '공정별 주간 부하율' })).toBeVisible()
  expect(errors).toEqual([])
})

test('계획 수량을 바꾸면 부하율이 다시 계산된다', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '근무조건' }).click()
  await page.getByLabel('기본 가동률').fill('100')
  await page.getByRole('button', { name: '생산계획 입력' }).click()
  // 하우징: C/T 48초, 캐비티 1 → 12,600개 = 168h = 100% (주 168h)
  const week = (await page.locator('thead th').nth(6).innerText()).replace('×', '').trim()
  await page.getByLabel(`HS-2001 ${week} 수량`).fill('12600')
  await page.getByRole('button', { name: /주간 CAPA 결과/ }).click()
  const row = page.getByRole('table').first().getByRole('row', { name: /3호기/ })
  await expect(row).toContainText('100%')
  await expect(row).toContainText('168.0 / 168h')
})

test('사출계획표 엑셀을 불러오면 설비·품번·주차별 수량이 들어온다', async ({ page }) => {
  // 실제 계획표와 같은 모양의 작은 예시 파일을 만든다
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('05.12')
  ws.getCell('A1').value = 'KẾ HOẠCH MÁY NHỰA'
  ws.getCell('F4').value = new Date(Date.UTC(2026, 10, 30))
  ws.getCell('H4').value = new Date(Date.UTC(2026, 11, 7))
  ws.getRow(5).values = ['TÊN KHÁCH HÀNG', 'TÊN HÀNG', 'MÁY', 'C/T', 'CAVITY', 'NGÀY', 'ĐÊM', 'NGÀY', 'ĐÊM']
  ws.getCell('K5').value = 'MÃ SẢN PHẨM'
  // 1호기: L/R 동시생산 (C/T 병합)
  ws.getRow(6).values = [null, 'PAD L', 1, 120, 1, 360, 360]
  ws.getCell('K6').value = 'PAD-L'
  ws.getRow(7).values = [null, 'PAD R', null, null, 1, 360, 360]
  ws.getCell('K7').value = 'PAD-R'
  ws.mergeCells('C6:C7')
  ws.mergeCells('D6:D7')
  // 2호기: 다음 주 계획 + 메모 칸
  ws.getRow(8).values = [null, 'COVER', 2, 60, 2, 'STOP', null, 1440, 1440]
  ws.getCell('K8').value = 'CV-1'
  const buffer = Buffer.from(await wb.xlsx.writeBuffer())

  await page.goto('/')
  await expect(page.getByRole('button', { name: /엑셀 불러오기/ })).toBeEnabled()
  await page.getByTestId('excel-input').setInputFiles({
    name: 'plan.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer,
  })
  await expect(page.getByRole('status')).toContainText('설비 2대, 품번 3개, 계획 49주·50주')

  await expect(page.getByLabel('PAD-L 49주 수량')).toHaveValue('720')
  await expect(page.getByLabel('PAD-R 49주 수량')).toHaveValue('720')
  await expect(page.getByLabel('CV-1 50주 수량')).toHaveValue('2,880')

  await page.getByRole('button', { name: '근무조건' }).click()
  await page.getByLabel('기본 가동률').fill('100')
  await page.getByRole('button', { name: /주간 CAPA 결과/ }).click()
  const table = page.getByRole('table').first()
  // 1호기 49주: 720쇼트 × 120초 = 24h (L/R 동시생산이라 한 번만) / 168h
  await expect(table.getByRole('row', { name: /1호기/ })).toContainText('24.0 / 168h')
  // 2호기 50주: 2,880개 ÷ 2캐비티 × 60초 = 24h
  await expect(table.getByRole('row', { name: /2호기/ })).toContainText('24.0 / 168h')
})
