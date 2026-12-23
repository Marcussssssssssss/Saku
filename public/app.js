import { amountText, localDate, money, monthlyHistory, parseAmount, sampleData, shiftMonth, summarize, toCSV } from './expenses.js'

const $ = selector => document.querySelector(selector)
const storageKey = 'saku.v1'
const rangeKey = 'saku.insightMonths'
const months = $('#months')
for (let i = 2; i <= 12; i++) {
  months.add(new Option(i + ' months', i))
}
months.value = '6'
const categories = {
  'Food & drinks': 'food',
  Shopping: 'shopping',
  Transport: 'transport',
  Bills: 'bills',
  Entertainment: 'entertainment',
  Other: 'other'
}
for (const name of Object.keys(categories)) {
  $('#category').add(new Option(name, name))
  $('#filter').add(new Option(name, name))
}

const currentMonth = () => localDate().slice(0, 7)
const views = { '#overview': 'Overview', '#expenses': 'Expenses', '#insights': 'Insights' }
const monthFormat = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' })
const monthLabel = value => monthFormat.format(new Date(value + '-01T12:00'))
const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' })
let month = currentMonth()
let chartEnd = month
let data = sampleData()
let editing = null
let timer

function showNotice(message) {
  clearTimeout(timer)
  $('#notice').textContent = message
  timer = setTimeout(() => { $('#notice').textContent = '' }, 2500)
}

function storageWarning() {
  $('#status').classList.add('warning')
  $('#status').textContent = 'Session only'
  $('#status').title = 'Browser storage is unavailable. Changes will be lost on reload.'
  showNotice($('#status').title)
}

function save(message) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(data))
    showNotice(message)
  } catch {
    storageWarning()
  }
  render()
}

try {
  const stored = localStorage.getItem(storageKey)
  if (stored) data = JSON.parse(stored)
  else localStorage.setItem(storageKey, JSON.stringify(data))

  const savedMonths = Number(localStorage.getItem(rangeKey))
  if (savedMonths === 1) {
    months.value = '2'
    localStorage.setItem(rangeKey, months.value)
  } else if (Number.isInteger(savedMonths) && savedMonths >= 2 && savedMonths <= 12) {
    months.value = savedMonths
  }
} catch {
  storageWarning()
}

months.onchange = () => {
  try {
    localStorage.setItem(rangeKey, months.value)
  } catch {
    showNotice('The month range will reset when you reload.')
  }
  chartEnd = month
  render()
}

function drawSummary(total) {
  $('#spent').textContent = money(total)
  $('#spent').classList.toggle('compact', total >= 1000000)
  const last = summarize(data.expenses, shiftMonth(month, -1)).total
  $('#comparison').hidden = last === 0 || last === total
  if (last && last !== total) {
    $('#comparison b').textContent = (Math.abs(total - last) / last * 100).toFixed(1) + '%'
    $('#comparison').classList.toggle('higher', total > last)
    $('#comparison span').setAttribute('aria-label', $('#comparison b').textContent + (total > last ? ' higher' : ' lower'))
  }
  const left = data.budget - total
  $('#limit').textContent = money(data.budget)
  $('#meter').max = data.budget
  $('#meter').value = Math.min(data.budget, total)
  $('.budget').classList.toggle('over', left < 0)
  $('#remaining').textContent = money(Math.abs(left)) + (left < 0 ? ' over budget' : ' left')
  $('#used').textContent = Math.round(total / data.budget * 100) + '% used'
}

function drawCategories({ rows, byCategory, total }) {
  $('#count').textContent = rows.length
  $('#unit').textContent = rows.length === 1 ? 'expense' : 'expenses'
  $('#legend').replaceChildren()
  const slices = []
  let start = 0
  // The top half of a circle takes up 180 degrees, or 50% of a conic gradient.
  const categoriesBySpend = Object.entries(byCategory).sort((a, b) => b[1] - a[1])
  for (const [name, amount] of categoriesBySpend) {
    const color = 'var(--' + categories[name] + ')'
    const share = amount / total
    const end = start + share * 50
    const gap = Math.min(0.26, share * 8)
    slices.push(`transparent ${start}% ${start + gap}%, ${color} ${start + gap}% ${end - gap}%, transparent ${end - gap}% ${end}%`)
    start = end
    const link = document.createElement('a')
    link.href = '#expenses'
    link.style.setProperty('--dot', color)
    link.textContent = name
    const sum = document.createElement('strong')
    sum.textContent = money(amount)
    const percent = document.createElement('span')
    percent.textContent = share < 0.005 ? '<1%' : Math.round(share * 100) + '%'
    link.append(sum, percent)
    link.onclick = () => { $('#filter').value = name }
    $('#legend').append(link)
  }
  $('.arc').style.background = total ? 'conic-gradient(from 270deg, ' + slices.join(', ') + ')' : ''
  if (!total) $('#legend').textContent = 'Your categories will appear here when you add an expense.'
}

