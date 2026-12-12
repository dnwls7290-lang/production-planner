import { expect, test } from '@playwright/test'
import ExcelJS from 'exceljs'
import { upcomingWeeks } from '../src/planner/weeks'

async function planFixture() {
  // 실제 계획표와 같은 모양의 작은 예시 파일을 만든다
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('05.12')
  ws.getCell('A1').value = 'KẾ HOẠCH MÁY NHỰA'
  ws.getCell('F4').value = new Date(Date.UTC(2026, 10, 30))
  ws.getCell('H4').value = new Date(Date.UTC(2026, 11, 7))
  ws.getRow(5).values = ['TÊN KHÁCH HÀNG', 'TÊN HÀNG', 'MÁY', 'C/T', 'CAVITY', 'NGÀY', 'ĐÊM', 'NGÀY', 'ĐÊM']
  ws.getCell('K5').value = 'MÃ SẢN PHẨM'
  ws.getCell('L5').value = 'TỒN KHO '
  ws.getCell('M5').value = 'MÃ THÀNH PHẨM'
  // ORDER 열: 일일 칸이 없는 51주는 여기서 납품 수량을 가져옴
  ws.getCell('N5').value = 'ORDER'
  ws.getCell('O5').value = 'W50'
  ws.getCell('P5').value = 'W51'
  // 1호기: L/R 동시생산 (C/T 병합)
  ws.getRow(6).values = [null, 'PAD L', 1, 120, 1, 360, 360]
  ws.getCell('K6').value = 'PAD-L'
  ws.getCell('L6').value = 120
  ws.getRow(7).values = [null, 'PAD R', null, null, 1, 360, 360]
  ws.getCell('K7').value = 'PAD-R'
  ws.getCell('M7').value = 'FG-PAD-R'
  ws.mergeCells('C6:C7')
  ws.mergeCells('D6:D7')
  // 2호기: 다음 주 계획 + 메모 칸
  ws.getRow(8).values = [null, 'COVER', 2, 60, 2, 'STOP', null, 1440, 1440]
  ws.getCell('K8').value = 'CV-1'
  ws.getCell('M8').value = 'FG-CV'
  ws.getCell('O8').value = 9999 // 50주는 일일 칸이 있으니 무시
  ws.getCell('P8').value = 1000
  // 15호기: 사출 CAPA 대상이 아님 → 계산에서 빠져야 함
  ws.getRow(9).values = [null, 'OTHER', 15, 50, 1, 864, 864]
  ws.getCell('K9').value = 'VS-1'
  return Buffer.from(await wb.xlsx.writeBuffer())
}

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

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
  const row = page.getByRole('table').nth(1).getByRole('row', { name: /3호기/ })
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
  await expect(page.getByRole('table').nth(1).getByRole('row', { name: /3호기/ })).toContainText('153.3 / 168h')
})

