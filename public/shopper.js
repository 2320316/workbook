'use strict';
function purchaseTerms(g, o = g) {
  return (
    select(
      'How it is sold',
      'sell',
      [
        ['pack', 'Whole packs or pieces'],
        ['bulk', 'Loose by weight or volume'],
      ],
      o.loose ? 'bulk' : 'pack',
    ) +
    pair(
      number('Size or rate in ' + g.unit, 'pack', o.pack, 0.000001),
      number('Price in ' + m.currency, 'price', o.price, 0, 'placeholder="Unknown"'),
    )
  );
}
function productForm(g) {
  dialog(
    'Product settings',
    info(
      'Updates every recipe in this menu that uses ' +
        g.name +
        '. Stop-specific quotes take priority.',
    ) +
      input('Product name', 'product', g.name, 'required maxlength="100"') +
      purchaseTerms(g) +
      number('Starting stock in ' + g.unit, 'stock', g.stock) +
      info(
        'Enter only stock you already had before shopping. Recorded purchases are deducted separately.',
      ),
    'Save changes',
    (d) => {
      const name = nonempty(d.product);
      const match = L.findGood(m, name, g.unit);
      if (match && match !== g)
        throw Error('That product already exists for this unit. Choose a different name.');
      change(() =>
        Object.assign(g, {
          name,
          stock: +d.stock,
          price: d.price === '' ? null : +d.price,
          pack: +d.pack,
          loose: d.sell === 'bulk',
        }),
      );
    },
  );
}
function quoteForm(g, assign = false) {
  const visits = L.schedule(m);
  if (!visits.length) {
    visitForm(null, g);
    return;
  }
  const stop = g.stop || visits[0].id;
  const current = L.offer(g, stop);
  dialog(
    'Store price for ' + g.name,
    select(
      'Shopping stop',
      'visit',
      visits.map((t) => [t.id, stopName(t)]),
      stop,
    ) +
      '<div id="terms">' +
      purchaseTerms(g, current) +
      '</div>' +
      info(
        'Use the same measurement unit for each store. Leave the price empty to revert to the base rate.',
      ) +
      input('Price checked on', 'quoted', current.quoted || dateNow(), 'type="date" required'),
    assign ? 'Assign supplier' : 'Save price',
    (d) => {
      change(() => {
        if (assign) g.stop = d.visit;
        g.quotes = g.quotes.filter((q) => q.stop !== d.visit);
        if (d.price !== '')
          g.quotes.push({
            stop: d.visit,
            price: +d.price,
            pack: +d.pack,
            loose: d.sell === 'bulk',
            quoted: d.quoted,
          });
      });
    },
  );
  form.elements.visit.onchange = () => {
    const o = L.offer(g, form.elements.visit.value);
    $('terms').innerHTML = purchaseTerms(g, o);
    form.elements.quoted.value = o.quoted || dateNow();
  };
}
const formatTime = (v) => {
  const [hr, min] = v.split(':');
  return (+hr % 12 || 12) + ':' + min + (+hr >= 12 ? ' pm' : ' am');
};
const stopName = (t) => t.name + ' · ' + dayText(t.date) + ' · ' + formatTime(t.time);
const coords = (p) => p.lat.toFixed(4) + ',' + p.lng.toFixed(4);
function startingPoint() {
  return origin ? coords(origin) : m.area.trim();
}
function searchURL(term) {
  const point = startingPoint();
  return (
    'https://www.google.com/maps/search/?api=1&query=' +
    encodeURIComponent(term + (point ? ' near ' + point : ' near me'))
  );
}
function destination(t) {
  return t.pin ? coords(t.pin) : [t.name, t.address || m.area].filter(Boolean).join(', ');
}
function directionURL(t) {
  const url = new URL('https://www.google.com/maps/dir/');
  url.searchParams.set('api', '1');
  url.searchParams.set('destination', destination(t));
  return url.href;
}
function mapLink(url, text, cls = 'link') {
  return `<a class="${cls}" rel="noopener noreferrer" target="_blank" href="${h(url)}">${h(text)}</a>`;
}
function areaForm() {
  dialog(
    'Shopping area',
    input(
      'City, barangay or neighborhood',
      'area',
      m.area,
      'maxlength="180" placeholder="e.g. Lipa, Batangas"',
    ) +
      info(
        'Used for nearby searches when you open Maps. Leave empty for a search near your device. Your current GPS point will be cleared.',
      ),
    'Set area',
    (d) =>
      change(() => {
        m.area = d.area.trim();
        origin = null;
        pendingGPS++;
      }),
  );
}
function locate() {
  if (!navigator.geolocation) {
    toast('Location is unavailable. Enter a shopping area instead.');
    return;
  }
  const request = ++pendingGPS;
  toast('Requesting your location…');
  navigator.geolocation.getCurrentPosition(
    (p) => {
      if (request !== pendingGPS) return;
      origin = { lat: p.coords.latitude, lng: p.coords.longitude };
      render();
      toast('Location set for this session');
    },
    () => {
      if (request === pendingGPS) toast('Location unavailable. Set an area or use Maps instead.');
    },
    { timeout: 10000, maximumAge: 120000 },
  );
}
function mapPanel() {
  const search = [
    'Grocery stores',
    'Public markets',
    'Baking supply stores',
    'Butchers',
    'Seafood markets',
  ];
  return `<details class="panel location" open><summary>Where to buy</summary>
    <div class="row"><div><strong>${origin ? 'Current location' : h(m.area) || 'Choose a starting area'}</strong><small>GPS is optional and stays in memory. Opening a nearby search sends the search and starting point to Google Maps. Confirm stock and prices with the store.</small></div>
    <div class="actions">${
      btn('Set area', areaForm) +
      btn(origin ? 'Clear location' : 'Use my location', () => {
        if (origin) {
          origin = null;
          pendingGPS++;
          render();
        } else locate();
      })
    }</div></div>
    <div class="actions links">${search.map((s) => mapLink(searchURL(s), s)).join('')}</div>
    ${origin ? info('GPS is temporary. Opening a nearby search shares the starting point with Maps. Distances to pinned stores are straight-line estimates.') : ''}
    </details>`;
}
function visitForm(old, product) {
  const hasReceipt = old && m.records.some((r) => r.stop === old.id);
  dialog(
    old ? 'Edit stop' : 'Add shopping stop',
    input(
      'Store or market',
      'store',
      old?.name,
      'required maxlength="120" placeholder="Store name or branch"' +
        (hasReceipt ? ' readonly' : ''),
    ) +
      input(
        'Address or landmark',
        'address',
        old?.address,
        'maxlength="220" placeholder="Include city for accurate directions"' +
          (hasReceipt ? ' readonly' : ''),
      ) +
      pair(
        input(
          'Date',
          'date',
          old?.date || dateNow(),
          'type="date" required min="2000-01-01" max="2100-12-31"',
        ),
        input('Arrival', 'time', old?.time || '09:00', 'type="time" required'),
      ) +
      number('Minutes at the store', 'minutes', old?.minutes ?? 20, 1) +
      input(
        'Note (optional)',
        'note',
        old?.note,
        'maxlength="220" placeholder="Pickup time, contact or reminder"',
      ) +
      `<details><summary>Store coordinates (optional)</summary>${pair(input('Latitude', 'lat', old?.pin?.lat, 'type="number" step="any" min="-90" max="90"'), input('Longitude', 'lng', old?.pin?.lng, 'type="number" step="any" min="-180" max="180"'))}${info('Enter the store pin to compare its distance to your current location.')}</details>` +
      (product ? info('Assign ' + product.name + ' to this stop.') : '') +
      (old
        ? info(
            'Changing the name or address clears this stop’s quotes. Add a separate stop for another branch.',
          )
        : ''),
    old ? 'Save visit' : 'Add stop',
    (d) => {
      const name = nonempty(d.store, 'Store name');
      if ((d.lat === '') !== (d.lng === ''))
        throw Error('Enter both coordinates or leave both blank.');
      if (!Number.isInteger(+d.minutes) || +d.minutes > 1440)
        throw Error('Enter a whole number of minutes from 1 to 1,440.');
      const v = {
        name,
        address: d.address.trim(),
        date: d.date,
        time: d.time,
        minutes: +d.minutes,
        note: d.note.trim(),
        pin: d.lat === '' ? null : { lat: +d.lat, lng: +d.lng },
      };
      change(() => {
        const t = old || { id: L.uid() };
        if (old && (old.name !== name || old.address !== v.address))
          for (const g of m.goods) g.quotes = g.quotes.filter((q) => q.stop !== old.id);
        Object.assign(t, v);
        if (!old) m.stops.push(t);
        if (product) product.stop = t.id;
      });
    },
  );
}
function purchaseLabel(x) {
  const { g, o } = x;
  if (o.loose || o.pack === 1) return unitText(x.amount, g.unit);
  return num(x.packs) + ' × ' + unitText(o.pack, g.unit);
}
function buy(x) {
  const { g, o } = x;
  const stop = m.stops.find((t) => t.id === g.stop);
  dialog(
    'Record ' + g.name,
    info((stop ? stop.name + ' · ' : '') + num(x.short) + ' ' + g.unit + ' still needed') +
      number(
        o.loose
          ? 'Amount bought in ' + g.unit
          : 'Number of packs or pieces (' + num(o.pack) + ' ' + g.unit + ' each)',
        'qty',
        o.loose ? x.amount : x.packs,
        0.000001,
      ) +
      number('Total paid (' + m.currency + ')', 'paid', x.cost) +
      info('You can record a partial purchase and complete the rest at another stop.'),
    'Record purchase',
    (d) => {
      if (!o.loose && !Number.isInteger(+d.qty))
        throw Error('Buy whole packs, or change the purchase type to loose.');
      change(() => {
        if (!m.plan) {
          m.plan = L.snapshot(m, L.calculate(m), dateNow());
          m.review = { outputs: [], counts: [] };
        }
        m.records.push({
          id: L.uid(),
          gid: g.id,
          stop: g.stop,
          amount: L.precision(o.loose ? +d.qty : o.pack * +d.qty),
          paid: L.cents(+d.paid),
        });
      });
    },
  );
  form.elements.qty.oninput = () => {
    form.elements.paid.value =
      o.price == null ? '' : L.cents((+form.elements.qty.value * o.price) / (o.loose ? o.pack : 1));
  };
}
function compared(x, t) {
  const q = L.offer(x.g, t.id);
  return { q, ...L.order(x.short, q) };
}
function stamp(t) {
  return Date.parse(t.date + 'T' + t.time + ':00Z') / 60000;
}
function sortedStops() {
  const a = L.schedule(m);
  return a.map((t, i) => ({ t, i, d: L.distance(origin, t.pin) }));
}
// Suggest only a real saved destination. Never treat a base price as a branch quote.
function shoppingSuggestions(c, stops) {
  const pending = c.lines.filter((x) => !x.g.stop);
  if (!stops.length || !pending.length) return '';
  const nearest = stops.filter((a) => a.d != null).sort((a, b) => a.d - b.d)[0];
  const quoted = pending
    .map((x) => {
      const pick = stops
        .filter((a) => x.g.quotes.some((q) => q.stop === a.t.id && q.price !== null))
        .sort(
          (a, b) =>
            compared(x, a.t).cost - compared(x, b.t).cost || (a.d ?? Infinity) - (b.d ?? Infinity),
        )[0];
      return pick ? [x.g, pick.t.id] : null;
    })
    .filter(Boolean);
  if (!nearest && !quoted.length) return '';
  return (
    '<div class="suggest inset">' +
    info('Assign unscheduled items. Existing stops and purchases stay unchanged.') +
    '<div class="actions">' +
    (nearest
      ? btn(
          'Nearest pinned store · ' + nearest.t.name,
          () =>
            change(() => {
              for (const item of pending) item.g.stop = nearest.t.id;
            }),
          'tint',
        )
      : '') +
    (quoted.length
      ? btn(
          'Lowest quotes for ' + count(quoted.length, 'item'),
          () =>
            change(() => {
              for (const [good, stop] of quoted) good.stop = stop;
            }),
          'tint',
        )
      : '') +
    '</div></div>'
  );
}
function shopLine(x, stops) {
  const { g, o } = x;
  const opts = stops
    .slice()
    .sort((a, b) => (a.d ?? Infinity) - (b.d ?? Infinity))
    .map(({ t, i, d }) => {
      const p = compared(x, t);
      return [
        t.id,
        i +
          1 +
          '. ' +
          t.name +
          (d !== null ? ' · ' + num(+d.toFixed(1)) + ' km' : '') +
          ' · ' +
          money(p.cost) +
          (p.q === g ? ' (base)' : ''),
      ];
    });
  const name = 'Stop for ' + g.name;
  return `<article class="purchase" data-stop="${h(g.stop)}" data-search="${h(L.key([g.name, ...x.uses.map((u) => u.name)].join(' ')))}">
  <div class="row"><div><h3>${h(g.name)}</h3><strong>${purchaseLabel(x)} to buy</strong></div><div class="right"><b>${money(x.cost)}</b>
  <small>${o.price == null ? 'Price needed' : money(o.price) + ' / ' + unitText(o.pack, g.unit)}${o.quoted ? ' · ' + dayText(o.quoted) : ' · base'}</small></div></div>
  <details><summary>${unitText(x.need, g.unit)} in recipes${g.stock ? ' · ' + num(g.stock) + ' on hand' : ''}${x.bought ? ' · ' + num(x.bought) + ' purchased' : ''}</summary>
   ${x.uses.map((r) => `<div class="rule between"><span>${h(r.section)} / ${h(r.name)}</span><b>${unitText(r.qty, r.unit)}</b></div>`).join('')}
  </details>
  ${x.left > 0 ? '<small>Expected leftover · ' + unitText(x.left, g.unit) + '</small>' : ''}
  <div class="assign">
    ${select(name, 'dest-' + g.id, [['', 'Unscheduled'], ...opts, ['+', 'Add a new stop…']], g.stop)}
    ${btn('Mark bought', () => buy(x), 'primary', 'Record purchase of ' + g.name)}
  </div>
  <div class="actions">${btn('Price & stock', () => productForm(g), 'plain') + btn('Store price', () => quoteForm(g), 'plain') + mapLink(searchURL(g.name + ' grocery store'), 'Find nearby')}</div>
  </article>`;
}
function itinerary(c, stops) {
  let day = '',
    busy = -Infinity;
  const visits = stops
    .map(({ t, i, d }) => {
      const lines = c.lines.filter((x) => x.g.stop === t.id),
        records = m.records.filter((p) => p.stop === t.id);
      const amt =
        lines.reduce((s, x) => s + (x.cost ?? 0), 0) + records.reduce((s, x) => s + x.paid, 0);
      const partial = lines.some((x) => x.cost == null);
      const label = day === t.date ? '' : `<h3 class="day">${dayText(t.date)}</h3>`;
      day = t.date;
      const start = stamp(t),
        overlap = start < busy;
      busy = Math.max(busy, start + t.minutes);
      const before = stops[i - 1]?.t;
      const items = lines
        .map((x) => `<li><span>${h(x.g.name)}</span><b>${purchaseLabel(x)}</b></li>`)
        .concat(
          records.map((r) => {
            const g = m.goods.find((x) => x.id === r.gid);
            return `<li class="paid"><span>${h(g.name)} · bought</span><b>${unitText(r.amount, g.unit)}</b></li>`;
          }),
        );
      return `${label}<article class="visit"><div class="row"><span class="timing">${i + 1}. ${formatTime(t.time)} · ${t.minutes} min</span>
    <strong>${partial ? 'Partial · ' : ''}${money(amt)}</strong></div>
    <h3>${h(t.name)}</h3>${t.address || d != null ? info([t.address, d == null ? '' : d.toFixed(1) + ' km from you'].filter(Boolean).join(' · ')) : ''}
    ${overlap ? '<p class="error">This visit overlaps an earlier stop.</p>' : ''}
    ${t.note ? info(t.note) : ''}
    ${items.length ? '<ul>' + items.join('') + '</ul>' : info('Choose this stop on an ingredient to add it here.')}
    <div class="actions">${
      (lines.length ? btn('Shop here', () => focusStop(t.id), 'tint', 'Shop at ' + t.name) : '') +
      mapLink(directionURL(t), 'Directions') +
      btn('Edit', () => visitForm(t), 'plain', 'Edit stop ' + t.name) +
      (before
        ? btn(
            'Move earlier',
            () =>
              change(() => {
                [t.time, before.time] = [before.time, t.time];
                [t.date, before.date] = [before.date, t.date];
              }),
            'plain',
          )
        : '') +
      (!records.length
        ? btn(
            'Remove',
            () =>
              confirmChange(
                'Remove stop?',
                t.name +
                  ' will be removed with its price quotes. Assigned items return to Unscheduled at their base rate.',
                () => L.removeVisit(m, t),
              ),
            'plain danger',
            'Remove stop ' + t.name,
          )
        : '')
    }</div></article>`;
    })
    .join('');
  const missing = c.lines.filter((x) => !x.g.stop).length;
  return `<section class="itinerary" id="visits" tabindex="-1"><div class="row"><h2>Itinerary</h2>${btn('Add stop', () => visitForm())}</div>
    ${missing ? info(missing + ' unscheduled. Assign a store to each item or record purchases directly.') : ''}
    ${visits || info('Add the stores you plan to visit. Give each one an arrival time and assign items from the list.')}
    ${visits ? info('Visits are sorted by date and time. Allow travel time between stops.') : ''}</section>`;
}
function shoppingHistory(c) {
  if (!m.records.length) return '';
  return `<div class="panel history" id="receipts" tabindex="-1"><h2>Purchases</h2>${m.records
    .map((p) => {
      const g = m.goods.find((x) => x.id === p.gid),
        t = m.stops.find((s) => s.id === p.stop);
      return `<div class="rule between"><div><strong>${h(g.name)}</strong><small>${unitText(p.amount, g.unit)}${t ? ' · ' + h(t.name) : ''}</small></div><b>${money(p.paid)}</b>${btn('Undo purchase', () => change(() => (m.records = m.records.filter((x) => x !== p))), 'plain')}</div>`;
    })
    .join('')}
  ${c.extra.length ? '<h3>Left after cooking</h3>' + c.extra.map((x) => `<div class="rule between">${h(x.g.name)}<b>${unitText(x.qty, x.g.unit)}</b></div>`).join('') : ''}</div>`;
}
// Filters only affect the visible checklist. Orders, receipts and the itinerary stay complete.
let filters = { menu: null, stop: '', query: '' };
function jumpTo(id) {
  const target = $(id);
  target.focus({ preventScroll: true });
  target.scrollIntoView?.({ block: 'start' });
}
function focusStop(id) {
  $('find-item').value = '';
  $('filter-stop').value = id;
  filterList();
  jumpTo('checklist');
}
function filterList() {
  filters.query = $('find-item').value;
  filters.stop = $('filter-stop')?.value || '';
  const query = L.key(filters.query);
  const cards = root.querySelectorAll('.purchase');
  let shown = 0;
  for (const card of cards) {
    const stop = card.dataset.stop || '+';
    card.hidden = !!(
      (filters.stop && stop !== filters.stop) ||
      !card.dataset.search.includes(query)
    );
    if (!card.hidden) shown++;
  }
  $('filter-result').textContent =
    shown === cards.length ? count(shown, 'item') : shown + ' of ' + count(cards.length, 'item');
  $('reset-list').hidden = !(query || filters.stop);
  $('no-matches').hidden = !!shown;
}
function listControls(stops) {
  if (filters.menu !== m.id) filters = { menu: m.id, stop: '', query: '' };
  const choices = [
    ['', 'All stops'],
    ['+', 'Unscheduled'],
    ...stops.map(({ t, i }) => [t.id, i + 1 + '. ' + t.name]),
  ];
  return `<div class="list-tools inset">
    <div class="pair">${input('Find an item or recipe', 'find', filters.query, 'id="find-item" type="search" placeholder="Search the list"')}
    ${stops.length ? select('Shopping stop', 'filter', choices, filters.stop, 'filter-stop') : ''}</div>
    <div class="row"><span role="status" id="filter-result"></span><button id="reset-list" class="plain" type="button" hidden>Clear filters</button></div>
    <p id="no-matches" class="hint" hidden>No remaining items match these filters.</p>
  </div>`;
}
function shopper(c) {
  const stops = sortedStops();
  const total = c.unpriced ? 'Known subtotal' : 'Expected total';
  const products = [...c.byProduct.values()].filter((x) => x.need > 0 && !x.short);
  return `<section class="figures">${[
    [total, c.total],
    ['Spent', c.spent],
    ['Still to buy', c.remaining],
  ]
    .map(([l, n]) => `<div><small>${l}</small><strong>${money(n)}</strong></div>`)
    .join('')}</section>
  ${budgetStatus('cash', c.total, c.unpriced)}${shoppingPlan(c)}
  ${c.unpriced ? info(count(c.unpriced, 'item') + ' without a price. The subtotal excludes these items.') : ''}
  ${m.sample ? info('Sample menu with illustrative prices. Add your own stores and quotes.') : ''}
  <div class="shop-jumps" role="group" aria-label="Jump to">
    ${btn('Shopping list', () => jumpTo('checklist'), 'plain') + btn('Itinerary (' + stops.length + ')', () => jumpTo('visits'), 'plain') + (m.records.length ? btn('Purchases', () => jumpTo('receipts'), 'plain') : '')}
  </div>
  ${mapPanel()}
  <div class="columns"><div><section class="panel" id="checklist" tabindex="-1"><div class="row inset"><h2>What to buy</h2></div>
  ${c.lines.length ? listControls(stops) : ''}
  ${shoppingSuggestions(c, stops)}
  ${c.lines.map((x) => shopLine(x, stops)).join('') || '<div class="inset">' + info(c.usage || products.length ? 'All recipe quantities are covered.' : 'Add ingredients on the Menu tab to start your list.') + btn('Edit menu', () => navigate('menu')) + '</div>'}
  ${products.length ? `<details class="inset"><summary>Already covered (${products.length})</summary>${products.map((x) => `<div class="rule between">${h(x.g.name)} · ${unitText(x.need, x.g.unit)}${btn('Price & stock', () => productForm(x.g), 'plain')}</div>`).join('')}</details>` : ''}
  </section>${shoppingHistory(c)}</div>${itinerary(c, stops)}</div>`;
}
function bindShopper() {
  if ($('find-item')) {
    $('find-item').oninput = filterList;
    if ($('filter-stop')) $('filter-stop').onchange = filterList;
    $('reset-list').onclick = () => {
      $('find-item').value = '';
      if ($('filter-stop')) $('filter-stop').value = '';
      filterList();
    };
    filterList();
  }
  for (const el of root.querySelectorAll('select[name^="dest-"]')) {
    const g = m.goods.find((x) => x.id === el.name.slice(5));
    el.onchange = () => {
      if (el.value === '+') {
        el.value = g.stop;
        visitForm(null, g);
      } else change(() => (g.stop = el.value));
    };
  }
}