function expenseRow(item) {
  const row = $('#entry').content.firstElementChild.cloneNode(true)
  const icon = categories[item.category]
  row.className = icon
  row.querySelector('.tile use').setAttribute('href', './icons.svg#' + icon)
  row.querySelector('strong').textContent = item.name
  row.querySelector('.category').textContent = item.category
  row.querySelector('time').dateTime = item.date
  row.querySelector('time').textContent = dateFormat.format(new Date(item.date + 'T12:00'))
  row.querySelector('.amount').textContent = money(item.amount)
  row.querySelector('button').onclick = () => openExpense(item)
  return row
}

function displayRows(rows, full) {
  $('#filters').hidden = !full
  $('#download').hidden = !full
  $('#view-all').hidden = full
  let visible = rows.slice(0, 5)
  if (full) {
    const search = $('#search').value.toLowerCase().trim()
    const filter = $('#filter').value
    visible = rows.filter(row => (!filter || row.category === filter) && row.name.toLowerCase().includes(search))
    $('#download').disabled = !visible.length
    $('#download').onclick = () => downloadExpenses(visible)
  }
  $('.list-heading h2').textContent = full ? (visible.length === 1 ? '1 expense' : visible.length + ' expenses') : 'Recent expenses'
  $('#entries').replaceChildren(...visible.map(expenseRow))
  $('#empty').hidden = visible.length > 0
  $('#empty').textContent = rows.length ? 'No expenses match your filters.' : 'No expenses this month. Use Add expense to record one.'
}

