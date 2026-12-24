'use strict';
(() => {
  const { origin, pathname, search, hash } = location;
  const sites = ['https://takaltally.vercel.app', 'https://workbook-dusky.vercel.app'];
  const pages = ['/', '/index.html', '/teams.html', '/privacy.html', '/terms.html', '/legal.html'];
  if (!sites.includes(origin) || !pages.includes(pathname) || window.va) return;
  if (navigator.globalPrivacyControl || navigator.doNotTrack === '1') return;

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
  window.va('beforeSend', ({ type }) => (type === 'pageview' ? { type, url } : null));

  const script = document.createElement('script');
  script.src = '/_vercel/insights/script.js';
  script.async = true;
  script.referrerPolicy = 'no-referrer';
  document.head.append(script);
})();
