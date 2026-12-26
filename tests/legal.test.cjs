const { test } = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const fs = require('node:fs');
const path = require('node:path');
const base = path.resolve(__dirname, '../public');
const contents = (file) => fs.readFileSync(path.join(base, file), 'utf8');
const next = () => new Promise((resolve) => setImmediate(resolve));
function page(name, respond = () => ({}), prepare = () => {}, host = 'example.test') {
  const source = contents(name + '.html');
  const dom = new JSDOM(source, {
    url: 'https://' + host + '/' + name + '.html',
    runScripts: 'outside-only',
  });
  const w = dom.window;
  const events = [];
  const errors = [];
  w.sessionStorage.setItem('tt-local', '1');
  w.structuredClone = structuredClone;
  w.scrollTo = () => {};
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.HTMLDialogElement.prototype.showModal ??= function () {
    this.open = true;
  };
  w.HTMLDialogElement.prototype.close ??= function () {
    this.open = false;
  };
  w.fetch = async (url, opts) => {
    const body = JSON.parse(opts.body);
    events.push({ url, body, credentials: opts.credentials });
    const result = respond(body);
    return { ok: !result.error, status: result.error ? 400 : 200, json: async () => result };
  };
  w.addEventListener('error', (e) => errors.push(e.message));
  const doc = w.document;
  prepare(w);
  w.eval(Array.from(doc.scripts, (s) => contents(s.getAttribute('src'))).join('\n'));
  const click = (label) => {
    const el = [...doc.querySelectorAll('button')].find(
      (el) => el.textContent.trim() === label && !el.closest('[hidden]'),
    );
    assert(el, label);
    el.click();
  };
  return {
    w,
    doc,
    events,
    click,
    close: () => {
      w.close();
      assert.deepEqual(errors, []);
    },
  };
}

test('TakalTally has accessible policies and working internal links with JS disabled', () => {
  for (const file of ['index', 'teams', 'invite', 'privacy', 'terms', 'legal', 'about', 'help']) {
    const dom = new JSDOM(contents(file + '.html'));
    const doc = dom.window.document;
    assert.match(doc.title, /TakalTally/);
    for (const url of [
      'about.html',
      'help.html',
      'privacy.html',
      'terms.html',
      'legal.html',
      'privacy.html#storage',
    ])
      assert(doc.querySelector('footer a[href="' + url + '"]'), file + ' ' + url);
    for (const el of doc.querySelectorAll('[href],[src]')) {
      const raw = el.getAttribute('href') || el.getAttribute('src');
      if (raw.startsWith('/?') || raw.startsWith('https://') || raw === '/') continue;
      const [name, hash] = raw.split('#');
      const target = name ? contents(name.split('?')[0]) : contents(file + '.html');
      if (hash) assert(target.includes('id="' + hash + '"'), file + ' → ' + raw);
    }
    dom.window.close();
  }
});

test('Guest and signup agreement is unchecked and independent from the privacy notice', async () => {
  const p = page('teams', ({ action }) =>
    action === 'session' ? { signedIn: false, publicEmail: true } : {},
  );
  await next();
  for (const option of ['Create account', 'Continue as guest']) {
    p.click(option);
    await next();
    const check = p.doc.querySelector('input[name="termsVersion"]');
    assert(check.required && !check.checked);
    assert(check.closest('label').querySelector('[href="terms.html"]'));
    assert(!check.closest('label').querySelector('[href="privacy.html"]'));
    assert(check.form.querySelector('[href="privacy.html"]'));
    if (option === 'Create account') {
      p.click('Sign in');
      await next();
      continue;
    }
    p.click('Start guest session');
    await next();
    assert.equal(p.events.filter((x) => x.body.action === 'guest').length, 0);
    check.click();
    p.click('Start guest session');
    await next();
    assert.deepEqual(p.events.find((x) => x.body.action === 'guest').body, {
      action: 'guest',
      payload: { termsVersion: '2026-12-24' },
    });
  }
  p.close();
});

test('Private reports send no cookies, preserve failed input and display only the receipt', async () => {
  let failed = true;
  const p = page('legal', () =>
    failed ? { error: 'Try again' } : { id: '00000000-0000-4000-8000-000000000001' },
  );
  const form = p.doc.querySelector('#rights-form');
  const input = {
    kind: 'copyright',
    email: 'test@example.invalid',
    message: 'Report a copied image.',
  };
  for (const [key, val] of Object.entries(input)) form.elements[key].value = val;
  p.click('Send private request');
  await next();
  assert.equal(p.events[0].credentials, 'omit');
  assert.deepEqual(p.events[0].body, { action: 'rightsRequest', payload: input });
  assert.equal(form.elements.message.value, input.message);
  assert(!p.doc.querySelector('#form-error').hidden);
  failed = false;
  p.click('Send private request');
  await next();
  assert(form.hidden);
  assert.equal(form.elements.message.value, '');
  assert(!p.doc.querySelector('#receipt').hidden);
  assert.equal(
    p.doc.querySelector('#reference').textContent,
    '00000000-0000-4000-8000-000000000001',
  );
  p.close();
});

