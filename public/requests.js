'use strict';
(() => {
  const form = document.getElementById('rights-form');
  const error = document.getElementById('form-error');
  const receipt = document.getElementById('receipt');
  const reference = document.getElementById('reference');
  const submit = form.querySelector('button[type="submit"]');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submit.disabled || !form.reportValidity()) return;
    const payload = Object.fromEntries(new FormData(form));
    if (payload.message.trim().length < 10) {
      error.textContent = 'Describe your request in at least 10 characters.';
      error.hidden = false;
      form.elements.message.focus();
      return;
    }
    error.hidden = true;
    submit.disabled = true;
    submit.textContent = 'Sending…';
    try {
      const result = await kitchen('rightsRequest', payload);
      if (typeof result?.id !== 'string' || !/^[0-9a-f-]{36}$/.test(result.id))
        throw Error('No reference was received. Please retry.');
      form.reset();
      form.hidden = true;
      reference.textContent = result.id;
      receipt.hidden = false;
      receipt.focus();
    } catch (e) {
      error.textContent = e.status
        ? e.message
        : 'Delivery could not be confirmed. Your message is still here. Please try again.';
      error.hidden = false;
    } finally {
      submit.disabled = false;
      submit.textContent = 'Send private request';
    }
  });
  document.getElementById('another').onclick = () => {
    receipt.hidden = true;
    reference.textContent = '';
    form.hidden = false;
    form.elements.kind.focus();
  };
  form.hidden = false;
})();
