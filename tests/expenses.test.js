import test from 'node:test'
import assert from 'node:assert/strict'
import { localDate, money, monthlyHistory, parseAmount, sampleData, shiftMonth, summarize, toCSV, yearlyHistory } from '../public/expenses.js'

test('ringgit and fractional amounts convert to whole sen', () => {
  assert.equal(parseAmount('12'), 1200)
  assert.equal(parseAmount(' 12.5 '), 1250)
  assert.equal(parseAmount('.09'), 9)
  assert.equal(parseAmount('0.10') + parseAmount('0.20'), 30)
  assert.equal(money(124850), 'RM 1,248.50')
})

test('invalid amounts cannot become expenses', () => {
  for (const value of ['', '0', '0.00', '-1', '3.999', '2e5', '1,2', '1000000', 'abc']) {
    assert.equal(parseAmount(value), null, value)
  }
})

test('month navigation crosses year boundaries', () => {
  assert.equal(shiftMonth('2026-01', -1), '2025-12')
  assert.equal(shiftMonth('2026-12', 1), '2027-01')
  assert.equal(localDate(new Date(2026, 0, 1, 0, 1)), '2026-01-01')
})

test('a new expense changes the month and its category by the same amount', () => {
  const { expenses } = sampleData('2026-01-01')
  const before = summarize(expenses, '2026-01')
  const lunch = { name: 'Lunch', category: 'Food & drinks', amount: 1250, date: '2026-01-01' }
  const after = summarize([lunch, ...expenses], '2026-01')
  assert.equal(before.total, 124850)
  assert.equal(after.total, 126100)
  assert.equal(after.byCategory[lunch.category] - before.byCategory[lunch.category], 1250)
  assert.equal(after.rows[0], lunch)
  assert.equal(summarize(expenses, '2025-12').total, 144650)
})

test('dates sort newest first without changing the saved order', () => {
  const rows = [
    { amount: 30, category: 'Bills', date: '2026-05-01' },
    { amount: 90, category: 'Bills', date: '2026-05-31' }
  ]
  const result = summarize(rows, '2026-05')
  assert.equal(result.rows[0], rows[1])
  assert.deepEqual(result.byCategory, { Bills: 120 })
  assert.deepEqual(summarize(rows, '2026-06'), { rows: [], byCategory: {}, total: 0 })
})

test('the sample year includes the same totals as the six-month view', () => {
  const { expenses } = sampleData('2026-02-11')
  const year = monthlyHistory(expenses, '2026-02', 12)
  assert.equal(year.length, 12)
  assert.equal(year[0].value, '2025-03')
  assert.equal(year.at(-1).value, '2026-02')
  const halfYear = monthlyHistory(expenses, '2026-02', 6)
  assert.deepEqual(halfYear, year.slice(-6))
  assert.deepEqual(halfYear.map(item => item.total), [116600, 160400, 91900, 109600, 144650, 124850])
  assert.deepEqual(halfYear.map(item => item.change), [-14500, 43800, -68500, 17700, 35050, -19800])
  assert.equal(halfYear.at(-1).categoryChanges.Bills, 0)
  assert.equal(halfYear.at(-1).categoryChanges.Transport, 1000)
  assert.equal(halfYear.at(-1).categoryChanges['Food & drinks'], -11450)
  for (const item of year) {
    assert.ok(item.total > 0)
    assert.equal(Object.values(item.byCategory).reduce((a, b) => a + b, 0), item.total)
    assert.equal(Object.values(item.categoryChanges).reduce((a, b) => a + b, 0), item.change)
  }
})

