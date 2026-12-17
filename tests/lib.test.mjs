import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { seasonText, upcomingPlan, plannedFor, entryNames, tagsIn, usedIn, nextStatus, catName, findItem, closeItem, suggestItems, inSeason, seasonOf, inventoryItems, merge, rankRecipes, groceryItems, groceryText, byCat, planEntries, parseSteps, recipeParts, byMeal, byCuisine, slotOf, weekOf, EMPTY } = createRequire(import.meta.url)("../lib.js");

assert.equal(nextStatus("have"), "low");
assert.equal(nextStatus("low"), "out");
assert.equal(nextStatus("out"), "none");
assert.equal(nextStatus("none"), "have");

// in season: own name, plural/singular, related names and aliases
const dec = new Date(2026, 11, 17), jul = new Date(2026, 6, 1);
assert.equal(seasonOf("Shiitake Mushrooms"), "Mushrooms");
assert.equal(seasonOf("Cuties"), "Tangerines");
assert.equal(seasonOf("Mini Peppers"), "Bell Peppers");
assert.equal(seasonOf("Pomegranate Seeds"), "Pomegranates");
assert.equal(seasonOf("tomato"), "Tomatoes");
assert.equal(seasonOf("Chickpeas"), null);
assert.equal(seasonOf("Black Beans"), null);
assert.equal(seasonOf("Apple Cider Vinegar"), null);
assert.equal(seasonOf("Garlic Powder"), null);
assert.equal(seasonOf("Ground Ginger"), null);
assert.equal(seasonOf("jalapeno"), "Jalapeños");
assert.equal(seasonOf("Butternut Squash"), "Butternut Squash"); // more specific than Squash
assert.equal(seasonOf("Frozen Mixed Vegetables"), null);
assert.ok(inSeason({ name: "Apples", cat: "🍎" }, dec));
assert.ok(!inSeason({ name: "Apples", cat: "🍎" }, jul));
assert.ok(inSeason({ name: "Cilantro", cat: "🌿" }, dec));
assert.ok(inSeason({ name: "Russet Potatoes", cat: "🍞" }, dec));
assert.ok(!inSeason({ name: "Strawberries", cat: "🍎" }, dec));

// merge: newest `updated` wins per id; tombstones beat older edits; adds from both sides survive
const now = Date.parse("2026-12-16T12:00:00Z");
const I = (id, status, updated, extra = {}) => ({ id, name: id, cat: "🥬", status, updated, ...extra });
const a = { ...EMPTY(), items: [I("milk", "low", "2026-12-16T10:00Z"), I("eggs", "have", "2026-12-16T09:00Z"), I("rice", "have", "2026-12-16T08:00Z")] };
const b = { ...EMPTY(), items: [I("milk", "out", "2026-12-16T11:00Z"), I("eggs", "have", "2026-12-16T09:30Z", { deleted: true }), I("rice", "low", "2026-12-15T08:00Z"), I("kale", "out", "2026-12-16T07:00Z")] };
const m = merge(a, b, now);
const get = (id) => m.items.find((x) => x.id === id);
assert.equal(get("milk").status, "out"); // b newer
assert.equal(get("eggs").deleted, true); // delete newer than a's edit
assert.equal(get("rice").status, "have"); // a newer
assert.ok(get("kale"));
assert.deepEqual(merge(a, b, now), merge(b, a, now)); // order doesn't matter
assert.deepEqual(merge(m, m, now), m); // idempotent
// old tombstones are dropped
assert.equal(merge({ items: [I("old", "have", "2026-10-01T00:00Z", { deleted: true })] }, {}, now).items.length, 0);
// weeks and checked: newest copy wins; old-format plan folds in; weeks over a week old are dropped
const p = merge({ plan: { weekOf: "2026-12-13", meals: ["x"], updated: "2026-12-16T01:00Z" }, weeks: { "2026-12-20": { meals: [{ id: "n", day: 1 }], updated: "2026-12-16T01:00Z" } }, checked: ["milk"], checkedAt: "2026-12-16T02:00Z" },
  { weeks: { "2026-12-13": { meals: [], updated: "2026-12-16T00:00Z" }, "2026-11-29": { meals: ["old"], updated: "x" } }, checked: [], checkedAt: "2026-12-16T03:00Z" }, now);
