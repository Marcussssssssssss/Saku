import test from 'node:test'
import assert from 'node:assert/strict'
import { amountError, amountText, defaultExpenseDate, expenseImpact, extendSampleHistory, groupAmountInput, localDate, money, monthlyHistory, parseAmount, sampleData, shiftMonth, summarize, toCSV, yearlyHistory } from '../public/expenses.js'

test('ringgit and fractional amounts convert to whole sen', () => {
  assert.equal(parseAmount('12'), 1200)
  assert.equal(parseAmount(' 12.5 '), 1250)
  assert.equal(parseAmount('.09'), 9)
  assert.equal(parseAmount('0.10') + parseAmount('0.20'), 30)
  assert.equal(money(124850), 'RM 1,248.50')
})

test('typing inserts thousands separators and preserves the exact decimal text', () => {
  let value = ''
  const steps = ['7', '70', '700', '7,000', '70,000', '700,000', '7,000,000', '70,000,000',
    '70,000,000.', '70,000,000.5', '70,000,000.50']
  for (const [index, key] of [...'70000000.50'].entries()) {
    const result = groupAmountInput(value + key)
    assert.deepEqual(result, { value: steps[index], caret: steps[index].length })
    value = result.value
  }
  assert.equal(parseAmount(value), 7000000050)
  for (const text of ['', '.', '.0', '0.05', '123', '1,234.00', '12a', '12..0']) {
    assert.deepEqual(groupAmountInput(text), { value: text, caret: text.length })
  }
})

test('completed amounts use two decimal places without changing the stored sen', () => {
  for (const [input, expected] of [
    ['70', '70.00'], ['1000', '1,000.00'], ['1,000', '1,000.00'],
    ['1000.5', '1,000.50'], ['.5', '0.50'], ['70,000,000.07', '70,000,000.07']
  ]) {
    const amount = parseAmount(input)
    assert.equal(amountText(amount), expected)
    assert.equal(parseAmount(expected), amount)
  }
})

test('regrouping mid-edit keeps the caret next to the same digits', () => {
  assert.deepEqual(groupAmountInput('1,2345.60', 5), { value: '12,345.60', caret: 5 })
  assert.deepEqual(groupAmountInput('1234,567.89', 4), { value: '1,234,567.89', caret: 5 })
  assert.deepEqual(groupAmountInput('1,23.05', 4), { value: '123.05', caret: 3 })
  assert.deepEqual(groupAmountInput(',345', 0), { value: '345', caret: 0 })
  assert.deepEqual(groupAmountInput('90071992547409.91'), { value: '90,071,992,547,409.91', caret: 21 })
})

test('invalid amounts cannot become expenses', () => {
  for (const value of ['', '0', '0.00', '-1', '3.999', '2e5', '1,2', '1,00,000', '1,000.0,', 'abc']) {
    assert.equal(parseAmount(value), null, value)
  }
})

test('invalid characters and excess decimals show an error while typing', () => {
  for (const value of ['a', 'ads', '12x', '12,50', '1 2', '2e3', '-2', '1..', '1.234', '0.00']) {
    assert.ok(amountError(value, true), value)
    assert.equal(parseAmount(value), null)
  }
  for (const value of ['12', '12.5', '12.50', '.09', '0.01', '999999.99', '1000000', '70,000,000.50']) {
    assert.equal(amountError(value, true), '')
    assert.ok(parseAmount(value) > 0)
  }
})

test('plain and grouped amounts give the same exact total and CSV above six digits', () => {
  const amount = parseAmount('70000000.07')
  assert.equal(amount, 7000000007)
  assert.equal(parseAmount('70,000,000.07'), amount)
  assert.equal(money(amount), 'RM 70,000,000.07')
  const item = { date: '2026-12-24', name: 'Property', category: 'Other', amount }
  assert.equal(summarize([item, { ...item, amount: 2 }], '2026').total, 7000000009)
  assert.ok(toCSV([item]).endsWith(',Other,70000000.07'))
})

test('amounts remain exact to the last sen the browser can store safely', () => {
  const max = Number.MAX_SAFE_INTEGER
  assert.equal(parseAmount('90,071,992,547,409.91'), max)
  assert.equal(money(max), 'RM 90,071,992,547,409.91')
  for (let amount = max; amount > max - 100; amount--) {
    assert.equal(parseAmount(amountText(amount, false)), amount)
    assert.equal(parseAmount(amountText(amount)), amount)
  }
  for (const value of ['90071992547409.92', '90,071,992,547,410', '9'.repeat(400)]) {
    assert.ok(amountError(value, true))
    assert.equal(parseAmount(value), null)
  }
})

test('budget preview uses the purchase month and replaces the edited amount', () => {
  const entry = { date: '2026-12-24', amount: 2500 }
  const data = { budget: 10000, expenses: [entry, { date: '2026-11-30', amount: 1000 }] }
  assert.equal(expenseImpact(data, entry.date, 2500).remaining, 5000)
  assert.equal(expenseImpact(data, entry.date, 2500, entry).remaining, 7500)
  assert.equal(expenseImpact(data, '2026-11-30', 9000, entry).remaining, 0)
  assert.equal(expenseImpact(data, entry.date, 7000000000).remaining, -6999992500)
})

