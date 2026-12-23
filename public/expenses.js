// Amounts are stored and added in whole sen. Only the display uses ringgit.
export function parseAmount(input) {
  const value = input.trim()
  if (!/^(?:\d{1,6}(?:\.\d{1,2})?|\.\d{1,2})$/.test(value)) return null
  const [ringgit, sen = ''] = value.split('.')
  const amount = Number(ringgit) * 100 + Number(sen.padEnd(2, '0'))
  return amount > 0 ? amount : null
}

const format = new Intl.NumberFormat('en-MY', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
})

export function amountText(sen) {
  return format.format(sen / 100)
}

export function money(sen) {
  return 'RM ' + amountText(sen)
}

// Keep calendar dates in local time, including around midnight.
export function localDate(date = new Date()) {
  const pad = number => String(number).padStart(2, '0')
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-')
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

export function sampleData(today = localDate()) {
  const month = today.slice(0, 7)
  const previous = shiftMonth(month, -1)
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
  // The current month and eleven earlier months make up a full year of examples.
  const history = [
    ['Monthly groceries', 'Food & drinks', [54000, 48300, 32700, 53800, 47200, 52900, 41700, 42800, 37600, 45300, 49600]],
    ['Online shopping', 'Shopping', [39900, 16900, 21300, 49000, 23500, 31200, 15600, 40100, 17200, 20800, 36800]],
    ['Petrol', 'Transport', [21000, 18000, 15200, 27100, 17400, 21200, 16900, 21000, 16300, 21700, 17500]],
    ['Utilities', 'Bills', [16800, 17200, 16900, 16700, 18200, 17700, 15700, 17200, 14500, 15400, 16700]],
    ['Movie tickets', 'Entertainment', [12950, 9200, 5800, 13800, 10300, 8100, 9200, 10500, 4400, 11300, 7800]]
  ]
  history.forEach(([name, category, amounts], index) => {
    amounts.forEach((amount, offset) => {
      const date = shiftMonth(previous, -offset) + '-' + String(25 - 5 * index).padStart(2, '0')
      expenses.push({ name, category, amount, date })
    })
  })
  return { expenses, budget: 200000 }
}

// Escape quotes, and keep spreadsheet apps from evaluating names as formulas.
export function toCSV(rows) {
  const lines = ['Date,Expense,Category,Amount (RM)']
  for (const { date, name, category, amount } of rows) {
    const safeName = /^[=+@\-]/.test(name.trimStart()) ? "'" + name : name
    lines.push([date, '"' + safeName.replaceAll('"', '""') + '"', category, (amount / 100).toFixed(2)].join(','))
  }
  return lines.join('\r\n')
}
