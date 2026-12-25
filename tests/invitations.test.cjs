const { test } = require('node:test');
const assert = require('node:assert/strict');
const database = require('./database.cjs');
const L = require('../public/core.js');
const validate = require('../public/backup.js');
test('Private previews, replacement, group limits, approval and revocation', async (t) => {
  const db = await database();
  t.after(() => db.close());
  const { run } = await import('../supabase/functions/kitchen/actions.mjs');
  const call = (guest, action, payload = {}) =>
    db.transaction((tx) =>
      run(
        async (s, ...args) => (await tx.query(s, args)).rows,
        null,
        guest?.guestKey,
        action,
        payload,
        L,
        validate,
      ),
    );
  const guest = () => call(null, 'guest', { termsVersion: '2026-12-24' });
  const blocked = (promise, status) => assert.rejects(promise, (e) => e.status === status);
  const owner = await guest(),
    one = await guest(),
    two = await guest(),
    three = await guest();
  const { id: team } = await call(owner, 'create', {
    title: 'Afternoon Tea',
    menu: L.menu('Private menu', 12),
  });
  const invite = (overrides = {}) =>
    call(owner, 'invite', { team, access: 'viewer', ...overrides });
  const roster = () => call(owner, 'roster', { team });
  const preview = (token) => call(null, 'previewInvite', { token });
  const join = (g, link, nickname = 'Nadine') => call(g, 'join', { token: link.token, nickname });
  const resolve = (g, r, accept) =>
    call(g, 'resolveRequest', { team, person: r.person, digest: r.invite, accept });
  await blocked(preview('invalid'), 400);
  for (const seats of [-1, 101, 1.1, '2']) await blocked(invite({ seats }), 400);
  const first = await invite();
  const info = await preview(first.token);
  assert.deepEqual(Object.keys(info).sort(), ['access', 'approval', 'expires', 'title']);
  assert.equal(info.title, 'Afternoon Tea');
  assert.deepEqual(await preview(first.token), info);
  assert.equal((await roster()).members.length, 0);
  const group = await invite({ seats: 2, replace: first.digest, access: 'shopper' });
  await blocked(preview(first.token), 410);
  await blocked(join(one, first), 409);
  await blocked(invite({ replace: first.digest }), 409);
  assert.equal((await preview(group.token)).approval, true);
  assert.equal((await join(one, group)).pending, true);
  await blocked(join(one, group), 409);
  await blocked(call(one, 'load', { team }), 403);
  await join(two, group, 'Second');
  await blocked(preview(group.token), 410);
  await blocked(join(three, group), 409);
  assert.equal((await call(owner, 'session')).requests[0].waiting, 2);
  assert.equal((await call(one, 'session')).requests.length, 0);
  const { requests } = await roster();
  const r = requests.find((x) => x.nickname === 'Nadine');
  await blocked(resolve(two, r, true), 403);
  assert.equal((await roster()).members.length, 0);
  await resolve(owner, r, true);
  assert.equal((await roster()).members[0].invite, group.digest);
  assert.equal((await call(one, 'load', { team })).access, 'shopper');
  await blocked(resolve(owner, r, true), 409);
  const other = requests.find((x) => x !== r);
  await blocked(resolve(one, other, true), 403);
  await resolve(owner, other, false);
  await blocked(call(two, 'load', { team }), 403);
  await join(three, group);
  await call(owner, 'revoke', { team, digest: group.digest });
  assert.equal((await roster()).requests.length, 0);
  await blocked(preview(group.token), 410);
  assert.equal((await call(one, 'load', { team })).access, 'shopper');
  const direct = await invite({ seats: 2, approval: false });
  assert.equal((await join(two, direct)).pending, false);
  assert.equal((await join(three, direct)).pending, false);
  await blocked(preview(direct.token), 410);
  const joined = (await roster()).members;
  assert.equal(joined.filter((m) => m.invite === direct.digest).length, 2);
  const single = await invite();
  const last = await guest();
  await join(last, single, 'Fourth');
  const list = await roster();
  assert.equal(list.members.find((m) => m.nickname === 'Fourth').invite, single.digest);
  assert.equal(
    list.pending.some((i) => i.digest === single.digest),
    false,
  );
  await blocked(call(last, 'roster', { team }), 403);
  const expiring = await invite();
  await db.query("update kitchen.invitations set expires=now()-interval '1 hour' where digest=$1", [
    expiring.digest,
  ]);
  await blocked(preview(expiring.token), 410);
});
