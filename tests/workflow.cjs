const { JSDOM } = require('jsdom'),
  assert = require('node:assert/strict'),
  fs = require('fs');
const root = require('node:path').resolve(__dirname, '../public') + '/';
const html = process.argv[2]
  ? fs.readFileSync(process.argv[2], 'utf8')
  : fs
      .readFileSync(root + 'index.html', 'utf8')
      .replace(
        /<script src="(.*?\.js)"><\/script>/g,
        (_, f) => '<script>' + fs.readFileSync(root + f, 'utf8') + '</script>',
      );
let errors = [];
function launch(saved) {
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    url: 'https://example.test/',
    beforeParse(w) {
      w.structuredClone = structuredClone;
      w.scrollTo = () => {};
      if (saved) w.localStorage.setItem('marketlist-v1', saved);
      w.addEventListener('error', (e) => {
        errors.push(e.error);
        console.error(e.error);
      });
      const D = w.HTMLDialogElement.prototype;
      if (!D.showModal)
        D.showModal = function () {
          this.open = true;
        };
      if (!D.close)
        D.close = function () {
          this.open = false;
        };
    },
  });
  return dom;
}
const dom = launch(),
  win = dom.window,
  doc = win.document;
const $ = (s) => doc.querySelector(s),
  all = (s) => [...doc.querySelectorAll(s)],
  state = () => JSON.parse(win.localStorage.getItem('marketlist-v1')),
  m = () => state().menus.find((m) => m.id === state().active);
