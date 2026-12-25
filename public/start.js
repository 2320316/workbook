'use strict';
if (window.ResizeObserver) {
  const header = document.querySelector('header');
  new ResizeObserver(() => {
    document.documentElement.style.setProperty('--header-height', header.offsetHeight + 'px');
  }).observe(header);
}
if (!sharedId) {
  try {
    // Leave the original version intact as a recovery copy.
    const saved = localStorage.getItem(storageKey) ?? localStorage.getItem('marketlist-v1');
    if (saved) db = validateWorkspace(JSON.parse(saved));
  } catch {
    canStore = false;
    warn(
      'Saved data could not be accessed. This session is temporary. Export a backup to keep changes.',
    );
  }
  resetProjects();
  activate(null);
  view = 'home';
  $('sync-control').hidden = false;
  $('sync-control').onclick = syncPanel;
  $('save-state').textContent = canStore ? 'Saved in this browser' : 'Session only';
}
$('undo').onclick = undo;
$('files').onclick = filePanel;
$('backup').onclick = exportBackup;
$('load').onchange = importFile;
$('home').onclick = () => navigate('home');
$('new-menu').onclick = () => menuForm();
$('close').onclick = closeDialog;
modal.oncancel = closeDialog;
for (const b of $('tabs').children) b.onclick = () => navigate(b.dataset.view);
if (!sharedId)
  window.addEventListener('storage', (e) => {
    if ((e.key === storageKey || e.key === null) && e.newValue !== JSON.stringify(db)) {
      canStore = false;
      warn(
        'Another tab changed your menus. Export unsaved edits, then reload to use the latest saved version.',
      );
      $('save-state').textContent = 'Automatic saving paused';
    }
  });
function openPlanner() {
  document.body.classList.remove('welcome');
  Entry.rememberLocal();
  $('home').onclick = () => navigate('home');
  render();
  startPersonalSync();
  if (new URLSearchParams(location.search).has('sync')) {
    history.replaceState(null, '', '/');
    syncPanel();
  }
}
function scanFromHome() {
  let accept;
  dialog('Scan QR code', Invitations.scanFields(), 'Open invitation', (d) => accept(d.link));
  accept = Invitations.scanner(modal, (token) => {
    closeDialog();
    location.assign(Invitations.urlFor(token));
  });
}
function guestFromHome() {
  dialog(
    'Are you sure you want to continue as a guest?',
    info(
      'Personal costings stay in this browser. They won’t sync across devices. Guest team access lasts up to seven days and ends when you sign out or clear cookies.',
    ) +
      Entry.agreement() +
      '<div>Have an invitation? ' +
      dbtn('Scan QR code', scanFromHome, 'plain') +
      '</div>',
    'Continue as guest',
    async (data) => {
      const submit = $('form-actions').querySelector('[type=submit]');
      if (submit.disabled) return;
      submit.disabled = true;
      try {
        await kitchen('guest', { termsVersion: data.termsVersion });
        closeDialog();
        openPlanner();
      } catch (e) {
        if (submit.isConnected) {
          invalid(e.message);
          if (!$('form-actions').querySelector('.plain'))
            $('form-actions').insertAdjacentHTML(
              'afterbegin',
              dbtn(
                'Work locally',
                () => {
                  closeDialog();
                  openPlanner();
                },
                'plain',
              ),
            );
        }
      } finally {
        submit.disabled = false;
      }
    },
  );
}
async function welcome() {
  const args = new URLSearchParams(location.search);
  if (
    args.has('code') ||
    location.hash.includes('access_token=') ||
    location.hash.includes('invite=')
  ) {
    location.replace('/teams.html' + location.search + location.hash);
    return;
  }
  if (
    location.protocol === 'file:' ||
    Entry.localSession() ||
    args.has('local') ||
    args.has('sync') ||
    db.menus.length ||
    db.library.length ||
    !canStore ||
    navigator.onLine === false
  )
    return openPlanner();
  document.body.classList.add('welcome');
  $('home').onclick = () => location.reload();
  root.innerHTML = '<p class="entry-loading" role="status">Opening TakalTally…</p>';
  let session;
  try {
    session = await kitchen('session');
  } catch (e) {
    if (e.status !== 401 && e.status !== 403) return openPlanner();
    session = { signedIn: false };
  }
  if (session.signedIn) return openPlanner();
  Entry.mount(root, {
    session,
    guest: guestFromHome,
    scan: scanFromHome,
    success: () => openPlanner(),
  });
}
if (sharedId) openShared();
else welcome();
