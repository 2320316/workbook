'use strict';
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
if (sharedId) openShared();
else {
  render();
  startPersonalSync();
}