test('Personal data removal requires confirmation, clears both menu versions and preserves unrelated data', async () => {
  const p = page('index', undefined, (w) => {
    w.localStorage.setItem('unrelated', 'keep');
    w.localStorage.setItem(
      'marketlist-v1',
      JSON.stringify({ version: 1, active: null, library: [], menus: [] }),
    );
  });
  p.click('＋ New costing');
  p.doc.querySelector('#fields [name=name]').value = 'Dessert';
  p.click('Create menu');
  assert.match(p.doc.title, /TakalTally/);
  p.click('Files');
  p.click('Clear local data');
  assert(p.doc.querySelector('#fields').textContent.includes('Export backup first'));
  p.click('Cancel');
  assert(p.w.localStorage.getItem('marketlist-v2'));
  p.click('Files');
  p.click('Clear local data');
  p.doc.querySelector('#form-actions button[type=submit]').click();
  assert.equal(p.w.localStorage.getItem('marketlist-v2'), null);
  assert.equal(p.w.localStorage.getItem('marketlist-v1'), null);
  assert.equal(p.w.localStorage.getItem('unrelated'), 'keep');
  assert.equal(p.events.length, 0);
  assert(p.doc.querySelector('#undo').disabled);
  assert(p.doc.querySelector('.start-costing'));
  p.close();
});

test('Backup controls work without migration prompts or automatic data transfers', async () => {
  for (const host of ['takaltally.vercel.app', 'workbook-dusky.vercel.app']) {
    const p = page('index', undefined, undefined, host);
    assert.equal(p.doc.querySelector('link[rel=canonical]').href, 'https://takaltally.vercel.app/');
    const input = p.doc.querySelector('#load');
    let opened = 0;
    input.onclick = (e) => {
      e.preventDefault();
      opened++;
    };
    assert.doesNotMatch(p.doc.body.textContent, /old site|original planner/i);
    p.click('Open a backup');
    assert.equal(opened, 1);
    p.click('＋ New costing');
    p.doc.querySelector('#fields [name=name]').value = 'Dessert';
    p.click('Create menu');
    const data = p.w.localStorage.getItem('marketlist-v2');
    assert(data);
    p.click('Files');
    const files = p.doc.querySelector('#fields').textContent;
    assert.match(files, /Export backup/);
    assert.match(files, /replaces the personal menus/);
    assert.doesNotMatch(files, /old site|original planner/i);
    p.click('Open a backup');
    assert.equal(opened, 2);
    await input.onchange({ target: { files: [{ size: data.length, text: async () => data }] } });
    assert.match(p.doc.querySelector('#modal').textContent, /Restore backup/);
    assert.equal(p.w.localStorage.getItem('marketlist-v2'), data);
    assert.equal(p.w.location.hostname, host);
    assert.equal(p.events.length, 0);
    p.close();

    const teams = page('teams', () => ({ signedIn: false }), undefined, host);
    await next();
    assert.match(teams.doc.body.textContent, /Continue as guest/);
    assert.doesNotMatch(teams.doc.body.textContent, /old site|original teams/i);
    teams.close();
  }
});

test('The illustrated lesson matches menu costs and keeps the workspace untouched', () => {
  const p = page('help');
  const L = require('../public/core.js');
  const m = L.menu('Drinks', 4),
    s = L.section('Drinks'),
    r = L.recipe('Chocolate milk', 4);
  m.sections.push(s);
  s.recipes.push(r);
  L.line(r, L.product(m, 'Chocolate milk', 'L', 1, 100), 1000, 'mL');
  for (const n of [2, 6, 8, 4]) {
    m.guests = n;
    const c = L.calculate(m);
    p.doc.querySelector('.guest-choices button[value="' + n + '"]').click();
    assert.equal(p.doc.querySelectorAll('.glasses svg').length, n);
    assert.equal(p.doc.querySelectorAll('.cartons svg').length, c.total / 100);
    const explanation = p.doc.querySelector('#explanation').textContent;
    assert(explanation.includes('₱' + c.usage));
    assert(explanation.includes('₱' + c.total));
    if (n === 6) assert.match(explanation, /500 mL left/);
  }
  const price = L.pricing(m, L.calculate(m), {
    units: 4,
    margin: 25,
    food: null,
    increment: 1,
    price: null,
    expenses: [{ label: 'Paper cup', kind: 'portion', qty: 1, rate: 5 }],
  });
  assert.equal(price.suggested, 40);
  assert(p.doc.querySelector('#selling').textContent.includes('₱' + price.suggested));
  assert.equal(p.w.localStorage.getItem('marketlist-v2'), null);
  const settings = p.doc.querySelector('footer .legal-links .cookie-settings');
  assert.equal(settings.previousElementSibling.getAttribute('href'), 'privacy.html#storage');
  p.doc.querySelector('[data-choice="essential"]').click();
  settings.click();
  assert.equal(p.doc.querySelector('#cookie-choice').hidden, false);
  p.close();
});

test('New team collects menu details inline and preserves them when switching to a copy and back', async () => {
  const p = page(
    'teams',
    ({ action }) =>
      action === 'session'
        ? { signedIn: true, teams: [], claim: [], accepted: true, requests: [] }
        : { error: 'Test stops here' },
    (w) =>
      w.localStorage.setItem('marketlist-v2', JSON.stringify({ menus: [{ name: 'My drinks' }] })),
  );
  await next();
  p.click('New team');
  await next();
  const form = p.doc.querySelector('#task');
  const controls = form.elements;
  controls.title.value = 'Kitchen';
  assert(!form.checkValidity());
  controls.name.value = 'Merienda';
  controls.guests.value = '8';
  controls.sections.value = 'Snacks, Drinks';
  assert(form.checkValidity());
  form.querySelector('[value="copy"]').click();
  assert(controls.name.matches(':disabled'));
  assert(!form.checkValidity());
  form.querySelector('[value="new"]').click();
  assert(form.checkValidity());
  p.click('Create team and menu');
  await next();
  const { title, menu } = p.events.find((e) => e.body.action === 'create').body.payload;
  assert.equal(title, 'Kitchen');
  assert.equal(menu.name, 'Merienda');
  assert.equal(menu.guests, 8);
  assert.deepEqual(
    menu.sections.map((s) => s.name),
    ['Snacks', 'Drinks'],
  );
  p.close();
});