assert.deepEqual(Object.keys(p.weeks), ["2026-12-13", "2026-12-20"]);
assert.deepEqual(p.weeks["2026-12-13"].meals, ["x"]);
assert.equal(p.plan, undefined);
assert.deepEqual(p.checked, []);

// grocery: Low and Out only, grouped by category order
const data = { ...EMPTY(), items: [I("milk", "low", "t", { cat: "🧀" }), I("kale", "out", "t"), I("eggs", "have", "t"), I("gone", "out", "t", { deleted: true })] };
data.items.push(I("skip", "none", "t"), I("candles", "out", "t", { oneOff: true }));
assert.deepEqual(groceryItems(data).map((i) => i.id).sort(), ["candles", "kale", "milk"]); // Not Needed stays off
assert.ok(!inventoryItems(data).some((i) => i.id === "candles")); // one-offs live on the list only
data.items = data.items.filter((i) => !["skip", "candles"].includes(i.id));
assert.deepEqual(groceryItems(data).map((i) => i.id).sort(), ["kale", "milk"]);
assert.deepEqual(byCat(groceryItems(data)).map(([c]) => c), ["🥬", "🧀"]);
assert.equal(groceryText(data), "🥬 Vegetables\n- kale\n\n🧀 Dairy\n- milk (low)");

// recipes ranked by share in stock (Have or Low count; names match case-insensitively)
data.recipes = [{ id: "r1", name: "Omelette", ingredients: ["Eggs", "milk", "cheese"] }, { id: "r2", name: "Salad", ingredients: ["kale"] }];
const r = rankRecipes(data);
assert.deepEqual(r.map((x) => [x.r.id, x.pct]), [["r1", 67], ["r2", 0]]);
assert.deepEqual(r[0].missing, ["cheese"]);

// tagged ingredients
assert.deepEqual(tagsIn("Whisk 3 [Eggs] with [milk ], add [eggs] and [] or [a\nb]. [olive oil]"), ["Eggs", "milk", "olive oil"]);
assert.deepEqual(tagsIn(""), []);
assert.deepEqual(usedIn(data, { name: "MILK" }), ["Omelette"]);

// plan only counts for the current week
const d = new Date(2026, 11, 16);
assert.equal(weekOf(d), "2026-12-13");
assert.equal(weekOf(d, 1), "2026-12-20");
assert.deepEqual(planEntries({ plan: { weekOf: "2026-12-06", meals: ["r1"] } }, "2026-12-13"), []);
assert.deepEqual(planEntries({ plan: { weekOf: "2026-12-13", meals: ["r1", { id: "r2", day: 3 }] } }, "2026-12-13"), [{ id: "r1", day: null }, { id: "r2", day: 3 }]);
assert.deepEqual(planEntries({ weeks: { "2026-12-20": { meals: [{ id: "r3", day: 0, meal: "🍳" }] } } }, "2026-12-20"), [{ id: "r3", day: 0, meal: "🍳" }]);

// steps and older recipes
assert.deepEqual(parseSteps("1. Chop\n\n2) Fry\n- Serve\nTaste"), ["Chop", "Fry", "Serve", "Taste"]);
assert.deepEqual(recipeParts({ notes: "Ingredients:\n2 [eggs]\n\nWhisk well.\nCook.", ingredients: ["eggs", "salt"] }),
  { ingredientText: "2 [eggs]\n[salt]", steps: ["Whisk well.", "Cook."] });
