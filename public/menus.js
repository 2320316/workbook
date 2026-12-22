'use strict';
function menuInputs(old) {
  return (
    input(
      'Menu name',
      'name',
      old?.name,
      'required maxlength="110" placeholder="e.g. Family dinner"',
    ) +
    `<div class="${old ? 'pair' : 'menu-details'}">` +
    input(
      'Guests',
      'guests',
      old?.guests ?? 4,
      'required type="number" min="1" max="100000" step="1"',
    ) +
    input(
      'Event date (optional)',
      'date',
      old?.date,
      'type="date" min="0001-01-01" max="9999-12-31"',
    ) +
    (old ? '' : select('Currency', 'currency', currencies, 'PHP')) +
    '</div>' +
    (old
      ? ''
      : input(
          'Sections (optional)',
          'sections',
          '',
          'maxlength="500" placeholder="Starters, Main dishes, Desserts"',
        ) +
        info('Separate sections with commas. You can change them later.'))
  );
}
function createMenu(data) {
  const next = L.menu(nonempty(data.name), +data.guests, data.date, data.currency);
  for (const name of (data.sections || '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean))
    next.sections.push(L.section(name));
  addMenu(next);
}
function addMenu(next) {
  change(() => {
    db.menus.unshift(next);
    activate(next.id);
    view = 'menu';
  });
  window.scrollTo(0, 0);
}
function menuForm(old) {
  dialog(
    old ? 'Edit menu' : 'New menu',
    menuInputs(old) +
      (old ? info('Changing guests rescales recipes that follow the guest count.') : ''),
    old ? 'Save menu' : 'Create menu',
    (d) => {
      if (!old) return createMenu(d);
      const name = nonempty(d.name);
      change(() => Object.assign(old, { name, date: d.date, guests: +d.guests }));
    },
  );
}
function renderHome() {
  if (!db.menus.length) {
    root.innerHTML = `<div class="onboard"><div class="intro"><h1>Plan a menu</h1>
    <p>Choose your dishes, cost each recipe and turn your ingredients into a shopping list.</p>
    <form id="first-menu">${menuInputs()}<p id="start-error" class="error" role="alert" hidden></p>
    <div class="actions">
      <button class="primary" type="submit">Create menu<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h17m-7-7 7 7-7 7"/></svg></button>
      <button type="button" class="plain" id="import-first"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V3M7 8l5-5 5 5M3 15v3q0 3 3 3h12q3 0 3-3v-3"/></svg>Open a backup</button>
    </div></form></div>
    <aside class="sheet" aria-label="Menu preview">
      <div class="row"><span class="label">Menu preview</span><span id="preview-currency">PHP</span></div>
      <img class="kitchen" src="kitchen.webp" width="990" height="440" alt="" />
      <h2 id="preview-name">Your menu</h2><p class="meta" id="preview-guests"></p>
      <div id="preview-sections"></div>
      <div class="example"><h3>Try a sample menu</h3>
      <div class="actions">${btn('Filipino lunch', () => example(false))}${btn('Pasta night', () => example(true))}</div></div>
    </aside></div>`;
    const start = $('first-menu');
    const showPreview = () => {
      const d = Object.fromEntries(new FormData(start));
      $('preview-name').textContent = d.name.trim() || 'Your menu';
      $('preview-guests').textContent =
        count(+d.guests, 'guest') + (d.date ? ' · ' + dayText(d.date) : '');
      $('preview-currency').textContent = d.currency;
      const groups = d.sections
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean);
      $('preview-sections').innerHTML = groups.length
        ? groups
            .map(
              (x, i) =>
                `<div class="rule"><span>${String(i + 1).padStart(2, '0')}</span>${h(x)}</div>`,
            )
            .join('')
        : info('Your sections will appear here.');
    };
    start.oninput = showPreview;
    showPreview();
    start.onsubmit = (e) => {
      e.preventDefault();
      try {
        createMenu(Object.fromEntries(new FormData(start)));
      } catch (error) {
        $('start-error').hidden = false;
        $('start-error').textContent = error.message;
      }
    };
    $('import-first').onclick = () => $('load').click();
    return;
  }
  root.innerHTML = `<div class="top"><div><h1>Your menus</h1><p class="meta">Select a menu to edit recipes or plan the shopping.</p></div>${btn('Recipe library', libraryForm)}</div>
  <div class="panel menus">${db.menus
    .map((menu) => {
      const c = L.calculate(menu);
      return `<article class="menu-line"><div><h2>${btn(menu.name, () => navigate('menu', menu.id), 'menu-title')}</h2><p class="meta">${menu.date ? dayText(menu.date) + ' · ' : ''}${count(menu.guests, 'guest')} · ${count(L.recipes(menu).length, 'recipe')}</p></div>
    <div><strong>${money(c.total, menu.currency)}</strong><small>${c.unpriced ? 'Partial estimate' : 'Shopping total'}</small></div>
    <div class="actions">${btn('Shopper', () => navigate('shop', menu.id))}${btn('Duplicate', () => dialog('Duplicate menu', input('New name', 'name', menu.name + ' copy', 'maxlength="110" required') + info('Copies sections, recipes and base prices. Purchases, stock, dates and stops start fresh.'), 'Duplicate', (d) => addMenu(L.copyMenu(menu, nonempty(d.name)))), 'plain')}
    ${btn(
      'Delete',
      () =>
        confirmChange(
          'Delete menu?',
          menu.name +
            ' and its shopping records will be removed. Saved recipes stay in your library.',
          () => {
            db.menus = db.menus.filter((x) => x.id !== menu.id);
            if (menu === m) activate(db.menus[0]?.id ?? null);
            view = 'home';
          },
          'Delete menu',
        ),
      'plain danger',
    )}</div></article>`;
    })
    .join(
      '',
    )}</div><div class="row examples"><span>Try example data</span><div class="actions">${btn('Filipino lunch', () => example(false), 'plain') + btn('Pasta night', () => example(true), 'plain')}</div></div>`;
}
function example(pasta) {
  const e = L.menu(pasta ? 'Pasta night · Sample' : 'Filipino lunch · Sample', 4);
  const add = (section, name, tag, rows) => {
    const s = L.section(section),
      r = L.recipe(name, 4, tag);
    for (const [ingredient, qty, u, size, price, loose] of rows)
      L.line(r, L.product(e, ingredient, u, size, price, !!loose), qty, u);
    s.recipes.push(r);
    e.sections.push(s);
  };
  if (pasta) {
    add('First course', 'Tomato toast', 'Italian', [
      ['Tomatoes', 300, 'g', 1000, 100, true],
      ['Bread', 8, 'slice', 16, 90],
      ['Garlic', 10, 'g', 100, 35],
    ]);
    add('Pasta', 'Spaghetti al pomodoro', 'Italian', [
      ['Tomatoes', 500, 'g', 1000, 100, true],
      ['Spaghetti', 400, 'g', 500, 95],
      ['Garlic', 20, 'g', 100, 35],
      ['Olive oil', 40, 'ml', 250, 180],
    ]);
  } else {
    add('Mains', 'Chicken adobo', 'Filipino', [
      ['Chicken', 1000, 'g', 1000, 210, true],
      ['Garlic', 30, 'g', 100, 35],
      ['Soy sauce', 100, 'ml', 350, 42],
      ['Vinegar', 80, 'ml', 350, 32],
    ]);
    add('Sides', 'Garlic rice', 'Filipino', [
      ['Rice', 350, 'g', 1000, 60, true],
      ['Garlic', 15, 'g', 100, 35],
    ]);
    add('Drinks', 'Calamansi juice', 'Filipino', [
      ['Calamansi', 200, 'g', 1000, 120, true],
      ['Sugar', 50, 'g', 500, 45],
    ]);
  }
  e.sample = true;
  addMenu(e);
}
function sectionForm(s) {
  dialog(
    s ? 'Rename section' : 'Add section',
    input(
      'Section name',
      'name',
      s?.name,
      'required maxlength="80" placeholder="e.g. Main dishes"',
    ),
    s ? 'Save' : 'Add section',
    (d) => {
      const name = nonempty(d.name);
      change(() => {
        if (s) s.name = name;
        else m.sections.push(L.section(name));
      });
    },
  );
}
function dropSection(s) {
  const others = m.sections.filter((x) => x !== s);
  const fields = s.recipes.length
    ? info(s.recipes.map((r) => r.name).join(', ')) +
      select(
        'Recipes in this section',
        'dest',
        [...others.map((x) => [x.id, 'Move to ' + x.name]), ['', 'Remove from this menu']],
        '',
      )
    : '';
  dialog(
    'Remove ' + s.name + '?',
    fields + info('Saved recipes and purchases stay available.'),
    'Remove section',
    (d) =>
      change(() => {
        if (d.dest) others.find((x) => x.id === d.dest).recipes.push(...s.recipes);
        m.sections = m.sections.filter((x) => x !== s);
      }),
  );
}
function recipeForm(section, old) {
  const initial = section || m.sections[0];
  const sect = m.sections.length
    ? select(
        'Section',
        'section',
        m.sections.map((s) => [s.id, s.name]),
        initial.id,
      )
    : info('This will start a section called Recipes. You can rename it later.');
  const saved =
    !old && db.library.length
      ? select(
          'Start from',
          'saved',
          [
            ['', 'New recipe'],
            ...db.library.map((r) => [r.id, r.name + ' · ' + r.base + ' servings']),
          ],
          '',
        )
      : '';
  dialog(
    old ? 'Edit recipe' : 'Add recipe',
    saved +
      input(
        'Recipe name',
        'name',
        old?.name,
        'required maxlength="110" placeholder="e.g. Mushroom risotto"',
      ) +
      pair(sect, input('Cuisine (optional)', 'tag', old?.tag, 'maxlength="80"')) +
      pair(
        number('Original servings', 'base', old?.base ?? m.guests, 0.001),
        number(
          'Servings to make',
          'target',
          old?.target ?? '',
          0.001,
          'placeholder="Follow guest count"',
        ),
      ) +
      info(
        'Enter ingredients for the original recipe. Leave servings to make blank to follow the guest count.',
      ),
    old ? 'Save recipe' : 'Add recipe',
    (d) => {
      const name = nonempty(d.name),
        src = db.library.find((x) => x.id === d.saved);
      let r;
      change(() => {
        if (!m.sections.length) m.sections.push(L.section('Recipes'));
        const dest = m.sections.find((x) => x.id === d.section) || m.sections[0];
        r = old || (src ? L.recall(m, src) : L.recipe(name, +d.base));
        Object.assign(r, {
          name,
          tag: d.tag.trim(),
          base: +d.base,
          target: d.target === '' ? null : +d.target,
        });
        if (old && dest !== section) section.recipes = section.recipes.filter((x) => x !== old);
        if (!old || dest !== section) dest.recipes.push(r);
        expanded.add(r.id);
      });
      if (!old && !src) ingredientForm(r);
    },
  );
  if (saved)
    form.elements.saved.onchange = () => {
      const src = db.library.find((x) => x.id === form.elements.saved.value);
      form.elements.namedItem('name').value = src?.name ?? '';
      form.elements.tag.value = src?.tag ?? '';
      form.elements.base.value = src?.base ?? m.guests;
    };
}
function libraryForm() {
  const rows = db.library.map(
    (r) =>
      `<div class="rule between"><div><strong>${h(r.name)}</strong><small>${count(r.ingredients.length, 'ingredient')} · ${r.base} servings</small></div>${dbtn(
        'Remove',
        () =>
          confirmChange(
            'Remove saved recipe?',
            r.name + ' will stay in any menus using it.',
            () => {
              db.library = db.library.filter((x) => x !== r);
            },
          ),
        'plain danger',
      )}</div>`,
  );
  dialog(
    'Recipe library',
    info('Save a recipe from a menu, then select it when adding a recipe to another menu.') +
      (rows.join('') || info('No recipes saved yet.')),
    '',
    null,
  );
}
function ingredientForm(r, old) {
  const prior = old && m.goods.find((x) => x.id === old.gid);
  const names = Array.from(new Set(m.goods.map((g) => g.name)));
  dialog(
    old ? 'Edit ingredient' : 'Add ingredient',
    info(r.name + ' · amounts for ' + r.base + ' original servings') +
      input(
        'Ingredient',
        'ingredient',
        prior?.name,
        'list="product-names" required maxlength="100" placeholder="e.g. Rice"',
      ) +
      '<datalist id="product-names">' +
      names.map((n) => '<option value="' + h(n) + '"></option>').join('') +
      '</datalist>' +
      pair(
        number('Recipe quantity', 'qty', old?.qty ?? '', 0.000001),
        input('Recipe unit', 'unit', old?.unit || 'g', 'required list="units" maxlength="28"'),
      ) +
      '<div id="matches"></div><fieldset id="new-good"><legend>How it is sold</legend>' +
      select(
        'Purchase type',
        'mode',
        [
          ['pack', 'Whole packs or pieces'],
          ['loose', 'Loose by weight or volume'],
        ],
        'pack',
      ) +
      pair(
        number('Amount per pack or rate', 'pack', 1, 0.000001),
        input('Purchase unit', 'buyUnit', old?.unit || 'g', 'list="units" required maxlength="28"'),
      ) +
      number(
        'Price for that amount (' + m.currency + ')',
        'price',
        '',
        0,
        'placeholder="Leave blank if unknown"',
      ) +
      info('For rice at 60 per kilo, enter 1 kg and 60. Use 1 pc for an individual egg.') +
      '</fieldset>',
    old ? 'Update' : 'Save ingredient',
    (d, again) => {
      const name = nonempty(d.ingredient, 'Ingredient'),
        u = nonempty(d.unit, 'Unit');
      const existing = L.findGood(m, name, u),
        buy = existing?.unit ?? nonempty(d.buyUnit, 'Purchase unit');
      L.convert(+d.qty, u, buy);
      change(() => {
        const g =
          existing ||
          L.product(m, name, buy, +d.pack, d.price === '' ? null : +d.price, d.mode === 'loose');
        if (old) Object.assign(old, { gid: g.id, qty: +d.qty, unit: u });
        else L.line(r, g, +d.qty, u);
      });
      if (again) ingredientForm(r);
    },
    old ? '' : 'Save and add another',
  );
  const f = form.elements;
  let last = f.unit.value;
  function refresh() {
    const g = L.findGood(m, f.ingredient.value, f.unit.value);
    $('new-good').disabled = !!g;
    $('new-good').hidden = !!g;
    $('matches').textContent = g
      ? 'Shared product · ' +
        g.name +
        ' · ' +
        money(g.price) +
        ' for ' +
        num(g.pack) +
        ' ' +
        g.unit +
        '. Edit the price from the menu or Shopper.'
      : m.goods.some((p) => L.key(p.name) === L.key(f.ingredient.value))
        ? 'Different units. This will stay separate from the other product.'
        : '';
    if (f.buyUnit.value === last) f.buyUnit.value = f.unit.value;
    last = f.unit.value;
  }
  f.ingredient.oninput = refresh;
  f.unit.oninput = refresh;
  refresh();
}
function recipeCard(s, r, c) {
  const stats = c.byRecipe.get(r.id),
    isOpen = expanded.has(r.id);
  const rows = stats.rows
    .map(
      ({
        l,
        g,
        scaled,
        value,
      }) => `<tr><td><strong>${h(g.name)}</strong><small>${unitText(l.qty, l.unit)} in original recipe</small></td>
  <td>${unitText(scaled, l.unit)}</td><td>${money(value)}</td>
  <td><div class="actions">${btn('Edit', () => ingredientForm(r, l), 'plain', 'Edit ' + g.name)}${btn('Price', () => productForm(g), 'plain', 'Price for ' + g.name)}${btn('Remove', () => change(() => (r.lines = r.lines.filter((i) => i !== l))), 'plain danger', 'Remove ' + g.name + ' from ' + r.name)}</div></td></tr>`,
    )
    .join('');
  return `<article class="recipe"><div class="recipe-head">
 ${btn(
   r.name,
   () => {
     if (isOpen) expanded.delete(r.id);
     else expanded.add(r.id);
     render();
   },
   'recipe-name ' + (isOpen ? 'open' : ''),
   'Toggle ' + r.name,
 )}
 <div class="cost">${stats.incomplete ? 'Partial · ' : ''}${money(stats.cost)}</div></div>
 <div class="small-line"><span>${r.tag ? h(r.tag) + ' · ' : ''}${count(r.lines.length, 'ingredient')} · ${num(stats.servings)} servings</span><span>${stats.incomplete ? 'Price missing' : money(stats.cost / stats.servings) + ' / serving'}</span></div>
 ${
   isOpen
     ? `<div class="recipe-body">${rows ? `<div class="scroll"><table><thead><tr><th>Ingredient</th><th>Needed</th><th>Cost</th><th>Actions</th></tr></thead><tbody>${rows}</tbody></table></div>` : info('Add ingredients and their purchase sizes to cost this recipe.')}
 <div class="actions">${
   btn('Add ingredient', () => ingredientForm(r), 'tint') +
   btn('Edit recipe', () => recipeForm(s, r), 'plain') +
   btn(
     'Save to library',
     () => {
       change(() => db.library.push(L.saveRecipe(m, r)));
       toast('Saved to your recipe library');
     },
     'plain',
   ) +
   btn(
     'Remove recipe',
     () =>
       confirmChange(
         'Remove recipe?',
         r.name + ' will be removed from this menu. Purchases are preserved.',
         () => (s.recipes = s.recipes.filter((x) => x !== r)),
       ),
     'plain danger',
   )
 }</div></div>`
     : ''
 }</article>`;
}
function menuPage(c) {
  const sections = m.sections
    .map((s, i) => {
      const v = c.bySection.get(s.id);
      return `<section class="panel section"><div class="section-title"><h2>${h(s.name)}</h2><strong>${v.incomplete ? 'Partial · ' : ''}${money(v.cost)}</strong></div>
    <div class="actions inset">${
      btn('Add recipe', () => recipeForm(s), 'primary') +
      btn('Rename', () => sectionForm(s), 'plain') +
      (i
        ? btn(
            'Move up',
            () =>
              change(() => {
                m.sections.splice(i, 1);
                m.sections.splice(i - 1, 0, s);
              }),
            'plain',
          )
        : '') +
      btn('Remove', () => dropSection(s), 'plain danger', 'Remove section ' + s.name)
    }</div>
    ${s.recipes.map((r) => recipeCard(s, r, c)).join('')}</section>`;
    })
    .join('');
  return `<div class="columns"><section>${sections || `<div class="panel empty"><h2>Start with a recipe</h2><p>Add a dish directly or organize your menu into named sections.</p><div class="actions">${btn('Add recipe', () => recipeForm(), 'primary') + btn('Add section', () => sectionForm())}</div></div>`}</section>
    <aside class="summary"><div class="row"><h2>Menu costs</h2><img class="kitchen" src="kitchen.webp" width="990" height="440" alt="" /></div><p class="meta">${m.sample ? 'Sample prices · ' : ''}${c.unknown ? 'Known ingredient costs' : 'Ingredients used'}</p><strong class="big">${money(c.usage)}</strong>
    <div class="rule between">Per guest <b>${money(c.usage / m.guests)}</b></div>
    <div class="rule between">Shopping ${c.unpriced ? 'subtotal' : 'estimate'} <b>${money(c.total)}</b></div>
    ${c.unknown ? info('Some prices are missing. Totals are partial.') : info('The shopping estimate includes full packs and subtracts available stock.')}
    ${btn('Open Shopper', () => navigate('shop'), 'primary wide') + btn('Recipe library', libraryForm, 'wide plain')}
    <h3>By section</h3>${m.sections.map((s) => `<div class="rule between">${h(s.name)}<b>${money(c.bySection.get(s.id).cost)}</b></div>`).join('') || info('No sections yet.')}</aside></div>`;
}
