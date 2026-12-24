'use strict';
const projectViews = new Map();
let shelf = 'all',
  query = '',
  order = 'edited',
  layout = 'list';
function resetProjects() {
  past.length = 0;
  projectViews.clear();
  shelf = 'all';
  query = '';
  const available = new Set(db.menus.filter((x) => !x.trashedAt).map((x) => x.id));
  db.open = [...new Set(Array.isArray(db.open) ? db.open : [db.active])].filter((id) =>
    available.has(id),
  );
  layout = db.layout === 'grid' ? 'grid' : 'list';
}
function openProject(id) {
  navigate(projectViews.get(id) || 'menu', id);
}
function closeProject(id) {
  const i = db.open.indexOf(id);
  db.open.splice(i, 1);
  if (m?.id === id) {
    const next = db.open[i] || db.open[i - 1];
    if (next) return openProject(next);
    return navigate('home');
  }
  persist();
  render();
}
function renderProjects(home) {
  const strip = $('projects');
  strip.hidden = home;
  if (home) {
    strip.replaceChildren();
    return;
  }
  const left = strip.querySelector('.scroll-tabs')?.scrollLeft || 0;
  const tabs = db.open.map((id) => {
    const menu = db.menus.find((x) => x.id === id);
    return (
      '<div class="file-tab ' +
      (id === m.id ? 'current' : '') +
      '">' +
      btn(menu.name, () => openProject(id), 'plain tab-name') +
      btn('×', () => closeProject(id), 'plain tab-close', 'Close ' + menu.name) +
      '</div>'
    );
  });
  strip.innerHTML =
    btn('All files', () => navigate('home'), 'plain') +
    '<div class="scroll-tabs">' +
    tabs.join('') +
    '</div>' +
    btn('+', () => menuForm(), 'tint tab-add', 'New costing');
  strip.querySelector('.scroll-tabs').scrollLeft = left;
  revealActiveProject();
}
window.addEventListener('resize', revealActiveProject);
function revealActiveProject() {
  const strip = $('projects');
  const current = strip.querySelector('.current .tab-name');
  current?.setAttribute('aria-current', 'page');
  if (current) {
    const scroller = strip.querySelector('.scroll-tabs');
    const bounds = scroller.getBoundingClientRect(),
      tab = current.parentElement.getBoundingClientRect();
    if (tab.right > bounds.right) scroller.scrollLeft += tab.right - bounds.right;
    else if (tab.left < bounds.left) scroller.scrollLeft -= bounds.left - tab.left;
  }
}
function updateFile(menu, edit) {
  const previousName = menu.name;
  edit();
  menu.updatedAt = Date.now();
  // A dashboard rename or restore must survive later recipe undos.
  for (const entry of past)
    if (entry.menu.id === menu.id) {
      for (const key of ['starred', 'trashedAt']) entry.menu[key] = menu[key];
      if (previousName !== menu.name) entry.menu.name = menu.name;
    }
  closeDialog();
  persist(true);
  render();
}
function duplicateFile(menu) {
  dialog(
    'Duplicate menu',
    input('New name', 'name', (menu.name + ' copy').slice(0, 110), 'maxlength="110" required') +
      info(
        'Copies sections, recipes and base prices. Purchases, stock, dates and stops start fresh.',
      ),
    'Duplicate',
    (d) => addMenu(L.copyMenu(menu, nonempty(d.name))),
  );
}
function toggleStar(menu) {
  updateFile(menu, () => (menu.starred = !menu.starred));
}
function fileActions(menu) {
  const item = (label, fn, cls = '') => dbtn(label, fn, cls);
  dialog(
    menu.name,
    '<div class="file-buttons">' +
      item('Open', () => openProject(menu.id)) +
      item('Rename', () =>
        dialog(
          'Rename costing',
          input('Name', 'name', menu.name, 'required maxlength="110"'),
          'Rename',
          (d) => {
            const name = nonempty(d.name);
            updateFile(menu, () => (menu.name = name));
          },
        ),
      ) +
      item('Duplicate', () => duplicateFile(menu)) +
      item(menu.starred ? 'Unstar' : 'Star', () => toggleStar(menu)) +
      item('Export file', () => {
        download(
          JSON.stringify(
            { kind: 'costing', version: 2, active: menu.id, menus: [menu], library: [] },
            null,
            2,
          ),
          menu.name + '.json',
          'application/json',
        );
        closeDialog();
      }) +
      item(
        'Move to trash',
        () =>
          dialog(
            'Move to trash?',
            info(menu.name + ' will stay in Trash until you restore or permanently delete it.'),
            'Move to trash',
            () =>
              updateFile(menu, () => {
                menu.trashedAt = Date.now();
                db.open = db.open.filter((id) => id !== menu.id);
              }),
          ),
        'danger',
      ) +
      '</div>',
    '',
    null,
  );
}
function removeForever(menu) {
  dialog(
    'Delete permanently?',
    info(
      'Remove ' +
        menu.name +
        ' and its shopping records from this workspace and synced devices? This cannot be undone.',
    ),
    'Delete permanently',
    () => {
      db.menus = db.menus.filter((x) => x !== menu);
      closeDialog();
      persist(true);
      render();
    },
  );
}
function fileRow(menu) {
  const totals = L.calculate(menu);
  const time = menu.updatedAt
    ? new Date(menu.updatedAt).toLocaleString('en-PH', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    : 'No edit date';
  const trashed = !!menu.trashedAt;
  return `<article class="project-row">
    <div class="file-title">${trashed ? '' : btn(menu.starred ? '★' : '☆', () => toggleStar(menu), 'plain star', (menu.starred ? 'Unstar ' : 'Star ') + menu.name)}
    <div>${trashed ? '<strong>' + h(menu.name) + '</strong>' : btn(menu.name, () => openProject(menu.id), 'plain file-name')}
    <small>${count(menu.guests, 'guest')} · ${count(L.recipes(menu).length, 'recipe')}${menu.date ? ' · ' + h(dayText(menu.date)) : ''}</small></div></div>
    <div class="file-cost"><strong>${money(totals.usage, menu.currency)}</strong><small>${totals.unknown ? 'Partial food cost' : 'Food cost'}</small></div>
    <small class="edited">${h(time)}</small>
    <div class="project-tools">${
      trashed
        ? btn('Restore', () => updateFile(menu, () => delete menu.trashedAt), 'tint') +
          btn('Delete forever', () => removeForever(menu), 'plain danger')
        : btn('Costing', () => navigate('cost', menu.id), 'plain') +
          btn('Shopper', () => navigate('shop', menu.id), 'plain') +
          btn('⋯', () => fileActions(menu), 'plain more', 'Options for ' + menu.name)
    }</div>
    </article>`;
}
function renderHome() {
  const tab = (key, label) =>
    btn(
      label,
      () => {
        shelf = key;
        query = '';
        render();
      },
      shelf === key ? 'tint' : 'plain',
    );
  root.innerHTML = `<section class="start-costing">
  <div><h1>Start a new costing</h1><p class="meta">Plan a menu on your own or work together on a shared costing.</p>
  <div class="actions">${btn('＋ New costing', () => menuForm(), 'primary', 'New costing')}<a class="link" href="teams.html?create=1">Create a team</a><a class="link" href="teams.html?scan=1">Join a team</a></div></div>
  <img src="kitchen.webp" width="990" height="440" alt=""></section>
  <section aria-label="Costing files"><div class="files-heading"><h2>Your costings</h2><div class="actions">${btn('Recipe library', libraryForm, 'plain')}${btn('Open a backup', () => $('load').click(), 'plain')}</div></div>
  <div class="file-filter"><div class="shelves">${tab('all', 'All files')}${tab('starred', 'Starred')}<a href="teams.html?shared=1" class="link shared-files">Shared with me</a>${tab('trash', 'Trash')}</div>
  <input type="search" placeholder="Search files" aria-label="Search files" id="file-search" value="${h(query)}">
  <select id="file-order" aria-label="Sort files"><option value="edited">Last edited</option><option value="created">Date created</option><option value="name">Name A–Z</option></select>
  ${btn(
    layout === 'grid' ? 'List' : 'Grid',
    () => {
      db.layout = layout = layout === 'grid' ? 'list' : 'grid';
      persist();
      render();
    },
    'layout-switch',
  )}</div>
  <div id="project-list" class="${layout}"></div></section>`;
  $('file-order').value = order;
  const baseActions = { ...actions };
  function draw() {
    actions = { ...baseActions };
    const files = db.menus.filter(
      (x) =>
        !!x.trashedAt === (shelf === 'trash') &&
        (shelf !== 'starred' || x.starred) &&
        x.name.toLowerCase().includes(query.trim().toLowerCase()),
    );
    const field = order === 'created' ? 'createdAt' : 'updatedAt';
    files.sort((a, b) =>
      order === 'name' ? a.name.localeCompare(b.name) : (b[field] || 0) - (a[field] || 0),
    );
    $('project-list').innerHTML = files.length
      ? files.map(fileRow).join('')
      : '<p class="empty-files">' +
        (query
          ? 'No matching files.'
          : shelf === 'trash'
            ? 'Trash is empty.'
            : shelf === 'starred'
              ? 'Star a costing to find it here.'
              : 'Your costings will appear here as you create them.') +
        '</p>';
  }
  $('file-search').oninput = (e) => {
    query = e.target.value;
    draw();
  };
  $('file-order').onchange = (e) => {
    order = e.target.value;
    draw();
  };
  draw();
}
