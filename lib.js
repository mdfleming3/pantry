// Pure helpers shared by the app (and unit tested in tests/lib.test.mjs).
const CATS = [["🍎", "Fruits"], ["🥬", "Vegetables"], ["🌿", "Herbs"], ["🍗", "Protein"], ["🧀", "Dairy"], ["🥑", "Fats"], ["🥫", "Pantry"],
  ["🥔", "Carbs"], ["🧂", "Spices"], ["🍿", "Snacks"]];
const DEFAULT_CAT = "🥫";
const CAT_ALIAS = { "🍞": "🥔" }; // Grains became Carbs
const catOf = (c) => CAT_ALIAS[c] || c;
const catName = (c) => (CATS.find(([e]) => e === catOf(c)) || [, ""])[1];
const STATUS = ["have", "low", "out", "none"]; // none = Not Needed: kept in the inventory, never on the grocery list
const nextStatus = (s) => STATUS[(STATUS.indexOf(s) + 1) % STATUS.length];
const NEEDED = ["low", "out"];

// ---------- in season ----------
// Months (1-12) each fruit and vegetable is in season, from the In-Season Fruits & Veggies sheet.
const ALL = "1,2,3,4,5,6,7,8,9,10,11,12";
const SEASON = Object.fromEntries(Object.entries({
  Apples: "9,10,11,12", Apricots: "6,7", Artichokes: "3,4,5,6", Asparagus: "3,4,5", Avocados: ALL, Bananas: ALL, Beets: ALL,
  "Bell Peppers": "6,7,8,9,10,11,12", Blackberries: "4,5,6,7,8", Blueberries: "4,5,6,7,8", Broccoli: "4,5,6,7,8,9,10,11,12",
  "Brussels Sprouts": "9,10,11,12", Cabbage: "9,10,11,12", Cantaloupes: "6,7,8", Carrots: ALL, Cauliflower: "4,5,6,7,8,9,10,11,12",
  Celery: "3,4,5,6,7,8,9,10,11,12", Cherries: "7,8,9", Cilantro: "3,4,5,6,7,8,9,10,11,12", Corn: "4,5,6,7,8", Cranberries: "9,10,11,12",
  Cucumbers: "6,7,8", Eggplant: "7,8,9,10,11,12", Fig: "9,10,11,12", Garlic: ALL, Ginger: ALL, Grapefruits: "1,2,8,9", Grapes: "8,9,10",
  "Green Beans": "6,7,8", Guava: "6,7,8,9,10,11,12", Kale: "4,5,6,7,8,9,10,11,12", Kiwis: "8,9,10,11,12", Leeks: "3,4,5,6,7,8,9,10,11,12",
  Lemons: ALL, Lettuce: "3,4,5,6,7,8,9,10,11,12", Limes: ALL, Mangoes: "6,7,8,9,10,11,12", Mushrooms: ALL, Nectarines: "6,7,8,9,10",
  Onions: ALL, Oranges: "1,2,12", Papayas: "6,7,8,9,10,11,12", Peaches: "6,7,8,9,10", Pears: "9,10,11,12", Peas: "3,4,5,6,7",
  Persimmons: "8,9,10,11,12", Pineapples: ALL, Plums: "8,9,10,11", Pomegranates: "9,10,11,12", Potatoes: ALL, Radicchio: "9,10,11,12",
  Radishes: "3,4,5,6,7,8,9,10,11,12", Raspberries: "4,5,6,7,8", Spinach: "3,4,5,6,7,8,9,10,11,12", Squash: "6,7,8",
  Strawberries: "3,4,5,6,7,8", Tangerines: "1,2,9,10,11,12", Tomatoes: "6,7,8,9,10", Watermelons: "6,7,8", Zucchini: "6,7,8",
  // Not on the sheet: typical US peak months.
  "Green Onions": "3,4,5,6,7,8,9,10", Shallots: "7,8,9,10,11", "Jalapeños": "7,8,9,10", "Butternut Squash": "9,10,11,12", Dates: "9,10,11,12",
  Basil: "6,7,8,9", Parsley: "4,5,6,7,8,9,10", Rosemary: "5,6,7,8,9,10", Thyme: "5,6,7,8,9,10", Mint: "4,5,6,7,8,9", Dill: "5,6,7,8,9",
  Chives: "3,4,5,6,7,8,9",
}).map(([k, v]) => [k, v.split(",").map(Number)]));
// Other names for the same produce.
const SEASON_ALIAS = { cuties: "Tangerines", clementines: "Tangerines", mandarins: "Tangerines", "mini peppers": "Bell Peppers", "sweet peppers": "Bell Peppers" };
const PROCESSED = ["powder", "paste", "sauce", "tortilla", "vinegar", "cider", "juice", "flake", "dried", "canned", "oil", "butter", "chip", "bread", "extract", "jam", "broth", "ground", "starch", "frozen", "raisin"];
const singular = (w) => w.replace(/ies$/, "y").replace(/(o|ch|sh|ss|x)es$/, "$1").replace(/s$/, "");
const words = (s) => norm(s).split(/[^a-z]+/).filter(Boolean).map(singular);
// The season entry for an item: its own name, an alias, or a related name ("Shiitake Mushrooms" → Mushrooms).
function seasonOf(name) {
  const n = norm(name);
  if (SEASON_ALIAS[n]) return SEASON_ALIAS[n];
  const w = words(name), has = (k) => { const kw = words(k); return kw.every((x) => w.includes(x)); };
  if (w.some((x) => PROCESSED.includes(x))) return null; // Garlic Powder, Apple Cider Vinegar, Tomato Paste aren't produce
  return Object.keys(SEASON).filter(has).sort((a, b) => words(b).length - words(a).length)[0] || null;
}
// Is the item in season in the given month (any category: potatoes may be filed under Grains)?
const inSeason = (item, now = new Date()) => !!SEASON[seasonOf(item.name)]?.includes(now.getMonth() + 1);
// When an item is in season, as text: "Sep–Dec", "Jan–Feb, Aug–Sep", "All year"; null if unknown.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function seasonText(name) {
  const m = SEASON[seasonOf(name)];
  if (!m) return null;
  if (m.length === 12) return "All year";
  const runs = [];
  for (const x of [...m].sort((a, b) => a - b)) {
    const last = runs[runs.length - 1];
    if (last && x === last[1] + 1) last[1] = x; else runs.push([x, x]);
  }
  if (runs.length > 1 && runs[0][0] === 1 && runs[runs.length - 1][1] === 12) runs[0][0] = runs.pop()[0]; // Nov–Feb wraps the new year
  return runs.map(([a, b]) => (a === b ? MONTHS[a - 1] : `${MONTHS[a - 1]}–${MONTHS[b - 1]}`)).join(", ");
}
const EMPTY = () => ({ items: [], recipes: [], weeks: {}, checked: [] });
const norm = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase(); // jalapeño = jalapeno
const live = (list) => (list || []).filter((x) => !x.deleted);