function downloadExpenses(rows) {
  const csv = new Blob([toCSV(rows)], { type: 'text/csv;charset=utf-8' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(csv)
  link.download = 'Saku-' + month + '.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

const shortMonth = value => monthLabel(value).slice(0, 3) + ' ' + value.slice(0, 4)

function drawInsights() {
  const history = monthlyHistory(data.expenses, chartEnd, Number(months.value))
  const start = history[0].value
  const end = history.at(-1).value
  const range = shortMonth(start) + ' – ' + shortMonth(end)
  $('#range').textContent = range + ' · Amounts in RM'
  drawBars(history)
  drawComparison(history)
}

function drawBars(history) {
  const max = Math.max(1, ...history.map(item => item.total))
  const bars = $('#bars')
  bars.classList.toggle('dense', history.length > 7)
  bars.replaceChildren()
  for (const { value, total } of history) {
    const button = document.createElement('button')
    button.setAttribute('aria-pressed', value === month)
    button.setAttribute('aria-label', monthLabel(value) + ', ' + money(total))
    button.title = monthLabel(value) + ' · ' + money(total)
    const amount = document.createElement('strong')
    amount.textContent = amountText(total)
    const bar = document.createElement('span')
    bar.className = 'bar'
    bar.style.setProperty('--share', total / max)
    const caption = document.createElement('span')
    caption.textContent = shortMonth(value)
    button.append(amount, bar, caption)
    button.onclick = () => {
      // Selecting a bar highlights the same column without moving the date range.
      month = value
      render()
      $('#bars [aria-pressed=true]').focus({ preventScroll: true })
    }
    bars.append(button)
  }
}

function drawComparison(history) {
  const selected = history.findIndex(item => item.value === month)
  const previous = shiftMonth(month, -1)
  const last = history[selected - 1] ?? summarize(data.expenses, previous)
  const showChange = month !== '1900-01'
  $('#change-description').textContent = showChange
    ? 'Amounts in RM · Change in ' + shortMonth(month) + ' vs ' + shortMonth(previous)
    : 'Amounts in RM'

  const table = $('#comparison-table')
  table.classList.toggle('dense', history.length > 7)
  const header = table.tHead.rows[0]
  header.replaceChildren()
  const column = (text, active = false) => {
    const th = document.createElement('th')
    th.scope = 'col'
    th.textContent = text
    if (active) th.className = 'selected'
    header.append(th)
  }
  column('Category')
  for (const item of history) column(shortMonth(item.value), item.value === month)

  const body = table.tBodies[0]
  body.replaceChildren()
  function addRow(name, getAmount) {
    const row = body.insertRow()
    const label = document.createElement('th')
    label.scope = 'row'
    label.textContent = name
    if (categories[name]) label.style.setProperty('--dot', 'var(--' + categories[name] + ')')
    row.append(label)
    for (const item of history) {
      const value = getAmount(item)
      const cell = row.insertCell()
      cell.dataset.month = shortMonth(item.value)
      cell.textContent = amountText(value)
      if (item.value !== month) continue
      cell.className = 'selected'
      const change = value - getAmount(last)
      if (!showChange || !change) continue
      const delta = document.createElement('small')
      delta.textContent = (change > 0 ? '+' : '−') + amountText(Math.abs(change))
      delta.className = change > 0 ? 'increase' : 'decrease'
      cell.append(delta)
    }
  }
  for (const name of Object.keys(categories)) {
    if (history.some(item => item.byCategory[name])) addRow(name, item => item.byCategory[name] || 0)
  }
  addRow('Total', item => item.total)
  fitComparison()
}

// When the table can't fit, group the same cells into evenly sized rows per category.
function fitComparison() {
  const table = $('#comparison-table')
  const width = table.parentElement.clientWidth
  if (!width) return
  table.classList.remove('stacked')
  if (table.scrollWidth <= width) return
  const count = Number(months.value)
  const rows = Math.ceil(count / Math.max(1, Math.floor(width / 86)))
  table.style.setProperty('--columns', Math.ceil(count / rows))
  table.classList.add('stacked')
}
new ResizeObserver(fitComparison).observe($('.comparison-body'))

function render() {
  const view = views[location.hash] || 'Overview'
  $('h1').textContent = view
  $('#month span').textContent = monthLabel(month)
  $('#prev').disabled = month === '1900-01'
  $('#next').disabled = month === '9999-12'
  for (const link of document.querySelectorAll('nav a')) {
    if (views[link.hash] === view) link.setAttribute('aria-current', 'page')
    else link.removeAttribute('aria-current')
  }

  $('.summary').hidden = $('.breakdown').hidden = view !== 'Overview'
  $('.workspace').hidden = view === 'Insights'
  $('.insights').hidden = view !== 'Insights'
  if (view === 'Insights') return drawInsights()
  const summary = summarize(data.expenses, month)
  chartEnd = month
  if (view === 'Overview') {
    drawSummary(summary.total)
    drawCategories(summary)
  }
  displayRows(summary.rows, view === 'Expenses')
}

function clearFilters() {
  $('#filter').value = ''
  $('#search').value = ''
}

function openExpense(item = null) {
  editing = item
  $('#remove').hidden = !editing
  $('#form-title').textContent = item ? 'Edit expense' : 'Add expense'
  $('#save').textContent = item ? 'Save changes' : 'Add expense'
  $('#name').value = item?.name ?? ''
  $('#amount').value = item ? (item.amount / 100).toFixed(2) : ''
  $('#amount').setCustomValidity('')
  $('#category').value = item?.category ?? 'Food & drinks'
  $('#date').value = item?.date ?? (month === currentMonth() ? localDate() : month + '-01')
  $('#expense-dialog').showModal()
}

function readAmount(input) {
  const amount = parseAmount(input.value)
  if (amount === null) {
    input.setCustomValidity('Enter RM 0.01 to RM 999,999.99 with up to two decimal places and no commas.')
    input.reportValidity()
  }
  return amount
}

$('#expense-form').onsubmit = event => {
  event.preventDefault()
  const amount = readAmount($('#amount'))
  if (!amount) return
  const expense = { name: $('#name').value.trim(), category: $('#category').value, date: $('#date').value, amount }
  if (editing) Object.assign(editing, expense)
  else data.expenses.unshift(expense)
  month = expense.date.slice(0, 7)
  chartEnd = month
  clearFilters()
  $('#expense-dialog').close()
  save(editing ? 'Expense updated' : 'Expense added')
}

$('#remove').onclick = () => {
  confirmAction('Delete expense?', editing.name + ' for ' + money(editing.amount) + ' will be removed.', 'Delete', () => {
    data.expenses = data.expenses.filter(item => item !== editing)
    $('#expense-dialog').close()
    save('Expense deleted')
  })
}

function openSettings() {
  $('#budget').value = (data.budget / 100).toFixed(2)
  $('#budget').setCustomValidity('')
  $('#preferences').showModal()
}

$('#budget-form').onsubmit = event => {
  event.preventDefault()
  const budget = readAmount($('#budget'))
  if (!budget) return
  data.budget = budget
  $('#preferences').close()
  save('Budget updated')
}

function confirmAction(title, message, action, onConfirm) {
  const dialog = $('#confirm')
  $('#confirm-title').textContent = title
  $('#confirm-message').textContent = message
  $('#confirm-action').textContent = action
  dialog.returnValue = 'cancel'
  dialog.onclose = () => {
    if (dialog.returnValue === 'ok') onConfirm()
  }
  dialog.showModal()
}

$('#reset').onclick = () => confirmAction('Reset sample data?', 'This replaces all your expenses and budget in this browser with the original examples.', 'Reset', () => {
  data = sampleData()
  month = currentMonth()
  chartEnd = month
  clearFilters()
  $('#preferences').close()
  save('Sample data restored')
})

const picker = $('#month-picker')
const options = $('#period-options')

function selectMonth(value) {
  month = value
  chartEnd = month
  if (picker.matches(':popover-open')) picker.hidePopover()
  render()
}

// Browsing years is temporary. Only a month selection changes the dashboard.
function showPeriods(year, choosingYear = false) {
  const firstYear = year - (year - 1900) % 12
  const step = choosingYear ? 12 : 1
  const heading = $('#picker-year')
  heading.querySelector('span').textContent = choosingYear ? firstYear + ' – ' + (firstYear + 11) : year
  heading.title = choosingYear ? 'Show months' : 'Choose year'
  heading.setAttribute('aria-expanded', choosingYear)
  heading.onclick = () => showPeriods(year, !choosingYear)

  for (const [id, direction, label] of [['prev-year', -1, 'Previous'], ['next-year', 1, 'Next']]) {
    const button = $('#' + id)
    const target = year + direction * step
    button.disabled = target < 1900 || target > 9999
    button.setAttribute('aria-label', label + (choosingYear ? ' 12 years' : ' year'))
    button.onclick = () => showPeriods(target, choosingYear)
  }

  options.replaceChildren()
  for (let i = 0; i < 12; i++) {
    const button = document.createElement('button')
    if (choosingYear) {
      const value = firstYear + i
      button.textContent = value
      button.setAttribute('aria-pressed', value === year)
      button.onclick = () => {
        showPeriods(value)
        options.children[Number(month.slice(5)) - 1].focus()
      }
    } else {
      const value = year + '-' + String(i + 1).padStart(2, '0')
      const label = monthFormat.format(new Date(year, i, 1))
      button.textContent = label.slice(0, 3)
      button.setAttribute('aria-label', label)
      button.setAttribute('aria-pressed', value === month)
      button.autofocus = value === month
      button.onclick = () => selectMonth(value)
    }
    options.append(button)
  }
}

picker.addEventListener('beforetoggle', event => {
  if (event.newState === 'open') showPeriods(Number(month.slice(0, 4)))
})
options.onkeydown = event => {
  const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }[event.key]
  if (!offset) return
  event.preventDefault()
  const index = Array.from(options.children).indexOf(event.target)
  options.children[index + offset]?.focus()
}
$('#this-month').onclick = () => selectMonth(currentMonth())
$('#prev').onclick = () => selectMonth(shiftMonth(month, -1))
$('#next').onclick = () => selectMonth(shiftMonth(month, 1))
$('#search').oninput = render
$('#filter').onchange = render
$('#add').onclick = () => openExpense()
$('#settings').onclick = openSettings
$('#budget-edit').onclick = openSettings
for (const button of document.querySelectorAll('.close')) {
  button.onclick = () => button.closest('dialog').close()
}
for (const input of [$('#amount'), $('#budget')]) {
  input.oninput = () => input.setCustomValidity('')
}
window.onhashchange = () => {
  if (location.hash !== '#expenses') clearFilters()
  render()
  window.scrollTo(0, 0)
}
render()
