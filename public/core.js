// The menu owns its products, stock, visits and purchases. Recipe lines refer to products by ID.
const Ledger = (() => {
  const uid = () =>
    globalThis.crypto?.randomUUID?.() ||
    Date.now().toString(36) + Math.random().toString(36).slice(2);
  const key = (x) => x.trim().toLowerCase().replace(/\s+/g, ' ');
  const units = new Map();
  function unit(family, factor, aliases) {
    for (const alias of aliases.split('|')) units.set(alias, { family, factor });
  }
  unit('mass', 1, 'g|gram|grams');
  unit('mass', 1000, 'kg|kilogram|kilograms');
  unit('mass', 0.001, 'mg');
  unit('mass', 28.349523125, 'oz');
  unit('mass', 453.59237, 'lb|lbs');
  unit('volume', 1, 'ml|milliliter|millilitre');
  unit('volume', 1000, 'l|liter|litre|liters|litres');
  unit('count', 1, 'pc|pcs|piece|pieces|each');
  unit('count', 12, 'dozen|doz');
  // Cups, bunches, cans and other user units are only equivalent to an exact match.
  function describe(u) {
    return units.get(key(u)) || { family: 'custom/' + key(u), factor: 1 };
  }
  function convert(n, from, to) {
    const a = describe(from),
      b = describe(to);
    if (a.family !== b.family) throw new Error('Choose compatible recipe and purchase units.');
    return (n * a.factor) / b.factor;
  }
  const precision = (n) => Number(n.toFixed(9));
  const cents = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
  const section = (name) => ({ id: uid(), name, recipes: [] });
  function menu(name, guests, date = '', currency = 'PHP') {
    return {
      id: uid(),
      name,
      guests,
      date,
      currency,
      sections: [],
      goods: [],
      stops: [],
      records: [],
      area: '',
    };
  }
  const recipes = (m) => m.sections.flatMap((s) => s.recipes);
  // Purge stale matches after edits and when opening menus from older versions.
  // Keep historical IDs resolvable without suggesting their old prices.
  function pruneGoods(m) {
    const used = new Set(recipes(m).flatMap((r) => r.lines.map((l) => l.gid)));
    const history = new Set(
      [
        ...(m.plan?.items || []),
        ...(m.review?.counts || []),
        ...(m.estimates || []).flatMap((q) => q.items),
      ].map((row) => row.gid),
    );
    const bought = new Set(m.records.map((row) => row.gid));
    m.goods = m.goods.filter((g) => {
      if (used.has(g.id) || bought.has(g.id) || g.stock > 0) {
        delete g.archived;
        return true;
      }
      if (!history.has(g.id)) return false;
      g.archived = true;
      return true;
    });
  }
  const findGood = (m, name, u) =>
    m.goods.find(
      (g) =>
        !g.archived && key(g.name) === key(name) && describe(g.unit).family === describe(u).family,
    );
  function product(m, name, unit, pack = 1, price = null, loose = false) {
    const old = findGood(m, name, unit);
    if (old) return old;
    const g = {
      id: uid(),
      name: name.trim(),
      unit,
      pack,
      price,
      loose,
      stock: 0,
      stop: '',
      quotes: [],
    };
    m.goods.push(g);
    return g;
  }
  function recipe(name, base, tag = '', target = null) {
    return { id: uid(), name, tag, base, target, lines: [] };
  }
  function line(r, g, qty, unit) {
    convert(qty, unit, g.unit);
    r.lines.push({ id: uid(), gid: g.id, qty, unit });
  }
  const output = (r) => r.output ?? r.base;
  const outputUnit = (r) => (r.output != null ? r.outputUnit : 'serving');
  function purchaseQty(amount, l) {
    if (l.yieldPct == null) return amount;
    if (!Number.isFinite(l.yieldPct) || l.yieldPct <= 0 || l.yieldPct > 100)
      throw Error('Prep yield must be above 0% and at most 100%.');
    return (amount * 100) / l.yieldPct;
  }

  // Process parents before shared recipes, so each prep batch is scaled only once.
  function sequence(all) {
    const index = new Map(all.map((r) => [r.id, r]));
    const active = new Set(),
      seen = new Set(),
      result = [];
    if (index.size !== all.length) throw Error('Duplicate recipe ID.');
    function visit(r) {
      if (active.has(r)) throw Error('These recipes would refer back to each other.');
      if (seen.has(r)) return;
      active.add(r);
      for (const p of r.parts || []) {
        const child = index.get(p.rid);
        if (!child?.prep) throw Error('Unlink this prep from the dishes using it first.');
        convert(p.qty, p.unit, outputUnit(child));
        visit(child);
      }
      active.delete(r);
      seen.add(r);
      result.push(r);
    }
    all.forEach(visit);
    return result.reverse();
  }
  function saveRecipe(m, r) {
    function save(dish) {
      const { id, target, batchCount, lines, ...settings } = dish;
      return {
        ...structuredClone(settings),
        id,
        ingredients: lines.map((l) => {
          const g = m.goods.find((x) => x.id === l.gid);
          const { gid, id, ...amount } = l;
          return {
            ...amount,
            name: g.name,
            buyUnit: g.unit,
            pack: g.pack,
            price: g.price,
            loose: g.loose,
          };
        }),
      };
    }
    const needed = new Set([r.id]),
      deps = [];
    for (const item of sequence(recipes(m))) {
      if (!needed.has(item.id)) continue;
      if (item !== r) deps.push(save(item));
      for (const p of item.parts || []) needed.add(p.rid);
    }
    return { ...save(r), id: uid(), deps, currency: m.currency };
  }
  function recall(m, saved) {
    const ids = new Map((saved.deps || []).map((d) => [d.id, uid()]));
    function restore(item) {
      const { ingredients, parts, id, currency, deps, ...settings } = item;
      const r = { ...recipe(item.name, item.base, item.tag), ...structuredClone(settings) };
      if (ids.has(id)) r.id = ids.get(id);
      r.parts = (parts || []).map((p) => ({ ...p, id: uid(), rid: ids.get(p.rid) }));
      for (const i of ingredients) {
        const { name, buyUnit, pack, price, loose, ...amount } = i;
        const g = product(
          m,
          name,
          buyUnit,
          pack,
          saved.currency === m.currency ? price : null,
          loose,
        );
        r.lines.push({ ...amount, id: uid(), gid: g.id });
      }
      return r;
    }
    if (ids.size) {
      let sectionForPrep = m.sections.find((s) => s.name === 'Shared prep');
      if (!sectionForPrep) m.sections.push((sectionForPrep = section('Shared prep')));
      sectionForPrep.recipes.push(...saved.deps.map(restore));
    }
    return restore(saved);
  }
  function copyMenu(m, name) {
    const copy = menu(name, m.guests, '', m.currency);
    // IDs are scoped to a menu. Keep the internal links, never the receipts or actuals.
    copy.sections = structuredClone(m.sections);
    const used = new Set(recipes(m).flatMap((r) => r.lines.map((l) => l.gid)));
    copy.goods = m.goods
      .filter((g) => used.has(g.id))
      .map((g) => ({ ...g, stock: 0, stop: '', quotes: [] }));
    copy.budgets = structuredClone(m.budgets);
    copy.sale = structuredClone(m.sale);
    return copy;
  }
  function offer(g, stop = g.stop) {
    return g.quotes.find((x) => x.stop === stop) ?? g;
  }
  function order(qty, o) {
    const packs =
      qty <= 0 ? 0 : o.loose ? precision(qty / o.pack) : Math.ceil(precision(qty / o.pack));
    const amount = precision(packs * o.pack);
    return { packs, amount, cost: !amount ? 0 : o.price === null ? null : cents(packs * o.price) };
  }
  function calculate(m) {
    const byProduct = new Map(
      m.goods.map((g) => [g.id, { g, o: offer(g), need: 0, bought: 0, paid: 0, uses: [] }]),
    );
    const byRecipe = new Map(),
      bySection = new Map();
    const all = recipes(m),
      ordered = sequence(all);
    for (const s of m.sections)
      for (const r of s.recipes) {
        byRecipe.set(r.id, {
          r,
          section: s.name,
          demand: r.prep
            ? 0
            : r.batchCount != null
              ? r.base * r.batchCount
              : (r.target ?? m.guests * (r.perGuest ?? 1)),
          rows: [],
          parts: [],
          cost: 0,
        });
      }
    for (const r of ordered) {
      const v = byRecipe.get(r.id);
      const ideal =
        !r.prep && r.batchCount != null ? r.batchCount : v.demand / (r.prep ? output(r) : r.base);
      const batches = r.whole ? Math.ceil(precision(ideal)) : ideal;
      if (!Number.isFinite(batches) || batches > 1e14) throw Error('Batch size is too large.');
      v.batches = batches;
      v.servings = batches * r.base;
      v.made = batches * output(r);
      v.extra = precision(Math.max(0, (r.prep ? v.made : v.servings) - v.demand));
      v.incomplete = batches > 0 && !r.lines.length && !r.parts?.length;
      for (const p of r.parts || []) {
        const child = byRecipe.get(p.rid);
        const qty = convert(p.qty * batches, p.unit, outputUnit(child.r));
        child.demand += qty;
        v.parts.push({ p, qty, child });
      }
      for (const l of r.lines) {
        const x = byProduct.get(l.gid);
        const scaled = l.qty * batches;
        const qty = convert(purchaseQty(scaled, l), l.unit, x.g.unit);
        const value = x.o.price === null ? null : (qty * x.o.price) / x.o.pack;
        if (batches > 0) {
          x.need += qty;
          x.uses.push({ name: r.name, section: v.section, qty, unit: x.g.unit });
          if (value === null) v.incomplete = true;
          else v.cost += value;
        }
        v.rows.push({ l, g: x.g, scaled, qty, value });
      }
    }
    // Allocate all costs of a whole prep batch across users in proportion to demand.
    for (const r of ordered.reverse()) {
      const v = byRecipe.get(r.id);
      for (const part of v.parts) {
        const child = part.child;
        part.value = child.demand ? child.cost * (part.qty / child.demand) : 0;
        if (part.qty && child.incomplete) v.incomplete = true;
        v.cost += part.value;
      }
    }
    let usage = 0,
      unknown = 0;
    for (const s of m.sections) {
      let cost = 0,
        incomplete = false;
      for (const r of s.recipes) {
        if (r.prep) continue;
        const v = byRecipe.get(r.id);
        cost += v.cost;
        if (v.incomplete) {
          incomplete = true;
          unknown++;
        }
      }
      bySection.set(s.id, { cost, incomplete });
      usage += cost;
    }
    let spent = 0,
      remaining = 0,
      unpriced = 0;
    for (const p of m.records) {
      const x = byProduct.get(p.gid);
      x.bought += p.amount;
      x.paid += p.paid;
      spent += p.paid;
    }
    const lines = [],
      extra = [],
      projected = [];
    for (const x of byProduct.values()) {
      const g = x.g;
      x.need = precision(x.need);
      x.bought = precision(x.bought);
      x.short = precision(Math.max(0, x.need - x.bought - g.stock));
      Object.assign(x, order(x.short, x.o));
      if (!x.uses.length && !x.bought) continue;
      if (x.short > 0) {
        lines.push(x);
        if (x.cost === null) unpriced++;
        else remaining += x.cost;
      }
      const surplus = precision(x.bought + g.stock - x.need);
      if (surplus > 0 && x.bought > 0) extra.push({ g, qty: surplus });
      x.left = precision(surplus + x.amount);
      if (x.left > 0) projected.push(x);
    }
    return {
      byRecipe,
      bySection,
      byProduct,
      lines,
      extra,
      projected,
      usage,
      unknown,
      unpriced,
      spent: cents(spent),
      remaining: cents(remaining),
      total: cents(spent + remaining),
    };
  }
  // Prices are per paid unit (one complete meal by default). Targets are optional.
  function pricing(m, c, sale = m.sale) {
    const units = sale.units ?? m.guests;
    const expenses = sale.expenses.map((e) => {
      const multiplier = e.kind === 'portion' ? units : e.kind === 'batch' ? byBatch(e.rid) : 1;
      return { ...e, multiplier, cost: e.qty * e.rate * multiplier };
    });
    function byBatch(id) {
      const item = c.byRecipe.get(id);
      return item ? item.batches : null;
    }
    if (
      !(units > 0) ||
      !(sale.increment > 0) ||
      (sale.food != null && !(sale.food > 0 && sale.food <= 100)) ||
      (sale.margin != null && !(sale.margin >= 0 && sale.margin < 100))
    )
      throw Error('Check paid portions, rounding and target percentages.');
    const incomplete =
      !!c.unknown ||
      !recipes(m).some((r) => !r.prep) ||
      expenses.some((e) => e.multiplier === null);
    const cost = c.usage + expenses.reduce((n, e) => n + e.cost, 0);
    const foodPrice = sale.food == null ? null : c.usage / units / (sale.food / 100);
    const marginPrice = sale.margin == null ? null : cost / units / (1 - sale.margin / 100);
    const minimum = Math.max(foodPrice ?? 0, marginPrice ?? 0, cost / units);
    const suggested = incomplete
      ? null
      : cents(Math.ceil(precision(minimum / sale.increment)) * sale.increment);
    const price = incomplete ? null : (sale.price ?? suggested);
    const revenue = price === null ? null : price * units;
    return {
      units,
      cost,
      expenses,
      incomplete,
      foodPrice,
      marginPrice,
      suggested,
      price,
      revenue,
      profit: revenue == null ? null : revenue - cost,
      foodShare: revenue ? (100 * c.usage) / revenue : null,
      margin: revenue ? (100 * (revenue - cost)) / revenue : null,
    };
  }
  // Capture the ingredients and their selected quote at this point in time.
  // This deliberately excludes past plans, location data and receipt history.
  function snapshot(m, c, date) {
    let cash = 0;
    const items = [];
    for (const { g, need, o, bought, uses } of c.byProduct.values()) {
      if (!uses.length && !bought) continue;
      const orderNow = order(Math.max(0, need - g.stock), o);
      if (orderNow.cost == null) cash = null;
      else if (cash != null) cash += orderNow.cost;
      items.push({
        gid: g.id,
        name: g.name,
        unit: g.unit,
        need,
        stock: g.stock,
        amount: orderNow.amount,
        cost: orderNow.cost,
        pack: o.pack,
        price: o.price,
        source: m.stops.find((t) => t.id === o.stop)?.name || '',
        date: o.quoted || '',
      });
    }
    const production = [...c.byRecipe.values()]
      .filter((v) => v.batches > 0)
      .map((v) => ({
        id: v.r.id,
        name: v.r.name,
        qty: v.made,
        unit: outputUnit(v.r),
        batches: v.batches,
        inputs: v.rows.map((x) => ({ gid: x.g.id, qty: x.qty, yieldPct: x.l.yieldPct ?? null })),
      }));
    return {
      date,
      items,
      production,
      guests: m.guests,
      name: m.name,
      cash: cash == null ? null : cents(cash),
      foodCost: c.unknown ? null : c.usage,
      reconstructed: !!m.records.length,
    };
  }
  function quotation(m, c, date) {
    const result = pricing(m, c);
    if (result.incomplete || result.price === null)
      throw Error('Complete every dish, price and expense before saving a quote.');
    return { id: uid(), ...snapshot(m, c, date), sale: structuredClone(m.sale), result };
  }

  // Stock movements are in the product's purchasing unit. Treat transfers out and
  // closing inventory at weighted average cost. Waste is included once in usage.
  function reconcile(m, c) {
    const plan = m.plan;
    if (!plan) return null;
    const { counts = [], outputs = [] } = m.review || {};
    const rows = new Map(plan.items.map((i) => [i.gid, { ...i }]));
    for (const { g, bought, need, o } of c.byProduct.values()) {
      if (!rows.has(g.id) && (bought || need))
        rows.set(g.id, {
          gid: g.id,
          name: g.name,
          unit: g.unit,
          need: 0,
          stock: g.stock,
          amount: 0,
          cost: 0,
          pack: o.pack,
          price: o.price,
          added: true,
        });
    }
    const complete = plan.production.every((p) => outputs.some((o) => o.id === p.id));
    const actuals = new Map(outputs.map((o) => [o.id, o.qty]));
    for (const p of plan.production) {
      const ratio = (actuals.get(p.id) ?? p.qty) / p.qty;
      for (const l of p.inputs) {
        const x = rows.get(l.gid);
        x.standard = (x.standard || 0) + l.qty * ratio;
      }
    }
    let total = 0,
      missing = 0;
    const totals = { production: 0, portion: 0, waste: 0, price: 0 };
    let comparable = complete && plan.foodCost != null;
    for (const x of rows.values()) {
      const { bought, paid } = c.byProduct.get(x.gid);
      const count = counts.find((a) => a.gid === x.gid);
      const rate = x.price == null ? null : x.price / x.pack;
      Object.assign(x, { bought, paid, count, rate, standard: x.standard ?? 0 });
      if (!count) {
        missing++;
        continue;
      }
      const { closing, waste, transfer, openingRate } = count;
      const available = x.stock + bought + transfer;
      const used = precision(available - closing);
      if (used < 0 || waste > used) {
        x.invalid = true;
        missing++;
        continue;
      }
      const starting = x.stock + Math.max(transfer, 0);
      const startRate = openingRate ?? rate;
      const received = starting + bought;
      const avg =
        starting && startRate == null
          ? null
          : received
            ? (paid + starting * startRate) / received
            : 0;
      if (avg == null) {
        x.unvalued = true;
        missing++;
        continue;
      }
      x.used = used;
      x.actual = used * avg;
      total += x.actual;
      if (rate == null || x.added) {
        comparable = false;
        continue;
      }
      x.variance = {
        production: (x.standard - x.need) * rate,
        portion: (used - waste - x.standard) * rate,
        waste: waste * rate,
        price: used * (avg - rate),
      };
      for (const key in totals) totals[key] += x.variance[key];
    }
    return {
      rows: [...rows.values()],
      missing,
      complete,
      actual: missing ? null : total,
      variance: !missing && comparable ? totals : null,
    };
  }
  function schedule(m) {
    return m.stops.slice().sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  }
  function removeVisit(m, t) {
    if (m.records.some((p) => p.stop === t.id)) throw new Error('This stop has a saved purchase.');
    m.stops = m.stops.filter((v) => v.id !== t.id);
    for (const g of m.goods) {
      if (g.stop === t.id) g.stop = '';
      g.quotes = g.quotes.filter((q) => q.stop !== t.id);
    }
  }
  function distance(a, b) {
    if (!a || !b) return null;
    const rad = Math.PI / 180;
    const h =
      Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
      Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
    return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  return {
    uid,
    key,
    convert,
    describe,
    precision,
    cents,
    menu,
    section,
    recipes,
    pruneGoods,
    findGood,
    product,
    recipe,
    line,
    output,
    outputUnit,
    sequence,
    purchaseQty,
    saveRecipe,
    recall,
    copyMenu,
    order,
    calculate,
    offer,
    pricing,
    snapshot,
    quotation,
    reconcile,
    schedule,
    removeVisit,
    distance,
  };
})();
if (typeof module !== 'undefined') module.exports = Ledger;
