const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const source = (file) => fs.readFileSync(__dirname + '/../public/' + file, 'utf8');
test('Confirmation links drop session fragments and require an explicit login', async () => {
  const dom = new JSDOM(source('teams.html'), {
    url: 'https://example.test/teams.html#access_token=placeholder&refresh_token=example&type=signup',
    runScripts: 'outside-only',
  });
  const { window: w } = dom;
  const requests = [];
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.HTMLDialogElement.prototype.showModal ??= function () {
    this.open = true;
  };
  w.fetch = async (url, options) => {
    requests.push(JSON.parse(options.body));
    return { ok: true, json: async () => ({ signedIn: false, publicEmail: false }) };
  };
  w.eval(source('cloud.js') + '\n' + source('teams.js'));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(w.location.hash, '');
  assert.deepEqual(requests, [{ action: 'session', payload: {} }]);
  assert.match(w.document.body.textContent, /Sign in with your password/);
  w.document.querySelector('#login button[type="button"]').click();
  await new Promise((resolve) => setImmediate(resolve));
  assert(
    w.document.getElementById('warning').hidden,
    w.document.getElementById('warning').textContent,
  );
  assert(w.document.getElementById('prompt').open);
  assert.match(w.document.getElementById('contents').textContent, /pilot testing/);
  w.close();
});
