import { amountError, amountText, defaultExpenseDate, expenseImpact, extendSampleHistory, groupAmountInput, isGroupedAmount, localDate, money, monthlyHistory, parseAmount, sampleData, shiftMonth, summarize, toCSV, yearlyHistory } from './expenses.js'

const $ = selector => document.querySelector(selector)
const storageKey = 'saku.v1'
const months = $('#months')
const years = $('#years')
const yearlyView = () => location.hash === '#insights' && $('#yearly').checked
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
let data
let editing = null
let timer

function showNotice(message, duration = 2500) {
  clearTimeout(timer)
  $('#notice').textContent = message
  timer = setTimeout(() => { $('#notice').textContent = '' }, duration)
}

function storageWarning() {
  showNotice('Browser storage is unavailable. Changes will be lost on reload.', 6000)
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
  const saved = JSON.parse(localStorage.getItem(storageKey))
  data = saved ? extendSampleHistory(saved) : sampleData()
  if (data !== saved) localStorage.setItem(storageKey, JSON.stringify(data))
} catch {
  data ??= sampleData()
  storageWarning()
}

// Keep the two comparison ranges independent when switching views.
function setupRange(select, unit, key, initialCount) {
  for (let i = 2; i <= 12; i++) {
    select.add(new Option(i + ' ' + unit, i))
  }
  select.value = initialCount
  try {
    const saved = Number(localStorage.getItem(key))
    if (Number.isInteger(saved) && saved >= 1 && saved <= 12) {
      select.value = Math.max(2, saved)
      if (saved === 1) localStorage.setItem(key, select.value)
    }
  } catch {
    storageWarning()
  }
  select.onchange = () => {
    try {
      localStorage.setItem(key, select.value)
    } catch {
      showNotice('The comparison range will reset when you reload.')
    }
    chartEnd = month
    render()
  }
}

setupRange(months, 'months', 'saku.insightMonths', 6)
setupRange(years, 'years', 'saku.insightYears', 5)
$('#period-switch').onchange = () => {
  // Keep the chart in place unless the selection moved to a different year.
  if (chartEnd.slice(0, 4) !== month.slice(0, 4)) chartEnd = month
  render()
}

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumSignificantDigits: 4 })

// Large multiples are easier to read than a seven-digit percentage.
function multiple(ratio) {
  return (ratio >= 1000000 ? compact.format(ratio) : Math.round(ratio).toLocaleString('en-MY')) + '×'
}