const hit = (text, scope = doc) => {
  const b = [...scope.querySelectorAll('button')].find(
    (b) =>
      (b.getAttribute('aria-label') === text || b.textContent.trim() === text) &&
      !b.closest('[hidden]') &&
      (!b.closest('dialog') || b.closest('dialog').open),
  );
  assert.ok(b, 'Button not found ' + text);
  b.click();
  assert.deepEqual(errors, []);
};
const set = (field, val) => {
  assert.ok(field);
  field.value = String(val);
  field.dispatchEvent(new win.Event('input', { bubbles: true }));
  field.dispatchEvent(new win.Event('change', { bubbles: true }));
};
const enter = (fields, f = $('#form')) => {
  for (const [k, v] of Object.entries(fields)) set(f.elements.namedItem(k), v);
};
function submit(fields = {}) {
  assert.ok($('#modal').open, 'Dialog should be open');
  enter(fields);
  const form = $('#form');
  assert.ok(
    form.checkValidity(),
    [...form.elements]
      .filter((y) => y.validity && !y.validity.valid)
      .map((y) => y.name + ' ' + y.value + ' ' + y.validationMessage)
      .join(' '),
  );
  $('#form-actions [value=save]').click();
  assert.deepEqual(errors, []);
  assert.ok($('#error').hidden, $('#error').textContent);
}
const total = () => $('.figures strong').textContent;
assert.equal($('h1').textContent, 'Plan a menu');
const icon = $('link[rel="icon"][type="image/svg+xml"]').getAttribute('href');
assert.equal($('.mark').getAttribute('src'), icon);
for (const url of [icon, $('.sheet img').getAttribute('src')]) {
  if (process.argv[2]) assert.ok(url.startsWith('data:image/'));
  else assert.ok(fs.statSync(root + url).size > 0);
}
enter(
  { name: 'Brunch <12>', guests: 10, sections: 'Soup, Main dishes, Warm drinks' },
  $('#first-menu'),
);
hit('Create menu');
assert.equal($('h1').textContent, 'Brunch <12>');
assert.equal(all('.section').length, 3);
hit('Add recipe');
submit({ name: 'Vegetable soup', base: 5 });
submit({ ingredient: 'Potatoes', qty: 300, unit: 'g', buyUnit: 'kg', pack: 1, price: 90 });
assert.equal(m().goods[0].unit, 'kg');
assert.match($('.recipe').textContent, /600 g/);
hit('Add recipe', all('.section')[1]);
submit({ name: 'Rice bowl', base: 10 });
submit({ ingredient: 'potatoes', qty: 0.3, unit: 'kg' });
assert.equal(m().goods.length, 1);
assert.equal($('.summary .big').textContent, '₱81.00');
hit('Shopper');
assert.equal(total(), '₱90.00');
assert.equal(all('.purchase').length, 1);
hit('Set area');
submit({ area: 'City center' });
assert.ok($('.links a').href.includes('City%20center'));
hit('Add stop');
submit({ store: 'Store A', address: 'Block 1', date: '2027-01-23', time: '09:30', minutes: 30 });
hit('Add stop');
submit({ store: 'Store B', date: '2027-01-24', time: '10:10', minutes: 40 });
assert.equal(all('.day').length, 2);
set($('.assign select'), m().stops[0].id);
hit('Shop at Store A');
assert.equal($('#filter-stop').value, m().stops[0].id);
assert.equal(all('.purchase:not([hidden])').length, 1);
set($('#find-item'), 'vegetable soup');
assert.equal(all('.purchase:not([hidden])').length, 1);
set($('#find-item'), 'tomato');
assert.equal(all('.purchase:not([hidden])').length, 0);
assert.ok(!$('#no-matches').hidden);
hit('Clear filters');
assert.equal(all('.purchase:not([hidden])').length, 1);
set($('#filter-stop'), '+');
assert.equal(all('.purchase:not([hidden])').length, 0);
hit('Clear filters');
hit('Itinerary (2)');
assert.equal(doc.activeElement.id, 'visits');
hit('Shopping list');
assert.equal(doc.activeElement.id, 'checklist');
hit('Store price');
submit({ price: 80 });
assert.equal(total(), '₱80.00');
set($('.assign select'), m().stops[1].id);
assert.equal(total(), '₱90.00');
hit('Move earlier');
assert.equal($('.visit h3').textContent, 'Store B');
hit('Record purchase of Potatoes');
submit({ paid: 88 });
assert.equal(total(), '₱88.00');
hit('Menu');
hit('Edit menu');
submit({ guests: 20 });
hit('Shopper');
assert.equal(total(), '₱178.00');
hit('Edit stop Store A');
submit({ date: '2027-01-23', time: '09:45' });
assert.match($('.itinerary').textContent, /overlaps/);
hit('Menu');
hit('Save to library');
assert.equal(state().library.length, 1);
hit('Remove section Soup');
submit({ dest: m().sections[1].id });
assert.equal(m().sections.length, 2);
assert.equal(m().sections[0].recipes.length, 2);
hit('Remove recipe');
submit();
assert.equal(m().sections[0].recipes.length, 1);
hit('Undo');
assert.equal(m().sections[0].recipes.length, 2);
hit('New menu');
submit({ name: 'Vegetarian buffet', guests: 15 });
assert.equal(all('.section').length, 0);
hit('Add recipe');
set($('#fields select[name=saved]'), state().library[0].id);
submit();
assert.equal(m().sections[0].recipes[0].name, 'Vegetable soup');
hit('Add ingredient');
submit({ ingredient: 'Potatoes', qty: 1, unit: 'pc', pack: 1, price: '' });
assert.equal(m().goods.length, 2);
hit('Shopper');
assert.match($('main').textContent, /without a price/);
hit('All menus');
hit('Duplicate');
submit({ name: 'Buffet copy' });
assert.equal(state().menus.length, 3);
assert.equal(m().records.length, 0);
hit('All menus');
hit('Filipino lunch');
assert.equal(all('.section').length, 3);
hit('All menus');
hit('Pasta night');
assert.equal(all('.section').length, 2);
hit('Shopper');
hit('Add stop');
submit({ store: 'Pinned branch', lat: '14.0001', lng: '121.0001', time: '14:20' });
Object.defineProperty(win.navigator, 'geolocation', {
  value: {
    getCurrentPosition(cb) {
      cb({ coords: { latitude: 14, longitude: 121 } });
    },
  },
});
hit('Use my location');
assert.match($('.links a').href, /14.0000%2C121.0000/);
hit('Nearest pinned store · Pinned branch');
assert.ok(m().goods.every((g) => g.stop === m().stops[0].id));
hit('Clear location');
assert.doesNotMatch($('.links a').href, /14.0000/);
assert.equal(m().area, '');
hit('Menu');
const db = state();
assert.equal(db.menus.length, 5);
const copy = launch(JSON.stringify(db));
assert.equal(copy.window.document.querySelector('h1').textContent, 'Pasta night · Sample');
assert.deepEqual(errors, []);
copy.window.close();
win.close();
console.log(
  'Passed multi-menu, edit, recipe reuse, ingredient matching, pricing, GPS fallback, itinerary, receipt, history and reload checks.',
);
