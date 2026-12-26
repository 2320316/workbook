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
const params = new URLSearchParams(location.search);
const callbackCode = params.get('code');
const fragment = new URLSearchParams(location.hash.slice(1));
const initialInvite = fragment.get('invite');
const authError = params.has('error') || fragment.has('error');
const onInvitePage = location.pathname === '/join' || location.pathname === '/invite.html';
if (params.has('cancel')) Invitations.remember(null);
let me,
  details,
  invitation =
    initialInvite ||
    (onInvitePage ||
    callbackCode ||
    authError ||
    fragment.has('access_token') ||
    params.has('resume')
      ? Invitations.resume()
      : null),
  busy = false,
  sequence = 0,
  notice;
// Confirmation links may contain a session in the fragment. Never adopt
// credentials supplied by a link. Strip them before rendering the UI.
function confirmationNotice() {
  const confirmed = fragment.has('access_token') || fragment.has('refresh_token');
  if (!authError && !confirmed) return '';
  history.replaceState(null, '', location.pathname);
  return authError
    ? 'Sign-in was not completed. Try again or choose another sign-in method.'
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
  $('contents').querySelector('.start-camera,input:not([hidden]):not([readonly]),select')?.focus();
}
const termsVersion = '2026-12-24';
const privacyLink =
  '<a href="privacy.html" target="_blank" rel="noopener noreferrer">Privacy Policy</a>';
const termsLink =
  '<a href="terms.html" target="_blank" rel="noopener noreferrer">Terms of Service</a>';
