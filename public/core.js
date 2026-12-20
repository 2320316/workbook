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
  const findGood = (m, name, u) =>
    m.goods.find(
      (g) => key(g.name) === key(name) && describe(g.unit).family === describe(u).family,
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
  function saveRecipe(m, r) {
    return {
      id: uid(),
      name: r.name,
      tag: r.tag,
      base: r.base,
      ingredients: r.lines.map((l) => {
        const g = m.goods.find((x) => x.id === l.gid);
        return {
          name: g.name,
          qty: l.qty,
          unit: l.unit,
          buyUnit: g.unit,
          pack: g.pack,
          price: g.price,
          loose: g.loose,
        };
      }),
      currency: m.currency,
    };
  }
  function recall(m, saved) {
    const r = recipe(saved.name, saved.base, saved.tag);
    for (const i of saved.ingredients) {
      const g = product(
        m,
        i.name,
        i.buyUnit,
        i.pack,
        saved.currency === m.currency ? i.price : null,
        i.loose,
      );
      line(r, g, i.qty, i.unit);
    }
    return r;
  }
  function copyMenu(m, name) {
    const copy = menu(name, m.guests, '', m.currency);
    for (const s of m.sections) {
      const dest = section(s.name);
      copy.sections.push(dest);
      for (const r of s.recipes) {
        const next = recall(copy, saveRecipe(m, r));
        next.target = r.target;
        dest.recipes.push(next);
      }
    }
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
    const byProduct = new Map(m.goods.map((g) => [g.id, { g, need: 0, bought: 0, uses: [] }]));
    const byRecipe = new Map(),
      bySection = new Map();
    let usage = 0,
      unknown = 0;
    for (const s of m.sections) {
      let sectionCost = 0,
        missing = 0;
      for (const r of s.recipes) {
        const scale = (r.target ?? m.guests) / r.base;
        let cost = 0,
          incomplete = false;
        const rows = r.lines.map((l) => {
          const entry = byProduct.get(l.gid),
            g = entry.g,
            o = offer(g);
          const scaled = precision(l.qty * scale),
            qty = convert(scaled, l.unit, g.unit);
          const value = o.price === null ? null : (qty * o.price) / o.pack;
          entry.need += qty;
          entry.uses.push({ name: r.name, section: s.name, qty, unit: g.unit });
          if (value === null) incomplete = true;
          else cost += value;
          return { l, g, scaled, value };
        });
        byRecipe.set(r.id, { rows, cost, incomplete, servings: r.target ?? m.guests });
        sectionCost += cost;
        if (incomplete) missing++;
      }
      bySection.set(s.id, { cost: sectionCost, incomplete: !!missing });
      usage += sectionCost;
      unknown += missing;
    }
    let spent = 0,
      remaining = 0,
      unpriced = 0;
    for (const p of m.records) {
      byProduct.get(p.gid).bought += p.amount;
      spent += p.paid;
    }
    const lines = [],
      extra = [];
    for (const x of byProduct.values()) {
      const g = x.g;
      if (!x.uses.length && !x.bought) continue;
      x.need = precision(x.need);
      x.bought = precision(x.bought);
      x.short = precision(Math.max(0, x.need - x.bought - g.stock));
      x.o = offer(g);
      Object.assign(x, order(x.short, x.o));
      if (x.short > 0) {
        lines.push(x);
        if (x.cost === null) unpriced++;
        else remaining += x.cost;
      }
      const surplus = precision(x.bought + g.stock - x.need);
      if (surplus > 0 && x.bought > 0) extra.push({ g, qty: surplus });
    }
    return {
      byRecipe,
      bySection,
      byProduct,
      lines,
      extra,
      usage,
      unknown,
      unpriced,
      spent: cents(spent),
      remaining: cents(remaining),
      total: cents(spent + remaining),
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
    findGood,
    product,
    recipe,
    line,
    saveRecipe,
    recall,
    copyMenu,
    order,
    calculate,
    offer,
    schedule,
    removeVisit,
    distance,
  };
})();
if (typeof module !== 'undefined') module.exports = Ledger;
