// Build the integer from the digits so that no fraction of a ringgit gets rounded.
function toSen(value) {
  const [ringgit, sen = ''] = value.split('.')
  return Number(ringgit.replaceAll(',', '') + sen.padEnd(2, '0'))
}

export function isGroupedAmount(value) {
  return /^\d{1,3}(,\d{3})+(\.\d*)?$/.test(value)
}

export function amountError(value, typing = false) {
  if (!value) return typing ? '' : 'Enter an amount.'
  if (/[^\d.,]/.test(value)) return 'Use digits for the amount, like 12.50 or 1,200.50.'
  const [, sen, extra] = value.split('.')
  if (extra !== undefined) return 'Use only one decimal point.'
  if (value.includes(',') && !isGroupedAmount(value)) {
    return 'Group thousands like 1,000 and use a dot for sen.'
  }
  if (sen?.length > 2) return 'Use up to two decimal places.'
  const amount = toSen(value)
  if (!Number.isSafeInteger(amount)) return 'Enter ' + money(Number.MAX_SAFE_INTEGER) + ' or less to keep every sen exact.'
  // Don't interrupt someone halfway through typing 12.50 or 0.05.
  if (typing && (sen?.length ?? 0) < 2) return ''
  if (sen === '') return 'Add a digit after the decimal point.'
  if (amount === 0) return 'Enter an amount greater than zero.'
  return ''
}

export function parseAmount(input) {
  const value = input.trim()
  return amountError(value) ? null : toSen(value)
}

// Group just the ringgit digits. Leave the decimal point and typed sen intact.
export function groupAmountInput(value, caret = value.length) {
  const digits = value.replaceAll(',', '')
  if (!/^\d*(\.\d*)?$/.test(digits)) return { value, caret }
  const grouped = digits.replace(/^\d+/, whole => {
    const first = whole.length % 3 || 3
    return whole.slice(0, first) + whole.slice(first).replace(/\d{3}/g, ',$&')
  })
  if (value === grouped) return { value, caret }

  // Anchor the cursor to the same digits when commas move on either side.
  let left = value.slice(0, caret).replaceAll(',', '').length
  let position = 0
  while (left > 0) {
    if (grouped[position++] !== ',') left--
  }
  return { value: grouped, caret: position }
}

const format = new Intl.NumberFormat('en-MY')

export function amountText(sen, grouped = true) {
  const digits = String(Math.abs(sen)).padStart(3, '0')
  const whole = digits.slice(0, -2)
  return (sen < 0 ? '-' : '') + (grouped ? format.format(whole) : whole) + '.' + digits.slice(-2)
}

export function money(sen) {
  return 'RM ' + amountText(sen)
}

// Yearly Insights adds every expense in a calendar year. Check that sum before
// saving, excluding the record being replaced when editing an expense.
export function expenseImpact({ expenses, budget }, date, amount, editing = null) {
  const year = date.slice(0, 4)
  const month = date.slice(0, 7)
  let yearTotal = 0
  let monthTotal = 0
  for (const row of expenses) {
    if (row === editing || !row.date.startsWith(year)) continue
    yearTotal += row.amount
    if (row.date.startsWith(month)) monthTotal += row.amount
  }
  const max = Number.MAX_SAFE_INTEGER - yearTotal
  if (amount > max) {
    return { error: max ? 'For ' + year + ', enter ' + money(max) + ' or less to keep the total exact.'
      : 'The ' + year + ' total has reached the largest amount Saku can store exactly.' }
  }
  return { remaining: budget - monthTotal - amount }
}

// Keep calendar dates in local time, including around midnight.
export function localDate(date = new Date()) {
  const pad = number => String(number).padStart(2, '0')
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-')
}

export function defaultExpenseDate(month, today = localDate()) {
  return month < today.slice(0, 7) ? month + '-01' : today
}

export function shiftMonth(month, step) {
  const [year, number] = month.split('-').map(Number)
  return localDate(new Date(year, number - 1 + step, 1)).slice(0, 7)
}

// Dates start with either a calendar year (YYYY) or a specific month (YYYY-MM).
export function summarize(expenses, period) {
  const rows = expenses.filter(row => row.date.startsWith(period + '-'))
  rows.sort((a, b) => b.date.localeCompare(a.date))
  const byCategory = {}
  let total = 0
  for (const row of rows) {
    total += row.amount
    byCategory[row.category] = (byCategory[row.category] || 0) + row.amount
  }
  return { rows, byCategory, total }
}

export function monthlyHistory(expenses, end, count) {
  const first = shiftMonth(end, 1 - count)
  const start = first < '1900-01' ? '1900-01' : first
  return spendingHistory(expenses, start, count, shiftMonth)
}

export function yearlyHistory(expenses, endYear, count) {
  const start = String(Math.max(1900, Number(endYear) - count + 1))
  const shiftYear = (year, step) => String(Number(year) + step)
  return spendingHistory(expenses, start, count, shiftYear)
}

