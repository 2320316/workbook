const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../public/core.js');
const fs = require('node:fs');
const vm = require('node:vm');
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + ' vs ' + b);
const date = '2026-12-23';
function kitchen(guests = 4) {
  const m = L.menu('Menu', guests);
  const section = L.section('Mains');
  m.sections.push(section);
  function add(name, base = guests, opts = {}) {
    const dish = Object.assign(L.recipe(name, base), opts);
    section.recipes.push(dish);
    return dish;
  }
  return { m, section, add };
}
function link(r, child, qty, unit) {
  (r.parts ??= []).push({ id: L.uid(), rid: child.id, qty, unit });
}
function sale(expenses = []) {
  return { units: null, price: null, increment: 1, food: 35, margin: 20, expenses };
}
function validate(m, library = [], version = 2) {
  const code = fs.readFileSync(require.resolve('../public/backup.js'), 'utf8');
  const ctx = vm.createContext({ L, currencies: ['PHP'] });
  vm.runInContext(code, ctx);
  return ctx.validateWorkspace(
    JSON.parse(JSON.stringify({ version, active: m.id, library, menus: [m] })),
  );
}
test('worksheet quantities price the milk used separately from cash and expected leftovers', () => {
  const { m, add } = kitchen();
  const milk = L.product(m, 'Evaporated milk', 'mL', 370, 62.5);
  L.line(add('Puto Bumbong'), milk, 225, 'ml');
  L.line(add('Tala'), milk, 400, 'ml');
  const c = L.calculate(m);
  assert.equal(L.cents(c.usage), 105.57);
  assert.equal(c.total, 125);
  assert.equal(c.projected[0].left, 115);
  milk.stock = 300;
  const stock = L.calculate(m);
  assert.equal(stock.usage, c.usage);
  assert.equal(stock.total, 62.5);
  assert.equal(stock.projected[0].left, 45);
});
test('yield applies per line before combining the same product across seven recipes', () => {
  const { m, add } = kitchen();
  const food = L.product(m, 'Potato', 'kg', 1, 120, true);
  const peeled = add('Peeled');
  L.line(peeled, food, 800, 'g');
  peeled.lines[0].yieldPct = 80;
  for (let i = 0; i < 6; i++) L.line(add('Side ' + i), food, 50, 'g');
  const c = L.calculate(m);
  close(c.usage, 156);
  assert.equal(c.lines[0].need, 1.3);
  assert.equal(c.byRecipe.get(peeled.id).rows[0].qty, 1);
  for (const y of [0, -1, 101, NaN, Infinity])
    assert.throws(() => L.purchaseQty(1, { yieldPct: y }));
});
test('three-level shared prep gathers all orders first, allocates full batch cost once, and blocks cycles', () => {
  const { m, add } = kitchen();
  const base = add('Base', 1, { prep: true, output: 1, outputUnit: 'L', whole: true });
  const sauce = add('Sauce', 10, { prep: true, output: 500, outputUnit: 'ml' });
  const a = add('Pasta'),
    b = add('Toast');
  const g = L.product(m, 'Tomato', 'kg', 1, 200);
  L.line(base, g, 800, 'g');
  base.lines[0].yieldPct = 80;
  link(sauce, base, 250, 'ml');
  link(a, sauce, 0.4, 'L');
  link(b, sauce, 100, 'ml');
  const c = L.calculate(m);
  assert.equal(c.usage, 200);
  assert.equal(c.byRecipe.get(base.id).extra, 0.75);
  assert.equal(c.byRecipe.get(a.id).cost, 160);
  assert.equal(c.byRecipe.get(b.id).cost, 40);
  assert.equal(c.lines[0].packs, 1);
  const copy = L.copyMenu(m, 'New');
  assert.equal(L.calculate(copy).usage, 200);
  const saved = L.saveRecipe(m, a);
  validate(m, [saved]);
  const next = kitchen();
  const fresh = L.recall(next.m, saved);
  next.section.recipes.push(fresh);
  assert.equal(L.calculate(next.m).usage, 200);
  assert.equal(next.m.sections[1].recipes.length, 2);
  link(base, sauce, 1, 'ml');
  assert.throws(() => L.calculate(m), /refer back/);
  assert.throws(() => validate(m));
});
test('whole production, fixed demand, per guest ratios, and no orders for unused prep', () => {
  const { m, add } = kitchen(15);
  const muffin = add('Muffins', 12, { whole: true, perGuest: 2 });
  const g = L.product(m, 'Egg', 'pc', 1, 9);
  L.line(muffin, g, 2, 'pc');
  L.line(add('Unused', 1, { prep: true }), g, 30, 'pc');
  let c = L.calculate(m);
  const v = c.byRecipe.get(muffin.id);
  assert.deepEqual([v.demand, v.batches, v.servings, v.extra], [30, 3, 36, 6]);
  assert.equal(c.usage, 54);
  muffin.target = 10;
  assert.equal(L.calculate(m).usage, 18);
});
test('selling price includes labor, per-order, paid and batch costs and respects both targets', () => {
  const { m, add } = kitchen();
  const r = add('Lunch', 2);
  const g = L.product(m, 'Ingredients', 'pc', 1, 148.15714285714);
  L.line(r, g, 1, 'pc');
  const expense = (kind, qty, rate) => ({
    id: L.uid(),
    label: kind,
    kind,
    qty,
    rate,
    rid: kind === 'batch' ? r.id : '',
  });
  m.sale = sale([
    expense('hour', 1.5, 120),
    expense('portion', 1, 8),
    expense('batch', 1, 10),
    expense('fixed', 1, 20),
  ]);
  m.sale.price = 200;
  const c = L.calculate(m),
    p = L.pricing(m, c);
  assert.equal(L.cents(p.cost), 548.31);
  assert.equal(p.suggested, 212);
  assert.equal(L.cents(p.profit), 251.69);
  assert.equal(L.cents(p.margin), 31.46);
  assert.equal(L.cents(p.foodShare), 37.04);
  const q = L.quotation(m, c, date);
  m.estimates = [q];
  m.sale.expenses[0].rate = 300;
  g.price = 3;
  assert.equal(q.sale.expenses[0].rate, 120);
  assert.equal(q.items[0].price, 148.15714285714);
  assert.equal(q.result.suggested, 212);
  assert.equal(validate(m).menus[0].estimates[0].date, date);
  assert.equal(L.copyMenu(m, 'Copy').estimates, undefined);
  for (const override of [{ food: 0 }, { margin: 100 }, { units: 0 }, { increment: 0 }])
    assert.throws(() => L.pricing(m, c, { ...m.sale, ...override }));
  g.price = null;
  assert.throws(() => L.quotation(m, L.calculate(m), date));
  g.price = 0;
  assert.ok(L.quotation(m, L.calculate(m), date));
  m.sections[0].recipes = [];
  assert.throws(() => L.quotation(m, L.calculate(m), date));
});
test('plan uses the selected store rate and remains fixed as output, receipts and prices change', () => {
  const { m, add } = kitchen(10),
    r = add('Soup');
  const g = L.product(m, 'Beans', 'kg', 1, 90, true);
  g.stock = 2;
  g.stop = 'one';
  m.stops.push({
    id: g.stop,
    name: 'Market',
    time: '12:05',
    date,
    address: '',
    note: '',
    minutes: 15,
  });
  g.quotes.push({ stop: g.stop, pack: 1, price: 100, quoted: date, loose: true });
  L.line(r, g, 10, 'kg');
  m.plan = L.snapshot(m, L.calculate(m), date);
  assert.equal(m.plan.cash, 800);
  assert.equal(m.plan.foodCost, 1000);
  g.quotes[0].price = 140;
  m.records.push({ id: L.uid(), gid: g.id, stop: g.stop, amount: 4, paid: 420 });
  const partial = L.calculate(m);
  assert.equal(partial.total, 980);
  assert.equal(m.plan.cash, 800);
  assert.equal(L.reconcile(m, partial).actual, null);
  m.records.push({ id: L.uid(), gid: g.id, stop: g.stop, amount: 8, paid: 900 });
  const c = L.calculate(m);
  m.review = {
    counts: [{ gid: g.id, closing: 1, waste: 1, transfer: 1, openingRate: 100 }],
    outputs: [],
  };
  let a = L.reconcile(m, c);
  assert.equal(a.actual, 1512);
  assert.equal(a.variance, null);
  m.review.outputs.push({ id: r.id, qty: 12 });
  a = L.reconcile(m, c);
  assert.deepEqual(a.variance, { production: 200, portion: 100, waste: 100, price: 112 });
  close(
    Object.values(a.variance).reduce((n, v) => n + v, 0),
    a.actual - m.plan.foodCost,
  );
  assert.equal(validate(m).menus[0].review.outputs[0].qty, 12);
  m.review.counts[0].closing = 19;
  assert.equal(L.reconcile(m, c).actual, null);
});
test('version one workspace survives migration and invalid yields or broken references are rejected', () => {
  const { m, add } = kitchen(),
    r = add('Soup');
  const g = L.product(m, 'Water', 'L', 2, 50);
  L.line(r, g, 200, 'ml');
  const old = validate(m, [], 1);
  assert.equal(old.version, 2);
  assert.equal(L.calculate(old.menus[0]).usage, 5);
  r.lines[0].yieldPct = 0;
  assert.throws(() => validate(m));
  r.lines[0].yieldPct = 100;
  r.parts = [{ id: 'part', rid: 'missing', qty: 1, unit: 'g' }];
  assert.throws(() => validate(m));
});

