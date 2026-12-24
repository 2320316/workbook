'use strict';
const $ = (id) => document.getElementById(id),
  space = $('workspace'),
  sheet = $('prompt');
const escapeText = (x) =>
  String(x ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const h = escapeText;
const time = (ts) =>
  new Date(ts).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' });
const amount = (n) => Number(n).toLocaleString('en-PH', { maximumFractionDigits: 5 });
const roleOptions = (role) =>
  ['viewer', 'shopper', 'editor']
    .map(
      (r) =>
        `<option ${role === r ? 'selected' : ''} value="${r}">${r[0].toUpperCase() + r.slice(1)}</option>`,
    )
    .join('');
let me,
  invitation = new URLSearchParams(location.hash.slice(1)).get('invite'),
  busy = false,
  sequence = 0,
  notice;
// Confirmation links may contain a session in the fragment. Never adopt
// credentials supplied by a link. Strip them before rendering the UI.
function confirmationNotice() {
  const hash = new URLSearchParams(location.hash.slice(1));
  const query = new URLSearchParams(location.search);
  const failed = hash.has('error') || query.has('error');
  const confirmed = hash.has('access_token') || hash.has('refresh_token');
  if (!failed && !confirmed) return '';
  history.replaceState(null, '', location.pathname);
  return failed
    ? 'This email link is invalid or has expired. Check the most recent message.'
    : 'Email link opened. Sign in with your password to continue.';
}
const fromEmail = confirmationNotice();
const tasks = new Map();
const button = (label, fn, cls = '') => {
  const k = String(++sequence);
  tasks.set(k, fn);
  return `<button type="button" class="${cls}" data-action="${k}">${h(label)}</button>`;
};
function flash(message) {
  clearTimeout(notice);
  $('notice').textContent = message;
  $('notice').hidden = false;
  notice = setTimeout(() => ($('notice').hidden = true), 3800);
}
function show(markup) {
  space.innerHTML = markup;
  space.setAttribute('aria-busy', 'false');
  $('warning').hidden = true;
  $('account').hidden = !me?.signedIn;
}
function problem(e) {
  if (sheet.open) {
    $('problem').textContent = e.message;
    return;
  }
  $('warning').hidden = false;
  $('warning').textContent = e.message;
  $('warning').scrollIntoView({ block: 'nearest' });
}
async function perform(fn) {
  if (busy) return;
  busy = true;
  const loading = setTimeout(() => {
    document.body.classList.add('waiting');
  }, 350);
  space.setAttribute('aria-busy', 'true');
  try {
    await fn();
  } catch (e) {
    problem(e);
  } finally {
    clearTimeout(loading);
    document.body.classList.remove('waiting');
    busy = false;
    space.setAttribute('aria-busy', 'false');
  }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-action]');
  if (b && tasks.has(b.dataset.action)) perform(tasks.get(b.dataset.action));
});
$('cancel').onclick = () => {
  if (!busy) sheet.close();
};
sheet.oncancel = (e) => {
  if (busy) e.preventDefault();
};
sheet.onclose = () => {
  if (sheet.open) return;
  $('contents').replaceChildren();
  $('task').onsubmit = null;
};
function modal(title, body, label, fn, danger = false) {
  $('problem').textContent = '';
  $('title').textContent = title;
  $('contents').innerHTML = body;
  $('submit-area').innerHTML = label
    ? `<button class="${danger ? 'danger' : 'primary'}" type="submit">${h(label)}</button>`
    : '';
  $('task').onsubmit = (e) => {
    e.preventDefault();
    if (fn) perform(() => fn(Object.fromEntries(new FormData(e.target))));
  };
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
  $('contents').querySelector('input:not([readonly]),select')?.focus();
}
const termsVersion = '2026-12-24';
const privacyLink =
  '<a href="privacy.html" target="_blank" rel="noopener noreferrer">Privacy Policy</a>';
const termsLink =
  '<a href="terms.html" target="_blank" rel="noopener noreferrer">Terms of Service</a>';
