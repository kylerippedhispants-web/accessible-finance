(function () {
  'use strict';

  const form = document.getElementById('fireForm');
  if (!form) return;

  const money = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  });
  const chineseMoney = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'USD', currencyDisplay: 'code', maximumFractionDigits: 0 });
  const frenchMoney = new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'USD', currencyDisplay: 'code', maximumFractionDigits: 0 });
  const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
  const inputIds = [
    'currentAge',
    'targetAge',
    'annualIncome',
    'annualSpending',
    'currentInvestments',
    'annualInvesting',
    'realReturn',
    'withdrawalRate',
    'socialSecurity',
    'benefitAge',
  ];

  function value(id) {
    const parsed = Number.parseFloat(document.getElementById(id)?.value);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function clamp(valueToClamp, min, max) {
    return Math.min(Math.max(valueToClamp, min), max);
  }

  function formatMoney(valueToFormat) {
    const language = document.documentElement.dataset.translationTarget;
    const formatter = language === 'fr' ? frenchMoney : language === 'zh-CN' ? chineseMoney : money;
    return formatter.format(Math.round(Math.max(0, valueToFormat || 0)));
  }

  function futureValue(start, annualContribution, rate, years) {
    const duration = Math.max(0, years);
    if (!duration) return start;
    if (Math.abs(rate) < 0.00001) return start + (annualContribution * duration);
    const growth = Math.pow(1 + rate, duration);
    return (start * growth) + (annualContribution * ((growth - 1) / rate));
  }

  function requiredAnnualContribution(target, start, rate, years) {
    if (years <= 0) return start >= target ? 0 : Infinity;
    const remaining = target - (start * Math.pow(1 + rate, years));
    if (remaining <= 0) return 0;
    const factor = Math.abs(rate) < 0.00001
      ? years
      : (Math.pow(1 + rate, years) - 1) / rate;
    return remaining / factor;
  }

  function projectionAges(currentAge, targetAge) {
    const start = Math.round(currentAge);
    const end = Math.max(start, Math.round(targetAge));
    const ages = new Set([start, end]);
    for (let age = start + 5; age < end; age += 5) ages.add(age);
    return Array.from(ages).sort((a, b) => a - b);
  }

  const reviewInputs = createFireInputReview(form);
  function update() {
    if (!reviewInputs()) return;
    const currentAge = clamp(value('currentAge'), 18, 90);
    const targetAge = clamp(value('targetAge'), currentAge, 95);
    const income = Math.max(0, value('annualIncome'));
    const spending = Math.max(0, value('annualSpending'));
    const current = Math.max(0, value('currentInvestments'));
    const annual = Math.max(0, value('annualInvesting'));
    const rate = clamp(value('realReturn') / 100, -0.1, 0.15);
    const withdrawal = clamp(value('withdrawalRate') / 100, 0.02, 0.08);
    const socialSecurity = Math.max(0, value('socialSecurity'));
    const benefitAge = clamp(value('benefitAge'), 62, 70);
    const years = Math.max(0, targetAge - currentAge);

    const target = spending / withdrawal;
    const projected = futureValue(current, annual, rate, years);
    const gap = projected - target;
    const funded = target > 0 ? clamp((current / target) * 100, 0, 100) : 100;
    const requiredAnnual = requiredAnnualContribution(target, current, rate, years);
    const extraMonthly = Number.isFinite(requiredAnnual)
      ? Math.max(0, requiredAnnual - annual) / 12
      : Infinity;
    const investingRate = income > 0 ? clamp((annual / income) * 100, 0, 100) : 0;
    const laterTarget = Math.max(0, spending - socialSecurity) / withdrawal;

    let fireAge = null;
    for (let age = Math.ceil(currentAge); age <= 100; age += 1) {
      if (futureValue(current, annual, rate, age - currentAge) >= target) {
        fireAge = age;
        break;
      }
    }

    const chinese = document.documentElement.dataset.translationTarget === 'zh-CN';
    const french = document.documentElement.dataset.translationTarget === 'fr';
    const percentage = amount => number.format(amount) + (french ? ' %' : '%');
    const rateLabel = (withdrawal * 100).toFixed(1).replace('.0', '');
    const fireNumber = document.getElementById('fireNumber');
    fireNumber.textContent = formatMoney(target);
    fireNumber.style.setProperty('--amount-length', fireNumber.textContent.length);
    document.getElementById('fireSummary').textContent = french
      ? `Dépenses annuelles de ${formatMoney(spending)} avec un taux de retrait de ${rateLabel.replace('.', ',')} %.`
      : chinese
      ? `按每年支出 ${formatMoney(spending)} 和 ${rateLabel}% 的提取率估算所需资产。`
      : `${formatMoney(spending)} of annual spending at a ${rateLabel}% withdrawal rate.`;
    document.getElementById('fundedToday').textContent = percentage(funded);
    document.getElementById('targetPortfolio').textContent = formatMoney(projected);
    const gapOutput = document.getElementById('targetGap');
    gapOutput.textContent = `${gap >= 0 ? '+' : '-'}${formatMoney(Math.abs(gap))}`;
    gapOutput.style.setProperty('--amount-length', gapOutput.textContent.length);
    gapOutput.classList.toggle('positive', gap >= 0);
    document.getElementById('estimatedAge').textContent = fireAge ? String(fireAge) : (french ? 'Après 100 ans' : chinese ? '截至 100 岁仍未达到' : 'After 100');
    document.getElementById('extraMonthly').textContent = Number.isFinite(extraMonthly) ? formatMoney(extraMonthly) : (french ? 'S. O.' : chinese ? '不适用' : 'N/A');
    document.getElementById('savingsRate').textContent = percentage(investingRate);
    document.getElementById('fireProgress').style.width = `${funded}%`;
    const benefitNote = document.getElementById('benefitNote');
    if (french) {
      benefitNote.textContent = socialSecurity > 0
        ? `À partir de ${number.format(benefitAge)} ans environ, les prestations annuelles de ${formatMoney(socialSecurity)} pourraient ramener le capital cible à ${formatMoney(laterTarget)}. Il faut financer séparément les années précédentes.`
        : 'Entrez votre estimation de Social Security pour la suite de la retraite. La cible de base couvre aussi les années sans prestations.';
    } else if (socialSecurity > 0) {
      benefitNote.textContent = chinese
        ? `预计从 ${number.format(benefitAge)} 岁起，每年可领取 ${formatMoney(socialSecurity)} 的美国社会保障退休金，届时所需的投资资产约为 ${formatMoney(laterTarget)}。开始领取前的生活费仍需另作安排。`
        : `Starting around age ${number.format(benefitAge)}, the entered ${formatMoney(socialSecurity)} annual benefit could lower a later-life portfolio target to roughly ${formatMoney(laterTarget)}. It does not fund the earlier bridge years.`;
    } else {
      benefitNote.textContent = chinese
        ? '输入预计可领取的美国社会保障退休金，查看领取后所需的投资资产。基础目标按没有这项收入计算，也涵盖开始领取前的生活费。'
        : 'Add your own Social Security estimate for later-life context. The base FIRE number still funds the bridge years without it.';
    }

    document.getElementById('projectionRows').innerHTML = projectionAges(currentAge, targetAge).map((age) => {
      const balance = futureValue(current, annual, rate, age - currentAge);
      const progress = target > 0 ? (balance / target) * 100 : 100;
      const note = balance >= target
        ? (french ? 'Cible de base atteinte' : chinese ? '已达到基础目标' : 'At or above the base target')
        : age === Math.round(targetAge) ? (french ? 'Âge visé' : chinese ? '目标年龄' : 'Selected target age')
          : (french ? 'Accumulation' : chinese ? '积累阶段' : 'Accumulation years');
      return `<tr><td><strong>${age}</strong></td><td>${formatMoney(balance)}</td><td>${percentage(progress)}</td><td>${note}</td></tr>`;
    }).join('');
  }

  document.addEventListener('af:languagechange', update);
  inputIds.forEach((id) => {
    const field = document.getElementById(id);
    field?.addEventListener('input', update);
    field?.addEventListener('change', update);
  });
  form.addEventListener('submit', (event) => event.preventDefault());
  update();
})();
