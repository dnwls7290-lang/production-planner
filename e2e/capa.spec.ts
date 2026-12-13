import { expect, test } from '@playwright/test'
import ExcelJS from 'exceljs'

async function planFixture() {
  // 실제 계획표와 같은 모양의 작은 예시 파일을 만든다
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('05.12')
  ws.getCell('A1').value = 'KẾ HOẠCH MÁY NHỰA'
  ws.getCell('F4').value = new Date(Date.UTC(2026, 10, 30))
  ws.getCell('H4').value = new Date(Date.UTC(2026, 11, 7))
  ws.getRow(5).values = ['TÊN KHÁCH HÀNG', 'TÊN HÀNG', 'MÁY', 'C/T', 'CAVITY', 'NGÀY', 'ĐÊM', 'NGÀY', 'ĐÊM']
  ws.getCell('K5').value = 'MÃ SẢN PHẨM'
  ws.getCell('Q5').value = 'TỒN KHO '
  ws.getCell('M5').value = 'MÃ THÀNH PHẨM'
  // ORDER 열: 일일 칸이 없는 51주는 여기서 납품 수량을 가져옴
  ws.getCell('N5').value = 'ORDER'
  ws.getCell('O5').value = 'W50'
  ws.getCell('P5').value = 'W51'
  // 1호기: L/R 동시생산 (C/T 병합)
  ws.getRow(6).values = [null, 'PAD L', 1, 120, 1, 360, 360]
  ws.getCell('K6').value = 'PAD-L'
  ws.getCell('Q6').value = 120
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

test('예시 표로 설비별 주간 부하율이 보이고, 사출계획표 탭에 엑셀 같은 표가 있다', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '사출 주간 CAPA 계산기' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '설비별 주간 부하율' })).toBeVisible()
  await page.getByRole('button', { name: '사출계획표 입력' }).click()
  await expect(page.getByTestId('sheet-grid')).toBeVisible()
  await expect(page.getByLabel('HS-2001 C/T')).toHaveValue('48')
  expect(errors).toEqual([])
})

async function importPlan(page: import('@playwright/test').Page, buffer?: Buffer) {
  await page.goto('/')
  await expect(page.getByRole('button', { name: /사출계획표 엑셀/ })).toBeEnabled()
  await page.getByTestId('excel-input').setInputFiles({ name: 'plan.xlsx', mimeType: XLSX, buffer: buffer ?? (await planFixture()) })
  await expect(page.getByRole('status')).toContainText('표를 그대로 옮겼어요')
}

test('사출계획표 엑셀을 불러오면 표가 그대로 옮겨지고 그 수량으로 CAPA가 나온다', async ({ page }) => {
  await importPlan(page)
  await expect(page.getByRole('status')).toContainText("'05.12' 시트의 표를 그대로 옮겼어요: 4행, 설비 2대, 11/30~12/7. 15호기는 CAPA 계산에서 뺐어요")

  // 표 칸이 엑셀 그대로
  await expect(page.getByLabel('PAD-L 2026-11-30 주간')).toHaveValue('360')
  await expect(page.getByLabel('CV-1 2026-11-30 주간')).toHaveValue('STOP')
  await expect(page.getByLabel('CV-1 2026-12-07 야간')).toHaveValue('1440')
  await expect(page.getByLabel('CV-1 ORDER W51')).toHaveValue('1000')
  await expect(page.getByLabel('PAD-L 재고')).toHaveValue('120')
  // 병합 칸(설비·C/T)은 비어 있고 위 행 값을 흐리게 보여줌
  await expect(page.getByLabel('PAD-R 설비')).toHaveValue('')
  await expect(page.getByLabel('PAD-R 설비')).toHaveAttribute('placeholder', '1')
  await expect(page.getByLabel('PAD-R C/T')).toHaveAttribute('placeholder', '동시')
  await expect(page.getByLabel('VS-1 설비')).toHaveValue('15')

  await page.getByRole('button', { name: '근무조건' }).click()
  await page.getByLabel('기본 가동률').fill('100')
  await page.getByRole('button', { name: /주간 CAPA 결과/ }).click()
  const table = page.getByRole('table').nth(1)
  // 1호기 49주: L·R 각 720개 동시생산 → 720쇼트 × 120초 = 24h
  await expect(table.getByRole('row', { name: /1호기/ }).getByRole('cell').nth(1)).toContainText('24.0 / 168h')
  // 2호기 50주: 2,880개 ÷ 2캐비티 × 60초 = 24h (메모 'STOP'은 수량 아님)
  const row2 = table.getByRole('row', { name: /2호기/ })
  await expect(row2.getByRole('cell').nth(1)).toContainText('0.0 / 168h')
  await expect(row2.getByRole('cell').nth(2)).toContainText('24.0 / 168h')
  await expect(table.getByRole('row', { name: /1호기/ })).toContainText('(450T)')
  await expect(table.getByRole('row', { name: /15호기/ })).toHaveCount(0)
  // 톤수별 요약: 450T 2대, 49주 24h ÷ (168h × 2) = 7%
  const t450 = page.getByTestId('tonnage-summary').getByRole('row', { name: /450T/ })
  await expect(t450).toContainText('2대')
  await expect(t450.getByRole('cell').nth(2)).toHaveText('7%')
  await expect(page.getByTestId('tonnage-summary').getByRole('row', { name: /전체 평균/ })).toBeVisible()
})