const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const weekOf = (now = new Date(), offset = 0) => ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay() + 7 * offset)); // Sunday

// Matching key: case, plurals and spacing don't matter ("Chia Seed" = "chia seeds", "Flaxseed" = "Flax Seeds").
const key = (s) => words(s).join("");
const findItem = (items, name) => live(items).find((i) => norm(i.name) === norm(name)) || live(items).find((i) => key(i.name) === key(name));
// Edit distance, for "did you mean" on likely typos.
function dist(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
// An item whose name is probably a misspelling of `name` (not an exact or plural match), or null.
function closeItem(items, name) {
  const k = key(name), max = k.length >= 8 ? 2 : k.length >= 4 ? 1 : 0, w = words(name);
  if (!max || findItem(items, name)) return null;
  // Word by word, each word may only be slightly off: "Coconut Milk" is not a typo of "Coconut Oil".
  const wordsOk = (i) => { const v = words(i.name); return v.length !== w.length || v.every((x, j) => dist(x, w[j]) <= (x.length >= 8 ? 2 : 1)); };
  return live(items).map((i) => [i, dist(k, key(i.name))]).filter(([i, d]) => d <= max && wordsOk(i)).sort((a, b) => a[1] - b[1])[0]?.[0] || null;
}
// Items to suggest while typing an ingredient: name starts with it first, then contains it.
function suggestItems(items, q, n = 6) {
  const k = key(q), lq = norm(q);
  if (!k) return [];
  const score = (i) => (norm(i.name).startsWith(lq) ? 0 : words(i.name).some((w) => w.startsWith(k)) ? 1 : key(i.name).includes(k) ? 2 : 9);
  return live(items).filter((i) => !i.oneOff).map((i) => [i, score(i)]).filter(([, s]) => s < 9)
    .sort((a, b) => a[1] - b[1] || a[0].name.localeCompare(b[0].name)).slice(0, n).map(([i]) => i);
}
const inStock = (items, name) => { const i = findItem(items, name); return !!i && (i.status === "have" || i.status === "low"); };

// [[cat, items sorted by name]] in CATS order; unknown categories go under Pantry.
function byCat(items) {
  const m = new Map(CATS.map(([c]) => [c, []]));
  for (const i of items) m.get(m.has(catOf(i.cat)) ? catOf(i.cat) : DEFAULT_CAT).push(i);
  return [...m].filter(([, l]) => l.length).map(([c, l]) => [c, l.sort((a, b) => a.name.localeCompare(b.name))]);
}

// Ingredients tagged in a recipe's text as [name], e.g. "Whisk 3 [eggs] with [milk]". Unique, first spelling kept.
function tagsIn(text) {
  const seen = new Map();
  for (const [, t] of String(text || "").matchAll(/\[([^\[\]\n]+)\]/g)) if (t.trim() && !seen.has(key(t))) seen.set(key(t), t.trim());
  return [...seen.values()];
}
// Names of recipes that use an item.
const usedIn = (data, item) => live(data.recipes).filter((r) => (r.ingredients || []).some((n) => key(n) === key(item.name))).map((r) => r.name);

const groceryItems = (data) => live(data.items).filter((i) => NEEDED.includes(i.status));
// Inventory: everything except one-off grocery items (added on the list only, gone after shopping).
const inventoryItems = (data) => live(data.items).filter((i) => !i.oneOff);

// ---------- meals ----------
const MEAL_CATS = [["🍳", "Breakfast"], ["🥪", "Lunch"], ["🍽️", "Dinner"], ["🍿", "Snack"], ["🥗", "Side"], ["🍰", "Dessert"]];
const DEFAULT_MEAL = "🍽️";
const mealName = (c) => (MEAL_CATS.find(([e]) => e === c) || [, ""])[1];
const SLOTS = [["🍳", "Breakfast"], ["🥪", "Lunch"], ["🍿", "Snack"], ["🍽️", "Dinner"]]; // the meals shown for each day
const slotOf = (cat) => (cat === "🍳" || cat === "🥪" || cat === "🍿" ? cat : "🍽️"); // sides and desserts sit with dinner
// Plan entries that need food (a recipe, or a list of items like a snack of Bananas + Graham Crackers; not Dine out / None)
// from today through next week: [{ id | items, wk, day, meal }].
function upcomingPlan(data, now = new Date()) {
  const today = now.getDay(), out = [];
  for (const w of [0, 1]) {
    const wk = weekOf(now, w);
    for (const m of planEntries(data, wk)) if ((m.id || m.items?.length) && !m.special && (w || m.day == null || m.day >= today)) out.push({ ...m, wk });
  }
  return out;
}
// The food names an entry needs: its items, or its recipe's ingredients.
const entryNames = (data, m) => m.items || live(data.recipes).find((r) => r.id === m.id)?.ingredients || [];
// What the grocery list says an item is "for": upcoming recipes that use it, or the meal it was picked for ("🍿 Thu").
function plannedFor(data, item, now = new Date()) {
  const uses = (names) => names.some((n) => key(n) === key(item.name)), out = [];
  for (const m of upcomingPlan(data, now)) {
    if (!uses(entryNames(data, m))) continue;
    const date = m.day == null ? "" : `${DAYS[m.day]} ${new Date(+m.wk.slice(0, 4), +m.wk.slice(5, 7) - 1, +m.wk.slice(8) + m.day).getDate()}`;
    const label = m.items ? `${m.meal || ""} ${date}`.trim() : live(data.recipes).find((r) => r.id === m.id)?.name;
    if (label && !out.includes(label)) out.push(label);
  }
  return out;
}
const CUISINES = [["🥢", "Asian"], ["🫒", "Mediterranean"], ["🍛", "Indian"], ["🌮", "Mexican"], ["🍝", "Italian"],
  ["🧆", "Middle Eastern"], ["🍔", "American"], ["🍲", "Other"]];
const DEFAULT_CUISINE = "🍲";
const cuisineName = (c) => (CUISINES.find(([e]) => e === c) || [, ""])[1];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// A week's plan (weeks keyed by their Sunday) as [{ id: recipeId, day: 0-6 | null, meal?: slot emoji }].
// Older files had one `plan: { weekOf, meals }`, with bare ids at first.
function planEntries(data, wk = weekOf()) {
  const meals = data.weeks?.[wk]?.meals || (data.plan?.weekOf === wk ? data.plan.meals : null) || [];
  return meals.map((m) => (typeof m === "string" ? { id: m, day: null } : m));
}

// "1. Chop the onion" / "- Chop" → "Chop the onion"; one step per line.
const parseSteps = (text) => String(text || "").split("\n").map((s) => s.replace(/^\s*(\d+[.)]|[-*•])\s*/, "").trim()).filter(Boolean);

