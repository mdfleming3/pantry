// Pure helpers shared by the app (and unit tested in tests/lib.test.mjs).
const CATS = [["🍎", "Fruits"], ["🥬", "Vegetables"], ["🍗", "Protein"], ["🧀", "Dairy"], ["🥫", "Pantry"], ["🍞", "Grains"],
  ["🧂", "Spices"], ["🧊", "Frozen"], ["🍿", "Snacks"], ["🥤", "Drinks"], ["🧻", "Household"]];
const DEFAULT_CAT = "🥫";
const catName = (c) => (CATS.find(([e]) => e === c) || [, ""])[1];
const STATUS = ["have", "low", "out"];
const nextStatus = (s) => STATUS[(STATUS.indexOf(s) + 1) % STATUS.length];
const EMPTY = () => ({ items: [], recipes: [], weeks: {}, checked: [] });
const norm = (s) => String(s).trim().toLowerCase();
const live = (list) => (list || []).filter((x) => !x.deleted);

const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const weekOf = (now = new Date(), offset = 0) => ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay() + 7 * offset)); // Sunday

const findItem = (items, name) => live(items).find((i) => norm(i.name) === norm(name));
const inStock = (items, name) => { const i = findItem(items, name); return !!i && i.status !== "out"; };

// [[cat, items sorted by name]] in CATS order; unknown categories go under Pantry.
function byCat(items) {
  const m = new Map(CATS.map(([c]) => [c, []]));
  for (const i of items) m.get(m.has(i.cat) ? i.cat : DEFAULT_CAT).push(i);
  return [...m].filter(([, l]) => l.length).map(([c, l]) => [c, l.sort((a, b) => a.name.localeCompare(b.name))]);
}

// Ingredients tagged in a recipe's text as [name], e.g. "Whisk 3 [eggs] with [milk]". Unique, first spelling kept.
function tagsIn(text) {
  const seen = new Map();
  for (const [, t] of String(text || "").matchAll(/\[([^\[\]\n]+)\]/g)) if (t.trim() && !seen.has(norm(t))) seen.set(norm(t), t.trim());
  return [...seen.values()];
}
// Names of recipes that use an item.
const usedIn = (data, item) => live(data.recipes).filter((r) => (r.ingredients || []).some((n) => norm(n) === norm(item.name))).map((r) => r.name);

const groceryItems = (data) => live(data.items).filter((i) => i.status !== "have");

// ---------- meals ----------
const MEAL_CATS = [["🍳", "Breakfast"], ["🥪", "Lunch"], ["🍽️", "Dinner"], ["🍿", "Snack"], ["🥗", "Side"], ["🍰", "Dessert"]];
const DEFAULT_MEAL = "🍽️";
const mealName = (c) => (MEAL_CATS.find(([e]) => e === c) || [, ""])[1];
const SLOTS = [["🍳", "Breakfast"], ["🥪", "Lunch"], ["🍽️", "Dinner"]]; // the three meals shown for each day
const slotOf = (cat) => (cat === "🍳" || cat === "🥪" ? cat : "🍽️"); // snacks, sides and desserts sit with dinner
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
const byMeal = (ranked) => groupBy(ranked, MEAL_CATS, "cat", DEFAULT_MEAL, SLOTS.map(([c]) => c)); // Breakfast, Lunch, Dinner always show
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

if (typeof module !== "undefined") module.exports = { tagsIn, usedIn, CATS, catName, nextStatus, EMPTY, weekOf, findItem, byCat, groceryItems, planEntries, parseSteps, recipeParts, byMeal, byCuisine, slotOf, rankRecipes, groceryText, merge };