test('Fixed batches scale components, spending and food cost across reloads', () => {
  const { m, add } = kitchen(10);
  const dough = add('Dough', 1, { prep: true, output: 500, outputUnit: 'g' });
  const bread = add('Bread', 4, { batchCount: 2.5 });
  const flour = L.product(m, 'Flour', 'kg', 1, 80);
  L.line(dough, flour, 500, 'g');
  link(bread, dough, 500, 'g');
  m.guests = 24;
  const loaded = validate(m).menus[0];
  const c = L.calculate(loaded);
  assert.equal(c.byRecipe.get(bread.id).servings, 10);
  assert.equal(c.byRecipe.get(dough.id).batches, 2.5);
  assert.equal(c.usage, 100);
  assert.equal(c.total, 160);
  assert.equal(L.saveRecipe(m, bread).batchCount, undefined);
  bread.whole = true;
  assert.throws(() => validate(m));
  bread.batchCount = null;
  assert.equal(L.calculate(m).byRecipe.get(bread.id).batches, 6);
});

test('Removing the last use forgets old matches but preserves stock, receipts and snapshots', () => {
  const { m, add } = kitchen(4);
  const a = add('Soup'),
    b = add('Tea');
  const g = L.product(m, 'Milk', 'ml', 500, 85);
  L.line(a, g, 100, 'ml');
  L.line(b, g, 80, 'ml');
  a.lines = [];
  L.pruneGoods(m);
  assert.equal(L.findGood(m, 'milk', 'L'), g);
  const plan = L.snapshot(m, L.calculate(m), date);
  b.lines = [];
  L.pruneGoods(m);
  assert.equal(L.findGood(m, 'milk', 'ml'), undefined);
  assert.equal(m.goods.length, 0);
  m.goods.push(g);
  m.plan = plan;
  m.review = { counts: [], outputs: [] };
  L.pruneGoods(m);
  assert.equal(L.findGood(m, 'milk', 'ml'), undefined);
  assert.equal(validate(m).menus[0].plan.items.length, 1);
  m.records.push({ id: L.uid(), gid: g.id, amount: 500, paid: 85, stop: '' });
  L.pruneGoods(m);
  assert.equal(L.calculate(m).usage, 0);
  assert.equal(L.calculate(m).spent, 85);
  assert.equal(L.calculate(m).lines.length, 0);
  m.records = [];
  delete m.plan;
  delete m.review;
  g.stock = 1;
  L.pruneGoods(m);
  assert.equal(m.goods.length, 1);
});
