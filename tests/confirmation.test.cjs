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
  w.eval(['cloud.js', 'entry.js', 'invitations.js', 'share.js', 'teams.js'].map(source).join('\n'));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(w.location.hash, '');
  assert.deepEqual(requests, [
    { action: 'session', payload: {} },
    { action: 'providers', payload: {} },
  ]);
  assert.match(w.document.body.textContent, /Sign in with your password/);
  w.document.querySelector('#login button[data-go=register]').click();
  await new Promise((resolve) => setImmediate(resolve));
  assert(
    w.document.getElementById('warning').hidden,
    w.document.getElementById('warning').textContent,
  );

  assert.match(w.document.getElementById('login').textContent, /pilot testing/);
  w.close();
});

test('Invitations survive Apple sign-in, preview safely and wait for a nickname', async (t) => {
  const token = 'a'.repeat(64);
  const { window: w } = new JSDOM(source('invite.html'), {
    url: 'https://takaltally.vercel.app/join#invite=' + token,
    runScripts: 'outside-only',
  });
  t.after(() => w.close());
  const actions = [];
  const scripts = ['cloud.js', 'entry.js', 'invitations.js', 'share.js', 'teams.js']
    .map(source)
    .join('\n');
  const setup = (page, signedIn) => {
    page.HTMLElement.prototype.scrollIntoView = () => {};
    page.fetch = async (url, options) => {
      const { action, payload } = JSON.parse(options.body);
      actions.push(action);
      if (action === 'previewInvite') assert.equal(payload.token, token);
      return {
        ok: true,
        json: async () =>
          ({
            providers: { providers: ['apple', 'google', 'custom:yahoo', 'azure', 'unknown'] },
            session: { signedIn, accepted: true, teams: [] },
            previewInvite: {
              title: 'Class <A>',
              access: 'shopper',
              expires: '2026-12-25T01:00:00Z',
              approval: false,
            },
            exchange: { recovery: false },
          })[action],
      };
    };
    page.eval(scripts);
  };
  setup(w, false);
  await new Promise(setImmediate);
  assert.equal(w.location.hash, '');
  assert.equal(w.location.pathname, '/join');
  assert.equal(w.document.querySelector('.invitation-details h2').textContent, 'Class <A>');
  assert.equal(w.document.querySelector('[data-provider=apple]').textContent, 'Sign in with Apple');
  assert.equal(w.document.querySelectorAll('[data-provider]').length, 4);
  assert.equal(w.document.querySelector('#guest-start').textContent, 'Join as guest');
  assert.equal(w.sessionStorage.getItem('tt-invitation'), token);
  const { window: returned } = new JSDOM(source('teams.html'), {
    url: 'https://takaltally.vercel.app/teams.html?code=mock-code',
    runScripts: 'outside-only',
  });
  t.after(() => returned.close());
  returned.sessionStorage.setItem('tt-invitation', w.sessionStorage.getItem('tt-invitation'));
  setup(returned, true);
  await new Promise(setImmediate);
  assert.equal(returned.location.search, '');
  assert.equal(
    returned.document.querySelector('#join-confirm [name=nickname]').placeholder,
    'e.g. Nadine',
  );
  assert.deepEqual(actions, [
    'previewInvite',
    'session',
    'providers',
    'exchange',
    'previewInvite',
    'session',
  ]);
});

test('The website and invitation have separate public previews and local image assets', () => {
  for (const [page, path] of [
    ['index.html', '/'],
    ['invite.html', '/join'],
  ]) {
    const { window: w } = new JSDOM(source(page));
    const meta = (name) =>
      w.document.querySelector('meta[property="' + name + '"],meta[name="' + name + '"]').content;
    assert.equal(meta('og:url'), 'https://takaltally.vercel.app' + path);
    assert.equal(meta('twitter:card'), 'summary_large_image');
    const img = new URL(meta('og:image'));
    assert.equal(img.href, meta('twitter:image'));
    assert.equal(img.pathname, path === '/' ? '/site-preview.jpg' : '/invite-preview.jpg');
    assert(fs.existsSync(__dirname + '/../public' + img.pathname));
    w.close();
  }
});

test('Google stays visible on sign-in and signup with an unavailable provider', async (t) => {
  const { window: w } = new JSDOM(source('teams.html'), {
    url: 'https://takaltally.vercel.app/teams.html',
    runScripts: 'outside-only',
  });
  t.after(() => w.close());
  const calls = [];
  w.fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    calls.push(body);
    if (body.action === 'oauth')
      return { ok: false, status: 400, json: async () => ({ error: 'Unavailable' }) };
    return {
      ok: true,
      json: async () => (body.action === 'providers' ? { providers: [] } : { signedIn: false }),
    };
  };
  w.eval(['cloud.js', 'entry.js', 'invitations.js', 'share.js', 'teams.js'].map(source).join('\n'));
  await new Promise(setImmediate);
  const get = (s) => w.document.querySelector(s);
  const google = () => get('button[data-provider=google]');
  assert.equal(google().textContent, 'Continue with Google');
  assert.equal(google().type, 'button');
  assert.match(get('#google-status').textContent, /unavailable/);
  get('[data-go=register]').click();
  assert.equal(google().textContent, 'Continue with Google');
  get('[name=email]').value = 'member@example.invalid';
  google().click();
  await new Promise(setImmediate);
  assert.deepEqual(calls.at(-1), { action: 'oauth', payload: { provider: 'google' } });
  assert.match(get('#google-status').textContent, /Use email or continue as a guest/);
  assert.equal(get('[name=email]').value, 'member@example.invalid');
  assert.equal(get('#guest-start').disabled, false);
  assert.equal(get('#login [type=submit]').disabled, false);
  assert.equal(get('[name=termsVersion]').checked, false);
});

test('Google uses the gateway once and a canceled sign-in preserves the invitation', async (t) => {
  const { window: w } = new JSDOM(source('invite.html'), {
    url: 'https://takaltally.vercel.app/teams.html?error=access_denied',
    runScripts: 'outside-only',
  });
  t.after(() => w.close());
  const token = 'd'.repeat(64);
  w.sessionStorage.setItem('tt-invitation', token);
  const calls = [];
  w.fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    calls.push(body);
    const responses = {
      session: { signedIn: false },
      providers: { providers: ['google'] },
      previewInvite: { title: 'Tea', access: 'viewer', expires: '2027-01-01T01:00:00Z' },
      oauth: { url: '#test-provider-redirect' },
    };
    return { ok: true, json: async () => responses[body.action] };
  };
  w.eval(['cloud.js', 'entry.js', 'invitations.js', 'share.js', 'teams.js'].map(source).join('\n'));
  await new Promise(setImmediate);
  assert.equal(w.location.search, '');
  assert.equal(w.location.pathname, '/join');
  assert.equal(w.document.querySelector('.invitation-details h2').textContent, 'Tea');
  assert.equal(w.document.querySelectorAll('button[data-provider=google]').length, 1);
  const google = w.document.querySelector('button[data-provider=google]');
  google.click();
  google.click();
  await new Promise(setImmediate);
  assert.deepEqual(
    calls.filter((c) => c.action === 'oauth'),
    [{ action: 'oauth', payload: { provider: 'google' } }],
  );
  assert.equal(w.location.hash, '#test-provider-redirect');
  assert.equal(w.sessionStorage.getItem('tt-invitation'), token);
});
