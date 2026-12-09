/* =============================================
   Expense & Budget Visualizer — app.js
   Vanilla JS · LocalStorage · Chart.js
   Optional features: sort, limit alert, dark/light mode
   ============================================= */

'use strict';

/* ---- State ---- */
let transactions = [];
let spendingLimit = null;
let sortOrder = 'date-desc';
let customCategories = [];   // stores extra categories the user adds
let pieChart = null;

/* ---- Category config ---- */
const BUILT_IN_CATS = ['Food', 'Transport', 'Fun'];

const CAT_META = {
  Food:      { icon: '🍔', badgeClass: 'badge-food',      color: '#f97316' },
  Transport: { icon: '🚌', badgeClass: 'badge-transport', color: '#3b82f6' },
  Fun:       { icon: '🎉', badgeClass: 'badge-fun',        color: '#a855f7' },
  Income:    { icon: '💵', badgeClass: 'badge-income',     color: '#10b981' },
  Custom:    { icon: '✏️', badgeClass: 'badge-custom',     color: '#6366f1' },
};

function getCatMeta(category) {
  return CAT_META[category] || { icon: '📌', badgeClass: 'badge-custom', color: '#6366f1' };
}

/* ---- DOM refs ---- */
const form               = document.getElementById('transaction-form');
const itemNameEl         = document.getElementById('item-name');
const amountEl           = document.getElementById('amount');
const categoryEl         = document.getElementById('category');
const typeEl             = document.getElementById('type');
const customCategoryWrap = document.getElementById('custom-category-wrap');
const customCategoryEl   = document.getElementById('custom-category');
const customOptionEl     = document.getElementById('custom-option');

const totalBalanceEl     = document.getElementById('total-balance');
const totalIncomeEl      = document.getElementById('total-income');
const totalExpenseEl     = document.getElementById('total-expense');

const transactionListEl  = document.getElementById('transaction-list');
const listEmptyEl        = document.getElementById('list-empty');

const sortSelectEl       = document.getElementById('sort-select');
const clearAllBtn        = document.getElementById('clear-all-btn');

const spendingLimitEl    = document.getElementById('spending-limit');
const setLimitBtn        = document.getElementById('set-limit-btn');
const clearLimitBtn      = document.getElementById('clear-limit-btn');
const limitInfoEl        = document.getElementById('limit-info');
const limitAlertEl       = document.getElementById('limit-alert');
const limitDisplayEl     = document.getElementById('limit-display');

const themeToggleBtn     = document.getElementById('theme-toggle');
const themeIconEl        = document.getElementById('theme-icon');

const chartCanvas        = document.getElementById('spending-chart');
const chartEmptyEl       = document.getElementById('chart-empty');

/* =============================================
   LocalStorage helpers
   ============================================= */
function saveToStorage() {
  localStorage.setItem('bv_transactions',     JSON.stringify(transactions));
  localStorage.setItem('bv_spendingLimit',    JSON.stringify(spendingLimit));
  localStorage.setItem('bv_customCategories', JSON.stringify(customCategories));
}

function loadFromStorage() {
  try {
    const tx  = localStorage.getItem('bv_transactions');
    const lim = localStorage.getItem('bv_spendingLimit');
    const cc  = localStorage.getItem('bv_customCategories');

    transactions      = tx  ? JSON.parse(tx)  : [];
    spendingLimit     = lim ? JSON.parse(lim) : null;
    customCategories  = cc  ? JSON.parse(cc)  : [];
  } catch {
    transactions = []; spendingLimit = null; customCategories = [];
  }
}

function loadThemeFromStorage() {
  const saved = localStorage.getItem('bv_theme') || 'light';
  applyTheme(saved, false);
}

function saveThemeToStorage(theme) {
  localStorage.setItem('bv_theme', theme);
}

/* =============================================
   Theme
   ============================================= */
function applyTheme(theme, save = true) {
  document.documentElement.setAttribute('data-theme', theme);
  themeIconEl.textContent = theme === 'dark' ? '☀️' : '🌙';
  if (save) saveThemeToStorage(theme);
  if (pieChart) updateChartColors();
}

themeToggleBtn.addEventListener('click', () => {
  const current = document.documentElement.getAttribute('data-theme') || 'light';
  applyTheme(current === 'dark' ? 'light' : 'dark');
});

/* =============================================
   Custom Categories
   ============================================= */
function refreshCategoryOptions() {
  // Remove all options except the first (placeholder) and built-ins
  while (categoryEl.options.length > 1 + BUILT_IN_CATS.length + 1) {
    // keep placeholder, built-ins, 'Custom' sentinel
    categoryEl.remove(1 + BUILT_IN_CATS.length);
  }

  // Insert custom categories before the Custom sentinel option
  const sentinelIndex = BUILT_IN_CATS.length + 1; // 0=placeholder, 1-3=built-in, 4=Custom
  customCategories.forEach(name => {
    const opt = document.createElement('option');
    opt.value = name;
    opt.textContent = `📌 ${name}`;
    categoryEl.insertBefore(opt, categoryEl.options[sentinelIndex]);
  });

  // Show/hide the "Custom" sentinel option
  customOptionEl.classList.remove('hidden');
}

