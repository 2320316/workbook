'use strict';
let costPage = 'sheet';
const optionalNumber = (v) => (v === '' ? null : +v);
function showCosts(tab) {
  costPage = tab;
  view = 'cost';
  render();
  window.scrollTo(0, 0);
}
function costActions() {
  return (
    btn('Print ' + { sheet: 'sheets', price: 'pricing', review: 'review' }[costPage], () =>
      window.print(),
    ) +
    btn(
      m.budgets?.food != null || m.budgets?.cash != null ? 'Edit budgets' : 'Set budgets',
      budgetsForm,
      'primary',
    )
  );
}
function budgetsForm() {
  dialog(
    'Menu budgets',
    info(
      'Track the whole menu in ' +
        m.currency +
        '. Costing shows how much is left or how far you’re over. Limits won’t block edits. Leave either field blank to turn it off.',
    ) +
      number('Food budget', 'food', m.budgets?.food, 0, 'placeholder="Ingredients used"') +
      info(
        'Food budget tracks ingredients used. Half of a ' +
          money(100) +
          ' bag counts as ' +
          money(50) +
          '.',
      ) +
      number(
        'Shopping budget',
        'cash',
        m.budgets?.cash,
        0,
        'placeholder="Receipts and remaining purchases"',
      ) +
      info(
        'Shopping budget includes receipts and what you still need to buy after stock. Buying the full bag counts as ' +
          money(100) +
          '.',
      ),
    'Save budgets',
    (d) =>
      change(() => {
        m.budgets = { food: optionalNumber(d.food), cash: optionalNumber(d.cash) };
      }),
  );
}
function budgetStatus(kind, value, incomplete) {
  const limit = m.budgets?.[kind];
  if (limit == null) return '';
  const delta = L.cents(limit - value);
  const status =
    delta < 0
      ? (incomplete ? 'At least ' : '') + money(-delta) + ' over'
      : incomplete
        ? 'Partial cost'
        : delta
          ? money(delta) + ' left'
          : 'At limit';
  return `<div class="budget ${delta < 0 ? 'above' : ''}"><progress aria-label="${kind === 'cash' ? 'Shopping' : 'Food'} budget used" max="${limit || 1}" value="${limit ? Math.min(value, limit) : value ? 1 : 0}"></progress>${status} · ${money(limit)} limit</div>`;
}
function costing(c) {
  const tabs = [
    ['sheet', 'Recipe sheets'],
    ['price', 'Selling price'],
    ['review', 'Plan vs. actual'],
  ];
  const missing = [...c.byProduct.values()].filter((x) => x.need && x.o.price == null);
  return `<section class="figures cost-overview" aria-label="Menu costs">
    <div><small>${c.unknown ? 'Known food cost' : 'Food cost'}</small><strong>${money(c.usage)}</strong>${budgetStatus('food', c.usage, c.unknown)}</div>
    <div><small>Food per guest${c.unknown ? ' · partial' : ''}</small><strong>${money(c.usage / m.guests)}</strong><small>${count(m.guests, 'guest')} · ${count(L.recipes(m).filter((r) => !r.prep).length, 'recipe')}</small></div>
    <div><small>${c.unpriced ? 'Shopping subtotal' : 'Shopping forecast'}</small><strong>${money(c.total)}</strong>${budgetStatus('cash', c.total, c.unpriced) || '<small>' + money(c.spent) + ' paid · ' + money(c.remaining) + ' to buy</small>'}</div>
    </section>
    ${
      c.unknown
        ? `<div class="alert-line">Partial food cost. Complete empty recipes and missing prices.
    ${missing.map((x) => btn('Price ' + x.g.name, () => productForm(x.g), 'plain')).join('')}</div>`
        : ''
    }
    <div class="cost-tabs" role="group" aria-label="Costing views">${tabs
      .map(([id, label]) =>
        btn(label, () => showCosts(id), id === costPage ? 'active' : '').replace(
          'type="button"',
          'type="button" aria-pressed="' + (id === costPage) + '"',
        ),
      )
      .join('')}</div>
    ${costPage === 'sheet' ? sheets(c) : costPage === 'price' ? selling(c) : reviewPage(c)}`;
}
function sheets(c) {
  if (!L.recipes(m).length)
    return `<div class="panel empty"><h2>Cost your first recipe</h2>
    <p>Add a recipe to see the ingredient cost, serving yield and purchase quantities.</p>${btn('Open Menu', () => navigate('menu'), 'primary')}</div>`;
  return `<div class="row sheet-intro"><p class="hint">${m.sample ? 'Sample prices. ' : ''}Food cost uses the quantity before prep. Shopping includes whole packs, stock and receipts.</p>
    <div class="actions">${btn('Export CSV', costCSV, 'plain') + btn('Open Shopper', () => navigate('shop'), 'tint')}</div></div>
    ${m.sections
      .filter((s) => s.recipes.length)
      .map((s) => {
        const v = c.bySection.get(s.id);
        return `<section class="panel ledger">
        <div class="row ledger-header"><h2>${h(s.name)}</h2><strong>${s.recipes.every((r) => r.prep) ? 'Shared prep' : (v.incomplete ? 'Partial · ' : '') + money(v.cost)}</strong></div>
        ${s.recipes.map((r) => recipeSheet(s, c.byRecipe.get(r.id))).join('')}</section>`;
      })
      .join('')}
    ${
      c.projected.length
        ? `<div class="panel inset"><h3>Expected leftovers</h3>
    ${info('Includes starting stock and purchases still to make. Count what remains after cooking in Plan vs. actual.')}
    <div class="stock-grid">${c.projected.map((x) => `<div class="rule between"><span>${h(x.g.name)}</span><b>${unitText(x.left, x.g.unit)}</b></div>`).join('')}</div></div>`
        : ''
    }`;
}
function recipeSheet(s, v) {
  const r = v.r;
  const rows = v.rows
    .map(({ l, g, qty, scaled, value }) => {
      const o = L.offer(g),
        stop = m.stops.find((t) => t.id === o.stop);
      const label =
        o.price == null ? 'Add price' : money(o.price) + ' / ' + num(o.pack) + ' ' + g.unit;
      return `<tr>
    <td><strong>${h(g.name)}</strong>${l.yieldPct != null ? '<small>After prep</small>' : ''}</td>
    <td data-label="Kitchen qty">${unitText(scaled, l.unit)}</td>
    <td data-label="Prep yield">${num(l.yieldPct ?? 100)}%</td>
    <td data-label="As bought">${unitText(qty, g.unit)}</td>
    <td data-label="Rate">${btn(label, () => (o === g ? productForm(g) : quoteForm(g)), 'rate-link', 'Price for ' + g.name)}
    <span class="print-only">${h(label)}</span><small>${stop ? h(stop.name) + ' · ' + h(dayText(o.quoted)) : 'Base rate'}</small></td>
    <td data-label="Line cost"><b>${money(value)}</b></td>
    <td class="edit-cell">${btn('Edit', () => ingredientForm(r, l), 'plain', 'Edit ' + g.name + ' in ' + r.name)}</td>
    </tr>`;
    })
    .join('');
  const prep = v.parts
    .map(
      ({ p, child, qty, value }) => `<tr>
    <td><strong>${h(child.r.name)}</strong><small>Shared prep</small></td>
    <td data-label="Kitchen qty">${unitText(qty, L.outputUnit(child.r))}</td><td data-label="Prep yield">Included</td><td data-label="As bought">In prep</td>
    <td data-label="Batch cost">${money(child.cost)} / ${unitText(child.demand, L.outputUnit(child.r))} used</td>
    <td data-label="Line cost">${child.incomplete ? 'Partial · ' : ''}<b>${money(value)}</b></td>
    <td class="edit-cell">${btn('Edit', () => partForm(r, p), 'plain', 'Edit prep in ' + r.name)}</td></tr>`,
    )
    .join('');
  return `<details class="dish-sheet" open><summary><span><strong>${h(r.name)}</strong>
    <small>${batchLabel(v)}</small></span><span class="right"><b>${v.incomplete ? 'Partial · ' : ''}${money(v.cost)}</b><small>${servingLabel(v)}</small></span></summary>
    <div class="dish-body">${r.prep ? info('This prep cost is distributed across the dishes using it. The section total counts only menu dishes.') : ''}
    ${v.batches && (rows || prep) ? `<table class="rates"><thead><tr><th>Ingredient</th><th>Kitchen qty</th><th>Prep yield</th><th>As bought</th><th>Purchase rate</th><th>Line cost</th><th class="edit-cell"></th></tr></thead><tbody>${rows + prep}</tbody></table>` : info(v.batches ? 'Add ingredients to finish this sheet.' : 'Link this prep from a dish in Menu to calculate its cost.')}
    <div class="actions">${btn('Add ingredient', () => ingredientForm(r), 'plain', 'Add ingredient to ' + r.name) + btn('Edit recipe', () => recipeForm(s, r), 'plain', 'Edit recipe ' + r.name)}</div></div></details>`;
}

