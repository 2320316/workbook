'use strict';
function savePlan() {
  const totals = L.calculate(m);
  if (![...totals.byProduct.values()].some((x) => x.need || x.bought))
    return toast('Add ingredients before saving a plan.');
  const msg =
    (m.plan
      ? 'This replaces the saved plan, actual output and stock counts. Receipts stay in Shopper. '
      : '') +
    (m.records.length
      ? 'Purchases exist. The estimate will use current prices and starting stock, before deducting receipts. '
      : 'Freeze today’s expected quantities and rates to compare with receipts and kitchen use. ') +
    (totals.unknown ? 'Missing prices will leave the comparison incomplete.' : '');
  confirmChange(
    m.plan ? 'Replace plan?' : 'Save shopping plan?',
    msg,
    () => {
      m.plan = L.snapshot(m, totals, dateNow());
      m.review = { outputs: [], counts: [] };
    },
    m.plan ? 'Replace plan' : 'Save plan',
  );
}
function shoppingPlan(c) {
  const plan = m.plan;
  if (!plan)
    return `<div class="row compare-line"><p class="hint">The first purchase saves your plan for comparison.</p>${btn('Save shopping plan', savePlan, 'plain')}</div>`;
  return `<div class="row compare-line"><div>Planned shopping · <b>${plan.cash == null ? 'Incomplete' : money(plan.cash)}</b>
  ${plan.cash != null && !c.unpriced ? ' · ' + difference(c.total - plan.cash, 'forecast') : ''}
  <small>${plan.reconstructed ? 'Reconstructed' : 'Saved'} ${dayText(plan.date)}</small></div>
  ${btn('Plan vs. actual', () => showCosts('review'), 'tint')}</div>`;
}
function difference(n, description = '') {
  const amount = L.cents(n);
  return (
    (amount ? money(Math.abs(amount)) + (amount > 0 ? ' over' : ' under') : 'On plan') +
    (description ? ' · ' + description : '')
  );
}
function outputForm() {
  const plan = m.plan;
  dialog(
    'Actual kitchen output',
    info(
      'Confirm the quantities you made, including extra portions. Shared prep is measured separately. Enter zero for anything skipped.',
    ) +
      plan.production
        .map((p, i) =>
          number(
            p.name + ' (' + p.unit + ')',
            'o' + i,
            m.review.outputs.find((x) => x.id === p.id)?.qty ?? p.qty,
          ),
        )
        .join(''),
    'Save actual output',
    (d) =>
      change(() => {
        m.review.outputs = plan.production.map((p, i) => ({ id: p.id, qty: +d['o' + i] }));
      }),
  );
}
function countForm(x) {
  const saved = x.count;
  const suffix = ' (' + x.unit + ')';
  dialog(
    'Count ' + x.name,
    info(
      num(x.stock) +
        ' opening + ' +
        num(x.bought) +
        ' purchased ' +
        x.unit +
        '. Enter everything in the same as-bought unit.',
    ) +
      pair(
        number('Closing stock' + suffix, 'closing', saved?.closing),
        number('Waste beyond prep' + suffix, 'waste', saved?.waste ?? 0),
      ) +
      number('Net transfer' + suffix, 'transfer', saved?.transfer ?? 0, -100000000) +
      info(
        'Positive for incoming stock, negative for outgoing. Closing stock excludes waste. Leave normal peeling and trimming in prep yield.',
      ) +
      number(
        'Opening and incoming value per ' + x.unit,
        'openingRate',
        saved?.openingRate,
        0,
        'placeholder="' + (x.rate == null ? 'Unknown' : 'Plan rate · ' + num(x.rate)) + '"',
      ) +
      info('Leave blank to use the saved rate. Purchases use actual receipt prices.') +
      '<div class="calculation" id="count-result" aria-live="polite"></div>',
    'Save count',
    (d) => {
      const row = {
        gid: x.gid,
        closing: +d.closing,
        waste: +d.waste,
        transfer: +d.transfer,
        openingRate: optionalNumber(d.openingRate),
      };
      const used = L.precision(x.stock + x.bought + row.transfer - row.closing);
      if (used < 0 || row.waste > used)
        throw Error('Check closing stock and waste against the available quantity.');
      if (x.rate == null && x.stock + Math.max(0, row.transfer) > 0 && row.openingRate == null)
        throw Error('Enter the value per unit of starting and incoming stock.');
      change(() => {
        m.review.counts = m.review.counts.filter((o) => o.gid !== x.gid).concat(row);
      });
    },
  );
  function refresh() {
    const f = form.elements;
    const used = x.stock + x.bought + Number(f.transfer.value) - Number(f.closing.value);
    $('count-result').textContent =
      f.closing.value === ''
        ? 'Enter a count, including zero if none remains.'
        : 'Used including waste · ' + num(used) + ' ' + x.unit;
  }
  $('fields')
    .querySelectorAll('input')
    .forEach((el) => (el.oninput = refresh));
  refresh();
}
function reviewPage(c) {
  const plan = m.plan;
  if (!plan)
    return `<section class="panel empty sale-invite"><div><h2>Compare the plan with your receipts</h2>
    <p>Save the planned quantities, pack prices and output. After cooking, count what remains to see how much food you used and where the costs changed.</p>
    <div class="actions">${btn('Save shopping plan', savePlan, 'primary') + btn('Open Shopper', () => navigate('shop'))}</div></div><img class="kitchen" src="kitchen.webp" width="990" height="440" alt=""></section>`;
  const a = L.reconcile(m, c);
  const counts = a.rows.filter((x) => x.count).length;
  const variance = (v) => (v == null ? 'Incomplete' : difference(v));
  const signed = (n) => (L.cents(n) > 0 ? '+' : '') + money(n);
  return `<div class="row review-heading"><div><h2>${h(plan.name)}</h2><p class="meta">${plan.reconstructed ? 'Reconstructed from current prices' : 'Plan saved'} · ${dayText(plan.date)} · ${count(plan.guests, 'guest')}</p></div>
    <div class="actions">${btn('Replace plan', savePlan, 'plain') + btn('Open Shopper', () => navigate('shop'), 'tint')}</div></div>
    <div class="columns review-columns"><section class="panel inset">
      <div class="row"><h2>Production</h2>${btn(a.complete ? 'Edit output' : 'Record output', outputForm, 'primary')}</div>
      ${info('Quantities shown as planned / made. Confirm actual output before comparing usage.')}
      ${plan.production
        .map((p) => {
          const actual = m.review.outputs.find((o) => o.id === p.id);
          return amountRow(
            p.name,
            num(p.qty) +
              ' / ' +
              (actual ? num(actual.qty) : '—') +
              ' ' +
              (p.unit === 'serving' ? 'servings' : p.unit),
          );
        })
        .join('')}
      <div class="rule row"><h2>Inventory</h2><small>${counts} of ${a.rows.length} counted</small></div>
      <p class="hint">Opening stock plus receipts and net transfers, less closing stock. Waste is included in usage. Unit costs use a weighted average.</p>
      ${a.rows
        .map(
          (x) => `<article class="inventory-line rule">
        <div class="row"><div><strong>${h(x.name)}</strong>${x.added ? '<small>Added after plan</small>' : ''}
          <small>Planned purchase · ${unitText(x.amount, x.unit)} · ${money(x.cost)}</small>
          <small>Receipts · ${unitText(x.bought, x.unit)} · ${money(x.paid)}</small></div>
          ${btn(x.count ? 'Edit count' : 'Count stock', () => countForm(x), 'tint', 'Count ' + x.name)}</div>
        ${
          x.invalid || x.unvalued
            ? info('Check your count and opening rate. The available stock has changed.')
            : x.count
              ? `
          <div class="small-line"><span>Used ${unitText(x.used, x.unit)} · waste ${unitText(x.count.waste, x.unit)}</span><b>${money(x.actual)}</b></div>
          <small>Opening ${num(x.stock)} · transfers ${num(x.count.transfer)} · closing ${unitText(x.count.closing, x.unit)}</small>
          ${a.complete && !x.added ? `<small>Expected at actual output · ${unitText(x.standard, x.unit)}</small>` : ''}`
              : ''
        }
        ${
          a.complete && x.variance
            ? `<details class="variances"><summary>Cost breakdown · ${signed(x.actual - x.need * x.rate)}</summary>
          ${amountRow('Output volume', signed(x.variance.production))}
          ${amountRow('Portion and usage', signed(x.variance.portion))}
          ${amountRow('Extra waste', signed(x.variance.waste))}
          ${amountRow('Unit price', signed(x.variance.price))}</details>`
            : ''
        }
        </article>`,
        )
        .join('')}
    </section>
    <aside class="summary"><h2>Shopping</h2>
      ${amountRow('Saved estimate', plan.cash == null ? 'Incomplete' : money(plan.cash))}
      ${amountRow('Receipts', money(c.spent))}
      ${amountRow('Still to buy', c.unpriced ? 'Partial · ' + money(c.remaining) : money(c.remaining))}
      ${amountRow('Receipts vs. plan', variance(plan.cash == null ? null : c.spent - plan.cash))}
      ${amountRow('Forecast vs. plan', variance(c.unpriced || plan.cash == null ? null : c.total - plan.cash))}
      <h3>Food used</h3>
      ${amountRow('Planned', plan.foodCost == null ? 'Incomplete' : money(plan.foodCost))}
      ${amountRow('Actual', a.actual == null ? 'Awaiting counts' : money(a.actual))}
      ${a.actual != null && plan.foodCost != null ? amountRow('Change', difference(a.actual - plan.foodCost)) : ''}
      ${
        a.variance
          ? `<h3>What changed</h3>
        ${amountRow('Output volume', signed(a.variance.production))}
        ${amountRow('Portion and usage', signed(a.variance.portion))}
        ${amountRow('Extra waste', signed(a.variance.waste))}
        ${amountRow('Unit price', signed(a.variance.price))}
        ${info('Positive amounts add cost. Usage is the unexplained difference after output, recorded waste and price changes.')}`
          : info(
              a.missing || !a.complete
                ? 'Record actual output and all stock counts to see cost differences.'
                : 'The quantities or prices in this plan are incomplete. Added products prevent a like-for-like breakdown.',
            )
      }
      ${info('The original plan stays fixed when recipes, stock or prices change. Replacing it clears the counts.')}
    </aside></div>`;
}
