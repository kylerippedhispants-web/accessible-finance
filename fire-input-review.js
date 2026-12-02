/* Shared input feedback for the Canadian and U.S. quick FIRE calculators. */
function createFireInputReview(form) {
  const fields = [...form.querySelectorAll('input[type="number"]')];
  const results = document.getElementById('fire-results');
  const rows = document.getElementById('projectionRows');
  const status = document.createElement('p');
  status.className = 'fire-input-status';
  status.hidden = true;
  results.prepend(status);
  const emptyProjection = document.createElement('tr');
  const emptyCell = emptyProjection.insertCell();
  emptyCell.colSpan = rows.closest('table').tHead.rows[0].cells.length;

  const messages = new Map();
  for (const field of fields) {
    const message = document.createElement('span');
    message.id = field.id + '-error';
    message.className = 'fire-input-error';
    // Referencing this text as a description keeps it out of the input's
    // accessible name when the U.S. template nests its input inside a label.
    message.setAttribute('aria-hidden', 'true');
    message.hidden = true;
    field.closest('.planner-field, .field').append(message);
    messages.set(field, message);
    const description = [field.getAttribute('aria-describedby'), message.id].filter(Boolean);
    field.setAttribute('aria-describedby', description.join(' '));
  }

  function problem(field, chinese) {
    if (field.validity.badInput) return chinese ? '请输入数字。' : 'Enter a number.';
    if (!field.value && field.required) return chinese ? '请填写此项。' : 'Enter a value.';
    if (!field.value) return '';
    if (field.validity.rangeUnderflow || field.validity.rangeOverflow) {
      if (field.max) return chinese ? `请输入 ${field.min} 到 ${field.max} 之间的数值。` : `Enter a value from ${field.min} to ${field.max}.`;
      return chinese ? `请输入大于或等于 ${field.min} 的数值。` : `Enter ${field.min} or more.`;
    }
    if (field.id.toLowerCase().includes('age') && !Number.isInteger(field.valueAsNumber)) {
      return chinese ? '请用整数填写年龄。' : 'Enter a whole age.';
    }
    if (field.id === 'targetAge' && field.valueAsNumber < form.querySelector('#currentAge').valueAsNumber) {
      return chinese ? '目标年龄不能低于当前年龄。' : 'Target age must be at least your current age.';
    }
    return '';
  }

  let previousChinese;
  return function reviewInputs() {
    const chinese = document.documentElement.dataset.translationTarget === 'zh-CN';
    if (chinese !== previousChinese) {
      previousChinese = chinese;
      for (const element of [status, emptyCell, ...messages.values()]) {
        element.classList.toggle('notranslate', chinese);
        if (chinese) element.lang = 'zh-CN';
        else element.removeAttribute('lang');
      }
      status.textContent = chinese ? '请修改标出的输入项，即可查看财务独立估算和逐年预测。' :
        'Correct the highlighted inputs to see your FIRE estimate and projection.';
      emptyCell.textContent = chinese ? '修改标出的输入项后，这里会显示逐年预测。' :
        'The projection will appear when the highlighted inputs are corrected.';
    }
    let valid = true;
    for (const field of fields) {
      const error = problem(field, chinese);
      const message = messages.get(field);
      if (message.textContent !== error) message.textContent = error;
      message.hidden = !error;
      if (error) {
        valid = false;
        field.setAttribute('aria-invalid', 'true');
      } else {
        field.removeAttribute('aria-invalid');
      }
    }
    results.classList.toggle('fire-inputs-invalid', !valid);
    status.hidden = valid;
    if (!valid && rows.firstChild !== emptyProjection) rows.replaceChildren(emptyProjection);
    return valid;
  };
}