test('표에 직접 입력·붙여넣기하면 CAPA가 다시 계산된다', async ({ page }) => {
  await importPlan(page)
  await page.getByRole('button', { name: '근무조건' }).click()
  await page.getByLabel('기본 가동률').fill('100')
  await page.getByRole('button', { name: '사출계획표 입력' }).click()

  // 직접 입력: 2호기 49주 야간 1,440개 → 1,440 ÷ 2 × 60초 = 12h
  await page.getByLabel('CV-1 2026-11-30 야간').fill('1,440')
  // 엑셀에서 복사한 2×2 칸 붙여넣기 (PAD-L/R 12/7 주간·야간)
  await page.getByLabel('PAD-L 2026-12-07 주간').evaluate((el) => {
    const dt = new DataTransfer()
    dt.setData('text/plain', '100\t200\r\n300\t400\r\n')
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
  })
  await expect(page.getByLabel('PAD-L 2026-12-07 야간')).toHaveValue('200')
  await expect(page.getByLabel('PAD-R 2026-12-07 주간')).toHaveValue('300')
  // 다음 주 추가 후 입력: 1호기 51주 2,520개 × 120초 = 84h
  await page.getByRole('button', { name: '+ 다음 주 추가' }).click()
  await page.getByLabel('PAD-L 2026-12-14 주간').fill('2520')
  // 방향키로 옆 칸 이동
  await page.getByLabel('PAD-L 2026-12-14 주간').press('ArrowRight')
  await expect(page.getByLabel('PAD-L 2026-12-14 야간')).toBeFocused()

  await page.getByRole('button', { name: /주간 CAPA 결과/ }).click()
  const table = page.getByRole('table').nth(1)
  await expect(table.getByRole('row', { name: /2호기/ }).getByRole('cell').nth(1)).toContainText('12.0 / 168h')
  // 1호기 50주: L 300쇼트, R 700쇼트 동시생산 → 큰 쪽 700 × 120초 = 23.3h
  const row1 = table.getByRole('row', { name: /1호기/ })
  await expect(row1.getByRole('cell').nth(2)).toContainText('23.3 / 168h')
  await expect(row1.getByRole('cell').nth(3)).toContainText('84.0 / 168h')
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

  await importPlan(page)

  await page.getByTestId('stock-input').setInputFiles({ name: 'stock.xlsx', mimeType: XLSX, buffer: stock })
  await page.getByRole('button', { name: '12.2026' }).click()
  await expect(page.getByRole('status')).toContainText("'12.2026' 시트에서 품번 3개의 재고")
  await expect(page.getByRole('status')).toContainText('1개는 완제품 코드로 찾음')
  await expect(page.getByLabel('PAD-L 재고')).toHaveValue('300')
  // 'CV 1'과 'CV-1'은 공백·하이픈을 무시하고 같은 품번으로 봄
  await expect(page.getByLabel('CV-1 재고')).toHaveValue('500')
  await expect(page.getByLabel('PAD-R 재고')).toHaveValue('77')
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

  await importPlan(page, planBuf)
  await page.getByTestId('stock-input').setInputFiles({ name: 'stock.xlsx', mimeType: XLSX, buffer: stock })
  await expect(page.getByRole('status')).toContainText('완제품 코드가 겹치는 2개는 0으로')
  await expect(page.getByLabel('PAD-R 재고')).toHaveValue('0')
  await expect(page.getByLabel('CV-1 재고')).toHaveValue('0')
})

