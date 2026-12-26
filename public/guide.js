'use strict';
// The lesson is local to this page. No workspace, team or account state is read.
(() => {
  const choices = document.querySelector('.guest-choices');
  function draw(selector, count) {
    const row = document.querySelector(selector);
    const item = row.firstElementChild;
    row.replaceChildren(...Array.from({ length: count }, () => item.cloneNode(true)));
  }
  choices.onclick = (event) => {
    const chosen = event.target.closest('button');
    if (!chosen) return;
    for (const button of choices.children)
      button.setAttribute('aria-pressed', String(button === chosen));
    const guests = Number(chosen.value);
    const volume = guests * 250;
    const cartons = Math.ceil(volume / 1000);
    const left = cartons * 1000 - volume;
    const price = cartons * 100;
    draw('.glasses', guests);
    draw('.cartons', cartons);
    document.getElementById('buy').textContent = cartons === 1 ? '1 carton' : '2 cartons';
    document.getElementById('use').textContent = volume.toLocaleString('en-PH') + ' mL';
    document.getElementById('make').textContent = guests + ' cups';
    document.getElementById('explanation').textContent = left
      ? `The drinks use ₱${guests * 25} of milk. You pay ₱${price} at the store and have ${left} mL left over.`
      : `You use all the milk. The drinks cost ₱${price} to make and you pay ₱${price} at the store.`;
  };
  choices.hidden = false;
})();