const agreement = Entry.agreement;
function guestAccess() {
  const joinNow = !!(invitation && details);
  modal(
    'Are you sure you want to continue as a guest?',
    (joinNow ? Entry.nickname : '') +
      '<p>Guest team access lasts up to seven days in this browser. Signing out or clearing cookies ends access. Personal costings stay on this device and won’t sync.</p>' +
      agreement() +
      (joinNow
        ? ''
        : '<p>Have an invitation? ' + button('Scan QR code', scanInvite, 'plain') + '</p>'),
    joinNow ? (details.approval ? 'Request to join' : 'Join team') : 'Start guest session',
    async (d) => {
      await kitchen('guest', { termsVersion: d.termsVersion });
      Entry.rememberLocal();
      if (joinNow) {
        try {
          return await finishJoin(d.nickname);
        } catch (e) {
          sheet.close();
          await start();
          throw e;
        }
      }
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
function accountLogin(create) {
  if (create) params.set('signup', '1');
  sheet.close();
  landing();
}
function landing(offline = false) {
  show('');
  const preview = details
    ? '<div class="invitation-details"><h2>' +
      h(details.title) +
      '</h2><p>Join as <b>' +
      h(details.access) +
      '</b>' +
      (details.approval ? ' · Owner approval required' : '') +
      '</p><p>Expires ' +
      h(time(details.expires)) +
      '</p></div>'
    : '';
  Entry.mount(space, {
    session: me || {},
    team: true,
    details: preview,
    offline,
    scan: scanInvite,
    guest: () => guestAccess(),
    success: async () => {
      Entry.rememberLocal();
      await start();
    },
  });
  if (params.get('signup') === '1') {
    params.delete('signup');
    space.querySelector('[data-go=register]')?.click();
  }
}
function changePassword() {
  modal(
    'Set a new password',
    Entry.password(true) +
      '<label>Confirm password<input name="confirm" type="password" required autocomplete="new-password"></label>',
    'Save password',
    async (d) => {
      if (d.password !== d.confirm) throw Error('The passwords do not match.');
      await kitchen('password', { password: d.password });
      sheet.close();
      await start();
      flash('Password updated');
    },
  );
}
async function profile() {
  const data = await kitchen('profile');
  const providers = data.providers.map((p) => h(Entry.names[p] || p)).join(', ');
  modal(
    'My profile',
    '<label>Display name<input name="name" value="' +
      h(data.name) +
      '" maxlength="48" required placeholder="e.g. Nadine"></label><p>Linked sign-in methods · ' +
      providers +
      '</p>',
    'Save profile',
    async (d) => {
      await kitchen('renameProfile', d);
      sheet.close();
      flash('Profile updated');
    },
  );
}
function account() {
  const guest = me.guest;
  const rights =
    '<p class="compact"><a href="legal.html#contact" target="_blank" rel="noopener noreferrer">Request my data or account deletion</a></p>';
  modal(
    guest ? 'Guest access' : 'Your account',
    '<div class="actions"><a class="link" href="/">My costings</a><a class="link" href="/?sync=1">Cloud sync</a></div>' +
      rights +
      (guest
        ? `<p>Guest teams expire seven days after starting this session. Signing out or clearing cookies ends your access. To keep your team, sign in on this device and claim it.</p><div class="actions">${button('Sign in', () => accountLogin(false), 'primary')}${button('Create account', () => accountLogin(true))}</div>`
        : `<p>${h(me.email)}</p><p class="stamp">Account ID<br>${h(me.id)}</p>
    <div class="actions">${button('My profile', profile)}${button('Change password', changePassword)}${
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
      try {
        sessionStorage.removeItem('tt-local');
      } catch {}
      Invitations.remember(null);
      invitation = null;
      details = null;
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
  const waiting = me.requests?.find((r) => r.team === t.id)?.waiting;
  const open = () =>
    ['owner', 'editor'].includes(t.access)
      ? location.assign('/?team=' + encodeURIComponent(t.id))
      : openLimited(t.id);
  return `<article class="entry"><div class="row"><div><h3>${h(t.title)}</h3><small>${h(t.menu_name)} · ${h(t.access)}</small></div>
  <div class="actions">${button(t.access === 'shopper' ? 'Open shopping list' : 'Open menu', open, 'primary')}
  ${own ? button('Invite members', () => chooseInvite(t), 'tint') + button(waiting ? 'Members · ' + waiting + ' pending' : 'Members', () => roster(t)) : ''}${button(own ? 'Delete team' : 'Leave', () => removeTeam(t), 'plain danger')}</div></div>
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
    <div class="split"><section class="panel">${
      me.teams.length
        ? me.teams
            .filter((t) => t.access === 'owner')
            .map(teamRow)
            .join('') +
          (me.teams.some((t) => t.access !== 'owner')
            ? (params.has('shared') ? '' : '<h2>Shared with me</h2>') +
              me.teams
                .filter((t) => t.access !== 'owner')
                .map(teamRow)
                .join('')
            : '')
        : '<h2>Start a shared menu</h2><p>Create a team for a dinner, a class or a production day. Start fresh or copy one local menu.</p><img class="plate" src="kitchen.webp" alt="">'
    }</section>
    <aside>${me.guest ? `<div class="panel"><h2>Keep your work</h2><p>Guest access expires after seven days. Sign in on this browser to claim a team you created.</p><div class="actions">${button('Sign in', () => accountLogin(false), 'tint')}${button('Create account', () => accountLogin(true), 'plain')}</div></div>` : ''}
    <div class="panel"><h2>Join a team</h2><p>Scan an invitation or paste a link from the owner.</p><div class="actions">${button('Scan QR or paste link', scanInvite, 'tint')}</div></div></aside></div>`);
}
function createTeam() {
  if (me.accepted === false) return reviewTerms();
  let menus = [];
  try {
    const local = JSON.parse(
      localStorage.getItem('marketlist-v2') || localStorage.getItem('marketlist-v1') || '{}',
    );
    if (Array.isArray(local.menus)) menus = local.menus.filter((m) => !m.trashedAt);
  } catch {}
  const currencies =
    'PHP USD EUR GBP JPY SGD AUD CAD INR IDR MYR THB KRW CNY AED NZD VND HKD'.split(' ');
  const choices = menus.length
    ? `<fieldset class="menu-choice"><legend>Shared menu</legend>
      <label><input type="radio" name="mode" value="new" checked>New menu</label>
      <label><input type="radio" name="mode" value="copy">Copy my menu</label>
    </fieldset>`
    : '';
  modal(
    'New team',
    `<div class="team-setup">
     <label>Team name<input required name="title" maxlength="90" placeholder="e.g. Sunday lunch crew"></label>
     ${choices}
     <fieldset id="new-shared">
       <legend>Set up your menu</legend>
       <label>Menu name<input name="name" maxlength="110" required placeholder="e.g. Sunday merienda"></label>
       <div class="pair">
         <label>Guests<input name="guests" type="number" required min="1" max="100000" value="4"></label>
         <label>Currency<select name="currency">${currencies.map((c) => '<option>' + c + '</option>').join('')}</select></label>
       </div>
       <p class="compact">Enter how many people you’ll feed. You can change this and add recipes later.</p>
       <details><summary>Add a date or sections (optional)</summary>
         <label>Event date<input type="date" name="date" min="0001-01-01" max="9999-12-31"></label>
         <label>Sections<input name="sections" maxlength="500" placeholder="Snacks, Drinks"></label>
         <p class="compact">Group similar dishes together. Separate the group names with commas.</p>
       </details>
     </fieldset>
     ${
       menus.length
         ? `<fieldset id="copy-shared" hidden disabled>
        <legend>Choose a personal menu</legend>
        <label>Menu to copy<select required name="source"><option value="">Choose a menu</option>
        ${menus.map((m, i) => '<option value="' + i + '">' + h(m.name) + '</option>').join('')}</select></label>
        <p class="compact">Your original stays private. The team gets a separate copy of recipes, ingredient prices, budgets and selling settings. Stock, receipts, shopping stops and your recipe library stay private.</p>
      </fieldset>`
         : ''
     }
      ${me.guest ? '<p class="info">This team expires with your seven-day guest session unless you claim it.</p>' : ''}
    </div>`,
    'Create team and menu',
    async (d) => {
      const title = d.title.trim();
      if (!title) throw Error('Enter a team name.');
      let menu;
      if (d.mode === 'copy') {
        const source = menus[d.source];
        if (!source) throw Error('Choose a menu to copy.');
        menu = Ledger.copyMenu(source, source.name);
      } else {
        if (!d.name.trim()) throw Error('Enter a menu name.');
        menu = Ledger.menu(d.name.trim(), +d.guests, d.date, d.currency);
        menu.sections = d.sections
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean)
          .map(Ledger.section);
      }
      const r = await kitchen('create', { title, menu });
      sheet.close();
      location.assign('/?team=' + encodeURIComponent(r.id));
    },
  );
  const choicesBox = sheet.querySelector('.menu-choice');
  if (choicesBox)
    choicesBox.onchange = () => {
      const copy = $('task').elements.mode.value === 'copy';
      $('new-shared').disabled = $('new-shared').hidden = copy;
      $('copy-shared').disabled = $('copy-shared').hidden = !copy;
      $('submit-area').querySelector('button').textContent = copy
        ? 'Create team with copy'
        : 'Create team and menu';
      $('problem').textContent = '';
    };
  $('new-shared').addEventListener(
    'invalid',
    (event) => {
      const details = event.target.closest('details');
      if (details) details.open = true;
    },
    true,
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
  const { members, pending, requests = [] } = await kitchen('roster', { team });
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
        `<div class="entry row"><small>${h(p.access)} · ${p.used}/${p.seats} joined · expires ${h(time(p.expires))}</small>${button(
          'Revoke',
          async () => {
            await kitchen('revoke', { team, digest: p.digest });
            await roster(t);
          },
          'plain danger',
        )}</div>`,
    )
    .join('');
  const review = requests
    .map((r) => {
      const decide = async (accept) => {
        await kitchen('resolveRequest', { team, digest: r.invite, person: r.person, accept });
        await start();
        const lastRoster = await roster(t);
        if (accept) {
          const member = lastRoster.find((m) => m.person === r.person && m.invite === r.invite);
          if (member) showJoin($('joined'), member.nickname);
        }
      };
      return (
        '<div class="entry"><b>' +
        h(r.nickname) +
        '</b> · ' +
        h(r.access) +
        '<div class="actions">' +
        button('Approve', () => decide(true), 'primary') +
        button('Decline', () => decide(false), 'danger') +
        '</div></div>'
      );
    })
    .join('');
  modal(
    t.title,
    button('Invite members', () => chooseInvite(t), 'primary') +
      '<div id="joined" role="status"></div>' +
      (review ? '<h3>Join requests</h3>' + review : '') +
      '<h3>Members</h3>' +
      (memberRows || '<p>No other members yet.</p>') +
      (pendingRows ? '<h3>Active invitations</h3>' + pendingRows : ''),
    '',
    null,
  );
  return members;
}
async function finishJoin(nickname) {
  const { id, pending } = await kitchen('join', { token: invitation, nickname });
  Invitations.remember(null);
  invitation = null;
  details = null;
  sheet.close();
  history.replaceState(null, '', '/teams.html');
  if (pending) {
    await start();
    flash('Request sent. Check Shared with me after the owner approves.');
    return;
  }
  history.replaceState(null, '', '/teams.html?open=' + encodeURIComponent(id));
  await start();
}
function confirmJoin() {
  show(`<section class="panel join-confirm"><p class="eyebrow">Team invitation</p><h1>${h(details.title)}</h1>
   <p>Join as <b>${h(details.access)}</b> · Expires ${h(time(details.expires))}</p>
   <form id="join-confirm">${Entry.nickname}<p class="compact">Your nickname and role are visible to the team owner.</p>
   <div class="actions"><button class="primary" type="submit">${details.approval ? 'Request to join' : 'Join team'}</button>
   <a href="teams.html?cancel=1" class="link">Cancel</a></div></form></section>`);
  $('join-confirm').onsubmit = (e) => {
    e.preventDefault();
    perform(() => finishJoin(e.target.elements.nickname.value));
  };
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
      ${t.id ? button('Directions', () => directionsPrompt(directions(t), modal)) : ''}</div>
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
  details = null;
  try {
    if (invitation) {
      const token = Invitations.parse(invitation);
      if (!token) {
        Invitations.remember(null);
        history.replaceState(null, '', '/join');
        throw Error('Invalid invitation. Ask the owner for a new link.');
      }
      Invitations.remember(token);
      history.replaceState(null, '', '/join');
      invitation = token;
      details = await kitchen('previewInvite', { token });
    }
    me = await kitchen('session');
    if (!me.signedIn) {
      landing();
      if (params.has('scan')) {
        params.delete('scan');
        history.replaceState(null, '', '/teams.html');
        scanInvite();
      }
      return;
    }
    Entry.rememberLocal();
    $('account').textContent = me.guest
      ? 'Guest account'
      : (me.email?.slice(0, 1).toUpperCase() || '') + ' · Account';
    if (me.accepted === false) {
      show(
        '<section class="panel"><h2>Before you continue</h2>' +
          button('Review terms', reviewTerms, 'primary') +
          '</section>',
      );
      reviewTerms();
      return;
    }
    if (invitation) {
      confirmJoin();
      return;
    }
    const id = new URLSearchParams(location.search).get('open');
    if (id && me.teams.some((t) => t.id === id)) {
      await openLimited(id);
      return;
    }
    if (params.has('shared')) {
      me.teams = me.teams.filter((t) => t.access !== 'owner');
      home();
      if (!me.teams.length)
        space.querySelector('section.panel').innerHTML =
          '<p>No shared menus yet. Scan an invitation to join a team.</p>';
      space.querySelector('h1').textContent = 'Shared with me';
      space.querySelector('.top .actions').innerHTML =
        '<a class="link" href="/teams.html">All teams</a>';
      return;
    }
    home();
    if (params.has('create')) {
      params.delete('create');
      history.replaceState(null, '', '/teams.html');
      createTeam();
    }
    if (params.has('scan')) {
      params.delete('scan');
      history.replaceState(null, '', '/teams.html');
      scanInvite();
    }
    if (params.has('account')) {
      params.delete('account');
      history.replaceState(null, '', '/teams.html');
      account();
    }
  } catch (e) {
    me = null;
    if (invitation) {
      if (e.status === 410 || e.status === 400) Invitations.remember(null);
      show(
        '<section class="panel"><h1>Invitation unavailable</h1><p>' +
          h(e.message) +
          '</p><div class="actions">' +
          button('Try again', start) +
          button('Scan another QR', scanInvite) +
          '<a href="teams.html?cancel=1" class="link">Teams</a></div></section>',
      );
      return;
    }
    landing(e.status !== 401 && e.status !== 403);
    if (e.status === 403)
      space.insertAdjacentHTML(
        'afterbegin',
        button('Sign out', async () => {
          await kitchen('logout');
          await start();
        }),
      );
    problem(e);
  }
}
perform(async () => {
  let recovery = false,
    notice = fromEmail;
  if (callbackCode) {
    history.replaceState(null, '', '/teams.html');
    try {
      recovery = (await kitchen('exchange', { code: callbackCode })).recovery;
    } catch (e) {
      notice = e.message;
    }
  }
  await start();
  if (recovery && me?.signedIn && !me.guest) changePassword();
  if (notice)
    (sheet.open ? $('contents') : space).insertAdjacentHTML(
      'afterbegin',
      '<p class="info" role="status">' + h(notice) + '</p>',
    );
});