function drawSummary(total) {
  $('#spent').textContent = money(total)
  $('#spent').classList.toggle('compact', total >= 1000000)
  const last = summarize(data.expenses, shiftMonth(month, -1)).total
  $('#comparison').hidden = last === 0 || last === total
  if (last && last !== total) {
    const ratio = total / last
    const change = ratio >= 100 ? multiple(ratio) : (Math.abs(total - last) / last * 100).toFixed(1) + '%'
    $('#comparison b').textContent = change
    $('#comparison').classList.toggle('higher', total > last)
    $('#comparison span').setAttribute('aria-label', ratio >= 100 ? change : change + (total > last ? ' higher' : ' lower'))
  }
  const left = data.budget - total
  $('#limit').textContent = money(data.budget)
  $('#meter').max = data.budget
  $('#meter').value = Math.min(data.budget, total)
  $('.budget').classList.toggle('over', left < 0)
  $('#remaining').textContent = money(Math.abs(left)) + (left < 0 ? ' over budget' : ' left')
  const used = total / data.budget
  $('#used').textContent = used >= 100 ? multiple(used) + ' budget' : Math.round(used * 100) + '% used'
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
    link.classList.toggle('large', amount >= 100000000)
    link.style.setProperty('--dot', color)
    link.textContent = name
    const sum = document.createElement('strong')
    sum.textContent = money(amount)
    const percent = document.createElement('span')
    percent.textContent = share < 0.005 ? '<1%' : share >= 0.995 && amount < total ? '>99%' : Math.round(share * 100) + '%'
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
  const button = row.querySelector('button')
  button.classList.toggle('large', item.amount >= 100000000)
  button.onclick = () => openExpense(item)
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

function drawInsights(yearly) {
  months.hidden = yearly
  years.hidden = !yearly
  const unit = yearly ? 'year' : 'month'
  const history = yearly
    ? yearlyHistory(data.expenses, chartEnd.slice(0, 4), Number(years.value))
    : monthlyHistory(data.expenses, chartEnd, Number(months.value))
  const selected = yearly ? month.slice(0, 4) : month
  for (const item of history) {
    item.label = yearly ? item.value : shortMonth(item.value)
    item.selected = item.value === selected
  }
  $('#spending-title').textContent = yearly ? 'Yearly spending' : 'Monthly spending'
  $('#range').textContent = history[0].label + ' – ' + history.at(-1).label + ' · Amounts in RM'
  $('#bars').setAttribute('aria-label', 'Select a ' + unit + ' to highlight its category breakdown')
  $('#change-description').textContent = 'Amounts in RM · Change from the previous ' + unit + ' shown below each amount'
  drawBars(history, yearly)
  drawComparison(history)
}

function drawBars(history, yearly) {
  const max = Math.max(1, ...history.map(item => item.total))
  const bars = $('#bars')
  bars.classList.toggle('dense', history.length > 7)
  bars.replaceChildren()
  for (const { value, total, label, selected } of history) {
    const button = document.createElement('button')
    const fullLabel = yearly ? value : monthLabel(value)
    button.setAttribute('aria-pressed', selected)
    button.setAttribute('aria-label', fullLabel + ', ' + money(total))
    button.title = fullLabel + ' · ' + money(total)
    const amount = document.createElement('strong')
    // Full precision stays in the button label, tooltip and comparison table.
    amount.textContent = total >= 10000000 ? compact.format(total / 100) : amountText(total)
    const bar = document.createElement('span')
    bar.className = total ? 'bar' : 'bar empty'
    bar.style.setProperty('--share', total / max)
    const caption = document.createElement('span')
    caption.textContent = label
    button.append(amount, bar, caption)
    button.onclick = () => {
      // Selecting a bar highlights the same column without moving the date range.
      month = yearly ? value + month.slice(4) : value
      render()
      $('#bars [aria-pressed=true]').focus({ preventScroll: true })
    }
    bars.append(button)
  }
}

function drawComparison(history) {
  const table = $('#comparison-table')
  table.classList.toggle('dense', history.length > 7)
  const header = table.tHead.rows[0]
  header.replaceChildren()
  const column = (text, active = false) => {
    const th = document.createElement('th')
    th.scope = 'col'
    th.textContent = text
    if (active) {
      th.className = 'selected'
      th.setAttribute('aria-current', 'true')
    }
    header.append(th)
  }
  column('Category')
  for (const item of history) column(item.label, item.selected)

  const body = table.tBodies[0]
  body.replaceChildren()
  function addRow(name, getAmount, getChange) {
    const row = body.insertRow()
    const label = document.createElement('th')
    label.scope = 'row'
    label.textContent = name
    if (categories[name]) label.style.setProperty('--dot', 'var(--' + categories[name] + ')')
    row.append(label)
    for (const item of history) {
      const value = getAmount(item)
      const cell = row.insertCell()
      cell.dataset.period = item.label
      cell.textContent = amountText(value)
      if (item.selected) cell.className = 'selected'
      const change = getChange(item)
      const delta = document.createElement('small')
      const sign = change > 0 ? '+' : change < 0 ? '−' : ''
      delta.textContent = sign + amountText(Math.abs(change))
      if (change) delta.className = change > 0 ? 'increase' : 'decrease'
      cell.append(delta)
    }
  }
  for (const name of Object.keys(categories)) {
    if (history.some(item => item.byCategory[name] || item.categoryChanges[name])) {
      addRow(name, item => item.byCategory[name] || 0, item => item.categoryChanges[name] || 0)
    }
  }
  addRow('Total', item => item.total, item => item.change)
  fitComparison()
}

// When the table can't fit, group the same cells into evenly sized rows per category.
function fitComparison() {
  const table = $('#comparison-table')
  const width = table.parentElement.clientWidth
  if (!width) return
  table.classList.remove('stacked')
  if (table.scrollWidth <= width) return
  const columns = Array.from(table.tHead.rows[0].cells).slice(1)
  const count = columns.length
  const cellWidth = Math.max(86, ...columns.map(cell => cell.offsetWidth))
  const rows = Math.ceil(count / Math.max(1, Math.floor(width / cellWidth)))
  table.style.setProperty('--columns', Math.ceil(count / rows))
  table.classList.add('stacked')
}
new ResizeObserver(fitComparison).observe($('.comparison-body'))

function render() {
  const view = views[location.hash] || 'Overview'
  const yearly = yearlyView()
  const unit = yearly ? 'year' : 'month'
  $('h1').textContent = view
  $('#month span').textContent = yearly ? month.slice(0, 4) : monthLabel(month)
  $('#month').title = yearly ? 'Choose year' : 'Choose month and year'
  $('#month-picker').setAttribute('aria-label', $('#month').title)
  $('#this-month span').textContent = 'This ' + unit
  $('#prev').setAttribute('aria-label', 'Previous ' + unit)
  $('#next').setAttribute('aria-label', 'Next ' + unit)
  $('#prev').disabled = yearly ? month.startsWith('1900-') : month === '1900-01'
  $('#next').disabled = yearly ? month.startsWith('9999-') : month === '9999-12'
  for (const link of document.querySelectorAll('nav a')) {
    if (views[link.hash] === view) link.setAttribute('aria-current', 'page')
    else link.removeAttribute('aria-current')
  }

  $('.summary').hidden = $('.breakdown').hidden = view !== 'Overview'
  $('.workspace').hidden = view === 'Insights'
  $('.insights').hidden = view !== 'Insights'
  if (view === 'Insights') return drawInsights(yearly)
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

const nameInput = $('#name')
const amountInput = $('#amount')
const budgetInput = $('#budget')
const dateInput = $('#date')

function showError(input, message) {
  const error = $('#' + input.id + '-error')
  if (error.textContent !== message) error.textContent = message
  input.setCustomValidity(message)
  if (message) input.setAttribute('aria-invalid', 'true')
  else input.removeAttribute('aria-invalid')
}

function checkName() {
  showError(nameInput, nameInput.value.trim() ? '' : 'Enter an expense name.')
}

function checkDate() {
  dateInput.max = localDate()
  let message = ''
  if (dateInput.validity.rangeOverflow) message = 'Choose today or an earlier date.'
  else if (dateInput.validity.rangeUnderflow) message = 'Choose 1 Jan 1900 or later.'
  else if (!dateInput.value) message = 'Enter a valid date.'
  showError(dateInput, message)
}

function setupMoneyField(input, validate) {
  const countCommas = value => value.match(/,/g)?.length ?? 0
  let retainedCommas = 0
  input.onbeforeinput = event => {
    const { value, selectionStart: start, selectionEnd: end } = input
    // Only regroup separators that were already present outside the selection.
    retainedCommas = isGroupedAmount(value) ? countCommas(value.slice(0, start) + value.slice(end)) : 0
    if (!retainedCommas || start !== end || event.isComposing) return
    // Backspace and Delete beside an automatic comma should remove a digit.
    if (event.inputType === 'deleteContentBackward' && value[start - 1] === ',') {
      input.setSelectionRange(start - 2, start)
    } else if (event.inputType === 'deleteContentForward' && value[start] === ',') {
      input.setSelectionRange(start, start + 2)
    }
  }
  input.oninput = input.oncompositionend = event => {
    if (event.isComposing) return
    // Validate new commas as entered. A pasted 12,50 must never become 1,250.
    if (countCommas(input.value) <= retainedCommas) {
      const { value, caret } = groupAmountInput(input.value, input.selectionStart)
      if (input.value !== value) {
        input.value = value
        input.setSelectionRange(caret, caret)
      }
    }
    retainedCommas = 0
    validate(true)
  }
  input.onblur = () => validate(false)
}

function checkMoney(input, typing) {
  const error = amountError(input.value, typing)
  const value = typing ? input.value.replace(/\.$/, '') : input.value
  const amount = error ? null : parseAmount(value)
  // Only complete the decimal places once editing ends or the form is submitted.
  if (!typing && amount !== null) input.value = amountText(amount)
  showError(input, error)
  return amount
}

function checkExpense(typing = false) {
  checkDate()
  const amount = checkMoney(amountInput, typing)
  const impact = $('#impact')
  impact.hidden = !dateInput.validity.valid
  if (impact.hidden) return null

  const date = dateInput.value
  const { remaining, error } = expenseImpact(data, date, amount ?? 0, amount ? editing : null)
  if (error) {
    showError(amountInput, error)
    impact.hidden = true
    return null
  }
  impact.classList.toggle('over', remaining < 0)
  const period = shortMonth(date.slice(0, 7))
  $('#impact span').textContent = amount ? 'After saving · ' + period : period + ' budget'
  $('#impact strong').textContent = money(Math.abs(remaining)) + (remaining < 0 ? ' over budget' : ' left')
  return amount
}

nameInput.onblur = nameInput.oninput = checkName
setupMoneyField(amountInput, checkExpense)
setupMoneyField(budgetInput, typing => checkMoney(budgetInput, typing))
dateInput.oninput = () => {
  // Changing the date must not clear an amount error or flag a field still untouched.
  const untouched = !amountInput.value && !amountInput.validity.customError
  checkExpense(untouched)
}
dateInput.onfocus = checkDate

function openExpense(item = null) {
  editing = item
  $('#remove').hidden = !editing
  $('#form-title').textContent = item ? 'Edit expense' : 'Add expense'
  $('#save').textContent = item ? 'Save changes' : 'Add expense'
  nameInput.value = item?.name ?? ''
  showError(nameInput, '')
  amountInput.value = item ? amountText(item.amount) : ''
  $('#category').value = item?.category ?? 'Food & drinks'
  dateInput.value = item?.date ?? defaultExpenseDate(month)
  checkExpense(true)
  $('#expense-dialog').showModal()
}

$('#expense-form').onsubmit = event => {
  event.preventDefault()
  // Check again before changing a record, even if the dialog stayed open overnight.
  checkName()
  const amount = checkExpense()
  if (!nameInput.validity.valid) return nameInput.focus()
  if (!amountInput.validity.valid) return amountInput.focus()
  if (!dateInput.validity.valid) return dateInput.focus()
  const expense = { name: nameInput.value.trim(), category: $('#category').value, date: dateInput.value, amount }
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

$('#budget-edit').onclick = () => {
  budgetInput.value = amountText(data.budget)
  checkMoney(budgetInput, true)
  $('#budget-dialog').showModal()
}

$('#budget-form').onsubmit = event => {
  event.preventDefault()
  const budget = checkMoney(budgetInput, false)
  if (!budget) return budgetInput.focus()
  data.budget = budget
  $('#budget-dialog').close()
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
  $('#budget-dialog').close()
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

// In Yearly mode, choosing a year finishes the selection in one step.
function showPeriods(year, choosingYear = false) {
  const yearly = yearlyView()
  const firstYear = year - (year - 1900) % 12
  const yearRange = firstYear + ' – ' + (firstYear + 11)
  const step = choosingYear ? 12 : 1
  const heading = $('#picker-year')
  heading.hidden = yearly
  $('#year-range').hidden = !yearly
  $('#year-range').textContent = yearRange
  heading.querySelector('span').textContent = choosingYear ? yearRange : year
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
      const selected = value === (yearly ? Number(month.slice(0, 4)) : year)
      button.setAttribute('aria-pressed', selected)
      button.autofocus = yearly && selected
      button.onclick = () => {
        if (yearly) return selectMonth(value + month.slice(4))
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
  if (event.newState === 'open') showPeriods(Number(month.slice(0, 4)), yearlyView())
})
options.onkeydown = event => {
  const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }[event.key]
  if (!offset) return
  event.preventDefault()
  const index = Array.from(options.children).indexOf(event.target)
  options.children[index + offset]?.focus()
}
$('#this-month').onclick = () => selectMonth(currentMonth())
$('#prev').onclick = () => selectMonth(shiftMonth(month, yearlyView() ? -12 : -1))
$('#next').onclick = () => selectMonth(shiftMonth(month, yearlyView() ? 12 : 1))
$('#search').oninput = render
$('#filter').onchange = render
$('#add').onclick = () => openExpense()
for (const button of document.querySelectorAll('.close')) {
  button.onclick = () => button.closest('dialog').close()
}
window.onhashchange = () => {
  if (location.hash !== '#expenses') clearFilters()
  render()
  window.scrollTo(0, 0)
}
render()