assert.deepEqual(recipeParts({ ingredientText: "[a]", steps: ["x"] }), { ingredientText: "[a]", steps: ["x"] });
assert.deepEqual(byMeal([{ r: { cat: "🍳" } }, { r: {} }, { r: { cat: "🍰" } }]).map(([c, l]) => [c, l.length]), [["🍳", 1], ["🥪", 0], ["🍽️", 1], ["🍿", 0], ["🍰", 1]]);
assert.deepEqual(byCuisine([{ r: { cuisine: "🍛" } }, { r: {} }, { r: { cuisine: "🥢" } }]).map(([c]) => c), ["🥢", "🍛", "🍲"]);
assert.equal(slotOf("🍰"), "🍽️");
assert.equal(slotOf("🥪"), "🥪");
assert.equal(slotOf("🍿"), "🍿"); // snacks have their own slot

console.log("ok");

// matching: case, plurals and spacing find the same item; likely typos are suggested, not matched
const pantry = [{ id: "1", name: "Chia Seeds" }, { id: "2", name: "Flax Seeds" }, { id: "3", name: "Broccoli" }, { id: "4", name: "Eggs" }, { id: "5", name: "Brown Rice" }];
assert.equal(findItem(pantry, "chia seed")?.id, "1");
assert.equal(findItem(pantry, "Flaxseed")?.id, "2");
assert.equal(findItem(pantry, "egg")?.id, "4");
assert.equal(findItem(pantry, "Brocoli"), undefined);
assert.equal(closeItem(pantry, "Brocoli")?.id, "3");
assert.equal(closeItem(pantry, "Broccoli"), null); // exact: no suggestion
assert.equal(closeItem(pantry, "Egs"), null); // too short to guess
assert.equal(closeItem([{ id: "o", name: "Coconut Oil" }], "Coconut Milk"), null); // a different word, not a typo
assert.deepEqual(tagsIn("[Eggs]\n2 [egg]\n[Chia Seed]"), ["Eggs", "Chia Seed"]);
assert.deepEqual(suggestItems(pantry, "br").map((i) => i.name), ["Broccoli", "Brown Rice"]);
assert.deepEqual(suggestItems(pantry, "rice").map((i) => i.name), ["Brown Rice"]);
assert.equal(catName("🍞"), "Carbs"); // old Grains items show under Carbs

// upcoming plan: from today on this week, all of next week; Dine out / None have no recipe
const thu = new Date(2026, 11, 17); // Thursday; week of Sun Dec 13, next week Dec 20
const plans = { ...EMPTY(), recipes: [{ id: "a", name: "Tacos", ingredients: ["Tortillas", "Salsa"] }, { id: "b", name: "Soup", ingredients: ["Onions"] }],
  weeks: { "2026-12-13": { meals: [{ id: "a", day: 5 }, { id: "b", day: 1 }, { special: "out", day: 6 }] }, "2026-12-20": { meals: [{ id: "b", day: 0 }] } } };
assert.deepEqual(upcomingPlan(plans, thu).map((m) => `${m.wk}:${m.id}`), ["2026-12-13:a", "2026-12-20:b"]); // Monday's soup is past
assert.deepEqual(plannedFor(plans, { name: "salsa" }, thu), ["Tacos"]);
assert.deepEqual(plannedFor(plans, { name: "Cheese" }, thu), []);

// items as a meal: they count as planned food, labelled by meal and day
const snacks = { ...plans, weeks: { ...plans.weeks, "2026-12-20": { meals: [{ items: ["Bananas", "Graham Crackers"], day: 2, meal: "🍿" }] } } };
assert.deepEqual(plannedFor(snacks, { name: "Banana" }, thu), ["🍿 Tue 22"]);
assert.deepEqual(entryNames(snacks, { items: ["Apples"] }), ["Apples"]);
assert.deepEqual(entryNames(snacks, { id: "a" }), ["Tortillas", "Salsa"]);

// season months as text
assert.equal(seasonText("Brussels Sprouts"), "Sep–Dec");
assert.equal(seasonText("Grapefruits"), "Jan–Feb, Aug–Sep");
assert.equal(seasonText("Clementines"), "Sep–Feb"); // wraps the new year
assert.equal(seasonText("Bananas"), "All year");
assert.equal(seasonText("Fresh Basil"), "Jun–Sep");
assert.equal(seasonText("Garlic Powder"), null);
