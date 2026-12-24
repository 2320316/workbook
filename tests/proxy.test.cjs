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
    body: { action: 'guest' },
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
    if (action === 'guest') return Response.json({ guestKey: 'a'.repeat(64) });
    assert.equal(guestKey, 'a'.repeat(64));
    return Response.json({ guest: true });
  };
  let result = await handler(
    { ...request, headers: { ...request.headers, origin: 'https://foreign.invalid' } },
    response(),
  );
  assert.equal(result.code, 403);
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