function agreement() {
  return `<label class="terms-check"><input type="checkbox" name="termsVersion" value="${termsVersion}" required><span>I agree to the ${termsLink}.</span></label>
    <p class="compact privacy-note">The ${privacyLink} explains how shared data is used and how to request deletion.</p>`;
}
function guestAccess() {
  modal(
    'Continue as guest',
    '<p>Use Teams for seven days in this browser. Signing out or clearing cookies ends guest access. Sign in here to claim a team you own before it expires.</p>' +
      agreement(),
    'Start guest session',
    async (d) => {
      await kitchen('guest', { termsVersion: d.termsVersion });
      sheet.close();
      await start();
    },
  );
}
function reviewTerms() {
  modal(
    'Review the terms',
    '<p>To create, join or claim a shared team, please review this version of the terms.</p>' +
      agreement(),
    'Agree and continue',
    async (d) => {
      await kitchen('acceptTerms', { termsVersion: d.termsVersion });
      sheet.close();
      await start();
    },
  );
}
function authFields(create) {
  return `<label>Email<input type="email" name="email" required autocomplete="email" maxlength="254"></label>
  <label>Password<input type="password" name="password" required maxlength="128" ${create ? 'minlength="10" autocomplete="new-password" placeholder="At least 10 characters"' : 'autocomplete="current-password"'}></label>`;
}
async function authenticate(create, d) {
  const r = await kitchen(create ? 'register' : 'login', d);
  if (r.verification) {
    modal(
      'Check your email',
      '<p>Confirm the link in your email, then return here to sign in. Use this same address and browser to claim a guest team.</p>',
      'Back',
      () => sheet.close(),
    );
    return;
  }
  sheet.close();
  await start();
}
function accountLogin(create) {
  modal(
    create ? 'Create account' : 'Sign in',
    (create && !me?.publicEmail
      ? '<p class="info">Email signup is in pilot testing. Only members of the project’s Supabase organization can receive confirmation emails. Everyone can create and join teams as a guest.</p>'
      : '') +
      authFields(create) +
      (create
        ? agreement()
        : '<p class="compact">Review the ' + termsLink + ' and ' + privacyLink + '.</p>') +
      '<p class="compact">Signing in keeps your guest teams available to claim on this device.</p>',
    create ? 'Create account' : 'Sign in',
    (d) => authenticate(create, d),
  );
}
function landing(offline = false) {
  show(`<div class="split"><div><p class="eyebrow">Team kitchen</p>
    <h1>${invitation ? 'Join your team' : 'Cook together'}</h1>
    <p class="lead">Plan the dishes, share one shopping list and track what everyone spends. Each team starts with its own menu.</p>
    ${
      offline
        ? '<a class="link" href="/">Open local menus</a>'
        : button('Continue as guest', guestAccess, 'primary')
    }
    <p class="compact">${offline ? 'You can still plan and cost a menu on this device.' : 'Create or join a team right away. Guest access lasts seven days on this browser. Sign in here to keep a team you own.'}</p>
    ${!invitation && location.hostname === 'takaltally.vercel.app' ? '<p class="compact">Started as a guest on the old site? <a href="https://workbook-dusky.vercel.app/teams.html" rel="noreferrer">Open your original teams</a>.</p>' : ''}
    <details><summary>How shared data is used</summary><p class="compact">Guest access uses a temporary browser cookie. Registered users provide an email and password to Supabase Auth. Shared menus are stored in Singapore. Owners and editors can see shared costs, and shoppers can see planned stops. Platform administrators can review profiles, teams and recipes. Admin actions are logged.</p><p class="compact">Keep personal details out of shared notes. Opening a map sends the search or destination to Google. To work on this device alone, use My menus.</p></details>
    <img class="plate" src="kitchen.webp" alt=""></div>
    <section class="panel">${offline ? '<h2>Teams unavailable</h2><p>Your saved menus stay in this browser.</p><div class="actions">' + button('Try again', start) + '</div>' : `<h2>Sign in</h2><form id="login">${authFields(false)}<div class="actions"><button class="primary">Sign in</button>${button('Create account', () => accountLogin(true), 'plain')}</div></form><p class="compact">Only menus you choose to share are copied to your team. Review the ${termsLink} and ${privacyLink}.</p>`}</section></div>`);
  if (!offline)
    $('login').onsubmit = (e) => {
      e.preventDefault();
      perform(() => authenticate(false, Object.fromEntries(new FormData(e.target))));
    };
}
function account() {
  const guest = me.guest;
  const rights =
    '<p class="compact"><a href="legal.html#contact" target="_blank" rel="noopener noreferrer">Request my data or account deletion</a></p>';
  modal(
    guest ? 'Guest access' : 'Your account',
    rights +
      (guest
        ? `<p>Guest teams expire seven days after starting this session. Signing out or clearing cookies ends your access. To keep your team, sign in on this device and claim it.</p><div class="actions">${button('Sign in', () => accountLogin(false), 'primary')}${button('Create account', () => accountLogin(true))}</div>`
        : `<p>${h(me.email)}</p><p class="stamp">Account ID<br>${h(me.id)}</p>
    <div class="actions">${
      me.elevated
        ? button(
            'Administration',
            () => {
              sheet.close();
              return administration();
            },
            'primary',
          )
        : button('Verify authenticator', authenticator)
    }</div>
    <p class="compact">An authenticator code is required for platform administration. Only an appointed account can open those controls.</p>`),
    guest ? 'Sign out and lose guest access' : 'Sign out',
    async () => {
      await kitchen('logout');
      sheet.close();
      await start();
    },
    true,
  );
}
async function authenticator() {
  const r = await kitchen('enroll');
  modal(
    'Authenticator',
    `${r.secret ? '<p>Save this setup key in an authenticator app. Keep it private.</p><code class="secret">' + h(r.secret) + '</code>' : ''}
    <label>Six-digit code<input name="code" required inputmode="numeric" pattern="[0-9]{6}" autocomplete="one-time-code"></label>`,
    'Verify',
    async (d) => {
      await kitchen('verify', { factor: r.factor, code: d.code });
      sheet.close();
      await start();
      flash('Authenticator verified');
    },
  );
}
$('account').onclick = () => perform(account);
function teamRow(t) {
  const own = t.access === 'owner';
  const open = () =>
    ['owner', 'editor'].includes(t.access)
      ? location.assign('/?team=' + encodeURIComponent(t.id))
      : openLimited(t.id);
  return `<article class="entry"><div class="row"><div><h3>${h(t.title)}</h3><small>${h(t.menu_name)} · ${h(t.access)}</small></div>
  <div class="actions">${button(t.access === 'shopper' ? 'Open shopping list' : 'Open menu', open, 'primary')}
  ${own ? button('Members', () => roster(t)) : ''}${button(own ? 'Delete team' : 'Leave', () => removeTeam(t), 'plain danger')}</div></div>
  ${t.expires ? '<p class="stamp">Guest team · expires ' + h(time(t.expires)) + '</p>' : ''}</article>`;
}
function home() {
  const claim = me.claim
    .map(
      (t) =>
        `<div class="entry"><div class="row"><b>${h(t.title)}</b>${button(
          'Claim team',
          async () => {
            if (me.accepted === false) return reviewTerms();
            await kitchen('adopt', { team: t.id });
            await start();
            flash('Team saved to your account');
          },
          'primary',
        )}</div></div>`,
    )
    .join('');
  show(`<div class="top"><div><p class="eyebrow">${me.guest ? 'Guest kitchen' : 'Team kitchen'}</p><h1>Your teams</h1></div><div class="actions">${me.elevated ? button('Administration', () => administration()) : ''}${button('New team', createTeam, 'primary')}</div></div>
    ${claim ? '<div class="panel"><h2>Keep your guest teams</h2><p>Claim ownership with this account to remove the seven-day expiry.</p>' + claim + '</div>' : ''}
    <div class="split"><section class="panel">${me.teams.length ? me.teams.map(teamRow).join('') : '<h2>Start a shared menu</h2><p>Create a team for a dinner, a class or a production day. Start fresh or copy one local menu.</p><img class="plate" src="kitchen.webp" alt="">'}</section>
    <aside>${me.guest ? `<div class="panel"><h2>Keep your work</h2><p>Guest access expires after seven days. Sign in on this browser to claim a team you created.</p><div class="actions">${button('Sign in', () => accountLogin(false), 'tint')}${button('Create account', () => accountLogin(true), 'plain')}</div></div>` : ''}
    <div class="panel"><h2>Join a team</h2><p>Open a link from the owner or paste it here. You choose when to join.</p><div class="actions">${button('Use invitation', join)}</div></div></aside></div>`);
}
function createTeam() {
  if (me.accepted === false) return reviewTerms();
  let menus = [];
  try {
    const local = JSON.parse(
      localStorage.getItem('marketlist-v2') || localStorage.getItem('marketlist-v1') || '{}',
    );
    if (Array.isArray(local.menus)) menus = local.menus;
  } catch {}
  modal(
    'New team',
    `<label>Team name<input required name="title" maxlength="90" placeholder="Sunday lunch crew"></label>
    <label>Shared menu<select name="source"><option value="">Start with a blank menu</option>
    ${menus.map((m, i) => '<option value="' + i + '">Copy ' + h(m.name) + '</option>').join('')}</select></label>
    <p class="compact">A copy includes recipes, ingredients, base prices, budgets and selling settings. Visits, stock, receipts and the personal library stay on this device. Editors can view and change all shared menu data.</p>
    ${me.guest ? '<p class="info">This team expires with your seven-day guest session unless you claim it.</p>' : ''}`,
    'Create team',
    async (d) => {
      const source = menus[d.source];
      const menu = source ? Ledger.copyMenu(source, source.name) : Ledger.menu(d.title.trim(), 4);
      const r = await kitchen('create', { title: d.title, menu });
      sheet.close();
      location.assign('/?team=' + encodeURIComponent(r.id));
    },
  );
}
function removeTeam(t) {
  const own = t.access === 'owner';
  modal(
    own ? 'Delete team?' : 'Leave team?',
    own
      ? `<p>This permanently removes the shared menu, its receipts and all invitations for every member. Your local menus stay intact.</p><label>Type <b>${h(t.title)}</b> to confirm<input name="confirm" autocomplete="off" required></label>`
      : '<p>You will need another invite to return to ' + h(t.title) + '.</p>',
    own ? 'Delete team' : 'Leave team',
    async (d) => {
      await kitchen(own ? 'deleteTeam' : 'leave', {
        team: t.id,
        revision: t.revision,
        confirm: d.confirm,
      });
      sheet.close();
      await start();
    },
    true,
  );
}
async function roster(t) {
  const team = t.id;
  const { members, pending } = await kitchen('roster', { team });
  const memberRows = members
    .map(
      (m) => `<div class="entry"><b>${h(m.nickname)}</b> · ${h(m.access)}<div class="actions">
    ${button('Change role', () =>
      modal(
        'Change role',
        `<label>${h(m.nickname)}<select name="access">${roleOptions(m.access)}</select></label>`,
        'Save role',
        async (d) => {
          await kitchen('role', { team, person: m.person, access: d.access });
          await roster(t);
        },
      ),
    )}
    ${button(
      'Remove',
      () =>
        modal(
          'Remove member?',
          '<p>' + h(m.nickname) + ' will lose access.</p>',
          'Remove',
          async () => {
            await kitchen('remove', { team, person: m.person });
            await roster(t);
          },
          true,
        ),
      'danger plain',
    )}</div></div>`,
    )
    .join('');
  const pendingRows = pending
    .map(
      (p) =>
        `<div class="entry row"><small>${h(p.access)} · expires ${h(time(p.expires))}</small>${button(
          'Revoke',
          async () => {
            await kitchen('revoke', { team, digest: p.digest });
            await roster(t);
          },
          'plain danger',
        )}</div>`,
    )
    .join('');
  modal(
    t.title,
    `<p>Editors can change the menu and costs. Shoppers can see stops and log purchases. Viewers see dishes and ingredient quantities.</p>
  <label>Invite as<select name="access">${roleOptions('viewer')}</select></label>
  <div class="members">${memberRows || '<p>No other members yet.</p>'}${pendingRows}</div>`,
    'Create invite link',
    async (d) => {
      const { token } = await kitchen('invite', { team, access: d.access });
      const link = location.origin + '/teams.html#invite=' + token;
      modal(
        'Invite a ' + d.access,
        `<p>Anyone with this link can join once within 30 minutes. Only share it with your intended teammate.</p><label>Invitation link<input id="invite-link" readonly value="${h(link)}"></label><div class="actions">${button(
          'Copy link',
          async () => {
            $('invite-link').select();
            await navigator.clipboard.writeText(link);
            flash('Copied invite link');
          },
          'primary',
        )}</div>`,
        'Back to members',
        () => roster(t),
      );
    },
  );
}
function join() {
  if (me.accepted === false) return reviewTerms();
  modal(
    'Join a team',
    `<label>Invitation link<input name="link" required value="${h(invitation ? location.origin + '/teams.html#invite=' + invitation : '')}"></label>
  <label>Your nickname<input required name="nickname" maxlength="48"></label>
  <p class="compact">The team owner can see this nickname and your role.</p>`,
    'Join team',
    async (d) => {
      const token = d.link.trim().split('#invite=').pop();
      await kitchen('join', { token, nickname: d.nickname });
      invitation = null;
      history.replaceState(null, '', 'teams.html');
      sheet.close();
      await start();
      flash('Joined team');
    },
  );
}