function costCSV() {
  const c = L.calculate(m);
  const rows = [
    [
      'Section',
      'Recipe',
      'Type',
      'Batches',
      'Portions made',
      'Item',
      'Kitchen quantity',
      'Unit',
      'Prep yield %',
      'As bought',
      'Purchase unit',
      'Pack size',
      'Price',
      'Store',
      'Quote date',
      'Line cost',
      'Currency',
    ],
  ];
  for (const v of c.byRecipe.values()) {
    if (!v.batches) continue;
    const prefix = [
      v.section,
      v.r.name,
      v.r.prep ? 'Prep breakdown (included in dishes)' : 'Dish',
      v.batches,
      v.servings,
    ];
    for (const x of v.rows) {
      const o = L.offer(x.g);
      rows.push([
        ...prefix,
        x.g.name,
        x.scaled,
        x.l.unit,
        x.l.yieldPct ?? 100,
        x.qty,
        x.g.unit,
        o.pack,
        o.price ?? '',
        m.stops.find((t) => t.id === o.stop)?.name || '',
        o.quoted || '',
        x.value ?? '',
        m.currency,
      ]);
    }
    for (const p of v.parts)
      rows.push([
        ...prefix,
        p.child.r.name,
        p.qty,
        L.outputUnit(p.child.r),
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        p.child.incomplete ? '' : p.value,
        m.currency,
      ]);
  }
  downloadCSV(rows, 'takaltally-costs.csv');
}
let printClosed = [];
window.addEventListener('beforeprint', () => {
  printClosed = [...document.querySelectorAll('main .dish-sheet:not([open])')];
  printClosed.forEach((d) => (d.open = true));
});
window.addEventListener('afterprint', () => printClosed.forEach((d) => (d.open = false)));

