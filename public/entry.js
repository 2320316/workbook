'use strict';
const Entry = (() => {
  const names = { apple: 'Apple', google: 'Google', azure: 'Microsoft', 'custom:yahoo': 'Yahoo' };
  const links =
    '<a href="terms.html" target="_blank" rel="noopener noreferrer">Terms of Service</a>';
  const privacy =
    '<a href="privacy.html" target="_blank" rel="noopener noreferrer">Privacy Policy</a>';
  const agreement = () =>
    '<label class="terms-check"><input type="checkbox" name="termsVersion" value="2026-12-24" required><span>I agree to the ' +
    links +
    '.</span></label><p class="compact privacy-note">Read the ' +
    privacy +
    ' to learn how we use your data.</p>';
  const email =
    '<label>Email<input type="email" name="email" required autocomplete="email" maxlength="254" placeholder="you@example.com"></label>';
  const password = (create) =>
    '<label>Password<input type="password" required name="password" maxlength="128" ' +
    (create
      ? 'minlength="10" autocomplete="new-password" placeholder="At least 10 characters"'
      : 'autocomplete="current-password"') +
    '></label>';
  const fields = (create) => email + password(create);
  const pilot =
    '<p class="auth-note">Email signup is in pilot testing. Confirmation emails currently reach project members only. Guest access is open to everyone.</p>';
  const googleOption = `<button type="button" class="provider google" data-provider="google" aria-describedby="google-status"><img src="google.svg" alt="" width="20" height="20">Continue with Google</button>
    <div id="google-status" role="status"></div>
    <div class="entry-divider">or</div>`;
  const scanIcon =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6M7 7h3v3H7zM14 7h3v3h-3zM7 14h3v3H7zM14 14h3v3h-3z"/></svg>';
  const nickname =
    '<label>Your nickname<input required name="nickname" placeholder="e.g. Nadine" maxlength="48" autocomplete="nickname" pattern=".*\\S.*"></label>';
  function rememberLocal() {
    try {
      sessionStorage.setItem('tt-local', '1');
    } catch {}
  }
  function localSession() {
    try {
      return sessionStorage.getItem('tt-local') === '1';
    } catch {
      return false;
    }
  }
  function mount(
    container,
    { session = {}, details = '', team = false, guest, success, scan, offline = false },
  ) {
    const title = details
      ? 'You’re invited'
      : team
        ? 'Cook together'
        : 'Plan together.<br>Cost with confidence.';
    const prompt = team
      ? 'Share a menu, coordinate the shopping and track what everyone spends.'
      : 'Build menus, cost each plate and shop with your team.';
    container.innerHTML = `<div class="access-layout"><section class="access-story">
   <p class="entry-kicker">${details ? 'Team invitation' : team ? 'TakalTally Teams' : 'Menu planning & costing'}</p>
   <h1>${title}</h1>${details || '<p class="entry-tag">' + prompt + '</p>'}
   <img src="kitchen.webp" width="990" height="440" alt=""></section>
   <section class="access-card" aria-label="Account access">
     <div id="access-form"></div>
     <div id="provider-list" hidden></div>
     <button id="guest-start" type="button" class="entry-guest">${details ? 'Join as guest' : 'Continue as guest'}</button>
     ${details ? '<a class="decline" href="teams.html?cancel=1">Decline invitation</a>' : '<div class="entry-scan">Have an invitation?<button type="button" id="entry-scan" class="plain">' + scanIcon + 'Scan QR code</button></div>'}
   </section></div>`;
    const panel = container.querySelector('#access-form');
    const providers = container.querySelector('#provider-list');
    const go = (op, text) =>
      '<button class="plain" type="button" data-go="' + op + '">' + text + '</button>';
    let mode = 'login',
      address = '',
      saving = false,
      googleUnavailable = false;
    function renderForm(next) {
      mode = next;
      const signup = mode === 'register',
        login = mode === 'login',
        sent = mode === 'sent',
        code = mode === 'emailCode',
        recover = mode === 'recover';
      const label = signup
        ? 'Create account'
        : login
          ? 'Sign in'
          : code
            ? 'Verify code'
            : recover
              ? 'Send reset link'
              : 'Email me a link';
      const body = sent
        ? '<h2>Check your email</h2><p class="auth-note">If your address is eligible, follow the link in your email using this browser. Return here to finish signing in.</p>' +
          go('resume', 'Continue after verification') +
          go('login', 'Back to sign in')
        : `<form id="login">
       ${login || signup ? '<div class="entry-tabs"><button type="button" data-go="login" aria-pressed="' + login + '">Sign in</button><button type="button" data-go="register" aria-pressed="' + signup + '">Create account</button></div>' : '<h2>' + (recover ? 'Reset password' : code ? 'Check your email' : 'Email sign-in') + '</h2>'}
       ${login || signup ? googleOption : ''}
       ${!session.publicEmail && !login ? pilot : ''}
       ${code ? '<p class="auth-note">If the address belongs to an account, open the sign-in link in this browser or enter the code from your email.</p><label>Email code<input name="code" inputmode="numeric" pattern="[0-9]{6,10}" autocomplete="one-time-code" required></label>' : email}
       ${login || signup ? password(signup) : ''}
       ${signup ? agreement() : ''}
       ${login ? '<div class="access-options">' + go('recover', 'Forgot password?') + go('emailLink', 'Email sign-in link') + '</div>' : ''}
       <button class="primary wide" type="submit">${label}</button>
       ${code ? go('resume', 'I opened the email link') : ''}
       ${!login && !signup ? go('login', 'Back to sign in') : ''}
     </form>`;
      const tabs = panel.querySelector('.entry-tabs');
      if (tabs && (login || signup)) {
        // Keep the tab controls mounted so focus and the sliding marker survive a switch.
        const nextForm = document.createElement('template');
        nextForm.innerHTML = body;
        while (tabs.nextSibling) tabs.nextSibling.remove();
        nextForm.content.querySelector('.entry-tabs').remove();
        tabs.after(...nextForm.content.querySelector('form').childNodes);
        for (const control of tabs.querySelectorAll('button'))
          control.setAttribute('aria-pressed', String(control.dataset.go === mode));
        panel.querySelector('#entry-error').textContent = '';
      } else panel.innerHTML = body + '<p role="alert" class="error" id="entry-error"></p>';
      const google = panel.querySelector('[data-provider="google"]');
      if (google) {
        google.onclick = () => signInWith(google);
        if (googleUnavailable)
          panel.querySelector('#google-status').textContent =
            'Google sign-in is currently unavailable.';
      }
      const form = panel.querySelector('form');
      if (form?.elements.email) form.elements.email.value = address;
      if (form)
        form.onsubmit = (e) => {
          e.preventDefault();
          const data = Object.fromEntries(new FormData(form));
          if (data.email) address = data.email;
          submit(async () => {
            const result = await kitchen(mode, code ? { email: address, code: data.code } : data);
            if (mode === 'recover' || result.verification) return renderForm('sent');
            if (mode === 'emailLink') return renderForm('emailCode');
            await success();
          });
        };
    }
    function signInWith(button) {
      const provider = button.dataset.provider;
      const status = provider === 'google' ? panel.querySelector('#google-status') : null;
      submit(async () => {
        if (status) status.textContent = 'Connecting to Google…';
        const { url } = await kitchen('oauth', { provider });
        location.assign(url);
      }, status);
    }
    async function submit(fn, status) {
      if (saving) return;
      saving = true;
      const buttons = container.querySelectorAll('.access-card button');
      buttons.forEach((b) => (b.disabled = true));
      try {
        await fn();
      } catch (e) {
        if (status) {
          status.textContent =
            e.status === 400
              ? 'Google sign-in is unavailable. Use email or continue as a guest.'
              : 'Couldn’t connect to Google. Try again or use email.';
        } else if (panel.isConnected) panel.querySelector('#entry-error').textContent = e.message;
      } finally {
        saving = false;
        buttons.forEach((b) => (b.disabled = false));
      }
    }
    panel.onclick = (e) => {
      const next = e.target.closest('button[data-go]');
      if (!next || saving) return;
      if (next.dataset.go === 'resume') {
        submit(async () => {
          const current = await kitchen('session');
          if (current.signedIn && !current.guest) return success();
          renderForm('login');
        });
        return;
      }
      if (next.dataset.go === mode) return;
      address = panel.querySelector('input[name=email]')?.value || address;
      renderForm(next.dataset.go);
    };
    renderForm('login');
    if (offline)
      panel.innerHTML =
        '<h2>Working offline</h2><p>Open your personal files in this browser. Sign in when the connection returns.</p><a href="/?local=1" class="link">Open local menus</a>';
    container.querySelector('#guest-start').onclick = guest;
    if (!details) container.querySelector('#entry-scan').onclick = scan;
    if (!offline)
      kitchen('providers')
        .then(({ providers: list }) => {
          if (!providers.isConnected || !Array.isArray(list)) return;
          // Google has its own button. The gateway checks availability again on each attempt.
          googleUnavailable = !list.includes('google');
          const status = panel.querySelector('#google-status');
          if (googleUnavailable && status && !status.textContent)
            status.textContent = 'Google sign-in is currently unavailable.';
          const enabled = Object.keys(names).filter(
            (key) => key !== 'google' && list.includes(key),
          );
          if (!enabled.length) return;
          providers.hidden = false;
          providers.innerHTML = enabled
            .map(
              (key) =>
                '<button type="button" class="provider ' +
                key.replace(':', '-') +
                '" data-provider="' +
                key +
                '">' +
                (key === 'apple'
                  ? '<svg aria-hidden="true" viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="M17 12.7c0-2.9 2.4-4.3 2.5-4.4A5.4 5.4 0 0 0 15.2 6c-1.8-.2-3.5 1-4.4 1-.9 0-2.3-1-3.8-.9A5.7 5.7 0 0 0 2.2 9c-2.1 3.6-.5 8.8 1.5 11.6 1 1.4 2.1 2.9 3.6 2.8 1.4-.1 2-1 3.8-1s2.4 1 3.9 1 2.6-1.4 3.5-2.8c1.1-1.6 1.6-3.2 1.6-3.3-.1 0-3.1-1.2-3.1-4.6M14.7 4.2A5.3 5.3 0 0 0 16 .3a5.5 5.5 0 0 0-3.7 1.9A5 5 0 0 0 11 6c1.4.1 2.8-.7 3.7-1.8"/></svg>'
                  : '') +
                'Sign in with ' +
                names[key] +
                '</button>',
            )
            .join('');
          providers.onclick = (e) => {
            const b = e.target.closest('[data-provider]');
            if (b) signInWith(b);
          };
        })
        .catch(() => {});
  }
  return {
    mount,
    agreement,
    fields,
    password,
    nickname,
    names,
    pilot,
    rememberLocal,
    localSession,
  };
})();