test('사출계획표 엑셀을 불러오면 설비·품번·주차별 수량이 들어온다', async ({ page }) => {
  const buffer = await planFixture()
  await page.goto('/')
  await expect(page.getByRole('button', { name: /사출계획표/ })).toBeEnabled()
  await page.getByTestId('excel-input').setInputFiles({ name: 'plan.xlsx', mimeType: XLSX, buffer })
  await expect(page.getByRole('status')).toContainText('설비 2대, 품번 3개, 납품계획 49주·50주·51주를 불러왔어요. 51주는 일일 칸이 없어 ORDER 열 수량을 썼어요. 15호기는 CAPA 계산에서 뺐어요')

  await expect(page.getByLabel('PAD-L 49주 수량')).toHaveValue('720')
  await expect(page.getByLabel('PAD-R 49주 수량')).toHaveValue('720')
  await expect(page.getByLabel('CV-1 50주 수량')).toHaveValue('2,880')
  await expect(page.getByLabel('CV-1 51주 수량')).toHaveValue('1,000')
  await expect(page.getByLabel('PAD-L 현재고')).toHaveValue('120')
  await expect(page.getByLabel('VS-1 49주 수량')).toHaveCount(0)

  await page.getByRole('button', { name: '근무조건' }).click()
  await page.getByLabel('기본 가동률').fill('100')
  await page.getByRole('button', { name: /주간 CAPA 결과/ }).click()
  const table = page.getByRole('table').nth(1)
  // 톤수별 요약: 450T 2대, 49주 (24h + 24h) ÷ (168h × 2) = 14%
  await expect(page.getByTestId('tonnage-summary').getByRole('row', { name: /450T/ })).toContainText('2대')
  await expect(page.getByTestId('tonnage-summary').getByRole('row', { name: /450T/ }).getByRole('cell').nth(2)).toHaveText('14%')
  // 전체 평균 줄과 주차 평균 칸
  await expect(page.getByTestId('tonnage-summary').getByRole('row', { name: /전체 평균/ })).toBeVisible()
  await expect(page.getByTestId('tonnage-summary').getByRole('columnheader', { name: '주차 평균' })).toBeVisible()
  // 1호기 49주: L은 재고 120이 있어 600개, R은 720개 → 동시생산이라 큰 쪽 720쇼트 × 120초 = 24h
  await expect(table.getByRole('row', { name: /1호기/ })).toContainText('24.0 / 168h')
  // 2호기: 50주 납품 2,880개를 49주에 미리 생산 → 2,880 ÷ 2캐비티 × 60초 = 24h
  //        51주 ORDER 1,000개를 50주에 생산 → 1,000 ÷ 2 × 60초 = 8.3h
  const row2 = table.getByRole('row', { name: /2호기/ })
  await expect(row2.getByRole('cell').nth(1)).toContainText('24.0 / 168h')
  await expect(row2.getByRole('cell').nth(2)).toContainText('8.3 / 168h')
  // 호기 옆 톤수 표시 (1·2호기 = 450T)
  await expect(table.getByRole('row', { name: /1호기/ })).toContainText('(450T)')
  await expect(table.getByRole('row', { name: /15호기/ })).toHaveCount(0)
})

test('재고 파일을 불러오면 품번별 현재고가 들어간다', async ({ page }) => {
  // DAILY UPDATE STOCK 양식: 월별 시트, Code No. / Stock 열
  const wb = new ExcelJS.Workbook()
  for (const [name, padL, cv] of [['11.2026', 10, 20], ['12.2026', 300, 500]] as const) {
    const ws = wb.addWorksheet(name)
    ws.getCell('A1').value = 'DAILY UPDATE STOCK CARGO'
    ws.getRow(6).values = ['No.', 'Code No.', 'Description', 'Unit', 'Location', 'Storage time', 'Customers', 'Opening Balance ', 'Total Import', 'Total Export', 'Stock']
    ws.getRow(8).values = [1, 'PAD-L', 'PAD L', 'PCS', null, null, 'A', 0, 0, 0, padL]
    ws.getRow(9).values = [2, 'CV 1', 'COVER', 'PCS', null, null, 'A', 0, 0, 0, cv]
    ws.getRow(10).values = [3, 'FG-PAD-R', 'PAD R 완제품', 'PCS', null, null, 'A', 0, 0, 0, 77]
  }
  const stock = Buffer.from(await wb.xlsx.writeBuffer())

  await page.goto('/')
  await expect(page.getByRole('button', { name: /사출계획표/ })).toBeEnabled()
  await page.getByTestId('excel-input').setInputFiles({ name: 'plan.xlsx', mimeType: XLSX, buffer: await planFixture() })
  await expect(page.getByRole('status')).toContainText('품번 3개')

  await page.getByTestId('stock-input').setInputFiles({ name: 'stock.xlsx', mimeType: XLSX, buffer: stock })
  await page.getByRole('button', { name: '12.2026' }).click()
  await expect(page.getByRole('status')).toContainText("'12.2026' 시트에서 품번 3개의 현재고")
  await expect(page.getByRole('status')).toContainText('1개는 완제품 코드로 찾음')
  await expect(page.getByLabel('PAD-L 현재고')).toHaveValue('300')
  // 'CV 1'과 'CV-1'은 공백·하이픈을 무시하고 같은 품번으로 봄
  await expect(page.getByLabel('CV-1 현재고')).toHaveValue('500')
  await expect(page.getByLabel('PAD-R 현재고')).toHaveValue('77')
})

