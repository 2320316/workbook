const { test } = require('node:test');
const assert = require('node:assert/strict');
const handler = require('../api/kitchen');
test('The same-origin proxy keeps guest credentials out of JSON', async (t) => {
  const original = global.fetch;
  t.after(() => (global.fetch = original));
  const request = {
    method: 'POST',
    headers: {
      host: 'example.test',
      origin: 'https://example.test',
      'content-type': 'application/json',
      'x-marketlist': '1',
    },
    body: { action: 'guest', payload: { termsVersion: '2026-12-24' } },
  };
  function response() {
    return {
      headers: {},
      setHeader(k, v) {
        this.headers[k] = v;
      },
      status(s) {
        this.code = s;
        return this;
      },
      json(v) {
        this.body = v;
        return this;
      },
    };
  }
  let calls = 0;
  global.fetch = async (url, init) => {
    calls++;
    assert.match(url, /\/functions\/v1\/kitchen$/);
    const { action, guestKey, access } = JSON.parse(init.body);
    assert(!access);
    if (action === 'guest') {
      assert.equal(JSON.parse(init.body).payload.termsVersion, '2026-12-24');
      return Response.json({ guestKey: 'a'.repeat(64) });
    }
    assert.equal(guestKey, 'a'.repeat(64));
    return Response.json({ guest: true });
  };
  let result = await handler(
    { ...request, headers: { ...request.headers, origin: 'https://foreign.invalid' } },
    response(),
  );
  assert.equal(result.code, 403);
  assert.equal(calls, 0);
  for (const action of ['register', 'guest', 'acceptTerms']) {
    assert.equal(
      (
        await handler(
          { ...request, body: { action, payload: { termsVersion: 'old' } } },
          response(),
        )
      ).code,
      400,
    );
  }
  assert.equal(calls, 0);
  result = await handler(request, response());
  assert.deepEqual(result.body, {});
  const cookie = result.headers['Set-Cookie'][0];
  for (const item of ['__Host-', 'HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/'])
    assert(cookie.includes(item));
  const [name, value] = cookie.split(';')[0].split('=');
  result = await handler(
    {
      ...request,
      body: { action: 'session', access: 'attacker', guestKey: 'attacker' },
      cookies: { [name]: value },
    },
    response(),
  );
  assert.equal(result.body.guest, true);
  assert.equal(result.body.publicEmail, process.env.WORKBOOK_PUBLIC_EMAIL === 'true');
  assert(!result.body.guestKey);
  assert.equal(calls, 2);
});

test('The private form forwards only request details even when a session cookie is present', async (t) => {
  const original = global.fetch;
  t.after(() => (global.fetch = original));
  const form = {
    kind: 'correction',
    email: 'cook@example.invalid',
    message: 'Please correct my display name.',
  };
  let forwarded;
  global.fetch = async (url, init) => {
    forwarded = JSON.parse(init.body);
    return Response.json({ id: 'private-receipt' });
  };
  const headers = {};
  const res = {
    setHeader(k, v) {
      headers[k] = v;
    },
    status(code) {
      this.code = code;
      return this;
    },
    json(body) {
      return body;
    },
  };
  const result = await handler(
    {
      method: 'POST',
      headers: {
        origin: 'https://takaltally.vercel.app',
        host: 'takaltally.vercel.app',
        'x-marketlist': '1',
        'content-type': 'application/json',
      },
      cookies: {
        '__Host-ml-guest': 'a'.repeat(64),
        '__Host-ml-access': 'session',
        '__Host-ml-refresh': 'refresh',
      },
      body: {
        action: 'rightsRequest',
        payload: { ...form, access: 'untrusted', person: 'not permitted' },
      },
    },
    res,
  );
  assert.deepEqual(forwarded, { action: 'rightsRequest', payload: form, access: null });
  assert.deepEqual(result, { id: 'private-receipt' });
  assert.equal(headers['Set-Cookie'], undefined);
  assert.match(headers['Cache-Control'], /no-store/);
});

test('Signup requests a return to the original production address and never to an arbitrary preview', async (t) => {
  const original = global.fetch;
  t.after(() => (global.fetch = original));
  const targets = [];
  global.fetch = async (url, init) => {
    targets.push(new URL(url).searchParams.get('redirect_to'));
    return Response.json({ id: 'sample', identities: [] });
  };
  for (const host of [
    'takaltally.vercel.app',
    'workbook-dusky.vercel.app',
    'preview.example.invalid',
  ]) {
    const result = await handler(
      {
        method: 'POST',
        headers: {
          host,
          origin: 'https://' + host,
          'x-marketlist': '1',
          'content-type': 'application/json',
        },
        body: {
          action: 'register',
          payload: {
            termsVersion: '2026-12-24',
            email: 'demo@example.invalid',
            password: 'mock-login-only',
            emailRedirectTo: 'https://bad.invalid/',
          },
        },
      },
      {
        setHeader() {},
        status(code) {
          this.code = code;
          return this;
        },
        json(body) {
          return body;
        },
      },
    );
    assert.deepEqual(result, { verification: true });
  }
  assert.deepEqual(targets, [
    'https://takaltally.vercel.app/teams.html',
    'https://workbook-dusky.vercel.app/teams.html',
    null,
  ]);
});
