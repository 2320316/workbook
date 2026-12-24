const { test } = require('node:test');
const assert = require('node:assert/strict');
const database = require('./database.cjs');
const L = require('../public/core.js');
const validate = require('../public/backup.js');
const { randomUUID } = require('node:crypto');

test('Postgres permissions, guests, teamwork, sales privacy and admin controls', async (t) => {
  const db = await database();
  const { run } = await import('../supabase/functions/kitchen/actions.mjs');
  t.after(() => db.close());
  const sql = async (s, ...args) => (await db.query(s, args)).rows;
  const call = (actor, op, d = {}) =>
    db.transaction((tx) =>
      run(
        async (s, ...args) => (await tx.query(s, args)).rows,
        actor.identity,
        actor.guestKey,
        op,
        d,
        L,
        validate,
      ),
    );
  const guest = () => call({}, 'guest');
  const user = async () => {
    const id = randomUUID(),
      sid = randomUUID();
    await sql('insert into auth.users values($1,now())', id);
    await sql('insert into auth.sessions values($1,$2)', sid, id);
    const a = {
      identity: { id, sid, email: 'test' + id + '@example.invalid', confirmed: true, aal: 'aal1' },
    };
    await call(a, 'session');
    return a;
  };
  const blocked = (promise, status = 403) => assert.rejects(promise, (e) => e.status === status);
  const owner = await guest(),
    editor = await guest(),
    buyer = await guest(),
    viewer = await guest(),
    other = await guest();
  const m = L.menu('Lunch', 4);
  m.sale = { increment: 1, expenses: [], price: 999 };
  const s = L.section('Drinks');
  m.sections.push(s);
  const milk = L.product(m, 'Milk', 'ml', 370, 62.5);
  for (const qty of [225, 400]) {
    const r = L.recipe('Drink ' + qty, 4);
    s.recipes.push(r);
    L.line(r, milk, qty, 'ml');
  }
  const { id: team } = await call(owner, 'create', { title: 'Service', menu: m });
  assert.equal((await call(owner, 'session')).teams.length, 1);
  await blocked(call(other, 'load', { team }));
  await blocked(call(owner, 'admin.accounts'));
  const invite = async (access) => (await call(owner, 'invite', { team, access })).token;
  const join = (actor, token) => call(actor, 'join', { token, nickname: 'Helper' });
  for (const [a, role] of [
    [viewer, 'viewer'],
    [buyer, 'shopper'],
    [editor, 'editor'],
  ]) {
    const token = await invite(role);
    await join(a, token);
    await blocked(join(other, token), 409);
    await blocked(call(a, 'invite', { team, access: 'editor' }));
  }
  const old = await invite('viewer');
  await sql("update kitchen.invitations set expires=now()-interval '1 hour'");
  await blocked(join(other, old), 409);
  const revoked = await invite('editor');
  await call(owner, 'revoke', {
    team,
    digest: (await call(owner, 'roster', { team })).pending[0].digest,
  });
  await blocked(join(other, revoked), 409);
  const details = await call(viewer, 'load', { team });
  assert.equal(details.sections[0].recipes[0].ingredients[0].qty, 225);
  assert(!details.menu);
  const shopping = await call(buyer, 'load', { team });
  assert.equal(shopping.remaining, 125);
  assert.equal(shopping.lines[0].short, 625);
  assert.equal(shopping.lines[0].packs, 2);
  assert(!JSON.stringify(shopping).includes('999'));
  await blocked(call(buyer, 'save', { team, revision: 1, menu: m }));
  await blocked(call(viewer, 'purchase', { team, revision: 1, gid: milk.id, qty: 2, paid: 120 }));
  await call(buyer, 'purchase', { team, revision: 1, gid: milk.id, qty: 2, paid: 120 });
  await blocked(
    call(buyer, 'purchase', { team, revision: 1, gid: milk.id, qty: 2, paid: 120 }),
    409,
  );
  const next = await call(editor, 'load', { team });
  assert.equal(next.menu.records[0].amount, 740);
  await blocked(call(editor, 'save', { team, revision: 1, menu: m }), 409);
  await call(editor, 'save', { team, revision: 2, menu: next.menu });
  const member = (await call(editor, 'session')).id;
  await call(owner, 'role', { team, person: member, access: 'viewer' });
  await blocked(call(editor, 'save', { team, revision: 3, menu: m }));
  await call(owner, 'remove', { team, person: member });
  await blocked(call(editor, 'load', { team }));
  const verified = await user();
  await blocked(call(verified, 'adopt', { team }));
  const sameDevice = { ...verified, ...owner };
  assert.equal((await call(sameDevice, 'session')).claim.length, 1);
  await call(sameDevice, 'adopt', { team });
  await blocked(call(owner, 'load', { team }));
  assert.equal((await call(verified, 'session')).teams[0].expires, null);
  const admin = await user();
  await assert.rejects(sql('select kitchen.appoint($1)', admin.identity.id));
  await sql("insert into auth.mfa_factors values($1,'verified','totp')", admin.identity.id);
  await sql('select kitchen.appoint($1)', admin.identity.id);
  await blocked(call(admin, 'admin.teams'));
  admin.identity.aal = 'aal2';
  const cmd = (op, input) =>
    call(admin, 'admin.' + op, { reason: 'Support request', confirm: 'DELETE', ...input });
  assert.equal((await cmd('recipes')).rows.length, 2);
  const targetRecipe = { id: team, rid: s.recipes[0].id, revision: 4 };
  await blocked(call(verified, 'admin.inspect', targetRecipe));
  await blocked(cmd('inspect', { ...targetRecipe, reason: '' }), 400);
  const inspect = await cmd('inspect', targetRecipe);
  assert.deepEqual(inspect.lines, [{ name: 'Milk', qty: 225, unit: 'ml' }]);
  assert(!inspect.sale);
  await blocked(cmd('deleteAccount', { id: admin.identity.id }));
  await blocked(cmd('deleteAccount', { id: verified.identity.id }), 409);
  const target = (await call(other, 'session')).id;
  await cmd('suspend', { id: target });
  await blocked(call(other, 'session'));
  await cmd('reinstate', { id: target });
  assert((await call(other, 'session')).signedIn);
  await cmd('deleteAccount', { id: target });
  assert(!(await call(other, 'session')).signedIn);
  await cmd('pause', { id: team, revision: 4 });
  await blocked(call(verified, 'load', { team }));
  await cmd('resume', { id: team, revision: 5 });
  await blocked(
    cmd('deleteRecipe', { id: team, rid: s.recipes[0].id, revision: 6, confirm: '' }),
    400,
  );
  await cmd('deleteRecipe', { id: team, rid: s.recipes[0].id, revision: 6 });
  assert.equal((await call(verified, 'load', { team })).menu.records.length, 1);
  await cmd('deleteTeam', { id: team, revision: 7 });
  const pending = await cmd('deleteAccount', { id: verified.identity.id });
  assert.equal(pending.deleteAuth, verified.identity.id);
  await blocked(call(verified, 'session'));
  assert((await cmd('audit')).rows.some((x) => x.action === 'deleteTeam'));
  await sql('delete from auth.sessions where user_id=$1', admin.identity.id);
  await blocked(cmd('accounts'), 401);
  await call(owner, 'endGuest');
  assert(!(await call(owner, 'session')).signedIn);
  await sql('select kitchen.expire_guests()');
  await db.exec('set role anon');
  await assert.rejects(sql('select * from kitchen.teams'));
});