categoryEl.addEventListener('change', () => {
  if (categoryEl.value === 'Custom') {
    customCategoryWrap.classList.remove('hidden');
    customCategoryEl.focus();
  } else {
    customCategoryWrap.classList.add('hidden');
    customCategoryEl.value = '';
  }
});

/* =============================================
   Form submission & validation
   ============================================= */
form.addEventListener('submit', e => {
  e.preventDefault();

  const name    = itemNameEl.value.trim();
  const amount  = parseFloat(amountEl.value);
  let category  = categoryEl.value;
  const type    = typeEl.value;

  // --- Validation ---
  let valid = true;

  document.getElementById('err-name').textContent     = '';
  document.getElementById('err-amount').textContent   = '';
  document.getElementById('err-category').textContent = '';
  document.getElementById('err-custom').textContent   = '';

  if (!name) {
    document.getElementById('err-name').textContent = 'Item name is required.';
    valid = false;
  }
  if (!amount || isNaN(amount) || amount <= 0) {
    document.getElementById('err-amount').textContent = 'Enter a valid positive amount.';
    valid = false;
  }
  if (!category) {
    document.getElementById('err-category').textContent = 'Please select a category.';
    valid = false;
  }

  // Handle "Custom" category
  if (category === 'Custom') {
    const customName = customCategoryEl.value.trim();
    if (!customName) {
      document.getElementById('err-custom').textContent = 'Enter a custom category name.';
      valid = false;
    } else {
      // Add to list if new
      if (!customCategories.includes(customName)) {
        customCategories.push(customName);
        refreshCategoryOptions();
      }
      category = customName;
    }
  }

  if (!valid) return;

  // --- Create transaction ---
  const transaction = {
    id:       crypto.randomUUID(),
    name,
    amount,
    category: type === 'income' ? 'Income' : category,
    type,
    date:     new Date().toISOString(),
  };

  transactions.unshift(transaction);
  saveToStorage();

  // Reset form
  form.reset();
  customCategoryWrap.classList.add('hidden');
  refreshCategoryOptions();

  render();
});

/* =============================================
   Sort
   ============================================= */
sortSelectEl.addEventListener('change', () => {
  sortOrder = sortSelectEl.value;
  renderList();
});

function getSortedTransactions() {
  const copy = [...transactions];
  switch (sortOrder) {
    case 'date-desc':     return copy.sort((a, b) => new Date(b.date) - new Date(a.date));
    case 'date-asc':      return copy.sort((a, b) => new Date(a.date) - new Date(b.date));
    case 'amount-desc':   return copy.sort((a, b) => b.amount - a.amount);
    case 'amount-asc':    return copy.sort((a, b) => a.amount - b.amount);
    case 'category-asc':  return copy.sort((a, b) => a.category.localeCompare(b.category));
    default:              return copy;
  }
}

/* =============================================
   Delete transaction
   ============================================= */
function deleteTransaction(id) {
  transactions = transactions.filter(t => t.id !== id);
  saveToStorage();
  render();
}

/* =============================================
   Clear all
   ============================================= */
clearAllBtn.addEventListener('click', () => {
  if (!transactions.length) return;
  if (confirm('Delete all transactions? This cannot be undone.')) {
    transactions = [];
    saveToStorage();
    render();
  }
});

/* =============================================
   Spending Limit
   ============================================= */
setLimitBtn.addEventListener('click', () => {
  const val = parseFloat(spendingLimitEl.value);
  if (isNaN(val) || val <= 0) {
    limitInfoEl.textContent = '⚠️ Enter a valid amount.';
    return;
  }
  spendingLimit = val;
  spendingLimitEl.value = '';
  saveToStorage();
  renderLimitInfo();
  checkLimitAlert();
});

clearLimitBtn.addEventListener('click', () => {
  spendingLimit = null;
  saveToStorage();
  renderLimitInfo();
  limitAlertEl.classList.add('hidden');
});

function renderLimitInfo() {
  if (spendingLimit !== null) {
    limitInfoEl.textContent = `Current limit: ${formatRp(spendingLimit)}`;
  } else {
    limitInfoEl.textContent = 'No limit set.';
  }
}

function checkLimitAlert() {
  if (spendingLimit === null) {
    limitAlertEl.classList.add('hidden');
    return;
  }
  const totalExpense = transactions
    .filter(t => t.type === 'expense')
    .reduce((sum, t) => sum + t.amount, 0);

  if (totalExpense > spendingLimit) {
    limitDisplayEl.textContent = formatRp(spendingLimit);
    limitAlertEl.classList.remove('hidden');
  } else {
    limitAlertEl.classList.add('hidden');
  }
}

/* =============================================
   Formatting helpers
   ============================================= */
function formatRp(amount) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency', currency: 'IDR', minimumFractionDigits: 0
  }).format(amount).replace('IDR', 'Rp');
}

function formatDate(isoString) {
  return new Date(isoString).toLocaleDateString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });
}

