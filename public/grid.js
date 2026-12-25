'use strict';
// Products are rows, each recipe is a column. Keep all pack rounding in Shopper.
let ingredientGrid = false;
function gridPage(c) {
  const sections = m.sections.map((s) => {
    const products = new Map();
    const columns = s.recipes.map((r) => {
      const entries = new Map();
      for (const row of c.byRecipe.get(r.id).rows) {
        products.set(row.g.id, row.g);
        if (!entries.has(row.g.id)) entries.set(row.g.id, []);
        entries.get(row.g.id).push(row);
      }
      return { r, entries };
    });
    const matrix = [...products.values()]
      .map((g) => {
        let qty = 0;
        const cells = columns.map(({ r, entries }) => {
          const inputs = entries.get(g.id) || [];
          const edit = inputs.map(({ l, qty: q }) => {
            qty += q;
            return btn(
              num(q),
              () => ingredientForm(r, l),
              'grid-qty',
              'Edit ' + g.name + ' in ' + r.name + ' · ' + num(q) + ' ' + g.unit,
            );
          });
          return (
            '<td>' +
            (edit.join(' ') ||
              btn(
                '+',
                () => ingredientForm(r, null, g),
                'grid-qty missing',
                'Add ' + g.name + ' to ' + r.name,
              )) +
            '</td>'
          );
        });
        const o = c.byProduct.get(g.id).o;
        const visit = m.stops.find((t) => t.id === g.stop);
        return `<tr><th scope="row">${btn(g.name, () => productForm(g), 'plain', 'Purchase details for ' + g.name)}<small>${h(g.unit)}</small></th>${cells.join('')}
      <td class="measure">${unitText(qty, g.unit)}</td><td>${money(o.price === null ? null : (qty / o.pack) * o.price)}</td>
      <td>${money(o.price)}<small>per ${unitText(o.pack, g.unit)}</small></td>
      <td>${btn(visit?.name || 'Set supplier', () => quoteForm(g, true), 'plain', 'Supplier for ' + g.name)}<small>${visit ? h(dayText(visit.date)) : ''}</small></td></tr>`;
      })
      .join('');
    return `<section class="panel section matrix">
      <div class="section-title"><h2>${h(s.name)}</h2><div class="actions">${btn('Add recipe', () => recipeForm(s), 'primary')}${btn('Rename', () => sectionForm(s), 'plain')}${btn('Remove', () => dropSection(s), 'plain danger', 'Remove section ' + s.name)}${sectionUndo()}</div></div>
      ${
        columns.length
          ? `<div class="scroll" role="region" aria-label="${h(s.name)} ingredients" tabindex="0"><table><thead><tr>
      <th scope="col">Ingredient</th>${columns.map(({ r }) => '<th scope="col">' + btn(r.name, () => recipeForm(s, r), 'plain', 'Edit ' + r.name) + '</th>').join('')}
      <th scope="col">Section need</th><th scope="col">Used cost</th><th scope="col">Unit price</th><th scope="col">Supplier &amp; day</th></tr></thead>
      <tbody>${matrix}<tr><th scope="row">New ingredient</th>${columns.map(({ r }) => '<td>' + btn('Add', () => ingredientForm(r), 'tint', 'Add ingredient to ' + r.name) + '</td>').join('')}<td colspan="4"></td></tr></tbody></table></div>`
          : info('Add a recipe to start a column.')
      }</section>`;
  });
  return `<div class="panel grid-help"><div><h2>Ingredients by recipe</h2><p>Tap a quantity to edit its batch, or + to add it. Rows show the purchase units needed after scaling and prep loss. Shopper combines all sections before rounding to packs.</p></div>
  <div><small>${c.unknown ? 'Known cost' : 'Ingredients used'}</small><strong>${money(c.usage)}</strong></div><div><small>${c.unpriced ? 'Shopping subtotal' : 'Shopping estimate'}</small><strong>${money(c.total)}</strong></div>${btn('Open Shopper', () => navigate('shop'), 'tint')}</div>${sections.join('')}`;
}
