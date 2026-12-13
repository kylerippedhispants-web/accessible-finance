(function () {
  'use strict';

  const legacyKey = 'accessibleFinanceCashFlowV1';
  const edition = currentEdition();
  const currency = edition === 'us' ? 'USD' : 'CAD';
  const storageKey = 'accessibleFinanceCashFlowV2:' + edition;
  const previousEditionKey = legacyKey + ':' + currency;
  const maximumRows = 12;
  const expenseColors = ['#c8822a', '#3f7f66', '#526d96', '#8f6f55', '#7b8172', '#a45f52', '#607f87', '#9a7d3f', '#736b8e', '#6c7461', '#a06472', '#657c54'];
  const defaultPlan = {
    period: 'monthly',
    currency: 'CAD',
    income: [
      { id: 'income-salary', name: 'Take-home pay', amount: 4500 },
      { id: 'income-side', name: 'Side income', amount: 500 },
      { id: 'income-other', name: 'Other income', amount: 0 },
    ],
    expenses: [
      { id: 'expense-housing', name: 'Housing', amount: 1650, kind: 'spending' },
      { id: 'expense-groceries', name: 'Groceries', amount: 550, kind: 'spending' },
      { id: 'expense-transport', name: 'Transportation', amount: 450, kind: 'spending' },
      { id: 'expense-utilities', name: 'Utilities', amount: 250, kind: 'spending' },
      { id: 'expense-debt', name: 'Debt payments', amount: 300, kind: 'debt' },
      { id: 'expense-lifestyle', name: 'Lifestyle', amount: 500, kind: 'spending' },
      { id: 'expense-savings', name: 'Savings & investing', amount: 900, kind: 'saving' },
      { id: 'expense-other', name: 'Other spending', amount: 200, kind: 'spending' },
    ],
  };

  const elements = {
    form: document.getElementById('cashFlowForm'),
    incomeRows: document.getElementById('incomeRows'),
    expenseRows: document.getElementById('expenseRows'),
    incomeTotal: document.getElementById('incomeTotal'),
    expenseTotal: document.getElementById('expenseTotal'),
    addIncome: document.getElementById('addIncome'),
    addExpense: document.getElementById('addExpense'),
    reset: document.getElementById('resetPlan'),
    notice: document.getElementById('cashFlowNotice'),
    recovery: document.getElementById('cashFlowRecovery'),
    copyOlder: document.getElementById('cashFlowRecover'),
    warning: document.getElementById('budget-storage-warning'),
    chart: document.getElementById('sankeyChart'),
    chartFrame: document.getElementById('sankeyFrame'),
    chartEmpty: document.getElementById('chartEmpty'),
    chartError: document.getElementById('chartError'),
    chartLoading: document.getElementById('chartLoading'),
    chartRetry: document.getElementById('retryChart'),
    chartDescription: document.getElementById('sankeyDescription'),
    dataRows: document.getElementById('cashFlowDataRows'),
    chartPeriod: document.getElementById('chartPeriod'),
    flowStatus: document.getElementById('flowStatus'),
    summaryIncome: document.getElementById('summaryIncome'),
    summaryExpenses: document.getElementById('summaryExpenses'),
    summaryBalance: document.getElementById('summaryBalance'),
    balanceLabel: document.getElementById('balanceLabel'),
    savingsRate: document.getElementById('savingsRate'),
    savingsNote: document.getElementById('savingsNote'),
    largestExpense: document.getElementById('largestExpense'),
    largestExpenseNote: document.getElementById('largestExpenseNote'),
    cashPosition: document.getElementById('cashPosition'),
    cashPositionNote: document.getElementById('cashPositionNote'),
    breakdown: document.getElementById('expenseBreakdown'),
    breakdownBasis: document.getElementById('breakdownBasis'),
  };

  if (!elements.form || !elements.chart) return;

  const mapMessages = [
    [elements.chartEmpty, '输入收入或支出金额后，即可查看资金流向图。'],
    [elements.chartLoading, '正在加载资金流向图。上方已显示计算结果。'],
    [elements.chartError.querySelector('p'), '资金流向图加载失败。你仍可查看总额和现金流明细表。'],
    [elements.chartRetry, '重新加载资金流向图'],
    [document.getElementById('sankeyTitle'), '收入与支出流向图'],
  ].map(([node, chinese]) => ({ node, chinese, english: node.textContent }));

  function cloneDefaults() {
    return { ...JSON.parse(JSON.stringify(defaultPlan)), currency };
  }

  function currentEdition() {
    const requested = new URLSearchParams(window.location.search).get('edition');
    if (requested === 'us' || requested === 'ca') return requested;
    try {
      const stored = window.localStorage.getItem('accessibleFinanceRegion');
      return stored === 'us' ? 'us' : 'ca';
    } catch {
      return 'ca';
    }
  }

  function validRow(row, prefix, index) {
    // One-time migration keeps old savings classifications, then saves an explicit
    // kind. Renaming a row after migration never changes its classification.
    const kind = ['spending', 'saving', 'debt'].includes(row?.kind) ? row.kind
      : /(sav|invest|retire|emergency fund)/i.test(row?.name || '') ? 'saving'
        : /debt|loan|credit card/i.test(row?.name || '') ? 'debt' : 'spending';
    return {
      id: typeof row?.id === 'string' && row.id ? row.id : `${prefix}-${Date.now()}-${index}`,
      name: typeof row?.name === 'string' ? row.name.slice(0, 48) : '',
      amount: Number.isFinite(Number(row?.amount)) ? Math.max(0, Number(row.amount)) : 0,
      ...(prefix === 'expense' ? { kind } : {}),
    };
  }

  function readStored(key) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return undefined;
    }
  }

  function readEdition() {
    // A previous release already saved plans under :CAD and :USD. Only
    // fall back to that edition's key, never to the shared budget.
    const raw = readStored(storageKey);
    return raw === null ? readStored(previousEditionKey) : raw;
  }

  function parsePlan(raw, expectedCurrency) {
    try {
      const saved = JSON.parse(raw);
      if (!Array.isArray(saved?.income) || !Array.isArray(saved.expenses)) return null;
      if (expectedCurrency && saved.currency !== expectedCurrency) return null;
      return {
        period: saved.period === 'annual' ? 'annual' : 'monthly',
        currency: expectedCurrency,
        income: saved.income.slice(0, maximumRows).map((row, index) => validRow(row, 'income', index)),
        expenses: saved.expenses.slice(0, maximumRows).map((row, index) => validRow(row, 'expense', index)),
      };
    } catch {
      return null;
    }
  }

  let storedEdition = readEdition();
  let savedPlan = parsePlan(storedEdition, currency);
  let olderPlan = parsePlan(readStored(legacyKey));
  let state = savedPlan || cloneDefaults();
  let moneyLanguage = document.documentElement.dataset.translationTarget || 'en';
  const sampleNames = {
    'income-salary': '税后工资', 'income-side': '副业收入', 'income-other': '其他收入',
    'expense-housing': '住房', 'expense-groceries': '日常食品', 'expense-transport': '交通',
    'expense-utilities': '水电等公用事业费', 'expense-debt': '还债', 'expense-lifestyle': '休闲生活',
    'expense-savings': '储蓄和投资', 'expense-other': '其他支出',
  };
  let redrawTimer = null;
  let lastChartWidth = 0;
  const mapDetails = document.getElementById('cashFlowMap');
  let chartInView = !('IntersectionObserver' in window);
  let chartLoadState = 'idle';
  let latestChartData = null;

  function loadChartScript(source, isReady) {
    if (isReady()) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = source;
      script.async = true;
      script.dataset.cashFlowLibrary = '';
      let settled = false;
      const finish = (error) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        script.removeEventListener('load', onLoad);
        script.removeEventListener('error', onError);
        if (error) {
          script.remove();
          reject(error);
        } else resolve();
      };
      const onLoad = () => finish(isReady() ? null : new Error('The chart library is unavailable.'));
      const onError = () => finish(new Error('The chart library could not load.'));
      const timeout = window.setTimeout(() => finish(new Error('The chart library request timed out.')), 15000);
      script.addEventListener('load', onLoad);
      script.addEventListener('error', onError);
      document.head.appendChild(script);
    });
  }

  function loadChartLibraries() {
    if (chartLoadState === 'loading' || chartLoadState === 'ready') return;
    chartLoadState = 'loading';
    elements.chartLoading.hidden = false;
    elements.chartError.hidden = true;
    elements.chartFrame.setAttribute('aria-busy', 'true');
    // The form and its complete values table work without either library. On
    // phones the map is collapsed, so these downloads wait until it is opened.
    loadChartScript('https://cdn.jsdelivr.net/npm/d3@7.9.0/dist/d3.min.js', () => typeof window.d3?.select === 'function')
      .then(() => loadChartScript('https://cdn.jsdelivr.net/npm/d3-sankey@0.12.3/dist/d3-sankey.min.js', () => typeof window.d3?.sankey === 'function'))
      .then(() => {
        chartLoadState = 'ready';
        elements.chartLoading.hidden = true;
        elements.chartFrame.setAttribute('aria-busy', 'false');
        renderChartIfVisible();
      })
      .catch(() => {
        chartLoadState = 'error';
        elements.chartLoading.hidden = true;
        elements.chartError.hidden = false;
        elements.chartFrame.setAttribute('aria-busy', 'false');
      });
  }

  function renderChartIfVisible() {
    if (!mapDetails?.open || !chartInView || !latestChartData) return;
    if (chartLoadState === 'ready') drawChart(...latestChartData);
    else if (chartLoadState === 'idle') loadChartLibraries();
  }

  function saveState(next = state) {
    // A stale tab, an unreadable save or a failed write must never let a
    // recovery action replace the user's work.
    elements.copyOlder.hidden = true;
    try {
      const latest = readEdition();
      if (latest === undefined) throw new Error('Storage unavailable');
      if (latest !== storedEdition || (latest !== null && !savedPlan)) {
        elements.warning.textContent = text(
          'This edition has a different saved budget. Reload to check it. Your changes here were not saved.',
          '此版本已有另一份预算。请重新加载查看。此页面上的更改未保存。',
          'Un autre budget est enregistré pour cette édition. Rechargez la page pour le consulter. Vos modifications n’ont pas été enregistrées.');
        elements.warning.hidden = false;
        return false;
      }
      const serialized = JSON.stringify(next);
      window.localStorage.setItem(storageKey, serialized);
      storedEdition = serialized;
      savedPlan = next;
      elements.warning.hidden = true;
      return true;
    } catch {
      elements.warning.textContent = text(
        'This browser could not save your budget. Keep this page open to keep working with your changes.',
        '浏览器无法保存预算。请保持此页面打开，以便继续编辑。',
        'Ce navigateur n’a pas pu enregistrer votre budget. Gardez cette page ouverte pour continuer à le modifier.');
      elements.warning.hidden = false;
      return false;
    }
  }

  function renderRecovery() {
    elements.recovery.hidden = !olderPlan;
    if (!olderPlan) return;
    // The last edition to open the shared save could have changed its
    // currency label. Show the original numbers without assigning a currency.
    const period = olderPlan.period === 'annual'
      ? text('Annual', '年度', 'Annuel') : text('Monthly', '每月', 'Mensuel');
    elements.recovery.querySelector('summary').textContent =
      text('View older budget', '查看旧预算', 'Voir l’ancien budget') + ' · ' + period;
    document.getElementById('cashFlowRecoveryCopy').textContent = text(
      'The original currency is unknown. These amounts are unchanged. Viewing them leaves your current budget intact.',
      '原币种未知。金额未经换算。查看旧预算不会更改当前预算。',
      'La devise d’origine est inconnue. Les montants sont inchangés. La consultation ne modifie pas votre budget actuel.');
    const rows = document.getElementById('cashFlowOlderRows');
    rows.replaceChildren();
    const amount = new Intl.NumberFormat(locale(), { maximumFractionDigits: 20 });
    for (const [label, items] of [
      [text('Money in', '收入', 'Revenus'), olderPlan.income],
      [text('Money out', '支出', 'Sorties'), olderPlan.expenses],
    ]) {
      const title = document.createElement('strong');
      title.textContent = label;
      const list = document.createElement('dl');
      for (const row of items) {
        const name = document.createElement('dt');
        name.textContent = row.name || label;
        const value = document.createElement('dd');
        value.textContent = amount.format(row.amount);
        list.append(name, value);
      }
      rows.append(title, list);
    }
    elements.copyOlder.hidden = storedEdition !== null || !elements.warning.hidden;
    elements.copyOlder.textContent = text(
      `Copy older budget into ${currency} without conversion`,
      `将旧预算复制到 ${currency} 版本，不换算金额`,
      `Copier l’ancien budget en ${currency} sans conversion`);
  }

  elements.copyOlder.addEventListener('click', () => {
    if (!olderPlan || storedEdition !== null || elements.copyOlder.hidden) return;
    const copy = { ...JSON.parse(JSON.stringify(olderPlan)), currency };
    if (!saveState(copy)) return;
    state = copy;
    document.querySelector(`input[name="period"][value="${state.period}"]`).checked = true;
    renderAllRows();
    updateOutputs(false);
    elements.recovery.open = false;
    (elements.incomeRows.querySelector('input') || elements.addIncome).focus();
    elements.notice.textContent = text('Older budget copied. No amounts were converted.', '已复制旧预算，金额未换算。', 'Ancien budget copié sans conversion des montants.');
  });

  window.addEventListener('storage', event => {
    if (event.key && event.key !== legacyKey) return;
    olderPlan = parsePlan(readStored(legacyKey));
    renderRecovery();
  });

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function numeric(value) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
  }

  function roundMoney(value) {
    return Math.round((numeric(value) + Number.EPSILON) * 100) / 100;
  }

  function total(rows) {
    return rows.reduce((sum, row) => sum + numeric(row.amount), 0);
  }

  function locale() {
    if (moneyLanguage === 'fr') return 'fr-CA';
    return moneyLanguage === 'en' ? (state.currency === 'USD' ? 'en-US' : 'en-CA') : moneyLanguage;
  }

  function text(english, chinese, french) {
    if (moneyLanguage === 'fr') return french ?? window.afFrench?.[english] ?? english;
    return moneyLanguage === 'zh-CN' ? chinese : english;
  }

  function displayName(row, type) {
    const sample = defaultPlan[type].find(item => item.id === row.id);
    if (sample && row.name === sample.name) return text(sample.name, sampleNames[row.id]);
    return row.name;
  }

  function formatMoney(value, options) {
    return new Intl.NumberFormat(locale(), {
      style: 'currency',
      currency: state.currency,
      currencyDisplay: moneyLanguage === 'en' ? 'symbol' : 'code',
      maximumFractionDigits: 2,
      minimumFractionDigits: Math.round(value * 100) % 100 === 0 ? 0 : 2,
      ...(options || {}),
    }).format(value);
  }

  function formatCompact(value) {
    return new Intl.NumberFormat(locale(), {
      style: 'currency',
      currency: state.currency,
      currencyDisplay: moneyLanguage === 'en' ? 'symbol' : 'code',
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(value);
  }

  function moneyPart(value) {
    const amount = document.createElement('bdi');
    amount.className = 'notranslate';
    amount.setAttribute('translate', 'no');
    amount.textContent = formatMoney(value);
    return amount;
  }

  function rowMarkup(row, type, index) {
    return `
      <div class="flow-row" data-row-id="${escapeHtml(row.id)}">
        <label class="sr-only" for="${type}-name-${index}"></label>
        <input class="flow-name" id="${type}-name-${index}" type="text" maxlength="48" data-type="${type}" data-field="name" data-id="${escapeHtml(row.id)}">
        <div class="amount-wrap">
          <span class="amount-symbol notranslate" translate="no" aria-hidden="true">$</span>
          <label class="sr-only" for="${type}-amount-${index}"></label>
          <input class="flow-amount" id="${type}-amount-${index}" type="number" inputmode="decimal" min="0" step="0.01" value="${row.amount ?? ''}" data-type="${type}" data-field="amount" data-id="${escapeHtml(row.id)}">
        </div>
        <button class="remove-row" type="button" data-remove="${type}" data-id="${escapeHtml(row.id)}">&times;</button>
        ${type === 'expenses' ? `<label class="flow-kind-label" for="${type}-kind-${index}"><span></span>
          <select id="${type}-kind-${index}" class="flow-kind" data-type="${type}" data-field="kind" data-id="${escapeHtml(row.id)}">
            <option value="spending"${row.kind === 'spending' ? ' selected' : ''}></option>
            <option value="saving"${row.kind === 'saving' ? ' selected' : ''}></option>
            <option value="debt"${row.kind === 'debt' ? ' selected' : ''}></option>
          </select></label>` : ''}
      </div>`;
  }

  function rowLabels(type) {
    const container = type === 'income' ? elements.incomeRows : elements.expenseRows;
    const group = type === 'income' ? text('Income', '收入') : text('Expense', '支出');
    state[type].forEach((row, index) => {
      const element = container.children[index];
      const input = element.querySelector('.flow-name');
      const name = displayName(row, type);
      if (input.value !== name) input.value = name;
      const category = type === 'income' ? 'catégorie de revenus' : 'catégorie de dépenses';
      const label = text(`${group} category ${index + 1} name`, `第 ${index + 1} 个${group}类别的名称`, `Nom de la ${category} ${index + 1}`);
      element.querySelector('label').textContent = label;
      input.setAttribute('aria-label', label);
      const kind = element.querySelector('.flow-kind-label');
      if (kind) {
        kind.querySelector('span').textContent = text('Type', '类型');
        for (const option of kind.querySelectorAll('option')) option.textContent = kindLabel(option.value);
      }
      element.querySelector('.remove-row').title = text('Remove category', '删除类别');
      updateNamedControls(input, name.trim() || text(`${group} category ${index + 1}`, `${group}类别 ${index + 1}`, `${category} ${index + 1}`));
    });
  }

  function kindLabel(kind) {
    if (kind === 'saving') return text('Saving / investing', '储蓄和投资');
    if (kind === 'debt') return text('Debt payment', '偿还债务');
    return text('Spending', '日常开支');
  }

  function updateNamedControls(input, name) {
    const row = input.closest('.flow-row');
    input.classList.toggle('flow-name-long', input.value.trim().length > 16);
    const amountLabel = text(`${name} amount`, `${name}金额`, `Montant pour « ${name} »`);
    row.querySelector('.amount-wrap label').textContent = amountLabel;
    row.querySelector('.flow-amount').setAttribute('aria-label', amountLabel);
    row.querySelector('.flow-kind')?.setAttribute('aria-label', text(`${name} type`, `${name}类型`, `Type pour « ${name} »`));
    row.querySelector('.remove-row').setAttribute('aria-label', text(`Remove ${name}`, `删除${name}`, `Retirer « ${name} »`));
  }

  function renderRows(type, focusId) {
    const rows = type === 'income' ? state.income : state.expenses;
    const container = type === 'income' ? elements.incomeRows : elements.expenseRows;
    container.innerHTML = rows.map((row, index) => rowMarkup(row, type, index)).join('');
    rowLabels(type);
    const addButton = type === 'income' ? elements.addIncome : elements.addExpense;
    addButton.disabled = rows.length >= maximumRows;
    addButton.title = rows.length >= maximumRows ? text(`Maximum ${maximumRows} categories`, `最多可添加 ${maximumRows} 个类别`, `Maximum de ${maximumRows} catégories`) : '';

    if (focusId) {
      window.requestAnimationFrame(() => {
        container.querySelector(`[data-field="name"][data-id="${CSS.escape(focusId)}"]`)?.focus();
      });
    }
  }

  function renderAllRows() {
    renderRows('income');
    renderRows('expenses');
  }

  function updateRow(type, id, field, value) {
    const rows = type === 'income' ? state.income : state.expenses;
    const row = rows.find((item) => item.id === id);
    if (!row) return;
    if (field === 'kind') {
      if (!['spending', 'saving', 'debt'].includes(value)) return;
      row.kind = value;
    } else {
      row[field] = field === 'amount' ? roundMoney(value) : String(value).slice(0, 48);
    }
    updateOutputs();
  }

  function handleRowInput(event) {
    const input = event.target.closest('[data-field][data-type][data-id]');
    if (!input) return;
    if (input.dataset.field === 'name') {
      const fallback = input.dataset.type === 'income' ? text('Income category', '收入类别') : text('Expense category', '支出类别');
      const name = input.value.trim() || fallback;
      updateNamedControls(input, name);
    }
    updateRow(input.dataset.type, input.dataset.id, input.dataset.field, input.value);
  }

  function handleRemove(event) {
    const button = event.target.closest('[data-remove][data-id]');
    if (!button) return;
    const type = button.dataset.remove;
    const key = type === 'income' ? 'income' : 'expenses';
    const removedIndex = state[key].findIndex((row) => row.id === button.dataset.id);
    if (removedIndex < 0) return;
    const removedName = displayName(state[key][removedIndex], key).trim() || (key === 'income' ? text('Income category', '收入类别') : text('Expense category', '支出类别'));
    state[key] = state[key].filter((row) => row.id !== button.dataset.id);
    const nextRow = state[key][Math.min(removedIndex, state[key].length - 1)];
    renderRows(type, nextRow?.id);
    if (!nextRow) (key === 'income' ? elements.addIncome : elements.addExpense).focus();
    if (elements.notice) elements.notice.textContent = text(`${removedName} removed.`, `已删除“${removedName}”。`, `Catégorie « ${removedName} » retirée.`);
    updateOutputs();
  }

  function addRow(type) {
    const key = type === 'income' ? 'income' : 'expenses';
    if (state[key].length >= maximumRows) return;
    const id = `${type}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    state[key].push({ id, name: type === 'income' ? text('New income', '新收入') : text('New expense', '新支出'), amount: 0, ...(type === 'income' ? {} : { kind: 'spending' }) });
    renderRows(type, id);
    updateOutputs();
  }

  function changePeriod(nextPeriod) {
    if (nextPeriod === state.period) return;
    const factor = nextPeriod === 'annual' ? 12 : 1 / 12;
    [...state.income, ...state.expenses].forEach((row) => {
      row.amount = roundMoney(row.amount * factor);
    });
    state.period = nextPeriod;
    renderAllRows();
    updateOutputs();
  }

  function updateBreakdown(activeExpenses, expenseTotal) {
    if (!activeExpenses.length || expenseTotal <= 0) {
      elements.breakdown.innerHTML = `<p class="breakdown-empty">${text('Add an expense amount to see the category breakdown.', '输入支出金额后，即可查看各类别的占比。')}</p>`;
      return;
    }

    const rows = [...activeExpenses].sort((a, b) => b.amount - a.amount);
    elements.breakdown.innerHTML = rows.map((row, index) => {
      const share = expenseTotal > 0 ? (row.amount / expenseTotal) * 100 : 0;
      return `
        <div class="breakdown-row">
          <span class="breakdown-name" title="${escapeHtml(row.name)}">${escapeHtml(row.name)}</span>
          <span class="breakdown-track"><span class="breakdown-fill" style="width:${Math.min(100, share).toFixed(2)}%;background:${expenseColors[index % expenseColors.length]}"></span></span>
          <span class="breakdown-value notranslate" translate="no">${formatPercent(share)} &middot; ${escapeHtml(formatMoney(row.amount))}</span>
        </div>`;
    }).join('');
  }

  function nodeColor(node) {
    if (node.kind === 'income') return '#2d8a59';
    if (node.kind === 'available') return '#1a1816';
    if (node.kind === 'remaining') return '#526d96';
    if (node.kind === 'shortfall') return '#b34f48';
    return node.color || '#c8822a';
  }

  function shorten(value, maximum) {
    const text = String(value || 'Unnamed');
    return text.length > maximum ? `${text.slice(0, Math.max(1, maximum - 1)).trimEnd()}…` : text;
  }

  function drawChart(activeIncome, activeExpenses, incomeTotal, expenseTotal) {
    const balance = incomeTotal - expenseTotal;
    const chart = window.d3?.select ? window.d3.select(elements.chart) : null;
    if (!chart || typeof window.d3.sankey !== 'function') {
      elements.chartError.hidden = false;
      elements.chartEmpty.hidden = true;
      return;
    }

    elements.chartError.hidden = true;
    // Keep the nodes referenced by aria-labelledby attached during every redraw.
    chart.selectAll('g').remove();

    if (incomeTotal <= 0 && expenseTotal <= 0) {
      elements.chartEmpty.hidden = false;
      return;
    }
    elements.chartEmpty.hidden = true;

    const remaining = Math.max(0, balance);
    const shortfall = Math.max(0, -balance);
    const nodes = [];
    const links = [];

    activeIncome.forEach((row, index) => {
      const id = `income-${row.id}`;
      nodes.push({ id, name: row.name || 'Income', amount: row.amount, kind: 'income', order: index });
      links.push({ source: id, target: 'available-money', value: row.amount });
    });

    if (shortfall > 0) {
      nodes.push({ id: 'funding-shortfall', name: text('Funding shortfall', '资金缺口'), amount: shortfall, kind: 'shortfall', order: activeIncome.length + 1 });
      links.push({ source: 'funding-shortfall', target: 'available-money', value: shortfall });
    }

    nodes.push({ id: 'available-money', name: text('Available money', '可分配资金'), amount: Math.max(incomeTotal, expenseTotal), kind: 'available', order: 0 });

    activeExpenses.forEach((row, index) => {
      const id = `expense-${row.id}`;
      nodes.push({ id, name: row.name || 'Expense', amount: row.amount, kind: 'expense', color: expenseColors[index % expenseColors.length], order: index });
      links.push({ source: 'available-money', target: id, value: row.amount });
    });

    if (remaining > 0) {
      nodes.push({ id: 'money-remaining', name: text('Surplus', '结余'), amount: remaining, kind: 'remaining', order: activeExpenses.length + 1 });
      links.push({ source: 'available-money', target: 'money-remaining', value: remaining });
    }

    const width = Math.max(310, Math.round(elements.chartFrame.clientWidth || 720));
    const compact = width < 520;
    const phone = width < 430;
    const sourceCount = activeIncome.length + (shortfall > 0 ? 1 : 0);
    const targetCount = activeExpenses.length + (remaining > 0 ? 1 : 0);
    const height = Math.max(phone ? 440 : compact ? 480 : 480, Math.max(sourceCount, targetCount) * (phone ? 40 : compact ? 46 : 48) + (phone ? 86 : 104));
    const left = phone ? 86 : compact ? 98 : 116;
    const right = phone ? 96 : compact ? 104 : 124;
    const chartTop = phone ? 60 : compact ? 70 : 74;

    chart
      .attr('viewBox', `0 0 ${width} ${height}`)
      .attr('height', height)
      .attr('preserveAspectRatio', 'xMidYMid meet');

    const sankey = window.d3.sankey()
      .nodeId((node) => node.id)
      .nodeAlign(window.d3.sankeyJustify)
      .nodeWidth(phone ? 8 : compact ? 9 : 12)
      .nodePadding(phone ? 9 : compact ? 12 : 16)
      .nodeSort((a, b) => (a.order || 0) - (b.order || 0))
      .extent([[left, chartTop], [Math.max(left + 80, width - right), height - (phone ? 28 : 38)]]);

    const graph = sankey({
      nodes: nodes.map((node) => ({ ...node })),
      links: links.map((link) => ({ ...link })),
    });

    const linkLayer = chart.append('g').attr('aria-hidden', 'true');
    linkLayer.selectAll('path')
      .data(graph.links)
      .join('path')
      .attr('class', 'sankey-link')
      .attr('d', window.d3.sankeyLinkHorizontal())
      .attr('stroke', (link) => nodeColor(link.target))
      .attr('stroke-width', (link) => Math.max(1, link.width))
      .append('title')
      .text((link) => text(`${link.source.name} to ${link.target.name}: ${formatMoney(link.value)}`, `${link.source.name} → ${link.target.name}：${formatMoney(link.value)}`, `${link.source.name} → ${link.target.name} : ${formatMoney(link.value)}`));

    const nodeLayer = chart.append('g').attr('class', 'sankey-nodes');
    const node = nodeLayer.selectAll('g')
      .data(graph.nodes)
      .join('g')
      .attr('class', 'sankey-node');

    node.append('rect')
      .attr('x', (item) => item.x0)
      .attr('y', (item) => item.y0)
      .attr('width', (item) => Math.max(1, item.x1 - item.x0))
      .attr('height', (item) => Math.max(1, item.y1 - item.y0))
      .attr('rx', 3)
      .attr('fill', (item) => nodeColor(item))
      .append('title')
      .text((item) => `${item.name}: ${formatMoney(item.amount)}`);

    const labels = node.append('text')
      .attr('class', 'sankey-label')
      .attr('x', (item) => {
        if (item.kind === 'available') return (item.x0 + item.x1) / 2;
        return item.depth === 0 ? item.x0 - 8 : item.x1 + 8;
      })
      .attr('y', (item) => item.kind === 'available' ? Math.max(22, item.y0 - 32) : ((item.y0 + item.y1) / 2) - 5)
      .attr('text-anchor', (item) => item.kind === 'available' ? 'middle' : (item.depth === 0 ? 'end' : 'start'));

    labels.append('tspan')
      .text((item) => shorten(item.name, phone ? 15 : compact ? 19 : 22));

    labels.append('tspan')
      .attr('class', (item) => `sankey-label-value notranslate${item.kind === 'available' ? ' is-available' : ''}`)
      .attr('translate', 'no')
      .attr('x', (item) => {
        if (item.kind === 'available') return (item.x0 + item.x1) / 2;
        return item.depth === 0 ? item.x0 - 8 : item.x1 + 8;
      })
      .attr('dy', (item) => item.kind === 'available' ? (phone ? 14 : 17) : 13)
      .text((item) => formatCompact(item.amount));

    lastChartWidth = width;
  }

  function formatPercent(value, digits = 0) {
    return moneyLanguage === 'fr' ? value.toFixed(digits).replace('.', ',') + ' %' : value.toFixed(digits) + '%';
  }

  function updateInsights(activeExpenses, incomeTotal, expenseTotal, balance) {
    const savingsAmount = activeExpenses
      .filter((row) => row.kind === 'saving')
      .reduce((sum, row) => sum + row.amount, 0);
    const savingsRate = incomeTotal > 0 ? (savingsAmount / incomeTotal) * 100 : 0;
    elements.savingsRate.textContent = formatPercent(savingsRate, savingsRate >= 10 ? 0 : 1);
    if (savingsAmount > 0) {
      elements.savingsNote.replaceChildren(moneyPart(savingsAmount), text(' is assigned to Saving / investing. Debt payments are excluded.', ' 已计入储蓄和投资，还债金额另计。', ' pour l’épargne et les placements, sans compter le remboursement des dettes.'));
    } else {
      elements.savingsNote.textContent = text('Choose Saving / investing in a category’s Type menu to include it here.', '在支出类别的“类型”菜单中选择“储蓄和投资”，该金额就会计入这里。');
    }

    const largest = [...activeExpenses].sort((a, b) => b.amount - a.amount)[0];
    elements.largestExpense.textContent = largest?.name || text('None', '无');
    if (largest) {
      const share = Math.round(largest.amount / expenseTotal * 100);
      elements.largestExpenseNote.replaceChildren(moneyPart(largest.amount), text(` (${share}% of total expenses)`, `，占总支出的 ${share}%`, ` (${formatPercent(share)} des sorties d’argent)`));
    } else {
      elements.largestExpenseNote.textContent = text('Add outflows to compare categories.', '输入支出后，即可比较各类别的金额。');
    }

    if (balance > 0.005) {
      elements.cashPosition.textContent = text('Surplus', '结余');
      elements.cashPositionNote.replaceChildren(moneyPart(balance), text(' is not yet assigned to an expense or savings goal.', ' 尚未分配给支出项目或储蓄目标。', ' restent à répartir entre dépenses et épargne.'));
    } else if (balance < -0.005) {
      elements.cashPosition.textContent = text('Funding shortfall', '资金缺口');
      elements.cashPositionNote.replaceChildren(moneyPart(Math.abs(balance)), text(' would need reserves, borrowing, more income, or lower expenses.', ' 的缺口可通过动用储备金、借款、增加收入或减少支出来弥补。', ' à couvrir en réduisant vos dépenses, en augmentant vos revenus, en utilisant vos réserves ou en empruntant.'));
    } else {
      elements.cashPosition.textContent = text('Balanced', '收支平衡');
      elements.cashPositionNote.textContent = text('Entered income and expenses are equal.', '输入的收入与支出相等。');
    }
  }

  function updateOutputs(persist = true) {
    const activeIncome = state.income
      .map((row) => ({ ...row, amount: numeric(row.amount), name: displayName(row, 'income').trim() || text('Income', '收入') }))
      .filter((row) => row.amount > 0);
    const activeExpenses = state.expenses
      .map((row) => ({ ...row, amount: numeric(row.amount), name: displayName(row, 'expenses').trim() || text('Expense', '支出') }))
      .filter((row) => row.amount > 0);
    const incomeTotal = total(activeIncome);
    const expenseTotal = total(activeExpenses);
    const balance = incomeTotal - expenseTotal;
    const tableRows = [
      ...activeIncome.map((row) => ({ ...row, label: text('Income', '收入') })),
      ...activeExpenses.map((row) => ({ ...row, label: kindLabel(row.kind) })),
      { name: balance >= 0 ? text('Unassigned surplus', '未分配结余') : text('Funding shortfall', '资金缺口'), label: text('Balance', '收支差额'), amount: Math.abs(balance) },
    ];
    elements.dataRows.innerHTML = tableRows.map((row) => `<tr><th scope="row">${escapeHtml(row.name)}<span>${escapeHtml(row.label)}</span></th><td class="notranslate" translate="no">${escapeHtml(formatMoney(row.amount))}</td></tr>`).join('');

    elements.incomeTotal.textContent = formatMoney(incomeTotal);
    elements.expenseTotal.textContent = formatMoney(expenseTotal);
    elements.summaryIncome.textContent = formatMoney(incomeTotal);
    elements.summaryExpenses.textContent = formatMoney(expenseTotal);
    elements.summaryBalance.textContent = formatMoney(Math.abs(balance));
    for (const amount of [elements.summaryIncome, elements.summaryExpenses, elements.summaryBalance]) {
      amount.style.setProperty('--amount-length', amount.textContent.length);
    }
    elements.summaryBalance.classList.toggle('positive', balance > 0.005);
    elements.summaryBalance.classList.toggle('negative', balance < -0.005);
    const annual = state.period === 'annual';
    elements.chartPeriod.textContent = annual ? text('Annual cash flow', '年度现金流') : text('Monthly cash flow', '月度现金流');
    elements.breakdownBasis.textContent = annual ? text('Share of annual money out', '占全年总支出的比例') : text('Share of monthly money out', '占每月总支出的比例');

    if (balance > 0.005) {
      elements.balanceLabel.textContent = text('Surplus', '结余');
      elements.flowStatus.textContent = text('Surplus', '结余');
      elements.flowStatus.classList.remove('shortfall');
    } else if (balance < -0.005) {
      elements.balanceLabel.textContent = text('Shortfall', '缺口');
      elements.flowStatus.textContent = text('Shortfall', '缺口');
      elements.flowStatus.classList.add('shortfall');
    } else {
      elements.balanceLabel.textContent = text('Surplus', '结余');
      elements.flowStatus.textContent = text('Balanced', '收支平衡');
      elements.flowStatus.classList.remove('shortfall');
    }

    updateBreakdown(activeExpenses, expenseTotal);
    updateInsights(activeExpenses, incomeTotal, expenseTotal, balance);
    const incomingNames = activeIncome.map((row) => row.name).join(text(', ', '、'));
    const outgoingNames = activeExpenses.map((row) => row.name).join(text(', ', '、'));
    if (moneyLanguage === 'fr') {
      const income = incomingNames ? `Revenus de ${formatMoney(incomeTotal)} (${incomingNames}).` : 'Aucun revenu saisi.';
      const expenses = outgoingNames ? `Sorties de ${formatMoney(expenseTotal)} (${outgoingNames}).` : 'Aucune sortie saisie.';
      const result = balance >= 0 ? 'Excédent' : 'Déficit';
      elements.chartDescription.textContent = `${income} ${expenses} ${result} de ${formatMoney(Math.abs(balance))}. Le tableau indique tous les montants.`;
    } else if (moneyLanguage === 'zh-CN') {
      const income = incomingNames ? `收入来自${incomingNames}，共 ${formatMoney(incomeTotal)}。` : '尚未输入收入。';
      const expenses = outgoingNames ? `资金流向${outgoingNames}，共 ${formatMoney(expenseTotal)}。` : '尚未输入支出。';
      const result = balance >= 0 ? '结余' : '资金缺口';
      elements.chartDescription.textContent = `${income}${expenses}${result}为 ${formatMoney(Math.abs(balance))}。完整金额见现金流明细表。`;
    } else {
      elements.chartDescription.textContent = `${formatMoney(incomeTotal)} enters from ${incomingNames || 'no entered income'}. ${formatMoney(expenseTotal)} flows to ${outgoingNames || 'no entered expenses'}. ${balance >= 0 ? formatMoney(balance) + ' is shown as surplus.' : formatMoney(Math.abs(balance)) + ' is shown as a funding shortfall.'} Full values are in the cash-flow table.`;
    }
    latestChartData = [activeIncome, activeExpenses, incomeTotal, expenseTotal];
    renderChartIfVisible();
    if (persist) saveState();
  }

  elements.incomeRows.addEventListener('input', handleRowInput);
  elements.expenseRows.addEventListener('input', handleRowInput);
  elements.expenseRows.addEventListener('change', handleRowInput);
  elements.incomeRows.addEventListener('click', handleRemove);
  elements.expenseRows.addEventListener('click', handleRemove);
  elements.addIncome.addEventListener('click', () => addRow('income'));
  elements.addExpense.addEventListener('click', () => addRow('expenses'));
  elements.form.addEventListener('change', (event) => {
    if (event.target.name === 'period') changePeriod(event.target.value);
  });
  elements.form.addEventListener('submit', (event) => event.preventDefault());
  elements.reset.addEventListener('click', () => {
    state = cloneDefaults();
    document.querySelector('input[name="period"][value="monthly"]').checked = true;
    renderAllRows();
    updateOutputs();
  });

  if ('ResizeObserver' in window) {
    const observer = new ResizeObserver(() => {
      if (!mapDetails?.open || !chartInView || chartLoadState !== 'ready') return;
      const width = Math.round(elements.chartFrame.clientWidth || 0);
      if (!width || Math.abs(width - lastChartWidth) < 2) return;
      window.clearTimeout(redrawTimer);
      redrawTimer = window.setTimeout(renderChartIfVisible, 80);
    });
    observer.observe(elements.chartFrame);
  } else {
    window.addEventListener('resize', () => {
      if (!mapDetails?.open || !chartInView || chartLoadState !== 'ready') return;
      window.clearTimeout(redrawTimer);
      redrawTimer = window.setTimeout(renderChartIfVisible, 120);
    });
  }

  document.querySelector(`input[name="period"][value="${state.period}"]`).checked = true;
  const narrowScreen = window.matchMedia('(max-width: 600px)').matches;
  // Start closed in HTML so phones never paint a tall map and then collapse it.
  if (mapDetails && !narrowScreen) mapDetails.open = true;
  let previousMapOpen = Boolean(mapDetails?.open);
  const valuesDetails = document.getElementById('cashFlowValues');
  if (valuesDetails && !narrowScreen) valuesDetails.open = false;
  mapDetails?.addEventListener('toggle', () => {
    const userOpenedMap = mapDetails.open && !previousMapOpen;
    previousMapOpen = mapDetails.open;
    if (mapDetails.open) {
      if (userOpenedMap && chartLoadState === 'idle') loadChartLibraries();
      renderChartIfVisible();
    }
  });
  elements.chartRetry?.addEventListener('click', () => {
    mapDetails?.querySelector('summary')?.focus({ preventScroll: true });
    loadChartLibraries();
  });
  if ('IntersectionObserver' in window && mapDetails) {
    const observer = new window.IntersectionObserver((entries) => {
      chartInView = entries.some((entry) => entry.isIntersecting);
      renderChartIfVisible();
    }, { rootMargin: '120px' });
    observer.observe(mapDetails);
  }
  // Consume the one-use payload even if it fails validation. No transaction
  // amounts, labels or account details are put in a URL or browser history.
  function takeTransfer() {
    const key = 'afCashFlowTransferV1';
    try {
      const payload = window.sessionStorage.getItem(key);
      window.sessionStorage.removeItem(key);
      const request = JSON.parse(payload);
      const now = Date.now();
      const validCents = cents => Number.isSafeInteger(cents) && cents >= 0 && cents <= Number.MAX_SAFE_INTEGER / 4;
      if (request?.currency !== currency || !Number.isSafeInteger(request.createdAt)
          || request.createdAt > now || now - request.createdAt > 300000
          || !validCents(request.income) || !validCents(request.savings)
          || !Array.isArray(request.expenses) || request.expenses.length >= maximumRows) return null;
      let spending = 0;
      for (const row of request.expenses) {
        if (!validCents(row?.cents) || typeof row.name !== 'string' || !row.name.trim() || row.name.length > 48) return null;
        spending += row.cents;
      }
      if (!validCents(spending)) return null;
      return { ...request, spending };
    } catch {
      return null;
    }
  }

  const review = document.getElementById('review-budget');
  const workspace = document.querySelector('.cash-workspace');
  const result = document.getElementById('budget-transfer-result');
  const reviewRequested = window.location.hash === '#review-budget';
  let transfer = reviewRequested ? takeTransfer() : null;
  let outcome = reviewRequested && !transfer ? 'unavailable' : '';

  function renderTransfer() {
    if (transfer) {
      review.hidden = false;
      workspace.hidden = true;
      for (const field of ['income', 'spending', 'savings']) {
        document.getElementById('review-' + field).textContent = formatMoney(transfer[field] / 100, { currencyDisplay: 'code' });
      }
      document.getElementById('review-budget-note').textContent = savedPlan
        ? text(`You have a saved ${currency} budget in this browser. Replacing it removes its existing entries. Cancel to keep it.`,
          `本浏览器中已有一份 ${currency} 预算。替换将删除其中的项目。选择取消即可保留现有预算。`,
          `Vous avez un budget en ${currency} dans ce navigateur. Si vous le remplacez, vous perdrez les données actuelles. Annulez pour le conserver.`)
        : text('Use these monthly amounts in the full tool. Your budget will be saved in this browser if storage is available.',
          '在完整工具中使用这些月度金额。若浏览器允许，预算会保存在本浏览器中。',
          'Utilisez ces montants mensuels dans l’outil complet. Le navigateur enregistrera ce budget si le stockage est disponible.');
      document.getElementById('use-budget').textContent = savedPlan
        ? text('Replace saved budget', '替换已保存的预算', 'Remplacer le budget enregistré')
        : text('Use these numbers', '使用这些金额', 'Utiliser ces montants');
    } else if (outcome) {
      review.hidden = true;
      workspace.hidden = false;
      result.hidden = false;
      result.textContent = outcome === 'unavailable'
        ? text('These numbers are no longer available. Return to the homepage example to try again.', '这些金额已失效。请返回首页示例重试。', 'Ces montants ne sont plus disponibles. Retournez à l’exemple de la page d’accueil pour réessayer.')
        : outcome === 'accepted'
          ? text('Your monthly numbers are ready. The amount set aside counts as savings.', '已载入每月金额。预留的金额已计入储蓄。', 'Vos montants mensuels sont prêts. La somme mise de côté compte comme épargne.')
          : text('Transfer cancelled. Your budget is unchanged.', '已取消传送，预算未更改。', 'Transfert annulé. Votre budget reste inchangé.');
    }
  }

  function finishTransfer(accept) {
    if (!transfer) return;
    if (accept) {
      state = {
        period: 'monthly', currency,
        income: [{ id: 'income-salary', name: 'Take-home pay', amount: transfer.income / 100 }],
        expenses: [
          ...transfer.expenses.map((row, index) => ({
            id: 'homepage-' + index, name: row.name, amount: row.cents / 100, kind: 'spending',
          })),
          { id: 'expense-savings', name: 'Savings & investing', amount: transfer.savings / 100, kind: 'saving' },
        ],
      };
      document.querySelector('input[name="period"][value="monthly"]').checked = true;
      renderAllRows();
      updateOutputs();
    }
    transfer = null;
    outcome = accept ? 'accepted' : 'cancelled';
    renderTransfer();
    result.focus({ preventScroll: true });
    result.scrollIntoView({ block: 'start' });
  }

  if (reviewRequested) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search + '#cash-flow-planner');
    document.getElementById('use-budget').addEventListener('click', () => finishTransfer(true));
    document.getElementById('cancel-budget').addEventListener('click', () => finishTransfer(false));
    review.addEventListener('keydown', event => {
      if (event.key === 'Escape') finishTransfer(false);
    });
    window.addEventListener('storage', event => {
      if (!transfer || (event.key && event.key !== storageKey && event.key !== previousEditionKey)) return;
      storedEdition = readEdition();
      savedPlan = parsePlan(storedEdition, currency);
      renderRecovery();
      state = savedPlan || cloneDefaults();
      document.querySelector(`input[name="period"][value="${state.period}"]`).checked = true;
      renderAllRows();
      refreshMoney();
    });
    window.requestAnimationFrame(() => {
      const target = transfer ? review : result;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'start' });
    });
  }

  function refreshMoney() {
    document.querySelectorAll('[data-example-money]').forEach(element => {
      element.textContent = formatMoney(Number(element.dataset.exampleMoney));
    });
    // Viewing examples, changing language and reviewing a transfer are read-only.
    updateOutputs(false);
    renderTransfer();
  }
  document.addEventListener('af:languagechange', event => {
    if (moneyLanguage === event.detail.language) return;
    moneyLanguage = event.detail.language;
    renderLanguage();
    rowLabels('income');
    rowLabels('expenses');
    refreshMoney();
  });
  function renderLanguage() {
    renderRecovery();
    for (const { node, english, chinese } of mapMessages) node.textContent = text(english, chinese);
    elements.notice.textContent = '';
  }
  document.getElementById('cashFlowCurrency').textContent = state.currency;
  renderLanguage();
  renderAllRows();
  refreshMoney();
})();
