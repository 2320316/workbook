'use strict';
// Backups are data only. Never trust IDs, numeric fields or cross-references from another file.
function validateWorkspace(data) {
  const ensure = (ok) => {
    if (!ok) throw Error('This is not a valid Marketlist backup.');
  };
  const str = (s, len = 300) => typeof s === 'string' && s.length <= len;
  const id = (s) => str(s, 100) && /^[\w-]+$/.test(s);
  const valid = (n, min = 0) => Number.isFinite(n) && n >= min && n <= 1e14;
  const list = (arr) => {
    ensure(Array.isArray(arr));
    const ids = new Set();
    for (const a of arr) {
      ensure(a && id(a.id) && !ids.has(a.id));
      ids.add(a.id);
    }
    return ids;
  };
  const rate = (q) =>
    ensure(
      valid(q.pack, 1e-9) && (q.price === null || valid(q.price)) && typeof q.loose === 'boolean',
    );
  const date = (s) => str(s) && /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s));
  ensure(data && data.version === 1);
  const ids = list(data.menus);
  ensure(data.active === null || ids.has(data.active));
  list(data.library);
  for (const r of data.library) {
    ensure(
      str(r.name) &&
        str(r.tag) &&
        valid(r.base, 0.001) &&
        currencies.includes(r.currency) &&
        Array.isArray(r.ingredients),
    );
    for (const a of r.ingredients) {
      ensure(str(a.name) && str(a.unit) && str(a.buyUnit) && valid(a.qty, 1e-9));
      L.convert(a.qty, a.unit, a.buyUnit);
      rate(a);
    }
  }
  for (const x of data.menus) {
    ensure(
      str(x.name) &&
        str(x.area) &&
        valid(x.guests, 1) &&
        currencies.includes(x.currency) &&
        (x.date === '' || date(x.date)),
    );
    const stops = list(x.stops),
      goods = list(x.goods);
    list(x.sections);
    list(x.records);
    for (const t of x.stops) {
      ensure(
        str(t.name) &&
          str(t.address) &&
          str(t.note) &&
          date(t.date) &&
          str(t.time) &&
          /^([01]\d|2[0-3]):[0-5]\d$/.test(t.time) &&
          valid(t.minutes, 1),
      );
      if (t.pin)
        ensure(
          Number.isFinite(t.pin.lat) &&
            Math.abs(t.pin.lat) <= 90 &&
            Number.isFinite(t.pin.lng) &&
            Math.abs(t.pin.lng) <= 180,
        );
    }
    for (const g of x.goods) {
      rate(g);
      ensure(
        str(g.name) &&
          str(g.unit) &&
          valid(g.stock) &&
          (g.stop === '' || stops.has(g.stop)) &&
          Array.isArray(g.quotes),
      );
      for (const q of g.quotes) {
        ensure(stops.has(q.stop) && date(q.quoted));
        rate(q);
      }
    }
    for (const s of x.sections) {
      ensure(str(s.name));
      list(s.recipes);
      for (const r of s.recipes) {
        ensure(
          str(r.name) &&
            str(r.tag) &&
            valid(r.base, 0.001) &&
            (r.target === null || valid(r.target, 0.001)),
        );
        list(r.lines);
        for (const l of r.lines) ensure(goods.has(l.gid) && valid(l.qty, 1e-9) && str(l.unit));
      }
    }
    for (const p of x.records)
      ensure(
        goods.has(p.gid) &&
          valid(p.amount, 1e-9) &&
          valid(p.paid) &&
          (p.stop === '' || stops.has(p.stop)),
      );
    L.calculate(x);
  }
  return data;
}
function exportBackup() {
  download(JSON.stringify(db, null, 2), 'marketlist-' + dateNow() + '.json', 'application/json');
  closeDialog();
}
function shoppingCSV() {
  const c = L.calculate(m);
  const rows = [
    [
      'Ingredient',
      'Required',
      'Unit',
      'Initial stock',
      'Purchased',
      'Buy quantity',
      'Pack count',
      'Units per pack',
      'Unit price',
      'Cost',
      'Currency',
      'Store',
      'Day',
      'Time',
      'Recipes',
    ],
  ];
  for (const x of c.byProduct.values()) {
    if (!x.uses.length && !x.bought) continue;
    const t = m.stops.find((s) => s.id === x.g.stop);
    rows.push([
      x.g.name,
      x.need,
      x.g.unit,
      x.g.stock,
      x.bought,
      x.amount,
      x.o.loose ? '' : x.packs,
      x.o.pack,
      x.o.price ?? '',
      x.cost ?? '',
      m.currency,
      t?.name || '',
      t?.date || '',
      t?.time || '',
      x.uses.map((u) => u.name).join(', '),
    ]);
  }
  const cell = (v) => {
    let s = String(v);
    if (typeof v === 'string' && /^[\s]*[=+@-]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  download(
    '\ufeff' + rows.map((row) => row.map(cell).join(',')).join('\r\n'),
    'market-list.csv',
    'text/csv;charset=utf-8',
  );
  closeDialog();
}
function filePanel() {
  dialog(
    'Files',
    info(
      'Menus and recipes are saved on this browser and device. Export a backup before changing browsers or devices.',
    ) +
      '<div class="file-buttons">' +
      dbtn('Export backup', exportBackup) +
      dbtn('Open a backup', () => $('load').click()) +
      (m && view !== 'home'
        ? dbtn('Download shopping CSV', shoppingCSV) +
          dbtn('Print this view', () => {
            closeDialog();
            window.print();
          })
        : '') +
      '</div>',
    '',
    null,
  );
}
async function importFile(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    if (file.size > 10000000) throw Error('Choose a backup smaller than 10 MB.');
    const workspace = validateWorkspace(JSON.parse(await file.text()));
    dialog(
      'Restore backup?',
      info(
        'This replaces your current workspace with ' +
          count(workspace.menus.length, 'menu') +
          ' and ' +
          count(workspace.library.length, 'saved recipe') +
          '. You can undo this change during this session.',
      ),
      'Restore backup',
      () => {
        change(() => {
          origin = null;
          pendingGPS++;
          expanded.clear();
          db = workspace;
          canStore = true;
          warn('');
          activate(db.active);
          view = 'home';
        });
      },
    );
  } catch {
    dialog(
      'Cannot open backup',
      info('Choose a valid Marketlist JSON backup under 10 MB. Your current menus are unchanged.'),
      '',
      null,
    );
  }
}
