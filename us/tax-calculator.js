(function () {
  'use strict';

  const taxData = {
    single: {
      label: 'Single',
      zhLabel: '单身申报',
      standardDeduction: 16100,
      brackets: [[12400, 0.10], [50400, 0.12], [105700, 0.22], [201775, 0.24], [256225, 0.32], [640600, 0.35], [Infinity, 0.37]],
      capitalGainsThresholds: [49450, 545500],
      niitThreshold: 200000,
    },
    marriedJoint: {
      label: 'Married filing jointly',
      zhLabel: '已婚联合申报',
      standardDeduction: 32200,
      brackets: [[24800, 0.10], [100800, 0.12], [211400, 0.22], [403550, 0.24], [512450, 0.32], [768700, 0.35], [Infinity, 0.37]],
      capitalGainsThresholds: [98900, 613700],
      niitThreshold: 250000,
    },
    headOfHousehold: {
      label: 'Head of household',
      zhLabel: '户主申报',
      standardDeduction: 24150,
      brackets: [[17700, 0.10], [67450, 0.12], [105700, 0.22], [201750, 0.24], [256200, 0.32], [640600, 0.35], [Infinity, 0.37]],
      capitalGainsThresholds: [66200, 579600],
      niitThreshold: 200000,
    },
    marriedSeparate: {
      label: 'Married filing separately',
      zhLabel: '已婚分开申报',
      standardDeduction: 16100,
      brackets: [[12400, 0.10], [50400, 0.12], [105700, 0.22], [201775, 0.24], [256225, 0.32], [384350, 0.35], [Infinity, 0.37]],
      capitalGainsThresholds: [49450, 306850],
      niitThreshold: 125000,
    },
  };

  // Verified rate coverage, checked 2026-10-20. No guessed filing-status multipliers.
  // Missing schedules are deliberately unavailable, not zero-tax estimates.
  const stateTaxData = {
    "AL": {
      "zhLabel": "阿拉巴马州",
      "label": "Alabama"
    },
    "AK": {
      "zhLabel": "阿拉斯加州",
      "label": "Alaska",
      "noTax": true,
      "source": "https://treasury.dor.alaska.gov/docs/treasurydivisionlibraries/debt-management/meetings-minutes/packets/2023_06_01_sbc_packet.pdf"
    },
    "AZ": {
      "zhLabel": "亚利桑那州",
      "label": "Arizona"
    },
    "AR": {
      "zhLabel": "阿肯色州",
      "label": "Arkansas"
    },
    "CA": {
      "zhLabel": "加利福尼亚州",
      "label": "California"
    },
    "CO": {
      "zhLabel": "科罗拉多州",
      "label": "Colorado"
    },
    "CT": {
      "zhLabel": "康涅狄格州",
      "label": "Connecticut"
    },
    "DE": {
      "zhLabel": "特拉华州",
      "label": "Delaware"
    },
    "DC": {
      "zhLabel": "哥伦比亚特区",
      "label": "District of Columbia"
    },
    "FL": {
      "zhLabel": "佛罗里达州",
      "label": "Florida",
      "noTax": true,
      "source": "https://floridarevenue.com/faq/Pages/FAQDetails.aspx?FAQID=1466"
    },
    "GA": {
      "zhLabel": "佐治亚州",
      "label": "Georgia"
    },
    "HI": {
      "zhLabel": "夏威夷州",
      "label": "Hawaii"
    },
    "ID": {
      "zhLabel": "爱达荷州",
      "label": "Idaho"
    },
    "IL": {
      "zhLabel": "伊利诺伊州",
      "zhNote": "请自行填入伊利诺伊州适用的免税额、调增额或调减额。",
      "label": "Illinois",
      "brackets": [
        [
          0,
          0.0495
        ]
      ],
      "source": "https://tax.illinois.gov/research/taxrates/income.html",
      "note": "Illinois exemptions and additions or subtractions must be entered by you; they are not calculated automatically."
    },
    "IN": {
      "zhLabel": "印第安纳州",
      "label": "Indiana"
    },
    "IA": {
      "zhLabel": "艾奥瓦州",
      "label": "Iowa"
    },
    "KS": {
      "zhLabel": "堪萨斯州",
      "label": "Kansas"
    },
    "KY": {
      "zhLabel": "肯塔基州",
      "label": "Kentucky"
    },
    "LA": {
      "zhLabel": "路易斯安那州",
      "label": "Louisiana"
    },
    "ME": {
      "zhLabel": "缅因州",
      "label": "Maine"
    },
    "MD": {
      "zhLabel": "马里兰州",
      "label": "Maryland"
    },
    "MA": {
      "zhLabel": "马萨诸塞州",
      "label": "Massachusetts"
    },
    "MI": {
      "zhLabel": "密歇根州",
      "zhNote": "请自行填入密歇根州适用的免税额、调增额或调减额。本估算不含市税。",
      "label": "Michigan",
      "brackets": [
        [
          0,
          0.0425
        ]
      ],
      "source": "https://www.michigan.gov/treasury/reference/taxpayer-notices/2026/04/15/425-income-tax-rate-for-individuals-and-fiduciaries-in-2026-tax-year",
      "note": "Michigan exemptions and additions or subtractions must be entered by you. City taxes are excluded."
    },
    "MN": {
      "zhLabel": "明尼苏达州",
      "label": "Minnesota"
    },
    "MS": {
      "zhLabel": "密西西比州",
      "label": "Mississippi"
    },
    "MO": {
      "zhLabel": "密苏里州",
      "label": "Missouri"
    },
    "MT": {
      "zhLabel": "蒙大拿州",
      "label": "Montana"
    },
    "NE": {
      "zhLabel": "内布拉斯加州",
      "label": "Nebraska"
    },
    "NV": {
      "zhLabel": "内华达州",
      "label": "Nevada",
      "noTax": true,
      "source": "https://tax.nv.gov/wp-content/uploads/2025/01/20250122-CLGF-Packet.pdf"
    },
    "NH": {
      "zhLabel": "新罕布什尔州",
      "label": "New Hampshire",
      "noTax": true,
      "source": "https://www.revenue.nh.gov/news-and-media/repeal-nh-interest-and-dividends-tax-now-effect"
    },
    "NJ": {
      "zhLabel": "新泽西州",
      "label": "New Jersey"
    },
    "NM": {
      "zhLabel": "新墨西哥州",
      "label": "New Mexico"
    },
    "NY": {
      "zhLabel": "纽约州",
      "label": "New York"
    },
    "NC": {
      "zhLabel": "北卡罗来纳州",
      "zhNote": "请自行填入北卡罗来纳州适用的扣除额、调增额或调减额。",
      "label": "North Carolina",
      "brackets": [
        [
          0,
          0.0399
        ]
      ],
      "source": "https://www.ncdor.gov/taxes-forms/individual-income-tax/tax-rate-schedules",
      "note": "North Carolina deductions and additions or subtractions must be entered by you; they are not calculated automatically."
    },
    "ND": {
      "zhLabel": "北达科他州",
      "label": "North Dakota"
    },
    "OH": {
      "zhLabel": "俄亥俄州",
      "zhNote": "仅适用于俄亥俄州非经营收入。按 2026 年税率，应税收入超过 USD 26,050 时，税额为 USD 332 加上超出部分的 2.75%。经营收入、市税、学区税、免税额和税收抵免需另行处理。",
      "label": "Ohio",
      "brackets": [
        [
          0,
          0
        ],
        [
          26050,
          0.0275
        ]
      ],
      "threshold": 26050,
      "baseAboveThreshold": 332,
      "source": "https://codes.ohio.gov/ohio-revised-code/section-5747.02",
      "note": "Ohio nonbusiness income only. Above $26,050 the 2026 statute adds $332 before applying 2.75% to the excess. Business income, municipal and school district tax, exemptions, and credits need separate treatment."
    },
    "OK": {
      "zhLabel": "俄克拉何马州",
      "label": "Oklahoma"
    },
    "OR": {
      "zhLabel": "俄勒冈州",
      "label": "Oregon"
    },
    "PA": {
      "zhLabel": "宾夕法尼亚州",
      "label": "Pennsylvania"
    },
    "RI": {
      "zhLabel": "罗得岛州",
      "zhNote": "罗得岛州对所有申报身份使用相同的税率表。本估算不自动计算扣除额、免税额或这些金额随收入增加而减少的部分。",
      "label": "Rhode Island",
      "brackets": [
        [
          0,
          0.0375
        ],
        [
          82050,
          0.0475
        ],
        [
          186450,
          0.0599
        ]
      ],
      "source": "https://tax.ri.gov/sites/g/files/xkgbur541/files/2025-11/ADV_2025_22_Inflation_Adjustments.pdf",
      "note": "Rhode Island uses the same rate schedule for all filing statuses. Its deduction and exemption amounts and their phase-outs are not calculated automatically."
    },
    "SC": {
      "zhLabel": "南卡罗来纳州",
      "label": "South Carolina"
    },
    "SD": {
      "zhLabel": "南达科他州",
      "label": "South Dakota",
      "noTax": true,
      "source": "https://dor.sd.gov/media/kavh1fzg/2026-1_sales-use-tax-guide.pdf"
    },
    "TN": {
      "zhLabel": "田纳西州",
      "label": "Tennessee",
      "noTax": true,
      "source": "https://www.tn.gov/revenue/taxes/hall-income-tax.html"
    },
    "TX": {
      "zhLabel": "得克萨斯州",
      "label": "Texas",
      "noTax": true,
      "source": "https://comptroller.texas.gov/taxes/property-tax/docs/96-298-25.pdf"
    },
    "UT": {
      "zhLabel": "犹他州",
      "label": "Utah"
    },
    "VT": {
      "zhLabel": "佛蒙特州",
      "label": "Vermont"
    },
    "VA": {
      "zhLabel": "弗吉尼亚州",
      "label": "Virginia"
    },
    "WA": {
      "zhLabel": "华盛顿州",
      "zhNote": "华盛顿州对某些长期资本收益另行征税。输入长期资本收益时，本工具不会估算州税总额。",
      "label": "Washington",
      "noTax": true,
      "specialGains": true,
      "source": "https://dor.wa.gov/taxes-rates/other-taxes/capital-gains-tax",
      "note": "Washington has a separate tax on certain long-term gains. When gains are entered, this calculator withholds a state total because it does not model that tax."
    },
    "WV": {
      "zhLabel": "西弗吉尼亚州",
      "label": "West Virginia"
    },
    "WI": {
      "zhLabel": "威斯康星州",
      "label": "Wisconsin"
    },
    "WY": {
      "zhLabel": "怀俄明州",
      "label": "Wyoming",
      "noTax": true,
      "source": "https://www.wyoleg.gov/InterimCommittee/2021/03-20210510Policy-Brief-Wyoming-Tax-Capacity-LCCC-WCBEA-1.pdf"
    }
  };

  const form = document.getElementById('taxForm');
  if (!form) return;

  const money = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  });
  const chineseMoney = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'USD', currencyDisplay: 'code', maximumFractionDigits: 0 });
  const percent = new Intl.NumberFormat('en-US', {
    style: 'percent',
    maximumFractionDigits: 1,
  });

  function value(id) {
    const parsed = Number.parseFloat(document.getElementById(id)?.value);
    return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
  }

  function calculateBracketTax(taxableIncome, brackets) {
    let previous = 0;
    let total = 0;
    const rows = [];

    for (const [upper, rate] of brackets) {
      const amount = Math.max(0, Math.min(taxableIncome, upper) - previous);
      if (amount > 0) {
        const layerTax = amount * rate;
        total += layerTax;
        rows.push({ rate, amount, tax: layerTax });
      }
      if (taxableIncome <= upper) break;
      previous = upper;
    }
    return { total, rows };
  }

  function calculateCapitalGainsTax(ordinaryTaxableIncome, longTermGain, thresholds) {
    const [zeroRateLimit, fifteenRateLimit] = thresholds;
    const gainStart = ordinaryTaxableIncome;
    const gainEnd = ordinaryTaxableIncome + longTermGain;
    const layers = [
      { label: 'Long-term gain', lower: 0, upper: zeroRateLimit, rate: 0 },
      { label: 'Long-term gain', lower: zeroRateLimit, upper: fifteenRateLimit, rate: 0.15 },
      { label: 'Long-term gain', lower: fifteenRateLimit, upper: Infinity, rate: 0.20 },
    ];
    let total = 0;
    const rows = [];

    layers.forEach((layer) => {
      const amount = Math.max(
        0,
        Math.min(gainEnd, layer.upper) - Math.max(gainStart, layer.lower),
      );
      if (amount <= 0) return;
      const tax = amount * layer.rate;
      total += tax;
      rows.push({ label: layer.label, rate: layer.rate, amount, tax });
    });

    return { total, rows };
  }

  function calculateFederalScenario({
    ordinaryIncome,
    longTermGain,
    adjustments,
    deduction,
    status,
  }) {
    const totalIncome = ordinaryIncome + longTermGain;
    const adjustedGrossIncome = Math.max(0, totalIncome - Math.min(totalIncome, adjustments));
    const taxableIncome = Math.max(0, adjustedGrossIncome - deduction);
    const taxableLongTermGain = Math.min(longTermGain, taxableIncome);
    const taxableOrdinaryIncome = Math.max(0, taxableIncome - taxableLongTermGain);
    const ordinaryCalculation = calculateBracketTax(taxableOrdinaryIncome, status.brackets);
    const capitalGainsCalculation = calculateCapitalGainsTax(
      taxableOrdinaryIncome,
      taxableLongTermGain,
      status.capitalGainsThresholds,
    );
    const preferentialTax = ordinaryCalculation.total + capitalGainsCalculation.total;
    const regularTax = calculateBracketTax(taxableIncome, status.brackets).total;
    const baseTax = Math.min(preferentialTax, regularTax);

    return {
      adjustedGrossIncome,
      taxableIncome,
      taxableOrdinaryIncome,
      taxableLongTermGain,
      ordinaryCalculation,
      capitalGainsCalculation,
      regularMethodAdjustment: Math.min(0, regularTax - preferentialTax),
      baseTax,
    };
  }

  function calculateThresholdTax(taxableIncome, brackets) {
    let total = 0;
    const rows = [];

    brackets.forEach(([lower, rate], index) => {
      const upper = brackets[index + 1]?.[0] ?? Infinity;
      const amount = Math.max(0, Math.min(taxableIncome, upper) - lower);
      if (amount > 0) {
        const layerTax = amount * rate;
        total += layerTax;
        rows.push({ rate, amount, tax: layerTax });
      }
    });

    return { total, rows };
  }

  function calculateStateTax(taxableIncome, state) {
    const calculation = calculateThresholdTax(taxableIncome, state.brackets);
    if (state.baseAboveThreshold && taxableIncome > state.threshold) {
      calculation.total += state.baseAboveThreshold;
      calculation.rows.unshift({ rate: null, amount: null, tax: state.baseAboveThreshold });
    }
    return calculation;
  }

  function marginalRate(taxableIncome, brackets) {
    if (taxableIncome <= 0) return 0;
    return (brackets.find(([upper]) => taxableIncome <= upper) || brackets[brackets.length - 1])[1];
  }

  function thresholdMarginalRate(taxableIncome, brackets) {
    if (taxableIncome <= 0) return 0;
    return brackets.reduce((currentRate, [lower, rate]) => (
      taxableIncome > lower ? rate : currentRate
    ), 0);
  }

  function formatMoney(amount) {
    return (document.documentElement.dataset.translationTarget === 'zh-CN' ? chineseMoney : money).format(Math.round(Math.max(0, amount || 0)));
  }

  function formatSignedMoney(amount) {
    return (document.documentElement.dataset.translationTarget === 'zh-CN' ? chineseMoney : money).format(Math.round(amount || 0));
  }

  function update() {
    const chinese = document.documentElement.dataset.translationTarget === 'zh-CN';
    const copy = (en, zh) => chinese ? zh : en;
    const statusKey = document.getElementById('filingStatus').value;
    const status = taxData[statusKey];
    const stateKey = document.getElementById('state').value;
    const selectedState = stateTaxData[stateKey] || null;
    const stateLabel = selectedState ? copy(selectedState.label, selectedState.zhLabel) : '';
    const stateNote = selectedState ? copy(selectedState.note, selectedState.zhNote) : '';
    const hasStateIncomeTax = Boolean(selectedState?.brackets);
    const gross = value('grossIncome');
    const shortTermGains = value('shortTermGains');
    const longTermGains = value('longTermGains');
    const stateUnavailable = Boolean(selectedState && (
      (!selectedState.noTax && !selectedState.brackets)
      || (selectedState.specialGains && longTermGains > 0)
    ));
    const workplace = value('workplaceContributions');
    const hsa = value('hsaContributions');
    const other = value('otherAdjustments');
    const itemized = value('itemizedDeductions');
    const enteredStateDeductions = value('stateDeductions');
    const enteredAdjustments = workplace + hsa + other;
    const deduction = Math.max(status.standardDeduction, itemized);
    const federalScenario = calculateFederalScenario({
      ordinaryIncome: gross + shortTermGains,
      longTermGain: longTermGains,
      adjustments: enteredAdjustments,
      deduction,
      status,
    });
    const {
      adjustedGrossIncome: agi,
      taxableIncome: taxable,
      taxableOrdinaryIncome,
      ordinaryCalculation,
      capitalGainsCalculation,
      regularMethodAdjustment,
      baseTax,
    } = federalScenario;
    const netInvestmentIncome = shortTermGains + longTermGains;
    const niitBase = Math.min(
      netInvestmentIncome,
      Math.max(0, agi - status.niitThreshold),
    );
    const niit = niitBase * 0.038;
    const federalTax = baseTax + niit;
    const federalMarginal = marginalRate(taxableOrdinaryIncome, status.brackets);

    const stateDeductions = Math.min(agi, enteredStateDeductions);
    const stateOverride = document.getElementById('stateTaxableOverride');
    const hasStateOverride = hasStateIncomeTax && stateOverride.value.trim() !== '';
    const stateTaxable = hasStateIncomeTax
      ? (hasStateOverride ? value('stateTaxableOverride') : Math.max(0, agi - stateDeductions))
      : 0;
    const stateBrackets = hasStateIncomeTax
      ? selectedState.brackets
      : [];
    const stateCalculation = hasStateIncomeTax
      ? calculateStateTax(stateTaxable, selectedState)
      : { total: 0, rows: [] };
    const stateMarginal = hasStateIncomeTax
      ? thresholdMarginalRate(stateTaxable, stateBrackets)
      : 0;

    const enteredIncome = gross + shortTermGains + longTermGains;
    const totalTax = federalTax + stateCalculation.total;
    const effective = enteredIncome > 0 ? totalTax / enteredIncome : 0;
    const cashContributions = Math.min(gross, workplace + hsa);
    const afterIncomeTax = Math.max(0, enteredIncome - cashContributions - totalTax);

    const noGainScenario = calculateFederalScenario({
      ordinaryIncome: gross,
      longTermGain: 0,
      adjustments: enteredAdjustments,
      deduction,
      status,
    });
    const noGainStateTaxable = hasStateIncomeTax
      ? Math.max(
        0,
        noGainScenario.adjustedGrossIncome
          - Math.min(noGainScenario.adjustedGrossIncome, enteredStateDeductions),
      )
      : 0;
    const noGainStateTax = hasStateIncomeTax
      ? calculateStateTax(noGainStateTaxable, selectedState).total
      : 0;
    const capitalGainsTax = Math.max(
      0,
      federalTax + stateCalculation.total - noGainScenario.baseTax - noGainStateTax,
    );

    const contributionBaseline = calculateFederalScenario({
      ordinaryIncome: gross + shortTermGains,
      longTermGain: longTermGains,
      adjustments: other,
      deduction,
      status,
    });
    const contributionBaselineNiitBase = Math.min(
      netInvestmentIncome,
      Math.max(0, contributionBaseline.adjustedGrossIncome - status.niitThreshold),
    );
    const contributionBaselineFederalTax = contributionBaseline.baseTax
      + (contributionBaselineNiitBase * 0.038);
    const contributionBaselineStateTaxable = hasStateIncomeTax
      ? Math.max(
        0,
        contributionBaseline.adjustedGrossIncome
          - Math.min(contributionBaseline.adjustedGrossIncome, enteredStateDeductions),
      )
      : 0;
    const contributionBaselineStateTax = hasStateIncomeTax
      ? calculateStateTax(contributionBaselineStateTaxable, selectedState).total
      : 0;
    const contributionSavings = Math.max(
      0,
      contributionBaselineFederalTax + contributionBaselineStateTax - totalTax,
    );

    const stateDeductionInput = document.getElementById('stateDeductions');
    stateDeductionInput.disabled = !hasStateIncomeTax || hasStateOverride;
    stateOverride.disabled = !hasStateIncomeTax;
    document.getElementById('stateHelp').textContent = stateUnavailable
      ? copy(`${stateLabel}: state estimate unavailable. The result below includes federal tax only, not a zero state-tax bill.`, `本工具无法估算${stateLabel}的税额。结果仅含联邦税，您仍可能需要缴纳州税。`)
      : selectedState
        ? (selectedState.noTax
          ? copy(`${stateLabel} has no broad individual income tax on ordinary wage income.`, `${stateLabel}不对普通工资收入普遍征收个人所得税。`)
          : copy(`${stateLabel}: verified 2026 rate schedule, before credits. Enter state deductions or your known state taxable income.`, `${stateLabel}：使用经核实的 2026 年税率，尚未扣除税收抵免。请填写州扣除额或直接输入已知的州应税收入。`))
        : copy('State estimates cover Illinois, Michigan, North Carolina, Ohio and Rhode Island, plus states without a broad individual income tax. Other states show federal tax only.', '本工具估算伊利诺伊州、密歇根州、北卡罗来纳州、俄亥俄州、罗得岛州以及不普遍征收个人所得税的州。其他州仅显示联邦税。');
    document.getElementById('stateDeductionHelp').textContent = hasStateOverride
      ? copy('Not used while you enter state taxable income directly.', '直接填入州应税收入后，此扣除额不参与计算。')
      : hasStateIncomeTax
        ? copy(`Enter eligible ${stateLabel} deductions and exemptions. They are not automatically included. Use the direct taxable-income field if state additions or other adjustments apply.`, `请自行填入${stateLabel}适用的扣除额和免税额。如果还涉及州税调增或其他调整，请直接填写州应税收入。`)
        : copy('Available for a supported state rate schedule.', '选择本工具支持税率表的州后可填写。');
    const sourceLink = document.getElementById('stateSource');
    sourceLink.hidden = !selectedState?.source;
    if (selectedState?.source) {
      sourceLink.href = selectedState.source;
      sourceLink.textContent = copy(`${stateLabel}: official source (checked October 20, 2026)`, `${stateLabel}官方资料（核对日期：2026 年 10 月 20 日）`);
    }

    const resultLabel = stateUnavailable ? copy(`Federal only — ${stateLabel} excluded`, `仅联邦税，未计入${stateLabel}税额`) : selectedState ? stateLabel : copy('Federal only', '仅联邦税');
    document.getElementById('resultStatus').textContent = `${copy(status.label, status.zhLabel)} — ${resultLabel}`;
    document.getElementById('afterIncomeTaxLabel').textContent = stateUnavailable || !selectedState
      ? copy('Income after entered contributions and federal tax only — state and payroll taxes excluded', '减去所填供款和联邦税后的收入（未扣州税和工资税）')
      : copy('Income after entered contributions and modeled income tax — payroll and local taxes excluded', '减去所填供款和估算所得税后的收入（未扣工资税和地方税）');
    document.getElementById('effectiveRateLabel').textContent = stateUnavailable || !selectedState
      ? copy('Federal effective rate', '联邦实际税率') : copy('Modeled effective rate', '估算实际税率');
    const totalOutput = document.getElementById('totalTax');
    totalOutput.textContent = formatMoney(totalTax);
    totalOutput.style.setProperty('--amount-length', totalOutput.textContent.length);
    document.getElementById('federalTax').textContent = formatMoney(federalTax);
    document.getElementById('stateTax').textContent = stateUnavailable ? copy('Not estimated', '未估算') : selectedState ? formatMoney(stateCalculation.total) : copy('Not selected', '未选择');
    document.getElementById('capitalGainsTax').textContent = hasStateOverride ? copy('Not compared*', '未比较*') : formatMoney(capitalGainsTax);
    document.getElementById('niitTax').textContent = formatMoney(niit);
    if (stateUnavailable) {
      document.getElementById('taxSummary').textContent = copy(`Federal estimate only. ${stateLabel} tax is not included. A missing estimate does not mean no state tax is due.`, `当前仅估算联邦税。未计入${stateLabel}税额，您仍可能需要缴纳州税。`);
    } else if (selectedState) {
      const modeledTaxSummary = selectedState.noTax
        ? copy(`${formatMoney(federalTax)} federal tax. ${stateLabel} has no broad individual income tax in this model.`, `估算联邦税为 ${formatMoney(federalTax)}。在本模型中，${stateLabel}不普遍征收个人所得税。`)
        : copy(`${formatMoney(federalTax)} federal + ${formatMoney(stateCalculation.total)} estimated ${stateLabel} income tax.`, `估算联邦税为 ${formatMoney(federalTax)}，${stateLabel}所得税为 ${formatMoney(stateCalculation.total)}。`);
      document.getElementById('taxSummary').textContent = netInvestmentIncome > 0 && !hasStateOverride
        ? copy(`${modeledTaxSummary} Entered gains add approximately ${formatMoney(capitalGainsTax)} across the modeled taxes.`, `${modeledTaxSummary}您填入的资本收益使估算税额增加约 ${formatMoney(capitalGainsTax)}。`)
        : modeledTaxSummary;
    } else {
      document.getElementById('taxSummary').textContent = netInvestmentIncome > 0
        ? copy(`Federal estimate includes approximately ${formatMoney(capitalGainsTax)} attributable to the entered gains. Select a state to add a simplified state estimate.`, `估算联邦税中，约 ${formatMoney(capitalGainsTax)} 来自您填入的资本收益。选择一个州，可查看是否提供州税估算。`)
        : copy('Federal estimate only. Select a state to add a state income-tax estimate.', '当前仅估算联邦税。选择一个州，可查看是否提供该州所得税估算。');
    }
    document.getElementById('adjustedIncome').textContent = formatMoney(agi);
    document.getElementById('deductionUsed').textContent = formatMoney(deduction);
    document.getElementById('taxableIncome').textContent = formatMoney(taxable);
    document.getElementById('stateTaxableIncome').textContent = hasStateIncomeTax
      ? formatMoney(stateTaxable)
      : copy('N/A', '不适用');
    document.getElementById('marginalRate').textContent = percent.format(federalMarginal);
    document.getElementById('stateMarginalRate').textContent = hasStateIncomeTax
      ? percent.format(stateMarginal)
      : copy('N/A', '不适用');
    document.getElementById('effectiveRate').textContent = percent.format(effective);
    document.getElementById('contributionSavings').textContent = hasStateOverride ? copy('Not compared*', '未比较*') : formatMoney(contributionSavings);
    document.getElementById('afterIncomeTax').textContent = formatMoney(afterIncomeTax);
    document.getElementById('taxShareBar').style.width = `${Math.min(100, effective * 100)}%`;

    const federalRows = [
      ...ordinaryCalculation.rows.map((row) => ({ ...row, label: copy('Ordinary income', '普通收入') })),
      ...capitalGainsCalculation.rows.map(row => ({ ...row, label: copy(row.label, '长期资本收益') })),
    ];
    if (regularMethodAdjustment < 0) {
      federalRows.push({
        label: copy('Regular-tax limit', '常规税额上限'),
        rate: null,
        amount: 0,
        tax: regularMethodAdjustment,
      });
    }
    if (niit > 0) {
      federalRows.push({
        label: copy('Net investment income tax', '净投资所得税'),
        rate: 0.038,
        amount: niitBase,
        tax: niit,
      });
    }
    document.getElementById('bracketRows').innerHTML = federalRows.length
      ? federalRows.map((row) => `<tr><td>${row.label}</td><td><strong>${row.rate === null ? copy('Limit', '上限') : percent.format(row.rate)}</strong></td><td>${formatMoney(row.amount)}</td><td>${formatSignedMoney(row.tax)}</td></tr>`).join('')
      : `<tr><td>${copy('Ordinary income', '普通收入')}</td><td><strong>0%</strong></td><td>${formatMoney(0)}</td><td>${formatMoney(0)}</td></tr>`;

    const stateBreakdownTitle = document.getElementById('stateBreakdownTitle');
    const stateBreakdownLabel = document.getElementById('stateBreakdownLabel');
    const stateBracketRows = document.getElementById('stateBracketRows');
    const stateMethodNote = document.getElementById('stateMethodNote');

    if (!selectedState) {
      stateBreakdownTitle.textContent = copy('State bracket breakdown', '州税分档明细');
      stateBreakdownLabel.textContent = copy('Select a state to calculate', '请选择州');
      stateBracketRows.innerHTML = `<tr><td><strong>${copy('N/A', '不适用')}</strong></td><td>${copy('Select a state', '请选择州')}</td><td>${formatMoney(0)}</td></tr>`;
      stateMethodNote.textContent = copy('Choose a state above to add a simplified state income-tax estimate.', '在上方选择一个州，查看州所得税的简化估算。');
    } else if (stateUnavailable) {
      stateBreakdownTitle.textContent = copy(`${stateLabel} state tax not estimated`, `未估算${stateLabel}的税额`);
      stateBreakdownLabel.textContent = copy('Federal-only result', '仅含联邦税');
      stateBracketRows.innerHTML = `<tr><td colspan="3">${copy('State estimate unavailable — not $0.', '州税暂无法估算，仍可能需要缴税。')}</td></tr>`;
      stateMethodNote.textContent = stateNote || copy('A verified 2026 schedule for this state is not included. Use its revenue department guidance to calculate state tax separately.', '本工具未收录该州经核实的 2026 年税率表。请按该州税务部门的说明另行计算州税。');
    } else if (selectedState.noTax) {
      stateBreakdownTitle.textContent = copy(`${stateLabel} income tax`, `${stateLabel}所得税`);
      stateBreakdownLabel.textContent = copy('No broad tax on ordinary income', '普通工资收入不普遍征收州所得税');
      stateBracketRows.innerHTML = `<tr><td><strong>0%</strong></td><td>${copy('Ordinary wage income','普通工资收入')}</td><td>${formatMoney(0)}</td></tr>`;
      stateMethodNote.textContent = stateNote || copy(`${stateLabel} does not levy a broad individual income tax. Payroll, sales, property, local, and special capital-gains taxes are not modeled.`, `${stateLabel}不普遍征收个人所得税。本估算不含工资税、销售税、房产税、地方税及单独征收的资本利得税。`);
    } else {
      stateBreakdownTitle.textContent = copy(`${stateLabel} bracket breakdown`, `${stateLabel}分档税额明细`);
      stateBreakdownLabel.textContent = copy('Verified 2026 schedule — all filing statuses', '经核实的 2026 年税率表，适用于所有申报身份');
      stateBracketRows.innerHTML = stateCalculation.rows.length
        ? stateCalculation.rows.map((row) => `<tr><td><strong>${row.rate === null ? copy('Statutory base', '法定基础税额') : percent.format(row.rate)}</strong></td><td>${row.amount === null ? copy('Above $26,050 threshold', '超过 USD 26,050 的门槛') : formatMoney(row.amount)}</td><td>${formatMoney(row.tax)}</td></tr>`).join('')
        : `<tr><td><strong>0%</strong></td><td>${formatMoney(0)}</td><td>${formatMoney(0)}</td></tr>`;
      const basis = hasStateOverride ? copy('the state taxable income you entered', '您直接填入的州应税收入') : copy('the federal adjusted-income estimate less your entered state deductions', '估算的联邦调整后总收入减去所填州扣除额后的金额');
      stateMethodNote.textContent = chinese
        ? `本工具以${basis}为基础，按${stateLabel}经核实的 2026 年税率分档计算。未计入税收抵免和地方税。${stateNote || ''}${hasStateOverride ? ' *直接填入的州应税收入无法反映其他情形，因此不比较资本收益增加的税额或供款节省的税额。' : ''}`
        : `This bracket calculation applies ${stateLabel}'s verified 2026 rates to ${basis}. Credits and local taxes are excluded. ${stateNote || ''}${hasStateOverride ? ' *Gains and contribution savings are not compared because the direct state taxable amount does not describe those alternative scenarios.' : ''}`;

    }
  }

  document.addEventListener('af:languagechange', update);
  form.querySelectorAll('input, select').forEach((field) => {
    field.addEventListener('input', update);
    field.addEventListener('change', update);
  });
  form.addEventListener('submit', (event) => event.preventDefault());
  form.addEventListener('reset', () => window.setTimeout(update, 0));
  update();
})();
