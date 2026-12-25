const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const read = (name) => fs.readFileSync(path.join(__dirname, '../public', name), 'utf8');
const loader = read('analytics.js');
const site = 'https://takaltally.vercel.app';
const legacy = 'https://workbook-dusky.vercel.app';

function visit(t, url, signals = {}, referrer, consent = 'allow') {
  const { window } = new JSDOM('', { url, referrer, runScripts: 'outside-only' });
  t.after(() => window.close());
  for (const [name, value] of Object.entries(signals))
    Object.defineProperty(window.navigator, name, { value });
  if (consent && url.startsWith('http'))
    window.localStorage.setItem('tt-analytics-choice', consent);
  window.eval(loader);
  return window;
}

test('Each page loads the local analytics guard once, before Teams can clean the URL', () => {
  for (const name of ['index', 'teams', 'privacy', 'terms', 'legal']) {
    const { window } = new JSDOM(read(name + '.html'));
    const scripts = Array.from(window.document.scripts, (s) => s.getAttribute('src'));
    assert.equal(scripts.filter((src) => src === 'analytics.js').length, 1, name);
    assert(
      scripts.every((src) => src && !src.includes('/_vercel/')),
      name,
    );
    if (name === 'teams') assert(scripts.indexOf('analytics.js') < scripts.indexOf('teams.js'));
    window.close();
  }
});

test('Analytics needs only same-origin scripts and connections', () => {
  const headers = require('../vercel.json').headers.find((rule) => rule.source === '/(.*)').headers;
  const csp = headers.find((header) => header.key === 'Content-Security-Policy').value;
  const policy = Object.fromEntries(
    csp.split(';').map((part) => {
      const [name, ...sources] = part.trim().split(/\s+/);
      return [name, sources];
    }),
  );
  assert.deepEqual(policy['script-src'] ?? policy['default-src'], ["'self'"]);
  assert.deepEqual(policy['connect-src'] ?? policy['default-src'], ["'self'"]);
});

test('Both production sites queue only canonical page views before loading the SDK', (t) => {
  for (const origin of [site, legacy]) {
    for (const page of [
      '/',
      '/index.html',
      '/teams.html',
      '/privacy.html',
      '/terms.html',
      '/legal.html',
    ]) {
      const url = origin + page;
      const w = visit(
        t,
        page === '/teams.html' ? url : url + '?source=test#details',
        {},
        'https://github.com/',
      );
      w.eval(loader);
      assert.equal(w.document.scripts.length, 1);
      const script = w.document.scripts[0];
      assert.equal(script.src, origin + '/_vercel/insights/script.js');
      assert.equal(script.async, true);
      assert.equal(script.referrerPolicy, 'no-referrer');
      assert.equal(w.vaq.length, 1);
      const [action, filter] = w.vaq[0];
      assert.equal(action, 'beforeSend');
      const view = filter({ type: 'pageview', url: w.location.href, payload: { menu: 'private' } });
      assert.deepEqual(
        { ...view },
        { type: 'pageview', url: page === '/index.html' ? origin + '/' : url },
      );
      assert.equal(filter({ type: 'event', payload: { name: 'private' } }), null);
    }
  }
});

test('Team links, detailed referrers, unknown pages and non-production hosts never load the SDK', (t) => {
  for (const url of [
    site + '/?team=private',
    site + '/?code=private',
    site + '/#invite=private',
    site + '/join#invite=private',
    site + '/#access_token=private',
    legacy + '/index.html?%74eam=private',
    site + '/teams.html#invite=private',
    site + '/teams.html#access_token=private',
    site + '/teams.html?open=private',
    site + '/teams.html?code=private',
    site + '/unknown',
    'https://workbook-preview.vercel.app/',
    'http://localhost:3000/',
    'http://takaltally.vercel.app/',
    'file:///index.html',
  ]) {
    assert.equal(visit(t, url).document.scripts.length, 0, url);
  }
  for (const referrer of [site + '/?team=private', 'https://example.org/private']) {
    assert.equal(visit(t, site, {}, referrer).document.scripts.length, 0);
  }
});

test('Global Privacy Control and Do Not Track each disable analytics', (t) => {
  for (const signals of [{ globalPrivacyControl: true }, { doNotTrack: '1' }]) {
    const w = visit(t, site, signals);
    assert.equal(w.document.scripts.length, 0);
    assert.equal(w.va, undefined);
  }
});

test('No analytics before consent. Decline persists and withdrawal stops page views', (t) => {
  const w = visit(t, site, {}, undefined, null);
  const choose = (value) => w.document.querySelector('[data-choice="' + value + '"]').click();
  assert.equal(w.document.scripts.length, 0);
  choose('essential');
  assert.equal(w.localStorage.getItem('tt-analytics-choice'), 'essential');
  assert.equal(w.document.scripts.length, 0);
  choose('allow');
  assert.equal(w.document.scripts.length, 1);
  const filter = w.vaq[0][1];
  assert.ok(filter({ type: 'pageview' }));
  choose('essential');
  assert.equal(filter({ type: 'pageview' }), null);
  const p = visit(t, site + '/teams.html#invite=private', {}, undefined, null);
  p.history.replaceState({}, '', '/teams.html');
  p.document.querySelector('[data-choice="allow"]').click();
  assert.equal(p.document.scripts.length, 0);
});