test('history preserves empty months and categories used only at the start of the range', () => {
  const expenses = [
    { date: '2025-12-31', category: 'Other', amount: 450 },
    { date: '2026-02-01', category: 'Transport', amount: 100 },
    { date: '2026-02-01', category: 'Transport', amount: 40 }
  ]
  const history = monthlyHistory(expenses, '2026-02', 3)
  assert.deepEqual(history, [
    { value: '2025-12', byCategory: { Other: 450 }, total: 450, change: 0, categoryChanges: {} },
    { value: '2026-01', byCategory: {}, total: 0, change: -450, categoryChanges: { Other: -450 } },
    { value: '2026-02', byCategory: { Transport: 140 }, total: 140, change: 140, categoryChanges: { Transport: 140 } }
  ])
  assert.deepEqual(monthlyHistory(expenses, '2026-02', 2), history.slice(1))
})

test('no history and equal spending both have zero change', () => {
  const expenses = [
    { date: '2026-01-01', category: 'Bills', amount: 3500 },
    { date: '2026-02-01', category: 'Bills', amount: 3500 }
  ]
  const history = monthlyHistory(expenses, '2026-02', 4)
  assert.deepEqual(history.map(item => item.change), [0, 0, 0, 0])
  assert.equal(history.at(-1).categoryChanges.Bills, 0)
})

test('yearly spending groups January through December and compares the prior year', () => {
  const expenses = [
    { date: '2023-12-31', category: 'Other', amount: 200 },
    { date: '2024-01-01', category: 'Bills', amount: 100 },
    { date: '2024-02-29', category: 'Bills', amount: 50 },
    { date: '2024-12-31', category: 'Other', amount: 25 },
    { date: '2025-01-01', category: 'Bills', amount: 150 },
    { date: '2025-11-01', category: 'Transport', amount: 75 },
    { date: '2026-01-01', category: 'Transport', amount: 999 }
  ]
  const [first, second] = yearlyHistory(expenses, '2025', 2)
  assert.equal(first.value, '2024')
  assert.equal(first.total, 175)
  assert.equal(first.change, -25)
  assert.deepEqual(first.byCategory, { Bills: 150, Other: 25 })
  assert.equal(second.value, '2025')
  assert.equal(second.total, 225)
  assert.equal(second.change, 50)
  assert.deepEqual(second.categoryChanges, { Bills: 0, Other: -25, Transport: 75 })
})

test('yearly totals match the monthly view and include years with no purchases', () => {
  const { expenses } = sampleData('2026-12-23')
  const months = monthlyHistory(expenses, '2026-12', 12)
  const total = months.reduce((sum, entry) => sum + entry.total, 0)
  const years = yearlyHistory(expenses, '2028', 4)
  assert.deepEqual(years.map(entry => entry.total), [0, total, 0, 0])
  assert.deepEqual(years.map(entry => entry.change), [0, 0, -total, 0])
  assert.equal(years[2].categoryChanges.Bills, -years[1].byCategory.Bills)
})

test('all selectable ranges stay within the calendar limits', () => {
  for (let size = 2; size <= 12; size++) {
    const start = monthlyHistory([], '1900-01', size)
    const end = monthlyHistory([], '9999-12', size)
    assert.equal(start.length, size)
    assert.equal(end.length, size)
    assert.equal(start[0].value, '1900-01')
    assert.equal(end.at(-1).value, '9999-12')
    const earlyYears = yearlyHistory([], '1900', size)
    const lateYears = yearlyHistory([], '9999', size)
    assert.equal(earlyYears.length, size)
    assert.equal(lateYears.length, size)
    assert.equal(earlyYears[0].value, '1900')
    assert.equal(lateYears.at(-1).value, '9999')
  }
})

test('CSV preserves exact amounts, escapes quotes and protects formula-like names', () => {
  const item = { category: 'Other', date: '2026-11-11', amount: 1230 }
  const csv = toCSV([{ ...item, name: 'Cake, "mocha"' }, { ...item, name: '=1+1' }])
  assert.deepEqual(csv.split('\r\n'), [
    'Date,Expense,Category,Amount (RM)',
    '2026-11-11,"Cake, ""mocha""",Other,12.30',
    '2026-11-11,"\'=1+1",Other,12.30'
  ])
})