test('납품계획 엑셀을 불러오면 표의 ORDER 칸이 납품 주차로 바뀐다', async ({ page }) => {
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

  await importPlan(page)

  await page.getByTestId('delivery-input').setInputFiles({ name: 'delivery.xlsx', mimeType: XLSX, buffer: delivery })
  await expect(page.getByRole('status')).toContainText('51주~3주 납품수량을 표의 ORDER 칸에 넣었어요 (품번 2개)')
  await expect(page.getByRole('status')).toContainText('표에 없는 품번 1개')

  await expect(page.getByLabel('PAD-L ORDER W51')).toHaveValue('100')
  await expect(page.getByLabel('PAD-L ORDER W52')).toHaveValue('200')
  // 완제품 코드로 연결
  await expect(page.getByLabel('PAD-R ORDER W51')).toHaveValue('50')
  await expect(page.getByLabel('PAD-R ORDER W3')).toHaveValue('70')
  await expect(page.getByLabel('CV-1 ORDER W50')).toHaveCount(0)
  // 생산 칸과 C/T는 그대로
  await expect(page.getByLabel('PAD-L 2026-11-30 주간')).toHaveValue('360')
  await expect(page.getByLabel('PAD-L C/T')).toHaveValue('120')
})

test('되돌리기: 잘못 입력하거나 앞 주를 지워도 되돌릴 수 있다', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '사출계획표 입력' }).click()
  const ct = page.getByLabel('HS-2001 C/T')
  await expect(ct).toHaveValue('48')
  await ct.fill('60')
  await expect(ct).toHaveValue('60')
  await page.getByRole('button', { name: '↶ 되돌리기' }).click()
  await expect(ct).toHaveValue('48')
  await page.getByRole('button', { name: '↷ 다시 실행' }).click()
  await expect(ct).toHaveValue('60')
  await page.keyboard.press('Control+z')
  await expect(ct).toHaveValue('48')

  const dayCells = page.getByLabel(/^HS-2001 \d{4}-\d{2}-\d{2} 주간$/)
  await expect(dayCells).toHaveCount(14)
  // 앞 주 지우기는 두 번 눌러야 지워짐
  await page.getByRole('button', { name: '앞 주 지우기' }).click()
  await expect(dayCells).toHaveCount(14)
  await page.getByRole('button', { name: /정말 지울까요/ }).click()
  await expect(dayCells).toHaveCount(7)
  await page.getByRole('button', { name: '↶ 되돌리기' }).click()
  await expect(dayCells).toHaveCount(14)
})

test('A4 요약 인쇄: 인쇄할 때는 오늘 기준 지난주·이번 주 요약 한 장만 나온다', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-14T09:00:00'))
  await importPlan(page)
  await page.getByRole('button', { name: /주간 CAPA 결과/ }).click()
  await expect(page.getByRole('button', { name: /A4 요약 인쇄/ })).toBeVisible()
  await expect(page.getByTestId('print-report')).toBeHidden()
  await page.emulateMedia({ media: 'print' })
  const report = page.getByTestId('print-report')
  await expect(report).toBeVisible()
  await expect(page.getByRole('button', { name: /A4 요약 인쇄/ })).toBeHidden()
  await expect(report).toContainText('사출 주간 CAPA 요약')
  await expect(report.getByRole('row', { name: /1호기/ })).toContainText('(450T)')
  await expect(report.getByRole('row', { name: /15호기/ })).toHaveCount(0)
  // 오늘 기준 지난주·이번 주 두 주만
  await expect(report.getByRole('table').first().getByRole('columnheader')).toHaveCount(5)
  await expect(report).toContainText('50주 (12/7~12/13) · 51주 (12/14~12/20)')
  // 2호기 50주: 2,880개 ÷ 2 × 60초 = 24h
  await expect(report.getByRole('row', { name: /2호기/ })).toContainText('24.0/143h')
})