// The first visible period can have a comparison just outside the chosen range.
function spendingHistory(expenses, start, count, shift) {
  let previous = expenses.some(row => row.date < start)
    ? summarize(expenses, shift(start, -1))
    : null
  return Array.from({ length: count }, (_, i) => {
    const value = shift(start, i)
    const { byCategory, total } = summarize(expenses, value)
    const change = previous ? total - previous.total : 0
    const categoryChanges = {}
    if (previous) {
      // Include categories that dropped to zero as well as newly used ones.
      for (const name of Object.keys({ ...previous.byCategory, ...byCategory })) {
        categoryChanges[name] = (byCategory[name] || 0) - (previous.byCategory[name] || 0)
      }
    }
    // Before the first recorded expense there is no spending history to compare.
    if (previous || total) previous = { total, byCategory }
    return { value, byCategory, total, change, categoryChanges }
  })
}

// For each category, list 12 monthly amounts in sen and the percentages to use
// for the latest months and five older years. This keeps every demo repeatable.
const sampleYears = 5
const sampleDay = index => String(25 - 5 * index).padStart(2, '0')
const history = [
  ['Monthly groceries', 'Food & drinks',
    [54000, 48300, 32700, 53800, 47200, 52900, 41700, 42800, 37600, 45300, 49600, 43900],
    [100, 94, 98, 84, 88, 78]],
  ['Online shopping', 'Shopping',
    [39900, 16900, 21300, 49000, 23500, 31200, 15600, 40100, 17200, 20800, 36800, 36400],
    [100, 128, 88, 115, 76, 90]],
  ['Petrol', 'Transport',
    [21000, 18000, 15200, 27100, 17400, 21200, 16900, 21000, 16300, 21700, 17500, 23500],
    [100, 113, 97, 102, 83, 88]],
  ['Utilities', 'Bills',
    [16800, 17200, 16900, 16700, 18200, 17700, 15700, 17200, 14500, 15400, 16700, 16300],
    [100, 103, 94, 92, 89, 84]],
  ['Movie tickets', 'Entertainment',
    [12950, 9200, 5800, 13800, 10300, 8100, 9200, 10500, 4400, 11300, 7800, 12500],
    [100, 108, 92, 115, 93, 72]]
]

function sampleHistory(month) {
  const expenses = []
  const monthsBack = sampleYears * 12 + Number(month.slice(5)) - 1
  for (let offset = 1; offset <= monthsBack; offset++) {
    const period = shiftMonth(month, -offset)
    if (period < '1900-01') break
    history.forEach(([name, category, amounts, percentages], index) => {
      const base = amounts[(offset - 1) % 12]
      const amount = Math.round(base * percentages[Math.floor(offset / 12)] / 100)
      const date = period + '-' + sampleDay(index)
      expenses.push({ name, category, amount, date })
    })
  }
  return expenses
}

export function sampleData(today = localDate()) {
  const month = today.slice(0, 7)
  const day = Number(today.slice(-2))
  const purchases = [
    ['Nasi lemak', 'Food & drinks', 1250],
    ['Train pass', 'Transport', 5000],
    ['Running shoes', 'Shopping', 18900],
    ['Cinema tickets', 'Entertainment', 3600],
    ['Internet bill', 'Bills', 12900],
    ['Groceries', 'Food & drinks', 19800],
    ['Petrol', 'Transport', 9000],
    ['Desk lamp', 'Shopping', 13100],
    ['Dinner', 'Food & drinks', 8500],
    ['Music festival', 'Entertainment', 7900],
    ['Mobile plan', 'Bills', 3900],
    ['Weekly groceries', 'Food & drinks', 13000],
    ['Car service', 'Transport', 8000]
  ]
  const expenses = purchases.map(([name, category, amount], index) => ({
    name, category, amount,
    date: month + '-' + String(Math.max(1, day - index)).padStart(2, '0')
  }))
  return { expenses: expenses.concat(sampleHistory(month)), budget: 200000, sampleYears }
}

// Older demos had no version marker. Recognise their previous month by at least
// two distinct sample purchases before adding anything to a saved list.
export function extendSampleHistory(saved) {
  if (saved.sampleYears) return saved
  const matches = new Map()
  for (const row of saved.expenses) {
    const matchesSample = history.some(([name, category, amounts], index) =>
      row.name === name && row.category === category && row.amount === amounts[0] &&
      row.date.slice(-2) === sampleDay(index))
    if (!matchesSample) continue
    const month = row.date.slice(0, 7)
    if (!matches.has(month)) matches.set(month, new Set())
    matches.get(month).add(row.name)
  }
  const previous = [...matches].find(([, names]) => names.size >= 2)
  if (!previous) return saved

  // Leave the original 12-month window and any manually populated months intact.
  const month = shiftMonth(previous[0], 1)
  const cutoff = shiftMonth(month, -11)
  const occupied = new Set(saved.expenses.map(row => row.date.slice(0, 7)))
  const older = sampleHistory(month).filter(row =>
    row.date < cutoff && !occupied.has(row.date.slice(0, 7)))
  return { ...saved, expenses: saved.expenses.concat(older), sampleYears }
}

// Escape quotes, and keep spreadsheet apps from evaluating names as formulas.
export function toCSV(rows) {
  const lines = ['Date,Expense,Category,Amount (RM)']
  for (const { date, name, category, amount } of rows) {
    const safeName = /^[=+@\-]/.test(name.trimStart()) ? "'" + name : name
    lines.push([date, '"' + safeName.replaceAll('"', '""') + '"', category, amountText(amount, false)].join(','))
  }
  return lines.join('\r\n')
}
