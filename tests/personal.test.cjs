const { test } = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const fs = require('node:fs');
const path = require('node:path');
const database = require('./database.cjs');
const L = require('../public/core.js');
const validate = require('../public/backup.js');
const read = (f) => fs.readFileSync(path.join(__dirname, '../public', f), 'utf8');
const html = read('index.html').replace(
  /<script src="(.*?\.js)"><\/script>/g,
  (_, f) => '<script>' + read(f) + '</script>',
);
function browser(t, fetch, saved) {
  const { window: w } = new JSDOM(html, {
    url: 'https://example.test/',
    runScripts: 'dangerously',
    beforeParse(w) {
      w.sessionStorage.setItem('tt-local', '1');
      Object.assign(w, { fetch, structuredClone, TextEncoder, scrollTo() {} });
      w.HTMLDialogElement.prototype.showModal = function () {
        this.open = true;
      };
      w.HTMLDialogElement.prototype.close = function () {
        this.open = false;
      };
      Object.defineProperty(w.crypto, 'subtle', { value: crypto.subtle });
      if (saved) w.localStorage.setItem('marketlist-v2', saved);
    },
  });
  t.after(() => w.close());
  const doc = w.document;
  const hit = (label) => {
    const b = [...doc.querySelectorAll('button')].find(
      (b) =>
        !b.closest('[hidden]') &&
        (!b.closest('dialog') || b.closest('dialog').open) &&
        (b.textContent.trim() === label || b.getAttribute('aria-label') === label),
    );
    assert(b, 'Missing ' + label);
    b.click();
  };
  const submit = (name) => {
    doc.querySelector('#fields [name=name]').value = name;
    doc.querySelector('#form-actions [value=save]').click();
  };
  const state = () => JSON.parse(w.localStorage.getItem('marketlist-v2'));
  const sync = async () => {
    w.eval('clearTimeout(syncTimer)');
    await w.syncPersonal();
  };
  const connect = async () => {
    await w.syncPanel();
    hit('Turn on sync');
    await sync();
  };
  return { w, doc, hit, submit, state, sync, connect };
}
test('Tabs close independently, undo is scoped, starred and trashed costings survive reload', (t) => {
  const { hit, submit, doc, state } = browser(t);
  hit('New costing');
  submit('Afternoon tea');
  hit('Edit menu');
  submit('Tea revised');
  hit('Costing');
  hit('New costing');
  submit('Pre-plated');
  hit('Edit menu');
  submit('Buffet');
  hit('Tea revised');
  assert.equal(doc.querySelector('[data-view=cost]').getAttribute('aria-pressed'), 'true');
  hit('Undo');
  assert.deepEqual(
    state().menus.map((x) => x.name),
    ['Buffet', 'Afternoon tea'],
  );
  hit('Close Afternoon tea');
  assert.equal(doc.querySelector('h1').textContent, 'Buffet');
  hit('Close Buffet');
  assert.equal(state().menus.length, 2);
  hit('Star Afternoon tea');
  hit('Starred');
  assert.equal(doc.querySelectorAll('.project-row').length, 1);
  hit('Options for Afternoon tea');
  hit('Move to trash');
  hit('Move to trash');
  const next = browser(t, undefined, JSON.stringify(state()));
  next.hit('Trash');
  next.hit('Restore');
  next.hit('All files');
  next.hit('Grid');
  assert.equal(next.doc.querySelectorAll('.grid .project-row').length, 2);
  const input = next.doc.querySelector('#file-search');
  input.value = 'tea';
  input.dispatchEvent(new next.w.Event('input'));
  assert.equal(next.doc.querySelector('.file-name').textContent, 'Afternoon tea');
  next.hit('Afternoon tea');
  assert.equal(next.doc.querySelector('h1').textContent, 'Afternoon tea');
});
test('Two browsers round-trip through the kitchen transaction, including offline conflicts and deletion', async (t) => {
  const db = await database();
  t.after(() => db.close());
  const { run } = await import('../supabase/functions/kitchen/actions.mjs');
  const identity = {
    id: crypto.randomUUID(),
    sid: crypto.randomUUID(),
    confirmed: true,
    email: 'sync@example.invalid',
    aal: 'aal1',
  };
  await db.query('insert into auth.users values($1,now())', [identity.id]);
  await db.query('insert into auth.sessions values($1,$2)', [identity.sid, identity.id]);
  const call = (action, payload) =>
    db.transaction((tx) =>
      run(
        async (s, ...args) => (await tx.query(s, args)).rows,
        identity,
        null,
        action,
        payload,
        L,
        validate,
      ),
    );
  await call('acceptTerms', { termsVersion: '2026-12-24' });
  let online = true,
    requests = 0;
  async function fetch(url, { body }) {
    requests++;
    if (!online) throw Error('offline');
    const { action, payload } = JSON.parse(body);
    const result = await call(action, payload);
    return { ok: true, json: async () => result };
  }
  const a = browser(t, fetch),
    b = browser(t, fetch);
  a.hit('New costing');
  a.submit('Tea');
  assert.equal(requests, 0);
  await a.connect();
  assert.equal(a.state().sync.revision, 1);
  await b.connect();
  assert.equal(b.state().menus.length, 1);
  b.hit('Tea');
  online = false;
  a.hit('Edit menu');
  a.submit('Tea A');
  await a.sync();
  assert.equal(a.state().sync.pending, true);
  b.hit('Edit menu');
  b.submit('Tea B');
  online = true;
  await b.sync();
  await a.sync();
  await b.sync();
  assert.deepEqual(
    b
      .state()
      .menus.map((x) => x.name)
      .sort(),
    ['Tea A (local copy)', 'Tea B'],
  );
  b.hit('All files');
  b.hit('Options for Tea B');
  b.hit('Move to trash');
  b.hit('Move to trash');
  await b.sync();
  await a.sync();
  assert(a.state().menus.find((x) => x.name === 'Tea B').trashedAt);
  b.hit('Trash');
  b.hit('Delete forever');
  b.hit('Delete permanently');
  await b.sync();
  await a.sync();
  assert.equal(a.state().menus.length, 1);
  assert.equal(a.state().sync.pending, false);
  await a.w.syncPanel();
  a.hit('Turn off sync');
  assert.equal(a.state().sync, undefined);
  const count = requests;
  a.hit('All files');
  a.hit('New costing');
  a.submit('Dinner');
  await a.sync();
  assert.equal(requests, count);
});

test('An exported costing imports independently and never enables sync', async (t) => {
  const { hit, submit, w, doc, state } = browser(t);
  hit('New costing');
  submit('Dinner');
  hit('All files');
  let data;
  w.download = (raw) => (data = JSON.parse(raw));
  hit('Options for Dinner');
  hit('Export file');
  assert.equal(data.kind, 'costing');
  assert.equal(data.sync, undefined);
  data.sync = { owner: 'untrusted', revision: 1, base: {} };
  await w.importFile({
    target: { files: [{ size: 100, text: async () => JSON.stringify(data) }] },
  });
  hit('Import costing');
  assert.equal(state().menus.length, 2);
  assert.notEqual(state().menus[0].id, state().menus[1].id);
  assert.equal(state().sync, undefined);
  assert.equal(doc.querySelector('h1').textContent, 'Dinner');
});
