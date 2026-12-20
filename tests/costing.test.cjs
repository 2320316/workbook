const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../public/core.js');
function fixture() {
  const m = L.menu('Lunch', 4),
    s = L.section('Soup'),
    r = L.recipe('Squash soup', 4),
    g = L.product(m, 'Milk', 'ml', 1000, 100);
  m.sections.push(s);
  s.recipes.push(r);
  L.line(r, g, 300, 'ml');
  return { m, s, r, g };
}
test('aggregate across recipes, convert units, then buy whole packs', () => {
  const { m, s, g } = fixture(),
    r = L.recipe('Fruit shake', 4);
  s.recipes.push(r);
  L.line(r, g, 0.5, 'L');
  const c = L.calculate(m);
  assert.equal(c.usage, 80);
  assert.equal(c.total, 100);
  assert.equal(c.lines.length, 1);
  assert.equal(c.lines[0].need, 800);
  assert.equal(c.lines[0].uses.length, 2);
  m.guests = 8;
  assert.equal(L.calculate(m).total, 200);
  r.target = 2;
  assert.equal(L.calculate(m).total, 100);
});
test('separate incompatible units even for the same ingredient', () => {
  const { m, g } = fixture();
  assert.equal(L.findGood(m, ' MILK ', 'l'), g);
  assert.notEqual(L.product(m, 'Milk', 'g', 100, 30).id, g.id);
  assert.throws(() => L.convert(3, 'cup', 'kg'));
  assert.equal(L.convert(1, 'dozen', 'pc'), 12);
  assert.equal(L.convert(1, 'bunch', 'Bunch'), 1);
});
test('loose rates and inventory never charge for unused packs', () => {
  const { m, g } = fixture();
  g.stock = 50;
  g.loose = true;
  const c = L.calculate(m);
  assert.equal(c.usage, 30);
  assert.equal(c.total, 25);
  assert.equal(c.lines[0].amount, 250);
  g.stock = 400;
  assert.equal(L.calculate(m).lines.length, 0);
});
test('unknown and zero prices remain distinct', () => {
  const { m, g } = fixture();
  g.price = null;
  assert.equal(L.calculate(m).unpriced, 1);
  g.price = 0;
  assert.equal(L.calculate(m).unpriced, 0);
});
test('removing a recipe preserves purchases and exposes surplus', () => {
  const { m, g, s } = fixture();
  m.records.push({ gid: g.id, amount: 1000, paid: 94, stop: '' });
  m.guests = 16;
  const c = L.calculate(m);
  assert.equal(c.total, 194);
  assert.equal(c.lines[0].short, 200);
  s.recipes = [];
  const after = L.calculate(m);
  assert.equal(after.total, 94);
  assert.equal(after.extra[0].qty, 1000);
});
test('a quote uses the selected stop’s pack size and price', () => {
  const { m, g } = fixture();
  m.stops.push(
    { id: 'b', date: '2027-05-01', time: '10:00' },
    { id: 'a', date: '2027-05-01', time: '08:30' },
  );
  g.quotes.push({ stop: 'a', price: 28, pack: 200, loose: false });
  g.stop = 'a';
  assert.equal(L.calculate(m).total, 56);
  const [first] = L.schedule(m);
  assert.equal(first.id, 'a');
  L.removeVisit(m, first);
  assert.equal(g.stop, '');
  assert.equal(g.quotes.length, 0);
  assert.equal(L.calculate(m).total, 100);
});
test('saved recipes and menu copies do not carry shopping history or mutate the original', () => {
  const { m, g, r } = fixture();
  g.stock = 60;
  m.records.push({ gid: g.id, amount: 1000, paid: 95 });
  const copy = L.copyMenu(m, 'Friday');
  copy.goods[0].price = 35;
  assert.equal(g.price, 100);
  assert.equal(copy.records.length, 0);
  assert.equal(copy.goods[0].stock, 0);
  const other = L.menu('Dinner', 6, '', 'USD');
  L.recall(other, L.saveRecipe(m, r));
  assert.equal(other.goods[0].price, null);
});
test('distance is available only for two coordinates', () => {
  const a = { lat: 14, lng: 121 };
  assert.equal(L.distance(a, null), null);
  assert.equal(L.distance(a, a), 0);
  assert.ok(Math.abs(L.distance(a, { lat: 15, lng: 121 }) - 111.195) < 0.01);
});