function saleForm() {
  const sale = m.sale;
  dialog(
    'Selling price',
    info(
      'Each paid portion is one full menu. Leave paid portions blank to follow the guest count.',
    ) +
      pair(
        number('Paid portions', 'paidUnits', sale?.units, 1, 'placeholder="' + m.guests + '"'),
        number(
          'Your price per portion (' + m.currency + ')',
          'sellPrice',
          sale?.price,
          0,
          'placeholder="Use suggestion"',
        ),
      ) +
      pair(
        number('Food cost target (%)', 'food', sale?.food, 0.000001, 'placeholder="Optional"'),
        number('Margin target (%)', 'margin', sale?.margin, 0, 'placeholder="Optional"'),
      ) +
      number('Round suggestion up to', 'increment', sale?.increment ?? 1, 0.01) +
      info(
        'Use either target or both. Leave both blank for break-even pricing. A margin is the share of sales left after all entered costs.',
      ),
    sale ? 'Update pricing' : 'Enable pricing',
    (d) => {
      const next = {
        units: optionalNumber(d.paidUnits),
        price: optionalNumber(d.sellPrice),
        food: optionalNumber(d.food),
        margin: optionalNumber(d.margin),
        increment: +d.increment,
        expenses: sale?.expenses || [],
      };
      if (
        !Number.isInteger(next.units ?? 1) ||
        L.cents(next.increment) !== next.increment ||
        (next.price != null && L.cents(next.price) !== next.price)
      )
        throw Error('Use whole paid portions and at most two decimals for currency.');
      L.pricing(m, L.calculate(m), next);
      change(() => {
        m.sale = next;
      });
    },
  );
}
const kinds = {
  fixed: 'Per event',
  hour: 'Labor hours',
  portion: 'Per paid portion',
  batch: 'Per recipe batch',
};
function expenseForm(old) {
  dialog(
    old ? 'Edit cost' : 'Add cost',
    input(
      'Cost name',
      'label',
      old?.label,
      'required maxlength="80" placeholder="e.g. Boxes, kitchen rent or prep labor"',
    ) +
      select('Apply cost', 'kind', Object.entries(kinds), old?.kind || 'fixed') +
      '<div id="batch-choice">' +
      select(
        'Recipe',
        'rid',
        [['', 'Choose a recipe'], ...L.recipes(m).map((r) => [r.id, r.name])],
        old?.rid,
      ) +
      '</div>' +
      pair(
        number('Quantity or hours', 'qty', old?.qty ?? 1, 0.000001),
        number('Rate (' + m.currency + ')', 'rate', old?.rate),
      ) +
      '<div id="expense-hint" class="calculation"></div>',
    old ? 'Update cost' : 'Save cost',
    (d) => {
      const row = {
        id: old?.id || L.uid(),
        label: nonempty(d.label),
        kind: d.kind,
        qty: +d.qty,
        rate: +d.rate,
        rid: d.kind === 'batch' ? nonempty(d.rid, 'Recipe') : '',
      };
      change(() => {
        if (old) Object.assign(old, row);
        else m.sale.expenses.push(row);
      });
    },
  );
  const f = form.elements;
  function update() {
    $('batch-choice').hidden = f.kind.value !== 'batch';
    $('expense-hint').textContent = {
      fixed: 'Once per event, such as kitchen rent or delivery.',
      hour: 'Enter total working hours and the hourly rate.',
      portion: 'Quantity per paid portion, for example one box per lunch.',
      batch: 'Quantity per batch × rate × number of batches prepared.',
    }[f.kind.value];
  }
  f.kind.onchange = update;
  update();
}
const amountRow = (title, amount, cls = '') =>
  `<div class="rule between ${cls}"><span>${h(title)}</span><b>${h(amount)}</b></div>`;
