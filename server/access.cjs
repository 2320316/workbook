// Only a short-lived PKCE verifier crosses requests. Auth tokens stay in the gateway cookies.
const { createClient } = require('@supabase/supabase-js');
const project = require('./project.cjs');
const providers = ['apple', 'google', 'azure', 'custom:yahoo'];
const actions = [
  'providers',
  'oauth',
  'exchange',
  'recover',
  'emailLink',
  'emailCode',
  'profile',
  'password',
  'renameProfile',
];
const hosts = ['takaltally.vercel.app', 'workbook-dusky.vercel.app'];
let cached;
async function available() {
  if (cached?.until > Date.now()) return cached.providers;
  const response = await fetch(project.url + '/auth/v1/settings', {
    headers: { apikey: project.publishable },
    signal: AbortSignal.timeout(4000),
  });
  if (!response.ok) throw Error('Provider settings unavailable');
  const { external } = await response.json();
  const list = providers.filter(
    (p) =>
      external?.[p] === true || (p === 'custom:yahoo' && process.env.TAKALTALLY_YAHOO === 'true'),
  );
  cached = { until: Date.now() + 60000, providers: list };
  return list;
}
async function handle({
  action,
  payload: d,
  req,
  res,
  cookie,
  fail,
  saveSession,
  access,
  refresh,
  client,
}) {
  const host = req.headers.host;
  if (action === 'providers')
    return res.json({ providers: hosts.includes(host) ? await available() : [] });
  if (['profile', 'password', 'renameProfile'].includes(action)) {
    if (!access || !refresh) return fail(401, 'Sign in first.');
    const session = await client.auth.setSession({ access_token: access, refresh_token: refresh });
    if (session.error || !session.data.session) return fail(401, 'Sign in again.');
    saveSession(session.data.session);
    const {
      data: { user },
      error,
    } = await client.auth.getUser();
    if (error || !user?.email_confirmed_at || user.is_anonymous)
      return fail(403, 'Confirm your account first.');
    if (action === 'profile')
      return res.json({
        name: String(user.user_metadata?.display_name || user.user_metadata?.full_name || '').slice(
          0,
          48,
        ),
        providers: (user.identities || []).map((i) => i.provider),
      });
    const attributes = {};
    if (action === 'password') {
      if (typeof d.password !== 'string' || d.password.length < 10 || d.password.length > 128)
        return fail(400, 'Use 10 to 128 characters.');
      attributes.password = d.password;
    } else {
      if (typeof d.name !== 'string' || !d.name.trim() || d.name.length > 48)
        return fail(400, 'Use 1 to 48 characters.');
      attributes.data = { display_name: d.name.trim() };
    }
    const changed = await client.auth.updateUser(attributes);
    if (changed.error) return fail(400, 'Could not update your account. Sign in again and retry.');
    return res.json({});
  }
  if (!hosts.includes(host)) return fail(400, 'Open TakalTally on its official website.');
  const redirectTo = 'https://' + host + '/teams.html';
  const verifier = req.cookies?.['__Host-tt-pkce'];
  const key = 'tt-code-verifier';
  const storage = {
    getItem(k) {
      return k === key && verifier ? Buffer.from(verifier, 'base64url').toString() : null;
    },
    setItem(k, v) {
      if (k === key) cookie('pkce', Buffer.from(v).toString('base64url'), 3600);
    },
    removeItem(k) {
      if (k === key) cookie('pkce', null);
    },
  };
  const auth = createClient(project.url, project.publishable, {
    auth: {
      storageKey: 'tt',
      flowType: 'pkce',
      persistSession: true,
      storage,
      detectSessionInUrl: false,
      autoRefreshToken: false,
    },
  }).auth;
  if (action === 'oauth') {
    if (!providers.includes(d.provider) || !(await available()).includes(d.provider))
      return fail(400, 'This sign-in option is unavailable.');
    const { data, error } = await auth.signInWithOAuth({
      provider: d.provider,
      options: {
        redirectTo,
        skipBrowserRedirect: true,
        scopes:
          d.provider === 'azure'
            ? 'email'
            : d.provider === 'custom:yahoo'
              ? 'openid email profile'
              : undefined,
      },
    });
    if (error || !data.url || new URL(data.url).origin !== new URL(project.url).origin)
      return fail(400, 'Could not start sign-in.');
    return res.json({ url: data.url });
  }
  if (action === 'exchange') {
    if (!verifier || typeof d.code !== 'string' || !/^[\w.-]{8,512}$/.test(d.code))
      return fail(400, 'Return to the browser where you started sign-in.');
    const { data, error } = await auth.exchangeCodeForSession(d.code);
    if (error || !data.session) return fail(400, 'This link has expired. Request another one.');
    saveSession(data.session);
    return res.json({ recovery: data.redirectType === 'recovery' });
  }
  if (typeof d.email !== 'string' || d.email.length > 254 || !d.email.includes('@'))
    return fail(400, 'Enter your email address.');
  const email = d.email.trim();
  if (action === 'emailCode') {
    if (typeof d.code !== 'string' || !/^\d{6,10}$/.test(d.code))
      return fail(400, 'Enter the code from your email.');
    const { data, error } = await auth.verifyOtp({ email, token: d.code, type: 'email' });
    if (error || !data.session) return fail(400, 'Invalid or expired code.');
    saveSession(data.session);
    return res.json({});
  }
  const result =
    action === 'recover'
      ? await auth.resetPasswordForEmail(email, { redirectTo })
      : await auth.signInWithOtp({
          email,
          options: { emailRedirectTo: redirectTo, shouldCreateUser: false },
        });
  if (result.error?.status === 429)
    return fail(429, 'Please wait before requesting another email.');
  return res.json({});
}
module.exports = { actions, handle };
