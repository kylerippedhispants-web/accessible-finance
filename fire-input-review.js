/* Shared input feedback for the Canadian and U.S. quick FIRE calculators. */
function createFireInputReview(form) {
  const fields = [...form.querySelectorAll('input[type="number"]')];
  const results = document.getElementById('fire-results');
  const rows = document.getElementById('projectionRows');
  const status = document.createElement('p');
  status.className = 'fire-input-status';
  status.textContent = 'Correct the highlighted inputs to see your FIRE estimate and projection.';
  status.hidden = true;
  results.prepend(status);
  const emptyProjection = document.createElement('tr');
  const emptyCell = emptyProjection.insertCell();
  emptyCell.colSpan = rows.closest('table').tHead.rows[0].cells.length;
  emptyCell.textContent = 'The projection will appear when the highlighted inputs are corrected.';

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

  function problem(field) {
    if (field.validity.badInput) return 'Enter a number.';
    if (!field.value) return field.required ? 'Enter a value.' : '';
    if (field.validity.rangeUnderflow || field.validity.rangeOverflow) {
      return field.max
        ? `Enter a value from ${field.min} to ${field.max}.`
        : `Enter ${field.min} or more.`;
    }
    if (field.id.toLowerCase().includes('age') && !Number.isInteger(field.valueAsNumber)) return 'Enter a whole age.';
    if (field.id === 'targetAge' && field.valueAsNumber < form.querySelector('#currentAge').valueAsNumber) {
      return 'Target age must be at least your current age.';
    }
    return '';
  }

  return function reviewInputs() {
    let valid = true;
    for (const field of fields) {
      const error = problem(field);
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
