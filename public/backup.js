'use strict';
// Backups are data only. Never trust IDs, numeric fields or cross-references from another file.
function validateWorkspace(data, ledger = L, allowed = currencies) {
  const ensure = (ok) => {
    if (!ok) throw Error('This is not a valid TakalTally backup.');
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
  const opt = (n, min) => n == null || valid(n, min);
  const prepLine = (l) => {
    ensure(opt(l.yieldPct, Number.MIN_VALUE) && (l.yieldPct == null || l.yieldPct <= 100));
    if (l.before != null || l.after != null)
      ensure(
        valid(l.before, 1e-9) &&
          valid(l.after, 1e-9) &&
          l.after <= l.before &&
          l.yieldPct != null &&
          Math.abs(l.yieldPct - (100 * l.after) / l.before) < 1e-6,
      );
  };
  const checkBatch = (r) => {
    ensure(
      id(r.id) &&
        str(r.name) &&
        str(r.tag) &&
        valid(r.base, 0.001) &&
        opt(r.perGuest, 0.001) &&
        (r.batchCount == null ||
          (!r.prep &&
            valid(r.batchCount, 0.001) &&
            (!r.whole || Number.isInteger(r.batchCount)) &&
            valid(r.batchCount * r.base, 0.001))) &&
        opt(r.output, 0.000001),
    );
    if (r.output != null) ensure(str(r.outputUnit, 28) && r.outputUnit.trim());
    ensure(
      (r.prep == null || typeof r.prep === 'boolean') &&
        (r.whole == null || typeof r.whole === 'boolean') &&
        (r.portion == null || str(r.portion, 65)),
    );
    list(r.parts ?? []);
    for (const p of r.parts ?? []) ensure(id(p.rid) && valid(p.qty, 1e-9) && str(p.unit, 28));
  };
  const expense = (e) =>
    ensure(
      str(e.label, 80) &&
        ['portion', 'batch', 'fixed', 'hour'].includes(e.kind) &&
        valid(e.qty, 1e-9) &&
        valid(e.rate) &&
        (e.kind !== 'batch' || id(e.rid)),
    );
  const checkSale = (s) => {
    ensure(
      s &&
        opt(s.units, 1) &&
        Number.isInteger(s.units ?? 1) &&
        opt(s.price) &&
        opt(s.food, 1e-8) &&
        (s.food ?? 0) <= 100 &&
        opt(s.margin) &&
        (s.margin ?? 0) < 100 &&
        valid(s.increment, 0.01),
    );
    list(s.expenses);
    s.expenses.forEach(expense);
  };
  function checkPlan(plan, goods) {
    ensure(
      date(plan.date) &&
        str(plan.name) &&
        valid(plan.guests, 1) &&
        opt(plan.cash) &&
        opt(plan.foodCost) &&
        Array.isArray(plan.items),
    );
    const items = new Set();
    for (const i of plan.items) {
      ensure(
        goods.has(i.gid) &&
          !items.has(i.gid) &&
          str(i.name) &&
          str(i.unit) &&
          valid(i.stock) &&
          valid(i.need) &&
          valid(i.amount) &&
          opt(i.cost) &&
          valid(i.pack, 1e-9) &&
          opt(i.price) &&
          str(i.source) &&
          str(i.date),
      );
      items.add(i.gid);
    }
    const jobs = list(plan.production);
    for (const job of plan.production) {
      ensure(
        str(job.name) &&
          str(job.unit) &&
          valid(job.qty, Number.MIN_VALUE) &&
          valid(job.batches, Number.MIN_VALUE) &&
          Array.isArray(job.inputs),
      );
      for (const l of job.inputs) {
        ensure(items.has(l.gid) && valid(l.qty));
        prepLine(l);
      }
    }
    return jobs;
  }
  ensure(data && [1, 2].includes(data.version));
  const ids = list(data.menus);
  ensure(data.active === null || ids.has(data.active));
  list(data.library);
  for (const saved of data.library) {
    ensure(allowed.includes(saved.currency));
    const all = [saved, ...(saved.deps ?? [])];
    for (const r of all) {
      checkBatch(r);
      ensure(Array.isArray(r.ingredients));
      for (const a of r.ingredients) {
        ensure(str(a.name) && str(a.unit) && str(a.buyUnit) && valid(a.qty, 1e-9));
        ledger.convert(a.qty, a.unit, a.buyUnit);
        rate(a);
        prepLine(a);
      }
    }
    ledger.sequence(all);
  }

  for (const x of data.menus) {
    for (const key of ['createdAt', 'updatedAt', 'trashedAt'])
      ensure(
        x[key] == null ||
          (Number.isSafeInteger(x[key]) && x[key] >= 0 && x[key] < 8640000000000000),
      );
    ensure(x.starred == null || typeof x.starred === 'boolean');
    ensure(
      str(x.name) &&
        str(x.area) &&
        valid(x.guests, 1) &&
        allowed.includes(x.currency) &&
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
        checkBatch(r);
        list(r.lines);
        r.lines.forEach(prepLine);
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
    if (x.budgets != null) ensure(opt(x.budgets.food) && opt(x.budgets.cash));
    if (x.sale != null) checkSale(x.sale);
    list(x.estimates ?? []);
    for (const q of x.estimates ?? []) {
      checkPlan(q, goods);
      checkSale(q.sale);
      const a = q.result;
      ensure(
        a &&
          valid(a.units, 1) &&
          valid(a.cost) &&
          valid(a.price) &&
          valid(a.suggested) &&
          valid(a.revenue) &&
          Number.isFinite(a.profit) &&
          opt(a.foodShare) &&
          (a.margin === null || Number.isFinite(a.margin)) &&
          opt(a.foodPrice) &&
          opt(a.marginPrice) &&
          Array.isArray(a.expenses),
      );
      for (const e of a.expenses) {
        expense(e);
        ensure(valid(e.cost));
      }
    }
    if (x.plan != null) {
      const jobs = checkPlan(x.plan, goods);
      ensure(x.review && Array.isArray(x.review.counts));
      list(x.review.outputs);
      for (const o of x.review.outputs) ensure(jobs.has(o.id) && valid(o.qty));
      const seen = new Set();
      for (const a of x.review.counts) {
        ensure(
          !seen.has(a.gid) &&
            goods.has(a.gid) &&
            valid(a.closing) &&
            valid(a.waste) &&
            valid(Math.abs(a.transfer)) &&
            Number.isFinite(a.transfer) &&
            opt(a.openingRate),
        );
        seen.add(a.gid);
      }
    }
    const c = ledger.calculate(x);
    if (x.sale) ledger.pricing(x, c);
    if (x.plan) ledger.reconcile(x, c);
  }
  data.version = 2;
  return data;
}
function exportBackup() {
  download(
    JSON.stringify({ ...workspaceData(), active: db.active }, null, 2),
    'takaltally-' + dateNow() + '.json',
    'application/json',
  );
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
  downloadCSV(rows, 'takaltally-shopping.csv');
}
function downloadCSV(rows, filename) {
  const cell = (v) => {
    let s = String(v);
    if (typeof v === 'string' && /^[\s]*[=+@-]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  download(
    '\ufeff' + rows.map((row) => row.map(cell).join(',')).join('\r\n'),
    filename,
    'text/csv;charset=utf-8',
  );
  closeDialog();
}
function clearLocalMenus() {
  if (sharedId) return;
  dialog(
    'Clear menus on this device?',
    info(
      'This removes all personal menus, purchases and saved recipes from this browser, including any local recovery copy. Cloud copies, teams, sign-in and downloaded files stay intact. This cannot be undone.',
    ) +
      '<div class="actions">' +
      dbtn('Export backup first', exportBackup) +
      dbtn('Cancel', closeDialog, 'plain') +
      '</div>',
    'Clear local data',
    () => {
      try {
        localStorage.removeItem('marketlist-v1');
        localStorage.removeItem(storageKey);
      } catch {
        invalid('Your browser prevented removal. Check this site’s storage settings.');
        return;
      }
      closeDialog();
      stopPersonalSync();
      db = { version: 2, active: null, menus: [], library: [] };
      past.length = 0;
      pendingGPS++;
      origin = null;
      expanded.clear();
      resetProjects();
      activate(null);
      view = 'home';
      render();
      toast('Local menus and recipes cleared');
    },
  );
  $('form-actions').querySelector('button').className = 'danger';
}
function filePanel() {
  dialog(
    'Files',
    info(
      'Export a backup to save your menus and recipes or move them to another device. Restoring a backup replaces the personal menus and recipes in this browser.',
    ) +
      '<div class="file-buttons">' +
      dbtn('All files', () => navigate('home')) +
      dbtn('Cloud sync', syncPanel) +
      dbtn('Export backup', exportBackup) +
      dbtn('Open a backup', () => $('load').click()) +
      dbtn('Clear local data', clearLocalMenus, 'plain danger') +
      (m && view !== 'home'
        ? dbtn('Download shopping CSV', shoppingCSV) +
          dbtn('Download costing CSV', costCSV) +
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
    if (workspace.kind === 'costing' && workspace.menus.length === 1) {
      const imported = workspace.menus[0];
      dialog(
        'Import costing?',
        info('Add ' + imported.name + ' as a new file. Your other files will stay in place.'),
        'Import costing',
        () => {
          delete imported.trashedAt;
          imported.id = L.uid();
          addMenu(imported);
        },
      );
      return;
    }
    dialog(
      'Restore backup?',
      info(
        'This replaces your current workspace with ' +
          count(workspace.menus.length, 'menu') +
          ' and ' +
          count(workspace.library.length, 'saved recipe') +
          '. Sync will turn off. Export a backup first to keep your current files.',
      ),
      'Restore backup',
      () => {
        change(() => {
          origin = null;
          pendingGPS++;
          expanded.clear();
          stopPersonalSync();
          db = {
            version: 2,
            active: workspace.active,
            menus: workspace.menus,
            library: workspace.library,
          };
          resetProjects();
          canStore = true;
          warn('');
          activate(null);
          view = 'home';
        });
      },
    );
  } catch {
    dialog(
      'Cannot open backup',
      info('Choose a valid TakalTally JSON backup under 10 MB. Your current menus are unchanged.'),
      '',
      null,
    );
  }
}

if (typeof module !== 'undefined') module.exports = validateWorkspace;
