'use strict';
const $ = (id) => document.getElementById(id);
const L = Ledger,
  root = $('root'),
  form = $('form'),
  modal = $('modal');
const currencies = [
  'PHP',
  'USD',
  'EUR',
  'GBP',
  'JPY',
  'SGD',
  'AUD',
  'CAD',
  'INR',
  'IDR',
  'MYR',
  'THB',
  'KRW',
  'CNY',
  'AED',
  'NZD',
  'VND',
  'HKD',
];
const storageKey = 'marketlist-v2',
  past = [];
let db = { version: 2, active: null, menus: [], library: [] },
  m = null,
  view = 'home',
  origin = null;
let submitHandler,
  counter = 0,
  dialogActions = {},
  actions = {},
  noticeTimer,
  canStore = true;
let expanded = new Set(),
  pendingGPS = 0;
const h = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const money = (value, c = m?.currency || 'PHP') =>
  value == null
    ? 'Unpriced'
    : new Intl.NumberFormat('en-PH', {
        style: 'currency',
        currency: c,
        maximumFractionDigits: 2,
      }).format(value);
const num = (n) => Number(n).toLocaleString('en-PH', { maximumFractionDigits: 5 });
const unitText = (n, u) => num(n) + ' ' + h(u);
const count = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
const dayText = (date) =>
  date
    ? new Date(date + 'T12:00:00').toLocaleDateString('en-PH', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : '';
function dateNow() {
  const n = new Date();
  return new Date(n.getTime() - n.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
function warn(message) {
  $('warning').textContent = message;
  $('warning').hidden = !message;
}
function toast(message) {
  clearTimeout(noticeTimer);
  $('notice').textContent = message;
  $('notice').hidden = false;
  noticeTimer = setTimeout(() => ($('notice').hidden = true), 3300);
}
function btn(label, handler, cls = '', aria = '', bucket = actions) {
  const id = 'a' + ++counter;
  bucket[id] = handler;
  return `<button type="button" class="${cls}" data-action="${id}" ${aria ? 'aria-label="' + h(aria) + '"' : ''}>${h(label)}</button>`;
}
const dbtn = (label, handler, cls = '') => btn(label, handler, cls, '', dialogActions);
document.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-action]');
  if (b) {
    const fn = (b.closest('dialog') ? dialogActions : actions)[b.dataset.action];
    if (fn) fn(e);
  }
});
function input(label, name, value = '', opts = '') {
  return `<label>${h(label)}<input name="${name}" value="${h(value)}" ${opts}></label>`;
}
function number(label, name, v, min = 0, opts = 'required') {
  return input(
    label,
    name,
    v,
    `type="number" min="${min}" max="100000000" step="any" inputmode="decimal" ${opts}`,
  );
}
function select(label, name, items, v, id = '') {
  return `<label>${h(label)}<select name="${h(name)}" ${id ? 'id="' + h(id) + '"' : ''}>${items
    .map((i) => {
      const [key, title] = Array.isArray(i) ? i : [i, i];
      return `<option value="${h(key)}" ${String(key) === String(v) ? 'selected' : ''}>${h(title)}</option>`;
    })
    .join('')}</select></label>`;
}
function pair(...a) {
  return '<div class="pair">' + a.join('') + '</div>';
}
function info(msg) {
  return '<p class="hint">' + h(msg) + '</p>';
}
function dialog(title, body, go, handler, alt = '') {
  $('dialog-title').textContent = title;
  $('fields').innerHTML = body;
  $('error').hidden = true;
  $('form-actions').innerHTML = go
    ? `${alt ? '<button type="submit" value="again">' + h(alt) + '</button>' : ''}<button type="submit" value="save" class="primary">${h(go)}</button>`
    : '';
  submitHandler = handler;
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
  $('fields').querySelector('.start-camera,input:not([hidden]):not([type=hidden]),select')?.focus();
}
function closeDialog() {
  if (modal.open) modal.close();
  submitHandler = null;
  dialogActions = {};
}
function invalid(msg) {
  $('error').textContent = msg;
  $('error').hidden = false;
  $('error').scrollIntoView?.({ block: 'nearest' });
}
function nonempty(v, name = 'Name') {
  const t = (v || '').trim();
  if (!t) throw Error(name + ' is required.');
  return t;
}
function confirmChange(title, description, action, label = 'Remove') {
  dialog(title, info(description), label, () => change(action));
}
form.onsubmit = (e) => {
  e.preventDefault();
  if (!submitHandler) return;
  try {
    submitHandler(Object.fromEntries(new FormData(form)), e.submitter?.value === 'again');
  } catch (error) {
    invalid(error.message);
  }
};
function persist(changed = false) {
  if (sharedId) return saveShared();
  if (changed && db.sync) {
    db.sync.pending = true;
    syncChanges++;
  }
  if (canStore) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(db));
    } catch {
      canStore = false;
      warn('Browser storage is unavailable. Export a backup before closing.');
    }
  }
  updateSaveStatus();
  if (changed) scheduleSync();
}
function activate(id) {
  if (id !== db.active) {
    origin = null;
    pendingGPS++;
    expanded.clear();
    costPage = 'sheet';
  }
  db.active = id;
  m = db.menus.find((x) => x.id === id) || null;
  if (!m) db.active = null;
  else L.pruneGoods(m);
  if (m && !sharedId && !db.open.includes(id)) db.open.push(id);
}
function change(action) {
  const previous = db;
  const before = { state: structuredClone(db), view, costPage };
  try {
    action();
    if (m) {
      L.pruneGoods(m);
      L.calculate(m);
    }
  } catch (error) {
    db = before.state;
    activate(db.active);
    throw error;
  }
  // Undo belongs to the edited costing. Never restore unrelated files from a snapshot.
  const original = before.state.menus.find((x) => x.id === m?.id);
  if (previous === db && before.state.active !== db.active && before.view !== 'home')
    projectViews.set(before.state.active, before.view);
  if (
    previous === db &&
    original &&
    view !== 'home' &&
    JSON.stringify(original) !== JSON.stringify(m)
  ) {
    past.push({ menu: original, view: before.view, costPage: before.costPage });
    if (past.filter((x) => x.menu.id === m.id).length > 25)
      past.splice(
        past.findIndex((x) => x.menu.id === m.id),
        1,
      );
    if (!sharedId) m.updatedAt = Date.now();
  }
  closeDialog();
  persist(true);
  render();
}
function undoIndex() {
  return view === 'home' || !m ? -1 : past.findLastIndex((x) => x.menu.id === m.id);
}
function undo() {
  const i = undoIndex();
  if (i < 0) return;
  const [state] = past.splice(i, 1);
  db.menus[db.menus.indexOf(m)] = state.menu;
  origin = null;
  pendingGPS++;
  activate(state.menu.id);
  if (!sharedId) m.updatedAt = Date.now();
  view = state.view;
  costPage = state.costPage;
  closeDialog();
  persist(true);
  render();
  toast('Last change undone');
}
function navigate(next, id = db.active) {
  if (sharedId && next === 'home') return location.assign('teams.html');
  closeDialog();
  if (m && view !== 'home') projectViews.set(m.id, view);
  if (next === 'home') {
    shelf = 'all';
    query = '';
  }
  activate(next === 'home' ? null : id);
  if (next === 'cost') costPage = 'sheet';
  view = next;
  persist();
  render();
  window.scrollTo(0, 0);
}
function render() {
  actions = {};
  if (!m || view !== 'shop') filters.menu = null;
  $('undo').disabled = undoIndex() < 0;
  const home = !m || view === 'home';
  $('tabs').hidden = home;
  $('new-menu').hidden = !!sharedId || home;
  $('undo').hidden = home;
  if (!sharedId) renderProjects(home);
  for (const tab of $('tabs').children)
    tab.setAttribute('aria-pressed', String(tab.dataset.view === view));
  document.title = home
    ? 'TakalTally · Menus'
    : m.name + ' · ' + { shop: 'Shopper', cost: 'Costing', menu: 'Menu' }[view] + ' · TakalTally';
  if (home) {
    renderHome();
    return;
  }
  const totals = L.calculate(m);
  const tools =
    view === 'cost'
      ? costActions()
      : view === 'shop'
        ? btn('Print list', () => window.print()) + btn('Add stop', () => visitForm(), 'primary')
        : (m.sections.length
            ? btn(
                ingredientGrid ? 'Recipe cards' : 'Ingredient grid',
                () => {
                  ingredientGrid = !ingredientGrid;
                  render();
                },
                'tint',
              )
            : '') +
          (L.recipes(m).some((r) => !r.prep) ? btn('Batching', batchPlanner, 'tint') : '') +
          btn('Edit menu', () => menuForm(m)) +
          btn('Add section', () => sectionForm(), 'primary');
  root.innerHTML =
    `<div class="top"><div><button class="crumb" id="menus-back">All menus</button>
  <h1>${h(m.name)}</h1><p class="meta">${count(m.guests, 'guest')}${m.date ? ' · ' + dayText(m.date) : ''} · ${count(L.recipes(m).length, 'recipe')} · ${h(m.currency)}</p></div>
  <div class="actions">${tools}</div></div>` +
    (view === 'cost'
      ? costing(totals)
      : view === 'shop'
        ? shopper(totals)
        : ingredientGrid && m.sections.length
          ? gridPage(totals)
          : menuPage(totals));
  if (sharedId) $('menus-back').textContent = 'Teams / ' + sharedTitle;
  $('menus-back').onclick = () => navigate('home');
  if (view === 'shop') bindShopper();
}
function download(content, name, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