function saleSummary(sale, p, food) {
  const percent = (n) => (n == null ? 'No revenue' : num(+n.toFixed(2)) + '%');
  const missing = p.incomplete;
  return `<p class="meta">${p.units} paid portions</p>
    ${amountRow('Ingredients' + (missing ? ' · partial' : ''), money(food))}
    ${amountRow('Additional costs', money(p.cost - food))}
    ${amountRow('Production cost', missing ? 'Incomplete' : money(p.cost))}
    ${
      missing
        ? info('Complete every dish, price and linked cost for a selling price.')
        : `
    ${amountRow('Break-even per portion', money(p.cost / p.units))}
    ${p.foodPrice == null ? '' : amountRow('At ' + sale.food + '% food cost', money(p.foodPrice))}
    ${p.marginPrice == null ? '' : amountRow('At ' + sale.margin + '% margin', money(p.marginPrice))}
    <h3>Suggested price</h3><strong class="big">${money(p.suggested)}</strong>
    ${info('Highest target or break-even, rounded up to ' + money(sale.increment) + '.')}
    ${amountRow('Selling price per portion', money(p.price))}
    ${amountRow('Revenue', money(p.revenue))}
    ${amountRow('Planned profit', money(p.profit), p.profit < 0 ? 'above' : '')}
    ${amountRow('Food share', percent(p.foodShare), sale.food != null && p.foodShare > sale.food + 1e-7 ? 'above' : '')}
    ${amountRow('Margin', percent(p.margin), sale.margin != null && p.margin + 1e-7 < sale.margin ? 'above' : '')}
    ${p.revenue && ((sale.food != null && p.foodShare > sale.food + 1e-7) || (sale.margin != null && p.margin + 1e-7 < sale.margin)) ? info('Your selling price misses a target.') : ''}
    `
    }`;
}
function quoteHistory() {
  if (!m.estimates?.length) return '';
  return `<section class="panel inset archive"><h2>Saved quotes</h2>
  ${info('Fixed at the time of saving. Changes to costs or prices leave these quotes unchanged.')}
  ${[...m.estimates]
    .reverse()
    .map(
      (
        q,
      ) => `<details class="saved-quote"><summary>${h(q.name)} · ${dayText(q.date)} · ${q.result.units} × ${money(q.result.price)} · ${money(q.result.revenue)}</summary>
    <div class="columns"><div><h3>Rates and yields</h3>
    ${q.production
      .map(
        (p) => `<div class="rule"><strong>${h(p.name)} · ${unitText(p.qty, p.unit)}</strong>
      ${p.inputs
        .map((a) => {
          const i = q.items.find((row) => row.gid === a.gid);
          return `<small>${h(i.name)} · ${unitText(a.qty, i.unit)} before prep · ${num(a.yieldPct ?? 100)}% yield · ${money(i.price)} / ${unitText(i.pack, i.unit)} ${h(i.source)} ${h(i.date)}</small>`;
        })
        .join('')}</div>`,
      )
      .join('')}
    ${q.result.expenses.map((e) => amountRow(e.label, money(e.cost))).join('')}
    </div><aside class="summary">${saleSummary(q.sale, q.result, q.foodCost)}</aside></div>
    ${btn(
      'Remove quote',
      () =>
        confirmChange('Remove saved quote?', q.name + ' · ' + dayText(q.date), () => {
          m.estimates = m.estimates.filter((x) => x !== q);
        }),
      'plain danger',
    )}</details>`,
    )
    .join('')}</section>`;
}
function selling(c) {
  const sale = m.sale;
  if (!sale)
    return `<section class="panel empty sale-invite"><div><h2>Price a paid order</h2>
    <p>Include labor, packaging and overhead. Set a food cost or margin target and compare it with your own selling price.</p>
    ${btn('Set up pricing', saleForm, 'primary')}</div>
    <img class="kitchen" src="kitchen.webp" width="990" height="440" alt=""></section>${quoteHistory()}`;
  const p = L.pricing(m, c);
  return `<div class="columns pricing"><div><section class="panel inset">
    <div class="row"><h2>Production costs</h2>${btn('Add cost', () => expenseForm(), 'primary')}</div>
    <p class="hint">Add labor, packaging, delivery and overhead once. Include any applicable fees in your estimates.</p>
    ${amountRow('Ingredients used', money(c.usage))}
    ${p.expenses
      .map(
        (e, i) => `<div class="rule between"><div><strong>${h(e.label)}</strong>
      <small>${kinds[e.kind]} · ${num(e.qty)} × ${money(e.rate)}${e.kind === 'batch' ? ' · ' + h(c.byRecipe.get(e.rid)?.r.name || 'Choose a recipe') : ''}${e.multiplier !== 1 && e.multiplier != null ? ' × ' + num(e.multiplier) : ''}</small>
      </div><div class="actions"><b>${e.multiplier == null ? 'Recipe missing' : money(e.cost)}</b>
      ${btn('Edit', () => expenseForm(sale.expenses[i]), 'plain', 'Edit ' + e.label) + btn('Remove', () => change(() => sale.expenses.splice(i, 1)), 'plain danger', 'Remove ' + e.label)}</div></div>`,
      )
      .join('')}
    <div class="row rule"><h3>Pricing targets</h3>${btn('Edit pricing', saleForm, 'tint')}</div>
    <p>${p.units} paid portions · ${sale.price == null ? 'Use suggested price' : money(sale.price) + ' per portion'}</p>
    <p class="hint">${sale.food != null ? sale.food + '% food cost' : 'No food cost target'} · ${sale.margin != null ? sale.margin + '% margin' : 'No margin target'}</p>
    ${btn(
      'Turn off pricing',
      () =>
        confirmChange(
          'Turn off pricing?',
          'Remove your current targets and extra costs. Saved quotes stay available.',
          () => {
            m.sale = null;
          },
          'Turn off',
        ),
      'plain danger',
    )}
    </section>${quoteHistory()}</div>
    <aside class="summary"><h2>Order estimate</h2>${saleSummary(sale, p, c.usage)}
      ${
        p.incomplete
          ? ''
          : btn(
              'Save dated quote',
              () => {
                change(() => {
                  (m.estimates ??= []).push(L.quotation(m, c, dateNow()));
                });
                toast('Quote saved');
              },
              'primary wide',
            )
      }
    </aside></div>`;
}
