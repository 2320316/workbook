const { createClient } = require('@supabase/supabase-js');
const accountFlows = require('../server/access.cjs');
const project = require('../server/project.cjs');
const options = {
  auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false },
};
const names = {
  access: '__Host-ml-access',
  refresh: '__Host-ml-refresh',
  guest: '__Host-ml-guest',
  pkce: '__Host-tt-pkce',
};

// A same-origin cookie boundary keeps auth credentials out of browser JS.
// The Edge Function verifies the caller independently and enforces roles.
module.exports = async function kitchen(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Cookie');
  const fail = (status, error) => res.status(status).json({ error });
  if (
    req.method !== 'POST' ||
    req.headers.origin !== 'https://' + req.headers.host ||
    req.headers['x-marketlist'] !== '1' ||
    req.headers['content-type']?.split(';')[0] !== 'application/json'
  )
    return fail(403, 'Use Teams from the app.');
  if (!project.url || !project.publishable)
    return fail(503, 'Team storage is not connected yet. Your local menus are available.');
  const { action, payload = {} } = req.body || {};
  if (typeof action !== 'string' || !payload || typeof payload !== 'object')
    return fail(400, 'Invalid request.');
  if (
    ['register', 'guest', 'acceptTerms'].includes(action) &&
    payload.termsVersion !== '2026-12-24'
  )
    return fail(400, 'Review and agree to the current Terms of Service.');
  const cookies = req.cookies || {};
  const outgoing = {};
  function cookie(key, value, seconds = 2592000) {
    outgoing[key] =
      names[key] +
      '=' +
      (value || '') +
      '; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=' +
      (value ? seconds : 0);
    res.setHeader('Set-Cookie', Object.values(outgoing));
  }
  const guestKey = cookies[names.guest];
  const refresh = cookies[names.refresh];
  let access = cookies[names.access];
  if (action === 'session' && !access && !refresh && !guestKey)
    return res.json({ signedIn: false, publicEmail: process.env.WORKBOOK_PUBLIC_EMAIL === 'true' });
  const client = createClient(project.url, project.publishable, options);
  const saveSession = (s) => {
    access = s.access_token;
    cookie('access', access);
    cookie('refresh', s.refresh_token);
  };
  const edge = async (op, data, token) => {
    const response = await fetch(project.url + '/functions/v1/kitchen', {
      method: 'POST',
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        apikey: project.publishable,
        'x-region': 'ap-southeast-1',
      },
      body: JSON.stringify({
        action: op,
        payload: data,
        access: token,
        guestKey: ['rightsRequest', 'previewInvite'].includes(op) ? undefined : guestKey,
      }),
      signal: AbortSignal.timeout(18000),
    });
    const value = await response.json();
    if (!response.ok) {
      const error = Error(value.error || 'Team service is unavailable.');
      error.httpStatus = response.status;
      throw error;
    }
    return value;
  };
  try {
    if (accountFlows.actions.includes(action))
      return await accountFlows.handle({
        action,
        payload,
        req,
        res,
        cookie,
        fail,
        saveSession,
        access,
        refresh,
        client,
      });
    if (action === 'previewInvite')
      return res.json(await edge('previewInvite', { token: payload.token }, null));
    // A report does not require a valid session or transmit profile identifiers.
    if (action === 'rightsRequest') {
      const { kind, email, message } = payload;
      return res.json(await edge('rightsRequest', { kind, email, message }, null));
    }
    if (['register', 'login'].includes(action)) {
      const { email, password } = payload;
      if (
        typeof email !== 'string' ||
        email.length > 254 ||
        typeof password !== 'string' ||
        password.length > 128 ||
        (action === 'register' && password.length < 10)
      )
        return fail(400, 'Enter an email and a password of 10 to 128 characters.');
      const credentials = { email: email.trim(), password };
      const result =
        action === 'login'
          ? await client.auth.signInWithPassword(credentials)
          : await client.auth.signUp({
              ...credentials,
              // Only exact production sites may receive email confirmation links.
              options: ['takaltally.vercel.app', 'workbook-dusky.vercel.app'].includes(
                req.headers.host,
              )
                ? { emailRedirectTo: 'https://' + req.headers.host + '/teams.html' }
                : {},
            });
      if (result.error) {
        if (result.error.status === 429) return fail(429, 'Too many requests. Try again later.');
        return fail(
          400,
          action === 'login'
            ? 'Check your email, confirmation and password.'
            : 'Could not register. Check email delivery or continue as a guest.',
        );
      }
      if (result.data.session) {
        if (action === 'register')
          await edge(
            'acceptTerms',
            { termsVersion: payload.termsVersion },
            result.data.session.access_token,
          );
        saveSession(result.data.session);
      }
      return res.json({ verification: !result.data.session });
    }
    if (action === 'logout') {
      cookie('pkce', null);
      if (refresh && access) {
        const { error } = await client.auth.setSession({
          refresh_token: refresh,
          access_token: access,
        });
        if (!error) await client.auth.signOut({ scope: 'local' });
      } else if (guestKey) {
        await edge('endGuest', {}, null);
        cookie('guest', null);
      }
      cookie('access', null);
      cookie('refresh', null);
      return res.json({});
    }
    if (action === 'endGuest') return fail(400, 'Use sign out.');
    if (action === 'guest') {
      if (refresh) return fail(409, 'Sign out before starting a guest session.');
      const r = await edge('guest', { termsVersion: payload.termsVersion }, null);
      if (r.guestKey) cookie('guest', r.guestKey, 604800);
      return res.json({});
    }
    const mfa = action === 'enroll' || action === 'verify';
    if (refresh && access) {
      let exp = 0;
      try {
        exp = JSON.parse(Buffer.from(access.split('.')[1], 'base64url')).exp;
      } catch {}
      if (mfa || !(exp > Date.now() / 1000 + 90)) {
        const { data, error } = await client.auth.setSession({
          refresh_token: refresh,
          access_token: access,
        });
        if (error || !data.session) {
          cookie('access', null);
          cookie('refresh', null);
          return fail(401, 'Session expired. Please sign in again.');
        }
        saveSession(data.session);
      }
    } else if (mfa) return fail(401, 'Please sign in.');
    if (mfa) {
      if (action === 'enroll') {
        const factors = await client.auth.mfa.listFactors();
        if (factors.error) return fail(400, 'Could not check your authenticator.');
        const verified = factors.data.totp.find((f) => f.status === 'verified');
        if (verified) return res.json({ factor: verified.id });
        const { data, error } = await client.auth.mfa.enroll({
          factorType: 'totp',
          issuer: 'TakalTally',
        });
        if (error) return fail(400, 'Could not start authenticator setup.');
        return res.json({ factor: data.id, secret: data.totp.secret });
      }
      if (!/^[\da-f-]{36}$/.test(payload.factor) || !/^\d{6}$/.test(payload.code))
        return fail(400, 'Enter the six-digit code.');
      const { data, error } = await client.auth.mfa.challengeAndVerify({
        factorId: payload.factor,
        code: payload.code,
      });
      if (error || !data.access_token) return fail(400, 'Check the code and try again.');
      saveSession(data);
      return res.json({});
    }
    const result = await edge(action, payload, access);
    if (result.guestKey || result.deleteAuth) return fail(500, 'Unexpected service response.');
    if (action === 'session') result.publicEmail = process.env.WORKBOOK_PUBLIC_EMAIL === 'true';
    return res.json(result);
  } catch (e) {
    if (e.httpStatus === 401) {
      cookie('access', null);
      cookie('refresh', null);
    }
    return e.httpStatus
      ? fail(e.httpStatus, e.message)
      : fail(503, 'Cannot reach team storage. Try again.');
  }
};
