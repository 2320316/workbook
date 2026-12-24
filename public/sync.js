'use strict';
// Tabs, filters, account binding and the last acknowledged versions stay on this device.
function workspaceData() {
  return { version: 2, active: null, menus: db.menus, library: db.library };
}
let syncTimer,
  syncing = false,
  syncMessage = '',
  syncGeneration = 0,
  syncChanges = 0;
const collections = ['menus', 'library'];
function updateSaveStatus() {
  if (sharedId) return;
  const status = $('save-state');
  const waiting = !canStore || !!(db.sync && (syncMessage || db.sync.pending || syncing));
  status.toggleAttribute('data-wait', waiting);
  status.textContent = !canStore
    ? 'Unable to save · Export a backup'
    : !db.sync
      ? 'Saved in this browser'
      : syncMessage ||
        (syncing
          ? 'Saved locally · Syncing…'
          : db.sync.pending
            ? 'Saved locally · Sync pending'
            : 'Saved · Cloud synced');
  $('sync-control').title = db.sync ? 'Manage cloud sync' : 'Set up cloud sync';
}
function stopPersonalSync() {
  syncGeneration++;
  clearTimeout(syncTimer);
  delete db.sync;
  syncMessage = '';
  updateSaveStatus();
}
function scheduleSync(delay = 650) {
  if (!db.sync || sharedId || !canStore) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncPersonal, delay);
}
function startPersonalSync() {
  if (
    db.sync &&
    (typeof db.sync.owner !== 'string' || !Number.isSafeInteger(db.sync.revision) || !db.sync.base)
  )
    delete db.sync;
  updateSaveStatus();
  const check = () => scheduleSync(50);
  window.addEventListener('online', check);
  window.addEventListener('focus', check);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) check();
  });
  setInterval(() => {
    if (!document.hidden && !modal.open) check();
  }, 30000);
  check();
}
async function syncPanel() {
  const link =
    '<p class="hint"><a href="teams.html">Sign in or manage account</a> · <a href="privacy.html">Privacy</a></p>';
  if (db.sync) {
    dialog(
      'Cloud sync',
      info($('save-state').textContent) +
        info(
          syncMessage ||
            'Menus, Trash and saved recipes sync with your confirmed account. Turning sync off keeps both the cloud and browser copies.',
        ) +
        '<div class="actions">' +
        dbtn(
          'Sync now',
          () => {
            closeDialog();
            scheduleSync(0);
          },
          'primary',
        ) +
        dbtn('Turn off sync', () => {
          stopPersonalSync();
          persist();
          closeDialog();
          toast('Sync off · Files kept on this device');
        }) +
        '</div>' +
        link,
      '',
      null,
    );
    return;
  }
  if (!canStore)
    return dialog(
      'Cloud sync',
      info('Resolve the browser storage warning before enabling sync.'),
      '',
      null,
    );
  dialog('Cloud sync', info('Checking your account…'), '', null);
  const loading = $('fields').firstChild;
  try {
    const account = await kitchen('session');
    if (!modal.open || !loading.isConnected) return;
    if (!account.signedIn || account.guest || !account.accepted) {
      dialog(
        'Cloud sync',
        info(
          'Sign in with a confirmed email account and accept the terms in Teams. Return here to turn on sync. Guest menus stay on this device.',
        ) + link,
        '',
        null,
      );
      return;
    }
    dialog(
      'Sync your costings?',
      info(
        'Merge all personal menus, including Trash, prices, shopping records and saved recipes on this device with ' +
          account.email +
          ' in Supabase (Singapore). This includes future changes. Different edits are kept as separate copies.',
      ) +
        info(
          'Use a private device. Browser copies remain after sign-out. To remove them, use Files → Clear local data. Team members cannot open your personal files.',
        ) +
        link,
      'Turn on sync',
      () => {
        closeDialog();
        db.sync = { owner: account.id, revision: 0, base: {}, pending: true };
        persist();
        scheduleSync(0);
      },
    );
  } catch {
    if (loading.isConnected && modal.open)
      dialog(
        'Cloud sync',
        info(
          'Could not check your account. Your local files remain available. Try again when connected.',
        ) + link,
        '',
        null,
      );
  }
}
// Postgres jsonb can reorder object keys. Compare canonical values, ignoring ordering of keys.
async function fingerprints(workspace) {
  const pairs = [];
  for (const kind of collections)
    for (const item of workspace[kind]) {
      const json = JSON.stringify(item, (_, v) =>
        v && typeof v === 'object' && !Array.isArray(v)
          ? Object.fromEntries(
              Object.keys(v)
                .sort()
                .map((k) => [k, v[k]]),
            )
          : v,
      );
      pairs.push(
        crypto.subtle
          .digest('SHA-256', new TextEncoder().encode(json))
          .then((bytes) => [
            kind + '/' + item.id,
            Array.from(new Uint8Array(bytes), (n) => n.toString(16).padStart(2, '0')).join(''),
          ]),
      );
    }
  return Object.fromEntries(await Promise.all(pairs));
}
function mergeFiles(local, remote, base, here, there) {
  const result = { version: 2, active: null, menus: [], library: [] };
  let conflicts = 0,
    pending = false;
  for (const kind of collections) {
    const a = new Map(local[kind].map((x) => [x.id, x]));
    const b = new Map(remote[kind].map((x) => [x.id, x]));
    for (const id of new Set([...a.keys(), ...b.keys()])) {
      const key = kind + '/' + id,
        x = a.get(id),
        y = b.get(id);
      if (here[key] === there[key] || here[key] === base[key]) {
        if (y) result[kind].push(y);
      } else if (there[key] === base[key]) {
        if (x) result[kind].push(x);
        pending = true;
      } else {
        // Both changed since this device last synced. Even an edit racing a deletion survives.
        if (y) result[kind].push(y);
        if (x) {
          result[kind].push({ ...x, id: L.uid(), name: x.name.slice(0, 92) + ' (local copy)' });
          pending = true;
        }
        conflicts++;
      }
    }
  }
  return { result, pending, conflicts };
}
function applyIncoming(merged) {
  const id = db.active;
  db.menus = merged.menus;
  db.library = merged.library;
  db.open = db.open.filter((key) => db.menus.some((x) => x.id === key && !x.trashedAt));
  past.length = 0;
  pendingGPS++;
  origin = null;
  expanded.clear();
  activate(db.open.includes(id) ? id : null);
  if (!m) view = 'home';
  render();
}
async function syncPersonal() {
  const link = db.sync,
    generation = syncGeneration;
  const current = () => generation === syncGeneration && !!db.sync && canStore;
  if (!link || sharedId || !current()) return;
  if (syncing) {
    scheduleSync(900);
    return;
  }
  syncing = true;
  syncMessage = '';
  updateSaveStatus();
  try {
    const { owner, revision, base } = link;
    const fresh = await kitchen('workspaceRead', { owner, revision });
    if (!current()) return;
    if (fresh.revision !== revision) {
      if (!fresh.workspace || fresh.revision < revision) throw Error('Unexpected revision');
      const remote = validateWorkspace(fresh.workspace);
      const stamp = syncChanges,
        local = structuredClone(workspaceData());
      const [here, there] = await Promise.all([fingerprints(local), fingerprints(remote)]);
      if (!current()) return;
      if (modal.open || syncChanges !== stamp || root.querySelector('input:focus,select:focus')) {
        syncMessage = 'Saved locally · Update waiting';
        scheduleSync(2000);
        return;
      }
      const { result, pending, conflicts } = mergeFiles(local, remote, base, here, there);
      validateWorkspace(result);
      applyIncoming(result);
      Object.assign(db.sync, { revision: fresh.revision, base: there, pending });
      persist();
      toast(
        conflicts
          ? 'Conflicting changes kept. Check your files and Trash.'
          : 'Cloud changes loaded',
      );
    }
    if (!current() || !db.sync.pending) return;
    const stamp = syncChanges,
      workspace = JSON.parse(JSON.stringify(workspaceData()));
    const hashes = await fingerprints(workspace);
    if (!current()) return;
    const sent = await kitchen('workspaceWrite', { owner, revision: db.sync.revision, workspace });
    if (!current()) return;
    Object.assign(db.sync, {
      revision: sent.revision,
      base: hashes,
      pending: stamp !== syncChanges,
    });
    persist();
    if (db.sync.pending) scheduleSync();
  } catch (error) {
    if (!current()) return;
    if (error.status === 409) scheduleSync(1000);
    syncMessage = [401, 403].includes(error.status)
      ? 'Sync paused · Sign in to the linked account'
      : error.status === 413
        ? 'Sync paused · 3 MB limit'
        : error.status === 400
          ? 'Sync paused · Check file data'
          : 'Saved locally · Retrying sync';
  } finally {
    syncing = false;
    updateSaveStatus();
  }
}
