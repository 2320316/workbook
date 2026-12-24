const { test } = require('node:test');
const assert = require('node:assert/strict');
const handler = require('../api/kitchen.js');
const project = require('../server/project.cjs');
const site = 'https://takaltally.vercel.app';
test('Account provider selection, PKCE, recovery and invitation privacy', async (t) => {
  const jar = {},
    calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const path = new URL(url).pathname;
    const body = init.body ? JSON.parse(init.body) : {};
    calls.push({ path, body });
    if (path === '/auth/v1/settings')
      return Response.json({
        external: { apple: true, azure: true, google: true, facebook: true },
      });
    if (path === '/auth/v1/recover' || path === '/auth/v1/otp') return Response.json({});
    if (path === '/functions/v1/kitchen') return Response.json({ title: 'Lunch' });
    return Response.json({
      user: { id: 'abc' },
      access_token: 'fake-access',
      expires_in: 3600,
      token_type: 'bearer',
      refresh_token: 'fake-refresh',
    });
  });
  const call = async (
    action,
    payload = {},
    host = 'takaltally.vercel.app',
    origin = 'https://' + host,
  ) => {
    const result = { status: 200, cookies: [] };
    const req = {
      method: 'POST',
      headers: { host, origin, 'content-type': 'application/json', 'x-marketlist': '1' },
      cookies: { ...jar },
      body: { action, payload },
    };
    await handler(req, {
      setHeader(k, v) {
        if (k === 'Set-Cookie') result.cookies = v;
      },
      json(v) {
        result.value = v;
      },
      status(x) {
        result.status = x;
        return this;
      },
    });
    for (const cookie of result.cookies) {
      assert.match(cookie, /; HttpOnly; Secure; SameSite=Lax; Path=\//);
      const [name, value] = cookie.split(';')[0].split('=');
      jar[name] = value;
    }
    assert.doesNotMatch(JSON.stringify(result.value), /fake-access|fake-refresh/);
    return result;
  };
  const previous = process.env.TAKALTALLY_YAHOO;
  process.env.TAKALTALLY_YAHOO = 'true';
  t.after(() => {
    if (previous === undefined) delete process.env.TAKALTALLY_YAHOO;
    else process.env.TAKALTALLY_YAHOO = previous;
  });
  assert.deepEqual((await call('providers')).value.providers, [
    'apple',
    'google',
    'azure',
    'custom:yahoo',
  ]);
  assert.deepEqual((await call('providers', {}, 'preview.invalid')).value.providers, []);
  assert.equal((await call('oauth', { provider: 'facebook' })).status, 400);
  assert.equal((await call('oauth', { provider: 'apple' }, 'preview.invalid')).status, 400);
  assert.equal(
    (await call('oauth', { provider: 'apple' }, 'takaltally.vercel.app', 'https://other.invalid'))
      .status,
    403,
  );
  assert.equal((await call('exchange', { code: 'no-cookie' })).status, 400);
  for (const provider of ['google', 'azure', 'custom:yahoo', 'apple']) {
    const response = await call('oauth', { provider, redirectTo: 'https://other.invalid' });
    const url = new URL(response.value.url);
    assert.equal(url.origin, new URL(project.url).origin);
    assert.equal(url.searchParams.get('provider'), provider);
    assert.equal(url.searchParams.get('redirect_to'), site + '/teams.html');
    assert(url.searchParams.get('code_challenge'));
    assert(jar['__Host-tt-pkce']);
  }
  assert.deepEqual((await call('exchange', { code: 'approved-code' })).value, { recovery: false });
  assert.equal(jar['__Host-tt-pkce'], '');
  assert.equal(jar['__Host-ml-access'], 'fake-access');
  const email = 'test@example.invalid';
  await call('emailLink', { email });
  assert.equal(calls.at(-1).body.create_user, false);
  await call('recover', { email });
  assert.deepEqual((await call('exchange', { code: 'recovery-code' })).value, { recovery: true });
  assert.equal((await call('emailCode', { email, code: '123' })).status, 400);
  assert.equal((await call('emailCode', { email, code: '123456' })).status, 200);
  jar['__Host-ml-guest'] = 'test-guest';
  const token = '0'.repeat(64);
  await call('previewInvite', { token, name: 'unused' });
  assert.deepEqual(calls.at(-1).body, {
    action: 'previewInvite',
    payload: { token },
    access: null,
  });
});