test('완제품 코드를 여러 품번이 같이 쓰면 재고를 0으로 두고 직접 입력하라고 알려준다', async ({ page }) => {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('12.2026')
  ws.getRow(6).values = ['No.', 'Code No.', 'Description', 'Unit', 'Location', 'Storage time', 'Customers', 'Opening Balance ', 'Total Import', 'Total Export', 'Stock']
  ws.getRow(8).values = [1, 'FG-PAD-R', 'PAD R 완제품', 'PCS', null, null, 'A', 0, 0, 0, 77]
  const stock = Buffer.from(await wb.xlsx.writeBuffer())
  // PAD-R과 CV-1이 같은 완제품 코드를 쓰는 계획표
  const plan = new ExcelJS.Workbook()
  await plan.xlsx.load(await planFixture())
  plan.worksheets[0].getCell('M8').value = 'FG-PAD-R'
  const planBuf = Buffer.from(await plan.xlsx.writeBuffer())

  await page.goto('/')
  await expect(page.getByRole('button', { name: /사출계획표/ })).toBeEnabled()
  await page.getByTestId('excel-input').setInputFiles({ name: 'plan.xlsx', mimeType: XLSX, buffer: planBuf })
  await expect(page.getByRole('status')).toContainText('품번 3개')
  await page.getByTestId('stock-input').setInputFiles({ name: 'stock.xlsx', mimeType: XLSX, buffer: stock })
  await expect(page.getByRole('status')).toContainText('완제품 코드가 겹치는 2개는 0으로')
  await expect(page.getByLabel('PAD-R 현재고')).toHaveValue('')
  await expect(page.getByLabel('CV-1 현재고')).toHaveValue('')
})

test('납품계획 엑셀을 불러오면 C/T·캐비티는 그대로 두고 주차별 납품수량만 바뀐다', async ({ page }) => {
  // LỊCH GIAO HÀNG 양식: MÃ HÀNG + 날짜별 납품수량
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('PLAN')
  ws.getCell('B1').value = 'LỊCH GIAO HÀNG'
  ws.getRow(9).values = [null, 'TÊN KHÁCH HÀNG', 'STT', 'MÃ HÀNG', 'TÊN HÀNG', 'TỒN KHO', 'ĐƠN HÀNG', 'NỢ ĐƠN', 'MON', 'MON', 'MON']
  ws.getCell('I10').value = new Date(Date.UTC(2026, 11, 14)) // 51주
  ws.getCell('J10').value = new Date(Date.UTC(2026, 11, 21)) // 52주
  ws.getCell('K9').value = '20/1/2027' // 2027년 3주
  ws.getRow(11).values = [null, 'A', 1, 'PAD-L', 'PAD L', 0, 0, 0, 100, 200]
  ws.getRow(12).values = [null, null, 2, 'FG-PAD-R', 'PAD R 완제품', 0, 0, 0, 50, null, 70]
  ws.getRow(13).values = [null, null, 3, 'ZZZ-999', '사출품 아님', 0, 0, 0, 10]
  const delivery = Buffer.from(await wb.xlsx.writeBuffer())

  await page.goto('/')
  await expect(page.getByRole('button', { name: /사출계획표/ })).toBeEnabled()
  await page.getByTestId('excel-input').setInputFiles({ name: 'plan.xlsx', mimeType: XLSX, buffer: await planFixture() })
  await expect(page.getByRole('status')).toContainText('품번 3개')

  await page.getByTestId('delivery-input').setInputFiles({ name: 'delivery.xlsx', mimeType: XLSX, buffer: delivery })
  await expect(page.getByRole('status')).toContainText('51주~3주 납품수량을 품번 2개에 넣었어요')
  await expect(page.getByRole('status')).toContainText('제품 목록에 없는 납품 품번 1개')

  await expect(page.getByLabel('PAD-L 51주 수량')).toHaveValue('100')
  await expect(page.getByLabel('PAD-L 52주 수량')).toHaveValue('200')
  // 완제품 코드로 연결
  await expect(page.getByLabel('PAD-R 51주 수량')).toHaveValue('50')
  await expect(page.getByLabel('PAD-R 3주 수량')).toHaveValue('70')
  // 예전 사출계획표 수량(49·50주)은 납품계획으로 바뀜
  await expect(page.getByLabel('CV-1 50주 수량')).toHaveCount(0)
  // C/T·캐비티는 그대로
  await expect(page.getByRole('row', { name: /PAD-L/ })).toContainText('120')
})
