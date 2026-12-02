(() => {
  'use strict';

  const example = document.getElementById('flow-example');
  if (!example) return;

  const editor = example.querySelector('#af-flow-budget');
  const incomeField = editor.querySelector('#af-budget-income');
  const expenseRows = editor.querySelector('#af-expense-rows');
  const addExpense = editor.querySelector('#af-add-expense');
  const viewChart = editor.querySelector('#af-view-chart');
  const restoreSample = editor.querySelector('#af-budget-reset');
  const summary = editor.querySelector('#af-budget-summary');
  const summaryLabel = editor.querySelector('#af-budget-summary-label');
  const balance = editor.querySelector('#af-budget-balance');
  const warning = example.querySelector('#af-flow-warning');
  const results = example.querySelector('#af-flow-results');
  const control = example.querySelector('#af-flow-control');
  const range = example.querySelector('#af-flow-range');
  const unitSelector = example.querySelector('#af-flow-view');
  const monthlyView = unitSelector.querySelector('[value="month"]');
  const hundredView = unitSelector.querySelector('[value="hundred"]');
  const hundredLabel = unitSelector.querySelector('[data-hundred-label]');
  const chartLabels = example.querySelector('.af-flow-destinations');
  const chartSvg = example.querySelector('.af-flow-figure svg');
  const decrease = example.querySelector('#af-flow-down');
  const increase = example.querySelector('#af-flow-up');
  const reset = example.querySelector('#af-flow-reset');
  const detail = example.querySelector('#af-flow-detail');
  const detailTitle = example.querySelector('#af-flow-detail-title');
  const detailAmount = example.querySelector('#af-flow-detail-amount');
  const detailNote = example.querySelector('#af-flow-detail-note');
  const editDestination = example.querySelector('#af-edit-destination');
  const notes = {
    essentials: 'Regular living costs such as housing, groceries, transportation and utilities.',
    other: 'Other monthly expenses, including debt payments and discretionary spending.',
    savings: 'Money reserved for savings or investing after expenses.',
    left: 'Income still available after expenses and planned savings.',
  };
  const chineseNotes = {
    essentials: '住房、食品、交通和水电等日常必需开支。',
    other: '其他每月开支，包括还债和非必需消费。',
    savings: '支付各项开支后，计划用于储蓄或投资的金额。',
    left: '扣除开支和计划储蓄后仍可使用的收入。',
  };
  const chineseNames = { essentials: '基本开支', other: '其他开支', savings: '计划储蓄', left: '结余' };
  const basis = example.querySelector('#af-flow-basis');
  const total = example.querySelector('#af-flow-income');
  const setting = example.querySelector('#af-flow-setting');
  const announcement = example.querySelector('#af-flow-live');
  const sourceBar = chartSvg.querySelector('rect');
  const sampleRows = Array.from(expenseRows.children, row => row.cloneNode(true));
  const buttonTemplate = chartLabels.querySelector('button').cloneNode(true);
  const expenseColours = ['#81ac91', '#cbdac7', '#89bce1', '#e8aaa1', '#baabe0', '#80d0c2', '#d9bc8a'];
  const streams = [];
  let nextId = 0;
  let selected;
  let lastEditedKey = 'savings';
  let currency;
  let useCurrencyCode = false;
  let chinese = false;
  let percent;
  // Keep budget arithmetic in integer cents, including the shortfall calculation.
  let budget;

  function money(dollars) {
    currency ??= new Intl.NumberFormat('en-CA', {
      style: 'currency', currency: 'CAD', currencyDisplay: useCurrencyCode ? 'code' : 'symbol',
      trailingZeroDisplay: 'stripIfInteger',
    });
    return currency.format(dollars);
  }

  function monthlyAmounts() {
    const savings = Math.round(range.valueAsNumber * 100);
    const unassigned = budget.income - budget.expenseTotal - savings;
    return { ...budget.expenses, savings, left: Math.max(0, unassigned), shortfall: Math.max(0, -unassigned) };
  }

  function editableFieldFor(stream) {
    return stream.amountField || (stream.key === 'savings' && !range.disabled ? range : incomeField);
  }

  function updateDetail(amounts) {
    const key = selected.key;
    const amount = amounts[key];
    detail.dataset.category = key;
    detail.style.setProperty('--flow-colour', selected.colour);
    detailTitle.translate = selected.label.translate;
    detailTitle.textContent = selected.label.textContent;
    const editableField = editableFieldFor(selected);
    editDestination.textContent = selected.row ? (chinese ? '修改每月金额' : 'Edit monthly amount')
      : editableField === range ? (chinese ? '调整储蓄' : 'Adjust savings') : (chinese ? '修改收入' : 'Edit income');
    editDestination.setAttribute('aria-controls', editableField.id);
    percent ??= new Intl.NumberFormat('en-CA', { style: 'percent', maximumFractionDigits: 2 });
    const monthly = money(amount / 100);
    const share = budget.income > 0 ? percent.format(amount / budget.income) : '';
    detailAmount.textContent = chinese
      ? `每月 ${monthly}${share ? '，占收入的 ' + share : ''}`
      : `${monthly} per month${share ? ' · ' + share + ' of income' : ''}`;
    const sampleName = chinese ? chineseNames[key] : selected.nameField?.defaultValue;
    const note = !selected.nameField || selected.name === sampleName ? (chinese ? chineseNotes : notes)[key] : '';
    detailNote.textContent = note || '';
    detailNote.hidden = !note;
  }

  function markSelection() {
    for (const stream of streams) {
      stream.button.setAttribute('aria-pressed', String(stream === selected));
      stream.ribbon.classList.toggle('is-selected', stream === selected);
    }
  }

  function select(stream) {
    selected = stream;
    markSelection();
    updateDetail(monthlyAmounts());
    announcement.textContent = [detailTitle.textContent, detailAmount.textContent, detailNote.textContent]
      .filter(Boolean).join(chinese ? '。' : '. ');
  }

  function render(announce = false) {
    const amounts = monthlyAmounts();
    summaryLabel.textContent = amounts.shortfall ? (chinese ? '每月缺口' : 'Monthly shortfall')
      : (chinese ? '储蓄后结余' : 'Left after savings');
    balance.textContent = money((amounts.shortfall || amounts.left) / 100);
    hundredView.disabled = budget.income === 0;
    if (hundredView.disabled) monthlyView.checked = true;
    const perHundred = hundredView.checked;
    const displayAmount = cents => money(perHundred ? cents / budget.income * 100 : cents / 100);
    basis.textContent = perHundred ? (chinese ? `每 ${money(100)} 税后收入` : `For every ${money(100)} earned after tax`)
      : (chinese ? '税后收入' : 'Income after tax');
    total.textContent = displayAmount(budget.income);
    const saving = money(amounts.savings / 100);
    setting.textContent = chinese ? `每月 ${saving}` : `${saving} per month`;
    streams.forEach(stream => {
      stream.value.textContent = displayAmount(amounts[stream.key]);
    });
    range.setAttribute('aria-valuetext', chinese ? `每月储蓄 ${saving}` : `${saving} set aside per month`);
    const notices = [];
    if (amounts.shortfall) {
      const gap = money(amounts.shortfall / 100);
      notices.push(chinese ? `每月缺口为 ${gap}。开支和计划储蓄之和超过了收入。色带宽度表示各项金额占计划总支出的比例。`
        : `Monthly shortfall: ${gap}. Expenses and planned savings exceed income. Ribbon widths show how the total planned outflow is divided.`);
    }
    if (budget.income === 0) notices.push(chinese ? `输入大于零的收入，即可查看每 ${money(100)} 收入的分配情况。`
      : `Enter income above ${money(0)} to see amounts per ${money(100)}.`);
    warning.hidden = notices.length === 0;
    const notice = notices.join(' ');
    if (warning.textContent !== notice) warning.textContent = notice;
    if (announce) {
      const amount = displayAmount(amounts.shortfall || amounts.left);
      if (chinese) {
        const period = perHundred ? `每 ${money(100)} 收入` : '每月';
        announcement.textContent = `${period}${amounts.shortfall ? '缺口' : '结余'}为 ${amount}。`;
      } else {
        const period = perHundred ? `per ${money(100)} of income` : 'per month';
        announcement.textContent = `${amount} ${amounts.shortfall ? 'shortfall' : 'left over'} ${period}.`;
      }
    }

    const allocation = budget.income + amounts.shortfall;
    // Keep even a single 100% ribbon inside its label row while preserving proportions.
    const largest = streams.reduce((max, stream) => Math.max(max, amounts[stream.key]), 0);
    const bandHeight = largest > 0 ? Math.min(96, 56 * allocation / largest) : 0;
    const chartHeight = streams.length * 64;
    chartSvg.setAttribute('viewBox', `0 0 400 ${chartHeight}`);
    let start = (chartHeight - bandHeight) / 2;
    sourceBar.setAttribute('y', String(start));
    sourceBar.setAttribute('height', String(bandHeight));
    for (const [index, stream] of streams.entries()) {
      const thickness = allocation > 0 ? bandHeight * amounts[stream.key] / allocation : 0;
      const end = (index + 0.5) * 64 - thickness / 2;
      const startBottom = start + thickness;
      const endBottom = end + thickness;
      stream.ribbon.setAttribute('d',
        `M12 ${start}C162 ${start} 224 ${end} 368 ${end}H400`
        + `V${endBottom}H368C224 ${endBottom} 162 ${startBottom} 12 ${startBottom}Z`);
      start = startBottom;
    }
    const maximum = Number(range.max);
    range.disabled = maximum === 0;
    decrease.disabled = range.valueAsNumber === 0;
    increase.disabled = range.valueAsNumber >= maximum;
    for (const [button, verb, room] of [
      [decrease, 'Decrease', amounts.savings],
      [increase, 'Increase', Math.round(maximum * 100) - amounts.savings],
    ]) {
      const step = room > 0 ? Math.min(room, 5000) / 100 : 50;
      const label = chinese ? `${button === decrease ? '减少' : '增加'}储蓄 ${money(step)}` : `${verb} savings by ${money(step)}`;
      button.setAttribute('aria-label', label);
      button.title = label;
    }
    reset.disabled = range.valueAsNumber === Math.min(maximum, Number(range.defaultValue));
    updateDetail(amounts);
  }

  function showFieldError(field, error) {
    const message = document.getElementById(field.id + '-error');
    message.translate = !chinese;
    message.textContent = error;
    message.hidden = !error;
    if (error) field.setAttribute('aria-invalid', 'true');
    else field.removeAttribute('aria-invalid');
  }

  function cleanName(value) {
    return value.trim().replace(/\s+/g, ' ');
  }

  function readBudget() {
    let valid = true;
    function readCents(field, subtotal = 0) {
      const cents = Math.round(field.valueAsNumber * 100);
      let error = '';
      if (!field.validity.valid) error = chinese ? '请输入零或正数，最多保留两位小数。' : 'Enter zero or a positive amount with up to two decimal places.';
      else if (!Number.isSafeInteger(cents) || subtotal + cents > Number.MAX_SAFE_INTEGER / 4) error = chinese ? '请输入较小的金额，以便精确到分。' : 'Enter a smaller amount that can be calculated to the cent.';
      showFieldError(field, error);
      if (error) valid = false;
      return error ? 0 : cents;
    }
    const next = { income: readCents(incomeField), expenses: {}, expenseTotal: 0 };
    const expenses = streams.filter(stream => stream.row);
    const nameCounts = new Map([['set aside', 1], ['left over', 1]]);
    if (chinese) {
      nameCounts.set(chineseNames.savings, 1);
      nameCounts.set(chineseNames.left, 1);
    }
    for (const { nameField } of expenses) {
      const name = cleanName(nameField.value).toLowerCase();
      nameCounts.set(name, (nameCounts.get(name) || 0) + 1);
    }
    for (const stream of expenses) {
      const title = cleanName(stream.nameField.value);
      const normalized = title.toLowerCase();
      const error = !title ? (chinese ? '请输入类别名称。' : 'Enter a category name.')
        : nameCounts.get(normalized) > 1 ? (chinese ? '请换一个类别名称。' : 'Choose a different category name.') : '';
      showFieldError(stream.nameField, error);
      if (error) valid = false;
      stream.remove.setAttribute('aria-label', title ? (chinese ? `删除${title}` : `Remove ${title}`)
        : (chinese ? '删除未命名支出' : 'Remove unnamed expense'));
      stream.row.setAttribute('aria-label', title || (chinese ? '支出类别' : 'Expense category'));
      if (stream.name !== title) {
        stream.name = title;
        stream.label.translate = !chinese && Boolean(notes[stream.key]) && title === stream.nameField.defaultValue;
        stream.label.textContent = title;
      }
      const cents = readCents(stream.amountField, next.expenseTotal);
      next.expenses[stream.key] = cents;
      next.expenseTotal += cents;
    }
    return valid ? next : null;
  }

  function updateBudget(savings = range.valueAsNumber, announce = false) {
    const next = readBudget();
    const valid = Boolean(next);
    results.hidden = !valid;
    summary.hidden = !valid;
    control.hidden = !valid;
    viewChart.disabled = !valid;
    unitSelector.disabled = !valid;
    if (!valid) {
      warning.hidden = false;
      warning.textContent = chinese ? '请修改标出的预算项目，以更新图表。' : 'Check the highlighted budget fields to update the chart.';
      announcement.textContent = '';
      return;
    }
    if (!budget || budget.income !== next.income || budget.expenseTotal !== next.expenseTotal) {
      const savingsCents = Math.round(savings * 100);
      const maxCents = Math.max(savingsCents, next.income - next.expenseTotal);
      range.step = maxCents % 5000 === 0 && savingsCents % 5000 === 0 ? '50'
        : maxCents % 100 === 0 && savingsCents % 100 === 0 ? '1' : '0.01';
      range.max = String(maxCents / 100);
      range.value = String(savings);
    }
    budget = next;
    render(announce);
  }

  function bindStream(button, ribbon, row) {
    const stream = {
      key: button.dataset.category, button, ribbon, row,
      label: button.querySelector('.af-flow-name'), value: button.querySelector('strong'),
      colour: ribbon.getAttribute('fill'),
      nameField: row?.querySelector('[data-expense-name]'),
      amountField: row?.querySelector('[data-expense-amount]'),
      remove: row?.querySelector('[data-remove-expense]'),
    };
    button.disabled = false;
    if (row) row.setAttribute('role', 'group');
    for (const surface of [button, ribbon]) {
      surface.addEventListener('click', () => select(stream));
      surface.addEventListener('pointerenter', event => {
        if (event.pointerType === 'touch') return;
        button.classList.add('is-highlighted');
        ribbon.classList.add('is-highlighted');
      });
      surface.addEventListener('pointerleave', () => {
        button.classList.remove('is-highlighted');
        ribbon.classList.remove('is-highlighted');
      });
    }
    stream.remove?.addEventListener('click', () => {
      const nextFocus = row.nextElementSibling?.querySelector('[data-expense-name]')
        || row.previousElementSibling?.querySelector('[data-expense-name]') || addExpense;
      removeStream(stream);
      if (selected === stream) selected = streams.find(item => item.key === 'savings');
      if (lastEditedKey === stream.key) lastEditedKey = selected.key;
      markSelection();
      updateBudget(range.valueAsNumber, true);
      nextFocus.focus();
    });
    return stream;
  }

  function removeStream(stream) {
    streams.splice(streams.indexOf(stream), 1);
    stream.row.remove();
    stream.ribbon.remove();
    stream.button.remove();
  }

  function localizeExpenseRow(stream, wasChinese) {
    const original = stream.nameField.defaultValue;
    const sample = chineseNames[stream.key];
    if (sample && stream.nameField.value === (wasChinese ? sample : original)) {
      stream.nameField.value = chinese ? sample : original;
    }
    stream.row.querySelector('.af-expense-name label').textContent = chinese ? '类别名称' : 'Category name';
    stream.row.querySelector('.af-expense-amount label').textContent = chinese ? '每月金额' : 'Monthly amount';
    stream.name = undefined;
  }

  function insertExpense(row, key, name, colour) {
    // Only generated keys identify nodes. Reader-entered names stay plain text.
    const oldPrefix = 'af-budget-' + row.dataset.expenseRow;
    const prefix = 'af-budget-' + key;
    for (const node of row.querySelectorAll('[id], label[for], [aria-describedby], [aria-labelledby]')) {
      for (const attr of ['id', 'for', 'aria-describedby', 'aria-labelledby']) {
        if (node.hasAttribute(attr)) node.setAttribute(attr, node.getAttribute(attr).replaceAll(oldPrefix, prefix));
      }
    }
    row.dataset.expenseRow = key;
    const nameField = row.querySelector('[data-expense-name]');
    nameField.value = name;
    expenseRows.append(row);
    const button = buttonTemplate.cloneNode(true);
    button.dataset.category = key;
    button.style.setProperty('--flow-colour', colour);
    button.querySelector('strong').id = 'af-flow-' + key;
    const ribbon = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    ribbon.dataset.flowRibbon = key;
    ribbon.setAttribute('fill', colour);
    const savingsIndex = streams.findIndex(stream => stream.key === 'savings');
    const savings = streams[savingsIndex];
    chartLabels.insertBefore(button, savings.button);
    chartSvg.insertBefore(ribbon, savings.ribbon);
    const stream = bindStream(button, ribbon, row);
    if (chinese) localizeExpenseRow(stream, false);
    streams.splice(savingsIndex, 0, stream);
    return nameField;
  }

  for (const button of chartLabels.querySelectorAll('[data-category]')) {
    const key = button.dataset.category;
    streams.push(bindStream(button, chartSvg.querySelector(`[data-flow-ribbon="${key}"]`), expenseRows.querySelector(`[data-expense-row="${key}"]`)));
  }
  selected = streams.find(stream => stream.key === 'savings');

  addExpense.addEventListener('click', () => {
    const row = sampleRows[0].cloneNode(true);
    row.querySelector('[data-expense-amount]').value = '0';
    const names = streams.filter(stream => stream.row).map(stream => cleanName(stream.nameField.value).toLowerCase());
    let number = expenseRows.children.length + 1;
    const prefix = chinese ? '支出 ' : 'Expense ';
    while (names.includes(prefix.toLowerCase() + number)) number++;
    const colour = expenseColours[(2 + nextId) % expenseColours.length];
    lastEditedKey = 'custom-' + (++nextId);
    const field = insertExpense(row, lastEditedKey, prefix + number, colour);
    markSelection();
    updateBudget();
    field.focus();
    field.select();
  });

  function changeSavings(button, change) {
    const hadFocus = document.activeElement === button;
    lastEditedKey = 'savings';
    change();
    render(true);
    if (hadFocus && button.disabled) range.focus({ preventScroll: true });
  }
  decrease.addEventListener('click', () => changeSavings(decrease, () => { range.value = String(Math.max(0, range.valueAsNumber - 50)); }));
  increase.addEventListener('click', () => changeSavings(increase, () => { range.value = String(Math.min(Number(range.max), range.valueAsNumber + 50)); }));
  reset.addEventListener('click', () => changeSavings(reset, () => { range.value = range.defaultValue; }));
  range.addEventListener('input', () => {
    lastEditedKey = 'savings';
    render();
  });
  range.addEventListener('change', () => render(true));
  unitSelector.addEventListener('change', () => render(true));
  function focusInView(element) {
    element.focus({ preventScroll: true });
    element.scrollIntoView({ block: 'center', behavior: 'instant' });
  }
  viewChart.addEventListener('click', () => {
    const stream = streams.find(item => item.key === lastEditedKey) || selected;
    select(stream);
    focusInView(stream.button);
  });
  editDestination.addEventListener('click', () => {
    focusInView(editableFieldFor(selected));
  });
  editor.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing || !event.target.matches('input')) return;
    event.preventDefault();
    const invalid = editor.querySelector('[aria-invalid="true"]');
    if (invalid) focusInView(invalid);
    else if (event.target.matches('[data-expense-name]')) {
      focusInView(event.target.closest('[data-expense-row]').querySelector('[data-expense-amount]'));
    } else {
      lastEditedKey = event.target.closest('[data-expense-row]')?.dataset.expenseRow || 'left';
      viewChart.click();
    }
  });
  editor.addEventListener('input', event => {
    lastEditedKey = event.target.closest('[data-expense-row]')?.dataset.expenseRow || 'left';
    updateBudget();
  });
  editor.addEventListener('change', () => updateBudget(range.valueAsNumber, true));
  restoreSample.addEventListener('click', () => {
    incomeField.value = incomeField.defaultValue;
    streams.filter(stream => stream.row).forEach(removeStream);
    for (const [index, sample] of sampleRows.entries()) {
      const row = sample.cloneNode(true);
      const amountField = row.querySelector('[data-expense-amount]');
      amountField.value = amountField.defaultValue;
      insertExpense(row, row.dataset.expenseRow, row.querySelector('[data-expense-name]').defaultValue, expenseColours[index]);
    }
    nextId = 0;
    lastEditedKey = 'savings';
    selected = streams.find(stream => stream.key === 'savings');
    markSelection();
    monthlyView.checked = true;
    budget = null;
    updateBudget(Number(range.defaultValue));
    announcement.textContent = chinese ? `已恢复示例预算，每月结余 ${money(200)}。` : `Sample budget restored. ${money(200)} left over per month.`;
  });
  editor.hidden = false;
  unitSelector.hidden = false;
  control.hidden = false;
  detail.hidden = false;
  example.querySelector('#af-flow-instruction').hidden = false;
  // Preserve the pre-rendered sample on first paint. Reconcile restored fields
  // on history navigation when the browser brings back non-default values.
  const restoredInput = [...editor.querySelectorAll('input'), range].some(field => field.value !== field.defaultValue);
  if (restoredInput || !monthlyView.checked) updateBudget();
  else budget = readBudget();

  function setAmountLanguage(language) {
    // Bare dollar signs can be interpreted as USD by the translation service.
    const explicitCAD = Boolean(language && language !== 'en');
    if (useCurrencyCode === explicitCAD && chinese === (language === 'zh-CN')) return;
    const wasChinese = chinese;
    chinese = language === 'zh-CN';
    useCurrencyCode = explicitCAD;
    currency = undefined;
    hundredLabel.textContent = chinese ? `每 ${money(100)} 收入` : `Per ${money(100)} of income`;
    for (const stream of streams) {
      if (stream.row) localizeExpenseRow(stream, wasChinese);
      else {
        stream.label.translate = !chinese;
        stream.label.textContent = chinese ? chineseNames[stream.key] : stream.key === 'savings' ? 'Set aside' : 'Left over';
      }
    }
    announcement.textContent = '';
    updateBudget();
  }
  document.addEventListener('af:languagechange', event => setAmountLanguage(event.detail.language));
  setAmountLanguage(document.documentElement.dataset.translationTarget);
})();
