// This module runs inside one database transaction. Only the edge adapter can
// supply a verified identity. Every variable in SQL is a bound parameter.
export class Problem extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
function insist(value, status = 403, message = 'You do not have access to this action.') {
  if (!value) throw new Problem(status, message);
}
const secret = () =>
  crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', '');
export async function digest(value) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(hash), (v) => v.toString(16).padStart(2, '0')).join('');
}
const clean = (x, max, min = 1) => {
  insist(
    typeof x === 'string' &&
      x.trim().length >= min &&
      x.trim().length <= max &&
      !x.includes('\u0000'),
    400,
    'Check the name or reason and try again.',
  );
  return x.trim();
};
function uuid(v) {
  insist(
    typeof v === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(v),
    400,
    'Invalid ID.',
  );
  return v;
}
function memberRole(v) {
  insist(['editor', 'viewer', 'shopper'].includes(v), 400, 'Choose a role.');
  return v;
}
const conflict = () =>
  new Problem(409, 'Someone changed this menu. Refresh to see the latest version.');
const currencies = 'PHP USD EUR GBP JPY SGD AUD CAD INR IDR MYR THB KRW CNY AED NZD VND HKD'.split(
  ' ',
);
// Bind the serialized workspace as text. Postgres.js serializes jsonb-typed
// parameters itself, which would wrap this JSON document in a string.
function checked(m, L, validate) {
  try {
    validate({ version: 2, active: m.id, menus: [m], library: [] }, L, currencies);
    const recipes = L.recipes(m);
    if (
      recipes.length > 250 ||
      m.goods.length > 1200 ||
      recipes.reduce((n, r) => n + r.lines.length, 0) > 4500 ||
      new Set(recipes.map((r) => r.id)).size !== recipes.length ||
      JSON.stringify(m).length > 850000
    )
      throw Error();
    return JSON.stringify(m);
  } catch {
    throw new Problem(400, 'Check menu quantities, sizes, shared prep and ingredient references.');
  }
}
export function limitedView(m, access, L) {
  if (access === 'owner' || access === 'editor') return { menu: m };
  const c = L.calculate(m);
  if (access === 'viewer')
    return {
      name: m.name,
      date: m.date,
      guests: m.guests,
      sections: m.sections.map((s) => ({
        name: s.name,
        recipes: s.recipes.map((r) => ({
          name: r.name,
          ingredients: c.byRecipe
            .get(r.id)
            .rows.map(({ g, qty }) => ({ name: g.name, qty, unit: g.unit })),
        })),
      })),
    };
  insist(access === 'shopper');
  return {
    name: m.name,
    currency: m.currency,
    spent: c.spent,
    remaining: c.remaining,
    unpriced: c.unpriced,
    area: m.area,
    stops: L.schedule(m).map(({ id, name, date, time, address, minutes, pin }) => ({
      id,
      name,
      date,
      time,
      address,
      minutes,
      pin: pin ? { lat: pin.lat, lng: pin.lng } : null,
    })),
    lines: c.lines.map(({ g, o, amount, packs, cost, short }) => ({
      id: g.id,
      name: g.name,
      unit: g.unit,
      stop: g.stop,
      loose: o.loose,
      pack: o.pack,
      price: o.price,
      amount,
      packs,
      cost,
      short,
    })),
  };
}
const termsVersion = '2026-12-24';
const requestKinds = [
  'access',
  'correction',
  'deletion',
  'objection',
  'copyright',
  'safety',
  'other',
];
function checkAcceptance(d) {
  insist(
    d.termsVersion === termsVersion,
    400,
    'Review the current Terms of Service before continuing.',
  );
}
async function accept(q) {
  await q(
    'insert into terms_acceptances(person,version) values(actor(),$1) on conflict do nothing',
    termsVersion,
  );
}
async function requestCase(one, d) {
  insist(requestKinds.includes(d.kind), 400, 'Choose a request type.');
  insist(
    typeof d.email === 'string' &&
      d.email.trim().length <= 254 &&
      /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(d.email.trim()) &&
      !d.email.includes('\0'),
    400,
    'Check your reply email.',
  );
  insist(
    typeof d.message === 'string' &&
      d.message.trim().length >= 10 &&
      d.message.length <= 1800 &&
      !d.message.includes('\0'),
    400,
    'Use 10 to 1,800 characters for your request.',
  );
  const { id } = await one(
    'select submit_request($1,$2,$3) as id',
    d.kind,
    d.email.trim(),
    d.message.trim(),
  );
  insist(id, 429, 'High request volume. Please try again in an hour.');
  return { id };
}
export async function run(q, identity, credential, action, d, L, validate) {
  const one = async (...args) => (await q(...args))[0];
  await q('set local role marketlist_api');
  await q('set local search_path = kitchen, pg_catalog');
  if (action === 'rightsRequest') return requestCase(one, d);
  if (action === 'previewInvite') {
    insist(
      typeof d.token === 'string' && /^[a-f0-9]{64}$/.test(d.token),
      400,
      'Invalid invitation.',
    );
    const info = await one('select * from invite_preview($1)', await digest(d.token));
    insist(info, 410, 'This invitation is full, expired or revoked. Ask the owner for a new one.');
    return info;
  }
  const hash = await digest(credential || '');
  if (action === 'guest') {
    checkAcceptance(d);
    let id = credential && (await one('select guest_for($1) as id', hash)).id;
    let key;
    if (!id) {
      key = secret();
      id = (await one('select new_guest($1) as id', await digest(key))).id;
      insist(id, 429, 'Too many guests. Try again later.');
    }
    await q("select set_config('kitchen.actor',$1,true)", id);
    await accept(q);
    return key ? { guestKey: key } : {};
  }
  if (action === 'endGuest') {
    if (credential) await q('select end_guest($1)', hash);
    return {};
  }
  const uid = identity?.id || (credential && (await one('select guest_for($1) as id', hash)).id);
  if (!uid) {
    if (action === 'session') return { signedIn: false };
    throw new Problem(401, 'Open Teams to sign in again.');
  }
  await q(
    "select set_config('kitchen.actor',$1,true),set_config('kitchen.sid',$2,true),set_config('kitchen.elevated',$3,true)",
    uuid(uid),
    identity?.sid || '',
    identity?.aal === 'aal2' ? 'yes' : 'no',
  );
  if (identity) {
    insist(
      identity.confirmed && (await one('select live_session() as ok')).ok,
      401,
      'Please sign in with a confirmed account.',
    );
    await q(
      'insert into people(id,auth_id,guest,email) values($1,$1,false,$2) on conflict(id) do nothing',
      uid,
      identity.email,
    );
  }
  const person = await one(
    'select id,email,guest,state,is_admin() as admin,staff() as elevated from people where id=actor() for update',
  );
  insist(person?.state === 'active', 403, 'This account is unavailable.');
  if (identity && person.email !== identity.email) {
    await q('update people set email=$1 where id=actor()', identity.email);
    person.email = identity.email;
  }
  if (action === 'acceptTerms') {
    checkAcceptance(d);
    await accept(q);
    return {};
  }
  if (action === 'session') {
    const accepted = !!(await one(
      'select 1 from terms_acceptances where person=actor() and version=$1',
      termsVersion,
    ));
    const teams = await q(
      "select id,title,revision,expires,menu->>'name' as menu_name,rank_for(id) as access from teams where rank_for(id) is not null order by modified desc",
    );
    const claim = identity && credential ? await q('select * from recoverable($1)', hash) : [];
    const requests = await q(
      'select i.team,count(*)::int as waiting from invitations i join join_requests r on r.invite=i.digest where i.expires>now() group by i.team',
    );
    return { signedIn: true, ...person, teams, claim, accepted, requests };
  }
  if (['join', 'create', 'adopt', 'workspaceRead', 'workspaceWrite'].includes(action)) {
    insist(
      await one(
        'select 1 from terms_acceptances where person=actor() and version=$1',
        termsVersion,
      ),
      403,
      'Review the current terms in Teams first.',
    );
  }
  if (action === 'workspaceRead' || action === 'workspaceWrite') {
    insist(
      identity && !person.guest && person.id === d.owner,
      403,
      'Sign in to the account linked to these files.',
    );
    // The person lock above serializes the initial insert as well as subsequent writes.
    const revision =
      (await one('select revision from personal_workspaces where owner_id=actor()'))?.revision ?? 0;
    if (action === 'workspaceRead') {
      if (!revision || revision === d.revision) return { revision };
      return one('select revision,workspace from personal_workspaces where owner_id=actor()');
    }
    insist(revision === d.revision, 409, 'Newer files are available. Sync again.');
    let workspace;
    try {
      const { version, menus, library } = d.workspace;
      workspace = validate({ version, active: null, menus, library }, L, currencies);
    } catch {
      throw new Problem(400, 'Check the costing files before syncing.');
    }
    const body = JSON.stringify(workspace);
    insist(
      new TextEncoder().encode(body).length <= 3000000,
      413,
      'Cloud sync supports up to 3 MB. Export a backup and reduce the workspace.',
    );
    if (!revision)
      return one(
        'insert into personal_workspaces(owner_id,workspace) values(actor(),$1::text::jsonb) returning revision',
        body,
      );
    return one(
      'update personal_workspaces set workspace=$1::text::jsonb, revision=revision+1,modified=now() where owner_id=actor() returning revision',
      body,
    );
  }
  if (action === 'create' || action === 'adopt') {
    const cap = person.guest ? 3 : 40;
    insist(
      +(await one('select count(*) as n from teams where owner_id=actor()')).n < cap,
      409,
      'You have reached the team limit.',
    );
    if (action === 'adopt') {
      insist(
        identity && credential && (await one('select adopt($1,$2) as ok', uuid(d.team), hash)).ok,
      );
      return {};
    }
    const id = crypto.randomUUID();
    const title = clean(d.title, 90);
    const menu = checked(d.menu, L, validate);
    await q(
      "insert into teams(id,title,owner_id,menu,expires) values($1,$2,actor(),$3::text::jsonb,case when $4::boolean then (select created from people where id=actor())+interval '7 days' end)",
      id,
      title,
      menu,
      person.guest,
    );
    return { id };
  }
  if (action === 'join') {
    insist(
      typeof d.token === 'string' && /^[a-f0-9]{64}$/.test(d.token),
      400,
      'Invalid invitation.',
    );
    const { id } = await one(
      'select redeem($1,$2) as id',
      await digest(d.token),
      clean(d.nickname, 48),
    );
    insist(id, 409, 'This link has expired, was used, or you already belong to this team.');
    return { id, pending: !(await one('select rank_for($1) as access', id)).access };
  }
  if (action.startsWith('admin.')) {
    insist(person.elevated);
    return moderate(q, one, action.slice(6), d, L, validate);
  }
  const id = uuid(d.team);
  const lock =
    action === 'load' || action === 'roster' || action === 'version' ? '' : ' for update';
  const team = await one(
    'select id,title,revision,rank_for(id) as access' +
      (action === 'version' ? '' : ',menu') +
      ' from teams where id=$1' +
      lock,
    id,
  );
  insist(team?.access, 403, 'This team is unavailable or your access has changed.');
  const { access, revision, title, menu } = team;
  if (action === 'version') return { revision, access };
  if (action === 'load') return { revision, title, access, ...limitedView(menu, access, L) };
  if (action === 'save' || action === 'purchase') {
    if (revision !== d.revision) throw conflict();
    let next;
    if (action === 'save') {
      insist(['owner', 'editor'].includes(access));
      insist(d.menu?.id === menu.id, 400, 'Invalid menu.');
      next = d.menu;
    } else {
      insist(access === 'shopper');
      const c = L.calculate(menu);
      const x = c.lines.find((x) => x.g.id === d.gid);
      insist(
        x &&
          Number.isFinite(d.qty) &&
          d.qty > 0 &&
          d.qty <= 1e8 &&
          (x.o.loose || Number.isInteger(d.qty)) &&
          Number.isFinite(d.paid) &&
          d.paid >= 0 &&
          d.paid <= 1e8,
        400,
        'Check the quantity and price.',
      );
      if (!menu.plan) {
        menu.plan = L.snapshot(menu, c, new Date().toISOString().slice(0, 10));
        menu.review = { outputs: [], counts: [] };
      }
      menu.records.push({
        id: crypto.randomUUID(),
        gid: x.g.id,
        stop: x.g.stop,
        amount: L.precision(x.o.loose ? d.qty : d.qty * x.o.pack),
        paid: L.cents(d.paid),
      });
      next = menu;
    }
    const updated = await one(
      'update teams set menu=$1::text::jsonb,revision=revision+1,modified=now() where id=$2 and revision=$3 returning revision',
      checked(next, L, validate),
      id,
      revision,
    );
    if (!updated) throw conflict();
    return { revision: updated.revision };
  }
  if (action === 'leave') {
    insist(access !== 'owner');
    await q('delete from members where team=$1 and person=actor()', id);
    return {};
  }
  insist(access === 'owner');
  if (action === 'roster')
    return {
      members: await q(
        'select person,nickname,access,invitation_digest as invite from members where team=$1 order by nickname',
        id,
      ),
      requests: await q(
        'select r.invite,r.person,r.nickname,i.access from invitations i join join_requests r on r.invite=i.digest where team=$1 and i.expires>now()',
        id,
      ),
      pending: await q(
        'select digest,access,expires,used,seats,approval from invitations where team=$1 and expires>now() and used<seats order by expires',
        id,
      ),
    };
  if (action === 'resolveRequest') {
    insist(typeof d.accept === 'boolean', 400, 'Choose an action.');
    const row = await one(
      'select resolve_join($1,$2,$3,$4) as ok',
      id,
      clean(d.digest, 64, 64),
      uuid(d.person),
      d.accept,
    );
    insist(row.ok, 409, 'Request unavailable. Refresh your member list.');
    return {};
  }
  if (action === 'invite') {
    const seats = d.seats ?? 1;
    insist(Number.isInteger(seats) && seats >= 1 && seats <= 100, 400, 'Choose 1 to 100 members.');
    if (d.replace) {
      const removed = await one(
        'delete from invitations where team=$1 and digest=$2 returning digest',
        id,
        clean(d.replace, 64, 64),
      );
      insist(removed, 409, 'That invitation is no longer available.');
    }
    insist(
      +(
        await one(
          'select count(*) as n from invitations where team=$1 and expires>now() and used<seats',
          id,
        )
      ).n < 20,
      409,
      'Revoke an invitation before creating another.',
    );
    const token = secret();
    const row = await one(
      "insert into invitations(digest,team,access,seats,approval,expires) values($1,$2,$3,$4,$5,least(now()+case when $4::int=1 then interval '30 minutes' else interval '24 hours' end,(select expires from teams where id=$2))) returning digest,expires,seats,approval",
      await digest(token),
      id,
      memberRole(d.access),
      seats,
      seats > 1 && d.approval !== false,
    );
    return { token, ...row };
  }
  if (action === 'revoke')
    await q('delete from invitations where team=$1 and digest=$2', id, clean(d.digest, 64, 64));
  else if (action === 'remove')
    await q('delete from members where team=$1 and person=$2', id, uuid(d.person));
  else if (action === 'role')
    await q(
      'update members set access=$3 where team=$1 and person=$2',
      id,
      uuid(d.person),
      memberRole(d.access),
    );
  else if (action === 'deleteTeam') {
    insist(
      d.confirm === title && d.revision === revision,
      409,
      'Check the team name and refresh the team list.',
    );
    await q('delete from teams where id=$1', id);
  } else throw new Problem(400, 'Unknown action.');
  return {};
}
async function moderate(q, one, op, d, L, validate) {
  const page = Number.isInteger(d.page) && d.page >= 0 && d.page < 10000 ? d.page : 0;
  const pages = {
    requests:
      'select id,kind,created,resolved from rights_requests order by resolved nulls first, created asc,id',
    accounts:
      'select id,email,guest,state,created,protected(id) as protected,(select count(*) from teams t where t.owner_id=p.id) as owned from people p order by created desc,id',
    teams:
      "select id,title,owner_id,paused,revision,menu->>'name' as menu_name,expires from teams order by modified desc,id",
    recipes:
      "select t.id,t.title,t.revision,s->>'name' as section,r->>'id' as rid,r->>'name' as name,jsonb_array_length(r->'lines') as ingredients from teams t cross join lateral jsonb_array_elements(t.menu->'sections') s cross join lateral jsonb_array_elements(s->'recipes') r order by t.id,r->>'id'",
    audit: 'select id,actor,action,target,reason,happened from audit order by id desc',
  };
  if (Object.hasOwn(pages, op)) {
    const rows = await q(pages[op] + ' limit 21 offset $1', page * 20);
    await q(
      "insert into audit(actor,action,target,reason) values(actor(),'view',$1,'Administration list')",
      op + ' / ' + (page + 1),
    );
    return { rows: rows.slice(0, 20), more: rows.length > 20 };
  }
  const id = uuid(d.id);
  if (op === 'readRequest' || op === 'resolveRequest') {
    const result =
      op === 'readRequest'
        ? await one(
            'select kind,reply_to,message,created,resolved from rights_requests where id=$1',
            id,
          )
        : await one(
            'update rights_requests set resolved=now() where id=$1 and resolved is null returning id',
            id,
          );
    insist(result, 404, 'Case unavailable or already closed.');
    await q(
      "insert into audit(actor,action,target,reason) values(actor(),$1,$2,'Rights request handling')",
      op,
      id,
    );
    return result;
  }
  const reason = clean(d.reason, 240, 4);
  insist(d.confirm === 'DELETE' || !op.startsWith('delete'), 400, 'Type DELETE to confirm.');
  const log = async (target) =>
    q('insert into audit(actor,action,target,reason) values(actor(),$1,$2,$3)', op, target, reason);
  if (['suspend', 'reinstate', 'deleteAccount'].includes(op)) {
    const target = await one(
      'select id,guest,state from people where id=$1 and id<>actor() and not protected(id) for update',
      id,
    );
    insist(target);
    if (op === 'deleteAccount') {
      insist(
        !(await one('select id from teams where owner_id=$1 limit 1', id)),
        409,
        'Resolve owned teams first.',
      );
      await log(id);
      if (!target.guest) {
        await q("update people set state='deleting' where id=$1", id);
        return { deleteAuth: id };
      }
      await q('delete from people where id=$1', id);
    } else {
      insist(target.state !== 'deleting');
      await q(
        'update people set state=$1 where id=$2',
        op === 'suspend' ? 'suspended' : 'active',
        id,
      );
      await log(id);
    }
    return {};
  }
  const t = await one('select menu,revision from teams where id=$1 for update', id);
  if (!t || t.revision !== d.revision) throw conflict();
  const m = t.menu;
  if (op === 'inspect') {
    const all = L.recipes(m);
    const dish = all.find((r) => r.id === d.rid);
    insist(dish, 404, 'Recipe not found.');
    await log(id + '/' + dish.id);
    return {
      servings: dish.base,
      lines: dish.lines.map((l) => ({
        name: m.goods.find((g) => g.id === l.gid).name,
        qty: l.qty,
        unit: l.unit,
      })),
      parts: (dish.parts || []).map((p) => ({
        name: all.find((r) => r.id === p.rid).name,
        qty: p.qty,
        unit: p.unit,
      })),
    };
  }
  if (op === 'deleteRecipe') {
    const section = m.sections.find((s) => s.recipes.some((r) => r.id === d.rid));
    insist(section, 404, 'Recipe not found.');
    insist(
      !L.recipes(m).some((r) => r.parts?.some((p) => p.rid === d.rid)) &&
        !m.sale?.expenses?.some((e) => e.rid === d.rid),
      409,
      'Remove shared prep or expense links first.',
    );
    section.recipes = section.recipes.filter((r) => r.id !== d.rid);
    await q(
      'update teams set menu=$1::text::jsonb,revision=revision+1,modified=now() where id=$2',
      checked(m, L, validate),
      id,
    );
  } else if (op === 'deleteTeam') await q('delete from teams where id=$1', id);
  else if (['pause', 'resume'].includes(op))
    await q('update teams set paused=$1,revision=revision+1 where id=$2', op === 'pause', id);
  else throw new Problem(400, 'Unknown action.');
  await log(id + (op === 'deleteRecipe' ? '/' + d.rid : ''));
  return {};
}