async function openLimited(team) {
  const v = await kitchen('load', { team });
  if (v.menu) {
    location.assign('/?team=' + encodeURIComponent(team));
    return;
  }
  const back = () => {
    history.replaceState(null, '', 'teams.html');
    return start();
  };
  const heading = `<div class="top"><div><p class="eyebrow">${h(v.title)} · ${h(v.access)}</p><h1>${h(v.name)}</h1></div>
  <div class="actions">${button('Refresh', () => openLimited(team))}${button('Your teams', back)}</div></div>`;
  if (v.access === 'viewer') {
    show(
      heading +
        `<p class="lead">${v.guests} guests ${h(v.date)}</p>` +
        (v.sections
          .map(
            (s) =>
              `<section class="panel"><h2>${h(s.name)}</h2>${s.recipes
                .map(
                  (r) => `<div class="entry"><h3>${h(r.name)}</h3>
    ${r.ingredients.map((g) => `<div class="rule between"><span>${h(g.name)}</span><b>${amount(g.qty)} ${h(g.unit)}</b></div>`).join('')}</div>`,
                )
                .join('')}</section>`,
          )
          .join('') || '<p>No dishes yet.</p>'),
    );
    return;
  }
  const money = (n) =>
    n === null
      ? 'Unpriced'
      : new Intl.NumberFormat('en-PH', { style: 'currency', currency: v.currency }).format(n);
  const record = (g) => {
    const unit = g.loose ? g.unit : 'packs of ' + amount(g.pack) + ' ' + g.unit;
    modal(
      'Record ' + g.name,
      `<p>${amount(g.short)} ${h(g.unit)} still needed</p>
      <label>Quantity bought in ${h(unit)}<input name="qty" type="number" required step="${g.loose ? 'any' : '1'}" min="${g.loose ? '0.000001' : '1'}" max="100000000" value="${g.loose ? g.amount : g.packs}"></label>
      <label>Total paid in ${h(v.currency)}<input type="number" required name="paid" min="0" max="100000000" step=".01" value="${g.cost ?? ''}"></label>`,
      'Record purchase',
      async (d) => {
        await kitchen('purchase', {
          team,
          revision: v.revision,
          gid: g.id,
          qty: +d.qty,
          paid: +d.paid,
        });
        sheet.close();
        await openLimited(team);
        flash('Purchase saved');
      },
    );
    $('task').elements.qty.oninput = (e) => {
      $('task').elements.paid.value =
        g.price === null ? '' : Ledger.cents((+e.target.value * g.price) / (g.loose ? g.pack : 1));
    };
  };
  const directions = (t) =>
    t.pin ? t.pin.lat + ',' + t.pin.lng : [t.name, t.address || v.area].filter(Boolean).join(', ');
  const stops = [...v.stops, { name: 'Unassigned', id: '' }]
    .map((t) => {
      const items = v.lines.filter((g) => g.stop === t.id);
      if (!items.length && !t.id) return '';
      return `<section class="panel"><div class="row"><h2>${h(t.name)}</h2>
      ${t.id ? `<a class="link" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/dir/?api=1&amp;destination=${encodeURIComponent(directions(t))}">Directions</a>` : ''}</div>
      ${t.id ? `<p>${h(t.date)} · ${h(t.time)} · ${t.minutes} min<br>${h(t.address)}</p>` : ''}
      ${
        items
          .map(
            (g) => `<div class="row entry"><div><h3>${h(g.name)}</h3>
      <span>${g.loose ? '' : g.packs + ' × ' + amount(g.pack) + ' ' + h(g.unit) + ' · '}${amount(g.amount)} ${h(g.unit)} · <b>${money(g.cost)}</b></span></div>
      <div class="actions"><a class="link" href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(g.name + ' grocery near ' + (v.area || 'me'))}" target="_blank" rel="noopener noreferrer">Find nearby</a>
      ${button('Mark bought', () => record(g), 'primary')}</div></div>`,
          )
          .join('') || '<p>Nothing left to buy at this stop.</p>'
      }</section>`;
    })
    .join('');
  show(
    heading +
      `<div class="panel row"><div>Already spent<strong class="amount">${money(v.spent)}</strong></div><div>Remaining estimate <strong class="amount">${money(v.remaining)}</strong></div>
  <div>${v.lines.length} items remaining${v.unpriced ? ' · ' + v.unpriced + ' unpriced' : ''}</div></div>` +
      '<p class="compact">Opening a Maps link shares the ingredient and search area or the selected destination with Google. <a href="privacy.html#location">Location privacy</a></p>' +
      stops,
  );
}
async function inspectRequest(r, tab, page) {
  const result = await kitchen('admin.readRequest', { id: r.id });
  const closed = !!result.resolved;
  modal(
    'Request details',
    `<p class="stamp">${h(r.id)}</p><p><b>${h(result.kind)}</b> · ${h(time(result.created))}</p>
    <p>Reply address<br><b>${h(result.reply_to)}</b></p><p class="case-text">${h(result.message)}</p>
    <p class="compact">${closed ? 'Closed ' + h(time(result.resolved)) : 'Verify the person and respond privately before closing. Closing the request records its status. It does not send email, grant access or delete an account.'}</p>`,
    closed ? 'Done' : 'Mark resolved',
    async () => {
      if (!closed) await kitchen('admin.resolveRequest', { id: r.id });
      sheet.close();
      await administration(tab, page);
    },
  );
}
const titles = {
  requests: 'Requests',
  accounts: 'Accounts',
  teams: 'Teams',
  recipes: 'Recipes',
  audit: 'Activity',
};
async function administration(tab = 'teams', page = 0) {
  const result = await kitchen('admin.' + tab, { page });
  function row(r) {
    let label,
      meta,
      controls = '';
    const action = (text, op, danger = false) =>
      button(
        text,
        () => {
          const remove = op.startsWith('delete');
          modal(
            text + '?',
            `<p>${h(label)}</p><p class="stamp">${h(r.id)} ${h(r.rid || '')}</p>
      ${remove ? '<p>This permanently removes the selected record. Deleting a team also removes its menu, purchases and invites. Deleting an individual recipe preserves existing purchase records.</p><label>Type DELETE<input name="confirm" required pattern="DELETE" autocomplete="off"></label>' : ''}
      <label>Reason for this action<input required name="reason" minlength="4" maxlength="240" autocomplete="off"></label>`,
            text,
            async (d) => {
              await kitchen('admin.' + op, { ...d, id: r.id, revision: r.revision, rid: r.rid });
              sheet.close();
              await administration(tab, page);
              flash('Action recorded');
            },
            danger,
          );
        },
        danger ? 'danger' : '',
      );
    if (tab === 'requests') {
      label = r.kind + ' · ' + (r.resolved ? 'Closed' : 'Open');
      meta = time(r.created) + ' · ' + r.id;
      controls = button('Review request', () => inspectRequest(r, tab, page));
    } else if (tab === 'accounts') {
      label = r.guest ? 'Guest' : r.email;
      meta =
        r.id +
        ' · ' +
        r.state +
        ' · ' +
        r.owned +
        ' teams owned' +
        (r.protected ? ' · administrator' : '');
      if (!r.protected) {
        if (r.state !== 'deleting')
          controls +=
            r.state === 'active' ? action('Suspend', 'suspend') : action('Reinstate', 'reinstate');
        if (+r.owned === 0)
          controls += action(
            r.state === 'deleting' ? 'Retry deletion' : 'Delete account',
            'deleteAccount',
            true,
          );
      }
    } else if (tab === 'teams') {
      label = r.title;
      meta = r.menu_name + ' · Owner ' + r.owner_id + ' · ' + (r.paused ? 'Paused' : 'Active');
      controls =
        (r.paused ? action('Resume', 'resume') : action('Pause', 'pause')) +
        action('Delete team', 'deleteTeam', true);
    } else if (tab === 'recipes') {
      label = r.name;
      meta = r.title + ' / ' + r.section + ' · ' + r.ingredients + ' ingredients';
      controls =
        button('Ingredients', () =>
          modal(
            'Review ingredients',
            '<p>' +
              h(label) +
              ' · ' +
              h(r.title) +
              '</p><label>Reason for access<input name="reason" required minlength="4" maxlength="240" autocomplete="off"></label>',
            'View ingredients',
            async (d) => {
              const v = await kitchen('admin.inspect', {
                ...d,
                id: r.id,
                rid: r.rid,
                revision: r.revision,
              });
              modal(
                label,
                '<p>Original batch for ' +
                  amount(v.servings) +
                  ' servings</p>' +
                  v.lines
                    .map(
                      (l) =>
                        '<div class="rule between"><span>' +
                        h(l.name) +
                        '</span><b>' +
                        amount(l.qty) +
                        ' ' +
                        h(l.unit) +
                        '</b></div>',
                    )
                    .join('') +
                  v.parts
                    .map(
                      (q) =>
                        '<p>Shared prep · ' +
                        h(q.name) +
                        ' · ' +
                        amount(q.qty) +
                        ' ' +
                        h(q.unit) +
                        '</p>',
                    )
                    .join(''),
                'Done',
                () => sheet.close(),
              );
            },
          ),
        ) + action('Delete recipe', 'deleteRecipe', true);
    } else {
      label = r.action + ' · ' + r.target;
      meta = time(r.happened) + ' · ' + r.actor + ' · ' + r.reason;
    }
    return `<div class="entry row"><div><h3>${h(label)}</h3><small>${h(meta)}</small></div><div class="actions">${controls}</div></div>`;
  }
  show(`<div class="top"><h1>Administration</h1>${button('Your teams', start)}</div>
    <div class="actions tabs">${Object.entries(titles)
      .map(([key, label]) =>
        button(label, () => administration(key)).replace(
          '<button',
          '<button aria-pressed="' + (tab === key) + '"',
        ),
      )
      .join('')}</div>
    <section class="panel">${result.rows.map(row).join('') || '<p>No records on this page.</p>'}</section>
    <div class="actions">${page ? button('Previous', () => administration(tab, page - 1)) : ''}Page ${page + 1}${result.more ? button('Next', () => administration(tab, page + 1)) : ''}</div>`);
}
async function start() {
  tasks.clear();
  try {
    me = await kitchen('session');
    if (!me.signedIn) {
      landing();
      return;
    }
    const id = new URLSearchParams(location.search).get('open');
    if (id && me.teams.some((t) => t.id === id)) {
      await openLimited(id);
      return;
    }
    home();
    if (me.accepted === false) {
      space.insertAdjacentHTML(
        'afterbegin',
        '<div class="panel row"><p>Review the terms before creating, joining or claiming a team.</p>' +
          button('Review terms', reviewTerms, 'primary') +
          '</div>',
      );
      reviewTerms();
      return;
    }
    if (invitation) {
      history.replaceState(null, '', 'teams.html');
      join();
      invitation = null;
    }
  } catch (e) {
    me = null;
    landing(e.status !== 401 && e.status !== 403);
    if (e.status === 403) {
      space.insertAdjacentHTML(
        'afterbegin',
        button('Sign out', async () => {
          await kitchen('logout');
          await start();
        }),
      );
    }
    problem(e);
  }
}
perform(async () => {
  await start();
  if (fromEmail) {
    if (me?.guest) accountLogin(false);
    const otherSite =
      location.hostname === 'workbook-dusky.vercel.app'
        ? 'takaltally.vercel.app'
        : location.hostname === 'takaltally.vercel.app'
          ? 'workbook-dusky.vercel.app'
          : '';
    const returnLink = otherSite
      ? ' If you started on <a rel="noreferrer" href="https://' +
        otherSite +
        '/teams.html">' +
        otherSite +
        '</a>, sign in there to keep your guest access.'
      : '';
    (sheet.open ? $('contents') : space).insertAdjacentHTML(
      'afterbegin',
      '<p class="info" role="status">' + h(fromEmail) + returnLink + '</p>',
    );
  }
});