test('only the target year limits an expense, and editing never counts it twice', () => {
  const entry = { date: '2025-01-01', amount: Number.MAX_SAFE_INTEGER - 1 }
  const data = { budget: 100, expenses: [entry] }
  assert.ok(expenseImpact(data, '2025-12-31', 2).error)
  assert.equal(expenseImpact(data, '2025-12-31', 1).remaining, 99)
  assert.equal(expenseImpact(data, '2026-01-01', 2).remaining, 98)
  assert.equal(expenseImpact(data, entry.date, 2, entry).remaining, 98)
})

test('unfinished amounts can be typed but cannot be saved', () => {
  for (const value of ['', '0', '.', '0.', '0.0', '.0', '12.']) {
    assert.equal(amountError(value, true), '')
    assert.ok(amountError(value))
    assert.equal(parseAmount(value), null)
  }
})

test('a new expense defaults to today even when viewing a future month', () => {
  const today = '2026-12-24'
  assert.equal(defaultExpenseDate('2026-11', today), '2026-11-01')
  assert.equal(defaultExpenseDate('2026-12', today), today)
  assert.equal(defaultExpenseDate('2027-01', today), today)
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
  const expenses = sampleData('2026-12-23').expenses.filter(row => row.date.startsWith('2026-'))
  const months = monthlyHistory(expenses, '2026-12', 12)
  const total = months.reduce((sum, entry) => sum + entry.total, 0)
  const years = yearlyHistory(expenses, '2028', 4)
  assert.deepEqual(years.map(entry => entry.total), [0, total, 0, 0])
  assert.deepEqual(years.map(entry => entry.change), [0, 0, -total, 0])
  assert.equal(years[2].categoryChanges.Bills, -years[1].byCategory.Bills)
})

test('every start month includes five full earlier years and no future purchases', () => {
  for (let number = 1; number <= 12; number++) {
    const today = '2026-' + String(number).padStart(2, '0') + '-01'
    const { expenses } = sampleData(today)
    const months = new Set(expenses.map(row => row.date.slice(0, 7)))
    assert.equal(months.size, 60 + number)
    assert.ok(expenses.every(row => row.date >= '2021-01-01' && row.date <= today))
    assert.ok(expenses.every(row => Number.isSafeInteger(row.amount) && row.amount > 0))
    assert.equal(summarize(expenses, today.slice(0, 7)).total, 124850)
    const years = yearlyHistory(expenses, '2026', 6)
    assert.equal(new Set(years.map(year => year.total)).size, 6)
    for (const year of years) {
      const rows = expenses.filter(row => row.date.startsWith(year.value + '-'))
      assert.equal(year.total, rows.reduce((sum, row) => sum + row.amount, 0))
      assert.equal(Object.keys(year.byCategory).length, 5)
      assert.equal(Object.values(year.categoryChanges).reduce((sum, change) => sum + change, 0), year.change)
    }
  }
})

test('the first visible year compares with the older sample year', () => {
  const { expenses } = sampleData('2026-12-23')
  const years = yearlyHistory(expenses, '2026', 5)
  assert.deepEqual(years.map(year => year.value), ['2022', '2023', '2024', '2025', '2026'])
  assert.deepEqual(years.map(year => year.total), [1230498, 1420957, 1369280, 1561129, 1442700])
  assert.deepEqual(years.map(year => year.change), [28616, 190459, -51677, 191849, -118429])
})

test('adding history to older six and twelve month demos preserves edits and runs once', () => {
  for (const start of ['2026-07', '2026-01']) {
    const expenses = sampleData('2026-12-23').expenses.filter(row => row.date >= start)
    expenses[0].amount = 1790
    expenses.splice(1, 1)
    expenses.push({ name: 'Bus', category: 'Transport', date: '2024-04-01', amount: 340 })
    const saved = { expenses, budget: 312345 }
    const before = structuredClone(saved)
    const updated = extendSampleHistory(saved)
    assert.deepEqual(saved, before)
    assert.equal(updated.budget, saved.budget)
    assert.deepEqual(updated.expenses.slice(0, expenses.length), before.expenses)
    assert.equal(summarize(updated.expenses, '2024-04').total, 340)
    assert.equal(summarize(updated.expenses, '2026').total, summarize(expenses, '2026').total)
    assert.ok(yearlyHistory(updated.expenses, '2026', 6).every(year => year.total > 0))
    updated.expenses.pop()
    assert.equal(extendSampleHistory(updated), updated)
  }
})

test('empty and custom expense lists stay untouched', () => {
  const empty = { expenses: [], budget: 50000 }
  const custom = { expenses: [
    { name: 'Monthly groceries', category: 'Food & drinks', date: '2026-11-25', amount: 54000 },
    { name: 'Utilities', category: 'Bills', date: '2026-11-12', amount: 16800 },
    { name: 'Bus', category: 'Transport', date: '2026-11-19', amount: 900 }
  ], budget: 75000 }
  assert.equal(extendSampleHistory(empty), empty)
  assert.equal(extendSampleHistory(custom), custom)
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