// A recipe's ingredient lines (with [tags]) and steps. Older recipes kept everything in notes: tagged lines become
// ingredients, the rest steps, and any listed ingredient not tagged there is added as [name].
function recipeParts(r) {
  if (r.ingredientText != null || r.steps) return { ingredientText: r.ingredientText || "", steps: r.steps || [] };
  const lines = String(r.notes || "").split("\n").map((s) => s.trim()).filter((s) => s && !/^ingredients:?$/i.test(s));
  const ing = lines.filter((l) => tagsIn(l).length);
  for (const n of r.ingredients || []) if (!ing.some((l) => tagsIn(l).some((t) => norm(t) === norm(n)))) ing.push(`[${n}]`);
  return { ingredientText: ing.join("\n"), steps: parseSteps(lines.filter((l) => !tagsIn(l).length).join("\n")) };
}

// Group ranked recipes by a field, in the order of a category list; unknown values go to the fallback.
function groupBy(ranked, cats, field, fallback, keepEmpty = []) {
  const m = new Map(cats.map(([c]) => [c, []]));
  for (const x of ranked) m.get(m.has(x.r[field]) ? x.r[field] : fallback).push(x);
  return [...m].filter(([c, l]) => l.length || keepEmpty.includes(c));
}
const byMeal = (ranked) => groupBy(ranked, MEAL_CATS, "cat", DEFAULT_MEAL, SLOTS.map(([c]) => c)); // Breakfast, Lunch, Snack, Dinner always show
const byCuisine = (ranked) => groupBy(ranked, CUISINES, "cuisine", DEFAULT_CUISINE);

