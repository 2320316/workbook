import postgres from 'npm:postgres@3.4.7';
import { run, Problem } from './actions.mjs';
import { Ledger, validateWorkspace } from './shared.mjs';

const sql = postgres(Deno.env.get('SUPABASE_DB_URL'), {
  prepare: false,
  max: 1,
  idle_timeout: 10,
  connect_timeout: 8,
});
const url = Deno.env.get('SUPABASE_URL');
const key = (name, legacy) =>
  Object.values(JSON.parse(Deno.env.get(name) || '{}'))[0] || Deno.env.get(legacy);
const publishable = key('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY');
const service = key('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY');
const reply = (body, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
async function authenticated(access) {
  if (!access) return null;
  if (typeof access !== 'string' || access.length > 12000) throw new Problem(401, 'Sign in again.');
  const response = await fetch(url + '/auth/v1/user', {
    headers: { apikey: publishable, Authorization: 'Bearer ' + access },
  });
  if (!response.ok) throw new Problem(401, 'Please sign in again.');
  // Only read claims from the exact bearer token just verified by GoTrue.
  const user = await response.json();
  const payload = access.split('.')[1].replaceAll('-', '+').replaceAll('_', '/');
  const claims = JSON.parse(atob(payload));
  if (
    claims.sub !== user.id ||
    !claims.session_id ||
    claims.role !== 'authenticated' ||
    user.is_anonymous
  )
    throw new Problem(401, 'Please sign in again.');
  return {
    id: user.id,
    sid: claims.session_id,
    aal: claims.aal,
    confirmed: !!user.email_confirmed_at,
    email: user.email,
  };
}
Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply({ error: 'POST required.' }, 405);
  try {
    const raw = await req.text();
    if (raw.length > 3100000) return reply({ error: 'Cloud sync supports up to 3 MB.' }, 413);
    const { access, guestKey, action, payload } = JSON.parse(raw);
    if (raw.length > 950000 && action !== 'workspaceWrite')
      return reply({ error: 'This menu is too large to share.' }, 413);
    if (typeof action !== 'string' || (guestKey && !/^[0-9a-f]{64}$/.test(guestKey)))
      return reply({ error: 'Invalid request.' }, 400);
    const actor = await authenticated(access);
    const data = await sql.begin(async (tx) =>
      run(
        (statement, ...args) => tx.unsafe(statement, args),
        actor,
        guestKey,
        action,
        payload || {},
        Ledger,
        validateWorkspace,
      ),
    );
    if (data.deleteAuth) {
      // The transaction first freezes access and records the admin decision.
      // If Auth is unavailable the frozen account remains visible for a retry.
      const headers = { apikey: service };
      if (!service.startsWith('sb_secret_')) headers.Authorization = 'Bearer ' + service;
      const removed = await fetch(url + '/auth/v1/admin/users/' + data.deleteAuth, {
        method: 'DELETE',
        headers,
      });
      if (!removed.ok)
        throw new Problem(503, 'Account locked. Retry deletion to finish removing the login.');
      return reply({});
    }
    return reply(data);
  } catch (error) {
    if (error instanceof Problem) return reply({ error: error.message }, error.status);
    if (error instanceof SyntaxError) return reply({ error: 'Malformed request.' }, 400);
    console.error('Kitchen request failed', error.code || error.name);
    return reply({ error: 'Could not complete the request. Refresh and try again.' }, 500);
  }
});