/* =============================================
   Render: Balance
   ============================================= */
function renderBalance() {
  const totalIncome  = transactions.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const totalExpense = transactions.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  const balance      = totalIncome - totalExpense;

  totalBalanceEl.textContent = formatRp(balance);
  totalIncomeEl.textContent  = formatRp(totalIncome);
  totalExpenseEl.textContent = formatRp(totalExpense);

  // Colour the balance
  totalBalanceEl.style.color = balance < 0 ? '#fca5a5' : '#fff';
}

/* =============================================
   Render: Transaction List
   ============================================= */
function renderList() {
  const sorted = getSortedTransactions();
  transactionListEl.innerHTML = '';

  if (!sorted.length) {
    listEmptyEl.classList.remove('hidden');
    return;
  }
  listEmptyEl.classList.add('hidden');

  sorted.forEach(tx => {
    const meta = getCatMeta(tx.category);
    const li   = document.createElement('li');
    li.className = 'transaction-item';
    li.dataset.id = tx.id;

    li.innerHTML = `
      <div class="tx-category-badge ${meta.badgeClass}">
        ${meta.icon}
      </div>
      <div class="tx-info">
        <div class="tx-name" title="${tx.name}">${tx.name}</div>
        <div class="tx-meta">${tx.category} · ${formatDate(tx.date)}</div>
      </div>
      <span class="tx-amount ${tx.type}">
        ${tx.type === 'income' ? '+' : '-'}${formatRp(tx.amount)}
      </span>
      <button class="tx-delete" aria-label="Delete ${tx.name}" data-id="${tx.id}" title="Delete">✕</button>
    `;

    transactionListEl.appendChild(li);
  });

  // Event delegation for delete buttons
  transactionListEl.querySelectorAll('.tx-delete').forEach(btn => {
    btn.addEventListener('click', () => deleteTransaction(btn.dataset.id));
  });
}

/* =============================================
   Render: Pie Chart
   ============================================= */
function buildChartColors(labels) {
  const palette = [
    '#f97316','#3b82f6','#a855f7','#10b981',
    '#f59e0b','#ec4899','#06b6d4','#84cc16',
    '#6366f1','#ef4444',
  ];
  return labels.map((_, i) => palette[i % palette.length]);
}

function updateChartColors() {
  if (!pieChart) return;
  // just update border color for dark/light
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  pieChart.options.plugins.legend.labels.color = isDark ? '#f1f5f9' : '#1e293b';
  pieChart.update();
}

function renderChart() {
  const expenses = transactions.filter(t => t.type === 'expense');

  // Aggregate by category
  const catMap = {};
  expenses.forEach(t => {
    catMap[t.category] = (catMap[t.category] || 0) + t.amount;
  });

  const labels = Object.keys(catMap);
  const data   = Object.values(catMap);

  if (!labels.length) {
    chartEmptyEl.classList.remove('hidden');
    chartCanvas.classList.add('hidden');
    if (pieChart) { pieChart.destroy(); pieChart = null; }
    return;
  }

  chartEmptyEl.classList.add('hidden');
  chartCanvas.classList.remove('hidden');

  const colors  = buildChartColors(labels);
  const isDark  = document.documentElement.getAttribute('data-theme') === 'dark';

  if (pieChart) {
    pieChart.data.labels            = labels;
    pieChart.data.datasets[0].data  = data;
    pieChart.data.datasets[0].backgroundColor  = colors;
    pieChart.data.datasets[0].borderColor      = isDark ? '#1e293b' : '#ffffff';
    pieChart.options.plugins.legend.labels.color = isDark ? '#f1f5f9' : '#1e293b';
    pieChart.update();
  } else {
    pieChart = new Chart(chartCanvas, {
      type: 'pie',
      data: {
        labels,
        datasets: [{
          data,
          backgroundColor:  colors,
          borderColor:      isDark ? '#1e293b' : '#ffffff',
          borderWidth:      3,
          hoverOffset:      8,
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: true,
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              color:     isDark ? '#f1f5f9' : '#1e293b',
              padding:   12,
              font:      { size: 12, weight: '600' },
              usePointStyle: true,
              pointStyleWidth: 10,
            }
          },
          tooltip: {
            callbacks: {
              label: ctx => ` ${ctx.label}: ${formatRp(ctx.parsed)} (${((ctx.parsed / data.reduce((a,b)=>a+b,0))*100).toFixed(1)}%)`
            }
          }
        }
      }
    });
  }
}

/* =============================================
   Master render
   ============================================= */
function render() {
  renderBalance();
  renderList();
  renderChart();
  renderLimitInfo();
  checkLimitAlert();
}

/* =============================================
   Init
   ============================================= */
function init() {
  loadFromStorage();
  loadThemeFromStorage();
  refreshCategoryOptions();

  // Restore sort
  sortSelectEl.value = sortOrder;

  // Restore spending limit input hint
  if (spendingLimit !== null) {
    spendingLimitEl.placeholder = `Current: ${formatRp(spendingLimit)}`;
  }

  render();
}

init();
