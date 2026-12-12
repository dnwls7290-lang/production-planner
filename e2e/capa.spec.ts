import { expect, test } from '@playwright/test'
import ExcelJS from 'exceljs'
import { upcomingWeeks } from '../src/planner/weeks'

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

test('납품수량 그대로 기준: 수량을 바꾸면 부하율이 다시 계산된다', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '근무조건' }).click()
  await page.getByLabel('기본 가동률').fill('100')
  await page.getByText('납품수량 그대로', { exact: true }).click()
  await page.getByRole('button', { name: '납품계획 입력' }).click()
  // 하우징: C/T 48초, 캐비티 1 → 12,600개 = 168h = 100% (주 168h)
  const week = upcomingWeeks(1)[0].replace(/^\d{4}-W0?/, '') + '주'
  await page.getByLabel(`HS-2001 ${week} 수량`).fill('12600')
  await page.getByRole('button', { name: /주간 CAPA 결과/ }).click()
  const row = page.getByRole('table').first().getByRole('row', { name: /3호기/ })
  await expect(row).toContainText('100%')
  await expect(row).toContainText('168.0 / 168h')
})

test('선행생산 + 안전재고 기준: 다음 주 납품분과 안전재고를 이번 주에 만든다', async ({ page }) => {
  const [w1, w2] = upcomingWeeks(2)
  await page.goto('/')
  await page.getByRole('button', { name: '근무조건' }).click()
  await page.getByLabel('기본 가동률').fill('100')
  await page.getByRole('button', { name: '납품계획 입력' }).click()
  // 하우징: 현재고 3,000 / 안전재고 1,000 / 납품 1주 5,500, 2주 7,000, 3주 4,000
  // 1주 생산 = 7,000 + 1,000 − (3,000 − 5,500) = 10,500, 주말 재고 8,000
  // 2주 생산 = 4,000 + 1,000 − (8,000 − 7,000) = 4,000, 주말 재고 5,000
  await expect(page.getByTestId(`flow-HS-2001-${w1}`)).toHaveText('10,500· 8,000')
  await expect(page.getByTestId(`flow-HS-2001-${w2}`)).toHaveText('4,000· 5,000')

  // 안전재고를 바꾸면 생산 필요량도 바뀐다
  await page.getByLabel('HS-2001 안전재고').fill('2000')
  await expect(page.getByTestId(`flow-HS-2001-${w1}`)).toHaveText('11,500· 9,000')

  // 3호기 1주: 11,500개 × 48초 = 153.3h / 168h
  await page.getByRole('button', { name: /주간 CAPA 결과/ }).click()
  await expect(page.getByRole('table').first().getByRole('row', { name: /3호기/ })).toContainText('153.3 / 168h')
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
  ws.getCell('L5').value = 'TỒN KHO '
  // 1호기: L/R 동시생산 (C/T 병합)
  ws.getRow(6).values = [null, 'PAD L', 1, 120, 1, 360, 360]
  ws.getCell('K6').value = 'PAD-L'
  ws.getCell('L6').value = 120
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
  await expect(page.getByLabel('PAD-L 현재고')).toHaveValue('120')

  await page.getByRole('button', { name: '근무조건' }).click()
  await page.getByLabel('기본 가동률').fill('100')
  await page.getByRole('button', { name: /주간 CAPA 결과/ }).click()
  const table = page.getByRole('table').first()
  // 1호기 49주: L은 재고 120이 있어 600개, R은 720개 → 동시생산이라 큰 쪽 720쇼트 × 120초 = 24h
  await expect(table.getByRole('row', { name: /1호기/ })).toContainText('24.0 / 168h')
  // 2호기: 50주 납품 2,880개를 49주에 미리 생산 → 2,880 ÷ 2캐비티 × 60초 = 24h
  const row2 = table.getByRole('row', { name: /2호기/ })
  await expect(row2.getByRole('cell').nth(1)).toContainText('24.0 / 168h')
  await expect(row2.getByRole('cell').nth(2)).toContainText('0.0 / 168h')
})
