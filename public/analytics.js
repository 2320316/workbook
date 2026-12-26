'use strict';
(() => {
  const { origin, pathname, search, hash } = location;
  const sites = ['https://takaltally.vercel.app', 'https://workbook-dusky.vercel.app'];
  const pages = ['/', '/index.html', '/teams.html', '/privacy.html', '/terms.html', '/legal.html'];
  if (window.va || document.getElementById('cookie-choice')) return;
  const key = 'tt-analytics-choice';
  const blocked = !!navigator.globalPrivacyControl || navigator.doNotTrack === '1';
  function read() {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  const banner = document.createElement('section');
  banner.id = 'cookie-choice';
  banner.setAttribute('aria-labelledby', 'cookie-title');
  banner.innerHTML = `<div class="frame"><div><strong id="cookie-title">Cookies &amp; storage</strong>
   <p>We use essential cookies for sign-in and browser storage for menus. ${blocked ? 'Your browser has turned off analytics.' : 'May we also count page views to improve TakalTally?'} <a href="privacy.html#storage">Learn more</a></p></div>
   <div class="actions"><button type="button" data-choice="essential">Essential only</button>
   ${blocked ? '' : '<button type="button" data-choice="allow">Allow analytics</button>'}</div></div>`;
  const settings = document.createElement('button');
  settings.type = 'button';
  settings.textContent = 'Cookie settings';
  settings.className = 'cookie-settings';
  const links = document.querySelector('footer .legal-links');
  links?.insertBefore(settings, links.querySelector('a[href="legal.html"]'));
  document.body.prepend(banner);
  let choice = read();
  banner.hidden = choice === 'allow' || choice === 'essential';
  let editing = false;
  settings.onclick = () => {
    editing = true;
    banner.hidden = false;
    banner.querySelector('button').focus();
    banner.scrollIntoView?.({ block: 'start' });
  };
  function allowed() {
    return !blocked && choice === 'allow' && read() === 'allow';
  }
  function choose(value) {
    choice = value;
    banner.hidden = true;
    if (editing) settings.focus();
    editing = false;
    load();
  }
  banner.onclick = (e) => {
    const value = e.target.dataset.choice;
    if (!value) return;
    try {
      localStorage.setItem(key, value);
    } catch {}
    choose(value);
  };
  window.addEventListener('storage', (e) => {
    if (e.key === key || e.key === null) {
      const saved = read();
      if (saved) choose(saved);
      else {
        choice = null;
        banner.hidden = false;
      }
    }
  });
  load();
  function load() {
    if (!allowed() || !sites.includes(origin) || !pages.includes(pathname) || window.va) return;

    // Skip private links before Teams removes credentials and invitations from the URL.
    if (pathname === '/teams.html' && (search || hash)) return;
    const query = new URLSearchParams(search),
      fragment = new URLSearchParams(hash.slice(1));
    if (
      query.has('team') ||
      query.has('code') ||
      ['invite', 'access_token', 'refresh_token'].some((key) => fragment.has(key))
    )
      return;

    // The SDK reads document.referrer separately from the URL passed to beforeSend.
    // Only allow an empty referrer or an HTTP(S) origin without a path or parameters.
    if (document.referrer && !/^https?:\/\/[^/?#@]+\/$/.test(document.referrer)) return;

    const url = origin + (pathname === '/index.html' ? '/' : pathname);
    window.va = function () {
      (window.vaq = window.vaq || []).push(arguments);
    };
    window.va('beforeSend', ({ type }) =>
      allowed() && location.pathname === pathname && type === 'pageview' ? { type, url } : null,
    );

    const script = document.createElement('script');
    script.src = '/_vercel/insights/script.js';
    script.async = true;
    script.referrerPolicy = 'no-referrer';
    document.head.append(script);
  }
})();