// Recipes with the share of their ingredients in stock (Have or Low), best first.
function rankRecipes(data) {
  return live(data.recipes).map((r) => {
    const ing = r.ingredients || [];
    const missing = ing.filter((n) => !inStock(data.items, n));
    return { r, missing, pct: ing.length ? Math.round((100 * (ing.length - missing.length)) / ing.length) : 100 };
  }).sort((a, b) => b.pct - a.pct || a.r.name.localeCompare(b.r.name));
}

function groceryText(data) {
  return byCat(groceryItems(data)).map(([c, l]) => `${c} ${catName(c)}\n` + l.map((i) => `- ${i.name}${i.status === "low" ? " (low)" : ""}`).join("\n")).join("\n\n");
}

// Merge two copies (this device's and GitHub's). Items and recipes: by id, the newest `updated` wins,
// so a delete (a tombstone: deleted: true) beats older edits. Each week's plan and the checked list: the newest copy wins.
// Weeks that ended more than 7 days ago are dropped.
// Tombstones older than 30 days are dropped. Output is sorted so equal data serialises identically.
const TOMBSTONE_DAYS = 30;
function merge(a, b, now = Date.now()) {
  a = a || {}; b = b || {};
  const byId = (x, y) => {
    const m = new Map();
    for (const r of [...(x || []), ...(y || [])]) { const o = m.get(r.id); if (!o || (r.updated || "") > (o.updated || "")) m.set(r.id, r); }
    return [...m.values()].filter((r) => !r.deleted || now - Date.parse(r.updated) < TOMBSTONE_DAYS * 864e5).sort((p, q) => (p.id < q.id ? -1 : 1));
  };
  const newer = (x, y, k) => ((x?.[k] || "") >= (y?.[k] || "") ? x : y);
  const weeks = {}, oldest = weekOf(new Date(now), -1);
  for (const side of [a, b]) {
    const all = { ...side.weeks };
    if (side.plan?.weekOf && !all[side.plan.weekOf]) all[side.plan.weekOf] = { meals: side.plan.meals || [], updated: side.plan.updated || "" };
    for (const [wk, w] of Object.entries(all)) if (wk >= oldest) weeks[wk] = newer(weeks[wk], w, "updated");
  }
  const chk = newer(a, b, "checkedAt");
  const sorted = Object.fromEntries(Object.entries(weeks).sort(([p], [q]) => (p < q ? -1 : 1)));
  const out = { items: byId(a.items, b.items), recipes: byId(a.recipes, b.recipes), weeks: sorted, checked: chk.checked || [] };
  if (chk.checkedAt) out.checkedAt = chk.checkedAt;
  return out;
}

if (typeof module !== "undefined") module.exports = { seasonText, tagsIn, usedIn, upcomingPlan, plannedFor, entryNames, CATS, catName, catOf, key, closeItem, suggestItems, nextStatus, inSeason, seasonOf, SEASON, inventoryItems, EMPTY, weekOf, findItem, byCat, groceryItems, planEntries, parseSteps, recipeParts, byMeal, byCuisine, slotOf, rankRecipes, groceryText, merge };
