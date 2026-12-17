// Pantry MVP: data/pantry.json in GitHub via the Contents API. Token lives only in localStorage.
// Offline first: every edit is saved on this device, then sync() merges it with GitHub's copy (merge() in lib.js).
const PATH = "data/pantry.json";
const LS = { repo: "pantry.repo", branch: "pantry.branch", token: "pantry.token", cache: "pantry.cache" };

// ---------- GitHub storage ----------
const b64encode = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const b64decode = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\n/g, "")), (c) => c.charCodeAt(0)));

function settings() {
  return { repo: localStorage.getItem(LS.repo), branch: localStorage.getItem(LS.branch) || "main", token: localStorage.getItem(LS.token) };
}

async function gh(method, body) {
  const { repo, branch, token } = settings();
  const url = `https://api.github.com/repos/${repo}/contents/${PATH}` + (method === "GET" ? `?ref=${encodeURIComponent(branch)}` : "");
  return fetch(url, {
    method,
    cache: "no-store",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
    body: body && JSON.stringify({ ...body, branch }),
  });
}

let db = merge(EMPTY(), JSON.parse(localStorage.getItem(LS.cache) || "null"));
let rev = 0, busy = false, again = false;
const stamp = () => new Date().toISOString();
const keep = () => localStorage.setItem(LS.cache, JSON.stringify(db));

// Every edit: apply here, show it, then push.
function change(fn) { fn(db); rev++; keep(); render(); sync(); }

// Refetch → merge → write with sha; on a conflict (someone saved first), retry once. Errors leave the edit on this device.
async function sync() {
  if (!settings().token || !settings().repo) return; // not connected yet: everything stays on this device
  if (busy) { again = true; return; }
  busy = true;
  const start = rev;
  try {
    for (let tries = 0; ; tries++) {
      const res = await gh("GET");
      if (!res.ok && res.status !== 404) throw new Error(`Sync failed (${res.status}).`);
      const file = res.ok ? await res.json() : null;
      const remote = file ? JSON.parse(b64decode(file.content) || "{}") : EMPTY();
      const merged = merge(db, remote);
      if (JSON.stringify(merged) !== JSON.stringify(remote)) {
        const put = await gh("PUT", { message: "Pantry update", content: b64encode(JSON.stringify(merged, null, 2) + "\n"), ...(file ? { sha: file.sha } : {}) });
        if ((put.status === 409 || put.status === 422) && tries === 0) continue;
        if (!put.ok) throw new Error(`Sync failed (${put.status}).`);
      }
      db = merge(db, merged); // keeps edits made while this ran
      keep();
      break;
    }
    setStatus("");
  } catch (e) {
    setStatus(e instanceof TypeError ? "Offline. Changes are saved on this device and sync when you're back online." : `${e.message} Changes are saved on this device.`, !(e instanceof TypeError));
  }
  busy = false;
  render();
  again = false;
  if (rev !== start) sync(); // edits made while this ran
}

// ---------- UI ----------
const $ = (s) => document.querySelector(s);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const statusEl = $("#status");
const LABEL = { have: "Have", low: "Low", out: "Out", none: "Not Needed" };
const title = (i) => (inSeason(i) ? `${i.name} 🌱` : i.name); // 🌱 = in season this month
const VIEWS = { "": renderMeals, inventory: renderInventory, list: renderGrocery };

function setStatus(msg, isError = false) {
  statusEl.hidden = !msg;
  statusEl.textContent = msg || "";
  statusEl.classList.toggle("error", isError);
}

const currentView = () => { const v = location.hash.replace(/^#\/?/, ""); return v in VIEWS ? v : ""; };
function render() {
  const view = currentView(), root = $("#view");
  document.querySelectorAll(".tabs a[data-view]").forEach((a) => a.classList.toggle("on", a.dataset.view === view));
  const n = groceryItems(db).length;
  $("#grocery-tab").textContent = n ? `Grocery · ${n}` : "Grocery";
  root.replaceChildren();
  VIEWS[view](root);
}
const empty = (text) => el("p", { className: "empty", textContent: text });

// A section whose heading folds it away; remembers its state ("1" = closed).
function collapsible(name, count, card, key, closedByDefault = false, cls = "") {
  const saved = localStorage.getItem(key);
  const closed = saved === null ? closedByDefault : saved === "1";
  const toggle = el("button", { type: "button", className: "group-toggle" + (closed ? " closed" : ""), textContent: `${name} · ${count}` });
  toggle.setAttribute("aria-expanded", String(!closed));
  toggle.addEventListener("click", () => { localStorage.setItem(key, closed ? "0" : "1"); render(); });
  card.hidden = closed;
  return el("section", { className: "group " + cls }, el("h2", {}, toggle), card);
}

function row(title, meta, onOpen, ...end) {
  const body = el("div", { className: "task-body" }, el("div", { className: "task-title", textContent: title }));
  if (meta) body.append(el("div", { className: "task-meta", textContent: meta }));
  if (onOpen) body.addEventListener("click", onOpen);
  return [body, ...end];
}
function checkbox(checked, label, onChange) {
  const cb = el("input", { type: "checkbox", checked });
  cb.setAttribute("aria-label", label);
  cb.addEventListener("change", () => onChange(cb.checked));
  return cb;
}

// ---------- Inventory ----------
function renderInventory(root) {
  const groups = byCat(inventoryItems(db));
  const add = el("button", { type: "button", className: "btn chip", textContent: "+ Add item" });
  add.addEventListener("click", () => openItem(null));
  root.append(el("div", { className: "toolbar" }, add));
  if (!groups.length) return root.append(empty("Your pantry is empty. Tap + Add item to start."));
  for (const [cat, items] of groups) {
    const card = el("div", { className: "card" }, ...items.map((i) => {
      const pill = el("button", { type: "button", className: `pill ${i.status}`, textContent: LABEL[i.status] });
      pill.addEventListener("click", () => change((d) => { const x = d.items.find((y) => y.id === i.id); x.status = nextStatus(x.status); x.forPlan = undefined; x.updated = stamp(); }));
      return el("article", { className: "task" + (i.status === "none" ? " idle" : "") }, ...row(title(i), "", () => openItem(i), pill));
    }));
    root.append(collapsible(`${cat} ${catName(cat)}`, items.length, card, `pantry.${cat}Closed`));
  }
}

// ---------- Grocery ----------
function renderGrocery(root) {
  const need = groceryItems(db);
  const add = el("button", { type: "button", className: "btn chip", textContent: "+ Add item" });
  add.addEventListener("click", () => openItem(null, true));
  if (!need.length) return root.append(el("div", { className: "toolbar" }, add), empty("Nothing to buy. Items marked Low or Out show up here."));
  const checked = new Set(db.checked.filter((id) => need.some((i) => i.id === id)));
  const copy = el("button", { type: "button", className: "btn chip", textContent: "Copy as text" });
  copy.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(groceryText(db)); setStatus("Copied."); setTimeout(() => setStatus(""), 1500); }
    catch { setStatus("Couldn't copy.", true); }
  });
  const done = el("button", { type: "button", className: "btn btn-primary chip", textContent: `Done shopping (${checked.size})`, disabled: !checked.size });
  done.addEventListener("click", () => change((d) => {
    // Bought: inventory items become Have; one-off items are done and drop off.
    for (const x of d.items) if (checked.has(x.id)) Object.assign(x, x.oneOff ? { deleted: true } : { status: "have" }, { forPlan: undefined, updated: stamp() });
    d.checked = []; d.checkedAt = stamp();
  }));
  root.append(el("div", { className: "toolbar" }, add, copy, el("span", { className: "spacer" }), done));
  for (const [cat, items] of byCat(need)) {
    root.append(collapsible(`${cat} ${catName(cat)}`, items.length, el("div", { className: "card" }, ...items.map((i) => {
      const cb = checkbox(checked.has(i.id), `Got ${i.name}`, (on) => change((d) => {
        d.checked = on ? [...new Set([...d.checked, i.id])] : d.checked.filter((x) => x !== i.id);
        d.checkedAt = stamp();
      }));
      return el("article", { className: "task" + (checked.has(i.id) ? " done" : "") }, cb, ...row(title(i), [i.oneOff ? "One-off" : LABEL[i.status], plannedFor(db, i).join(", ")].filter(Boolean).join(" · for "), () => openItem(i, false, true)));
    })), `pantry.list${cat}Closed`));
  }
}

// ---------- Meals ----------
// Planner: This week / Next week, a strip of days, and the chosen day's Breakfast, Lunch and Dinner.
const SLOT_ORDER = SLOTS.map(([c]) => c);
const slotName = (meal) => SLOTS.find(([c]) => c === meal)[1];
let sel = { w: 0, day: new Date().getDay(), ...JSON.parse(localStorage.getItem("pantry.sel") || "{}") }; // w: 0 this week, 1 next
if (![0, 1].includes(sel.w)) sel.w = 0;
const selWeek = () => weekOf(new Date(), sel.w);
const dayDate = (day, w = sel.w) => { const d = new Date(weekOf(new Date(), w) + "T00:00"); d.setDate(d.getDate() + day); return d; };
const dayLabel = (day, w = sel.w) => `${DAYS[day]} ${dayDate(day, w).getDate()}`;
function choose(w, day) { sel = { w, day }; localStorage.setItem("pantry.sel", JSON.stringify(sel)); render(); }

// A week's planned meals, each with its recipe (x) and meal slot.
const weekPlan = (wk, byId) => planEntries(db, wk).map((m, i) => ({ ...m, i, x: byId.get(m.id) })).filter((m) => m.x || m.items?.length || SPECIAL[m.special])
  .map((m) => ({ ...m, meal: SLOT_ORDER.includes(m.meal) ? m.meal : m.x ? slotOf(m.x.r.cat) : "🍽️" }));

function renderMeals(root) {
  const ranked = rankRecipes(db), byId = new Map(ranked.map((x) => [x.r.id, x]));
  const wk = selWeek(), plan = weekPlan(wk, byId), today = new Date().getDay();
  const seg = el("div", { className: "seg" }, ...["This week", "Next week"].map((t, w) => {
    const b = el("button", { type: "button", className: w === sel.w ? "on" : "", textContent: t });
    b.addEventListener("click", () => choose(w, w ? sel.day : Math.max(sel.day, today)));
    return b;
  }));
  const strip = el("div", { className: "strip" }, ...DAYS.map((name, day) => {
    const n = plan.filter((m) => m.day === day).length;
    const cls = ["dchip", day === sel.day && "on", sel.w === 0 && day < today && "past", sel.w === 0 && day === today && "today"].filter(Boolean).join(" ");
    const b = el("button", { type: "button", className: cls }, el("span", { className: "dname", textContent: name }),
      el("span", { className: "dnum", textContent: dayDate(day).getDate() }), el("span", { className: "dots", textContent: "•".repeat(Math.min(n, 3)) }));
    b.setAttribute("aria-label", `${dayLabel(day)}, ${n} planned`);
    b.addEventListener("click", () => choose(sel.w, day));
    return b;
  }));
  const dayTitle = dayDate(sel.day).toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" });
  root.append(el("div", { className: "planner" }, seg, strip, el("h2", { className: "day-title", textContent: dayTitle })));
  const mine = plan.filter((m) => m.day === sel.day);
  for (const [meal, name] of SLOTS) {
    const here = mine.filter((m) => m.meal === meal);
    const head = el("div", { className: "slot-head" }, el("span", { textContent: `${meal} ${name}` }));
    if (here.length) head.append(addBtn("slot-more", "+ Add", wk, sel.day, meal));
    root.append(el("section", { className: "slot" }, head, ...(here.length ? here.map(mealCard) : [addBtn("slot-add", `+ Add ${name.toLowerCase()}`, wk, sel.day, meal)])));
  }
  const loose = plan.filter((m) => m.day == null); // planned before days existed
  if (loose.length) root.append(el("section", { className: "slot" }, el("div", { className: "slot-head" }, el("span", { textContent: "No day set" })), ...loose.map(mealCard)));
  // Recipes by meal, then cuisine, best stocked first. Breakfast, Lunch and Dinner always show.
  const add = el("button", { type: "button", className: "btn chip", textContent: "+ New recipe" });
  add.addEventListener("click", () => openRecipe(null));
  root.append(el("div", { className: "toolbar recipes-head" }, el("h2", { textContent: "Recipes" }), el("span", { className: "spacer" }), add));
  for (const [cat, list] of byMeal(ranked)) {
    const card = el("div", { className: "card" });
    if (!list.length) card.append(el("article", { className: "task" }, ...row(`No ${mealName(cat).toLowerCase()} recipes yet`, "Tap to add one", () => openRecipe(null, cat))));
    for (const [cu, l] of byCuisine(list)) card.append(el("div", { className: "sub", textContent: `${cu} ${cuisineName(cu)}` }), ...l.map((x) => recipeRow(x)));
    root.append(collapsible(`${cat} ${mealName(cat)}`, list.length, card, `pantry.meal${cat}Closed`));
  }
}
const stockMeta = ({ pct, missing }) => `${pct}% in stock` + (missing.length ? ` · need ${missing.join(", ")}` : "");
const recipeRow = (x, onOpen = () => viewRecipe(x.r)) => el("article", { className: "task" }, ...row(x.r.name, stockMeta(x), onOpen));
function addBtn(cls, text, wk, day, meal) {
  const b = el("button", { type: "button", className: cls, textContent: text });
  b.addEventListener("click", () => pickRecipe(wk, day, meal));
  return b;
}
// A planned meal: tap to open the recipe (or change the items), ✕ to take it off the plan.
function mealCard(m) {
  const names = m.x ? m.x.r.ingredients : m.items;
  const del = el("button", { type: "button", className: "x", textContent: "✕" });
  del.setAttribute("aria-label", `Remove ${m.x ? m.x.r.name : m.items ? m.items.join(", ") : SPECIAL[m.special]}`);
  del.addEventListener("click", () => setPlan(selWeek(), (entries) => entries.splice(m.i, 1), null, names));
  if (m.items) {
    const missing = m.items.filter((n) => !inStock(db.items, n));
    return el("article", { className: "meal-card" }, ...row(m.items.map((n) => findItem(db.items, n)?.name || n).join(" · "),
      missing.length ? `need ${missing.join(", ")}` : "All in stock", () => pickItems(selWeek(), m.day, m.meal, m)), del);
  }
  if (!m.x) return el("article", { className: "meal-card special" }, ...row(SPECIAL[m.special], ""), del);
  return el("article", { className: "meal-card" }, ...row(`${m.x.r.cuisine || DEFAULT_CUISINE} ${m.x.r.name}`, stockMeta(m.x), () => viewRecipe(m.x.r)), del);
}

// Edit one week's plan. Planned food that's missing goes on the grocery list; food a removed meal put there comes off.
function setPlan(wk, fn, addNames, removeNames) {
  change((d) => {
    const entries = planEntries(d, wk);
    fn(entries);
    d.weeks = { ...d.weeks, [wk]: { meals: entries, updated: stamp() } };
    if (addNames) addMissing(d, addNames, true);
    if (removeNames) releaseMissing(d, removeNames);
  });
}
const plan = (r, wk, day, meal) => setPlan(wk, (entries) => entries.push({ id: r.id, day, meal }), r.ingredients || []);

// ---------- items as a meal (a snack of Bananas + Graham Crackers, oatmeal for breakfast...) ----------
const itemsDialog = $("#items-dialog"), itemsSearch = $("#items-search");
let itemsPick = null; // { wk, day, meal, at: index of the entry being changed, chosen: [names] }
function pickItems(wk, day, meal, entry = null) {
  itemsPick = { wk, day, meal, at: entry ? entry.i : null, before: entry?.items || [], chosen: [...(entry?.items || [])] };
  $("#items-title").textContent = `${slotName(meal)} · ${dayDate(day, wk === weekOf() ? 0 : 1).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })}`;
  $("#items-save").textContent = entry ? "Save" : "Add";
  itemsSearch.value = "";
  showItemPicks();
  itemsDialog.showModal();
}
const ITEM_CATS = ["🍎", "🍿", "🧀", "🥔", "🥑"]; // what's shown before searching: fruit, snacks, dairy, carbs, nuts
function toggleChosen(name) {
  const c = itemsPick.chosen, at = c.findIndex((n) => key(n) === key(name));
  if (at >= 0) c.splice(at, 1); else c.push(findItem(db.items, name)?.name || name);
  itemsSearch.value = "";
  showItemPicks();
}
function itemChip(i, extra = "") {
  const on = itemsPick.chosen.some((n) => key(n) === key(i.name));
  const b = el("button", { type: "button", className: `btn chip pick-item${on ? " on" : ""}${inStock(db.items, i.name) ? "" : " need"}`, textContent: `${on ? "✓ " : ""}${i.name}${extra}` });
  b.addEventListener("pointerdown", (e) => e.preventDefault()); // keep the keyboard up while searching
  b.addEventListener("click", () => toggleChosen(i.name));
  return b;
}
function showItemPicks() {
  const q = itemsSearch.value.trim(), list = $("#items-list");
  $("#items-chosen").replaceChildren(...itemsPick.chosen.map((n) => itemChip({ name: n }, " ✕")));
  $("#items-chosen").hidden = !itemsPick.chosen.length;
  $("#items-save").disabled = !itemsPick.chosen.length && itemsPick.at == null;
  list.replaceChildren();
  if (q) {
    const hits = suggestItems(db.items, q, 12);
    list.append(el("div", { className: "chips" }, ...hits.map((i) => itemChip(i)),
      ...(findItem(db.items, q) ? [] : [itemChip({ name: q }, " (new)")])));
    return;
  }
  for (const [cat, items] of byCat(inventoryItems(db).filter((i) => ITEM_CATS.includes(catOf(i.cat))))) {
    list.append(el("div", { className: "sub", textContent: `${cat} ${catName(cat)}` }),
      el("div", { className: "chips" }, ...items.sort((a, b) => inStock(db.items, b.name) - inStock(db.items, a.name)).map((i) => itemChip(i))));
  }
}
itemsSearch.addEventListener("input", showItemPicks);
itemsSearch.addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  e.preventDefault();
  const q = itemsSearch.value.trim();
  if (q) toggleChosen(findItem(db.items, q)?.name || suggestItems(db.items, q, 1)[0]?.name || q);
});
$("#items-save").addEventListener("click", () => {
  const { wk, day, meal, at, before, chosen } = itemsPick;
  itemsDialog.close();
  const dropped = before.filter((n) => !chosen.some((c) => key(c) === key(n)));
  setPlan(wk, (entries) => {
    if (at == null) entries.push({ items: chosen, day, meal });
    else if (chosen.length) entries[at] = { ...entries[at], items: chosen };
    else entries.splice(at, 1);
  }, chosen, dropped);
});
$("#items-cancel").addEventListener("click", () => itemsDialog.close());
// Dine out / None: the meal is taken care of, no recipe.
const SPECIAL = { out: "🍴 Dine out", none: "— No meal" };
const planSpecial = (special, wk, day, meal) => setPlan(wk, (entries) => entries.push({ special, day, meal }));

// Pick a recipe for one meal: search, or make a new one; that meal's recipes first, best stocked first.
const pickDialog = $("#pick-dialog"), pickSearch = $("#pick-search");
let picking = null;
function pickRecipe(wk, day, meal) {
  picking = { wk, day, meal };
  $("#pick-title").textContent = `${slotName(meal)} · ${dayDate(day).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })}`;
  pickSearch.value = "";
  showPicks();
  pickDialog.showModal();
}
function showPicks() {
  const { wk, day, meal } = picking, q = pickSearch.value.trim().toLowerCase();
  const ranked = rankRecipes(db).filter((x) => !q || x.r.name.toLowerCase().includes(q) || (x.r.ingredients || []).some((n) => n.toLowerCase().includes(q)));
  // Without a search, only this meal's recipes; searching finds any recipe.
  const fits = ranked.filter((x) => slotOf(x.r.cat) === meal), rest = q ? ranked.filter((x) => slotOf(x.r.cat) !== meal) : [];
  const go = (x) => () => { pickDialog.close(); plan(x.r, wk, day, meal); };
  // Other meals' recipes (only when searching) show their meal's emoji.
  const pickRow = (x) => recipeRow(slotOf(x.r.cat) === meal ? x : { ...x, r: { ...x.r, name: `${x.r.cat || DEFAULT_MEAL} ${x.r.name}` } }, go(x));
  const list = $("#pick-list");
  list.replaceChildren();
  // By cuisine; each group folds away (remembered), and searching opens them all.
  for (const [cu, l] of byCuisine([...fits, ...rest])) {
    const k = `pantry.pick${cu}Closed`, d = el("details", { className: "pick-group", open: !!q || localStorage.getItem(k) !== "1" });
    d.append(el("summary", { textContent: `${cu} ${cuisineName(cu)} · ${l.length}` }), ...l.map(pickRow));
    d.addEventListener("toggle", () => { if (!q) localStorage.setItem(k, d.open ? "0" : "1"); });
    list.append(d);
  }
  if (!fits.length && !rest.length) list.append(el("p", { className: "muted", textContent: q ? "No matches. Make it a new recipe?" : `No ${slotName(meal).toLowerCase()} recipes yet. Search to pick any recipe.` }));
}
$("#pick-items").addEventListener("click", () => { const { wk, day, meal } = picking; pickDialog.close(); pickItems(wk, day, meal); });
for (const [id, special] of [["#pick-out", "out"], ["#pick-none", "none"]]) {
  $(id).addEventListener("click", () => { const { wk, day, meal } = picking; pickDialog.close(); planSpecial(special, wk, day, meal); });
}
pickSearch.addEventListener("input", showPicks);
$("#pick-new").addEventListener("click", () => {
  const { wk, day, meal } = picking, name = pickSearch.value.trim();
  pickDialog.close();
  openRecipe(null, meal, (r) => plan(r, wk, day, meal), name);
});
$("#pick-cancel").addEventListener("click", () => pickDialog.close());

// ---------- recipe view ----------
const viewDialog = $("#recipe-view");
let viewing = null;
function viewRecipe(r) {
  viewing = r;
  const { ingredientText, steps } = recipeParts(r);
  const { pct } = rankRecipes({ items: db.items, recipes: [r] })[0];
  const cat = r.cat || DEFAULT_MEAL, cu = r.cuisine || DEFAULT_CUISINE;
  $("#rv-title").textContent = r.name;
  $("#rv-meta").textContent = `${cat} ${mealName(cat)} · ${cu} ${cuisineName(cu)} · ${pct}% in stock`;
  const lines = ingredientText.split("\n").map((l) => l.trim()).filter(Boolean);
  $("#rv-ing").replaceChildren(...(lines.length ? lines.map((l) => el("li", {}, l.replace(/\[([^\[\]\n]+)\]/g, "$1"), ...tagsIn(l).map(tagPill))) : [el("li", { className: "muted", textContent: "None yet." })]));
  $("#rv-steps").replaceChildren(...(steps.length ? steps.map((t) => el("li", { textContent: t })) : [el("li", { className: "muted", textContent: "None yet." })]));
  // Add to a day: what's left of this week, or any day next week.
  const meal = slotOf(cat), today = new Date().getDay();
  $("#rv-add-label").textContent = `Add as ${slotName(meal).toLowerCase()}`;
  const dayBtn = (w, day) => {
    const b = el("button", { type: "button", className: "btn chip", textContent: day === today && !w ? `Today` : dayLabel(day, w) });
    b.addEventListener("click", () => { viewDialog.close(); sel = { w, day }; localStorage.setItem("pantry.sel", JSON.stringify(sel)); plan(r, weekOf(new Date(), w), day, meal); });
    return b;
  };
  $("#rv-days").replaceChildren(
    el("div", { className: "rv-week" }, el("span", { className: "muted", textContent: "This week" }), ...DAYS.map((_, day) => day).filter((day) => day >= today).map((day) => dayBtn(0, day))),
    el("div", { className: "rv-week" }, el("span", { className: "muted", textContent: "Next week" }), ...DAYS.map((_, day) => dayBtn(1, day))));
  viewDialog.showModal();
}
// Status of a pantry item named in a recipe: Have / Low / Out, or New if it isn't in the pantry yet.
function tagPill(n) {
  const it = findItem(db.items, n);
  return el("span", { className: `pill ${it?.status || "out"}`, textContent: `${n} · ${it ? LABEL[it.status] : "New"}` });
}
$("#rv-close").addEventListener("click", () => viewDialog.close());
$("#rv-edit").addEventListener("click", () => { viewDialog.close(); openRecipe(viewing); });

// ---------- item sheet ----------
const itemDialog = $("#item-dialog"), itemForm = $("#item-form"), fi = itemForm.elements;
// Grocery mode: adding from the Grocery list, or editing a one-off. It goes on the list as Out; "Also add to inventory"
// decides whether it stays after shopping (unticked = a one-off that drops off once bought).
let editingItem = null, groceryMode = false;
// fromList: opened on the Grocery list, where an item can also be tagged for a meal (Brussels Sprouts → Tue dinner).
function openItem(i, grocery = false, fromList = grocery) {
  editingItem = i?.id || null;
  groceryMode = grocery || !!i?.oneOff;
  itemForm.reset();
  fi.name.value = i?.name || "";
  for (const r of fi.cat) r.checked = !!i && r.value === catOf(i.cat);
  for (const r of fi.status) r.checked = r.value === (i?.status || "have");
  $("#status-field").hidden = groceryMode;
  $("#inv-field").hidden = !groceryMode;
  fi.inv.checked = false;
  $("#item-delete").hidden = !i;
  $("#meal-field").hidden = !fromList;
  if (fromList) {
    // Days left this week, then all of next week.
    const today = new Date().getDay(), days = [...DAYS.map((_, d) => [0, d]).filter(([, d]) => d >= today), ...DAYS.map((_, d) => [1, d])];
    fi.forday.replaceChildren(el("option", { value: "", textContent: "No meal" }),
      ...days.map(([w, d]) => el("option", { value: `${w}:${d}`, textContent: `${w ? "Next " : d === today ? "Today, " : ""}${dayLabel(d, w)}` })));
    const tags = i ? plannedFor(db, i).filter((t) => !live(db.recipes).some((r) => r.name === t)) : [];
    $("#meal-current").textContent = tags.length ? `Already for ${tags.join(", ")}` : "";
    $("#meal-current").hidden = !tags.length;
  }
  showSeason();
  itemDialog.showModal();
  if (!i && !phone.matches) fi.name.focus();
}
// When it's in season, for fruit, vegetables and herbs.
const SEASONAL = ["🍎", "🥬", "🌿"];
function showSeason() {
  const cat = fi.cat.value || catOf(db.items.find((y) => y.id === editingItem)?.cat || ""), name = fi.name.value.trim();
  const text = name && SEASONAL.includes(cat) ? seasonText(name) : null, now = text && inSeason({ name });
  $("#season-field").textContent = !name || !SEASONAL.includes(cat) ? "" : text ? `${now ? "🌱 In season now" : "In season"} · ${text}` : "Season unknown";
  $("#season-field").hidden = !$("#season-field").textContent;
}
fi.name.addEventListener("input", showSeason);
for (const r of fi.cat) r.addEventListener("change", showSeason);
itemForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const name = fi.name.value.trim();
  if (!name) return;
  const data = { name, cat: fi.cat.value || DEFAULT_CAT, status: fi.status.value || "have", forPlan: undefined, updated: stamp() }; // set by hand: no longer tied to a plan
  if (groceryMode) Object.assign(data, { status: "out", oneOff: fi.inv.checked ? undefined : true });
  const forDay = $("#meal-field").hidden ? "" : fi.forday.value, forMeal = fi.formeal.value || "🍽️";
  itemDialog.close();
  change((d) => {
    const x = editingItem ? d.items.find((y) => y.id === editingItem) : findItem(d.items, name); // adding a name you have updates it
    if (x && !x.oneOff && groceryMode) data.oneOff = undefined; // already in the inventory: just put it on the list
    if (x && !fi.cat.value) data.cat = x.cat; // no category picked: keep the one it has
    if (x) Object.assign(x, data); else d.items.push({ id: crypto.randomUUID(), ...data });
    if (forDay && forMeal) tagForMeal(d, name, forDay, forMeal);
  });
});
// Put an item on a day's meal: joins that meal's item list, or starts one.
function tagForMeal(d, name, forDay, meal) {
  const [w, day] = forDay.split(":").map(Number), wk = weekOf(new Date(), w), entries = planEntries(d, wk);
  const e = entries.find((m) => m.items && m.day === day && m.meal === meal);
  if (e && e.items.some((n) => key(n) === key(name))) return;
  if (e) e.items = [...e.items, name]; else entries.push({ items: [name], day, meal });
  d.weeks = { ...d.weeks, [wk]: { meals: entries, updated: stamp() } };
}
$("#item-delete").addEventListener("click", () => {
  const id = editingItem;
  itemDialog.close();
  change((d) => { Object.assign(d.items.find((y) => y.id === id), { deleted: true, updated: stamp() }); });
});
$("#item-cancel").addEventListener("click", () => itemDialog.close());

// ---------- recipe sheet ----------
const recipeDialog = $("#recipe-dialog"), recipeForm = $("#recipe-form"), fr = recipeForm.elements;
let editingRecipe = null, afterSave = null;
// cat: meal for a new recipe; after(recipe): run once it's saved (e.g. plan it); name: a starting name.
function openRecipe(r, cat, after = null, name = "") {
  editingRecipe = r?.id || null;
  afterSave = after;
  recipeForm.reset();
  const { ingredientText, steps } = r ? recipeParts(r) : { ingredientText: "", steps: [] };
  fr.name.value = r?.name || name;
  for (const x of fr.meal) x.checked = x.value === (r?.cat || cat || DEFAULT_MEAL);
  for (const x of fr.cuisine) x.checked = x.value === (r?.cuisine || DEFAULT_CUISINE);
  ingList.replaceChildren(...ingredientText.split("\n").map((l) => l.trim()).filter(Boolean).map(parseIng).map(({ amt, item }) => ingRow(amt, item)));
  if (!ingList.children.length) ingList.append(ingRow());
  fr.steps.value = steps.map((t, i) => `${i + 1}. ${t}`).join("\n");
  $("#recipe-delete").hidden = !r;
  recipeDialog.showModal();
  if (!r && !phone.matches) fr.name.focus();
}

// ---------- ingredient rows: amount + ingredient; the ingredient box suggests inventory items as you type ----------
const ingList = $("#ing-list");
// "2 cups [Oats], rolled" → amount "2 cups, rolled", item "Oats". A line with no [ ] is the item itself.
function parseIng(line) {
  const m = line.match(/^(.*?)\[([^\[\]]*)\]?(.*)$/);
  if (!m) return { amt: "", item: line };
  return { amt: `${m[1].trim()}${m[3].trim() ? (m[3].trim().startsWith(",") ? "" : " ") + m[3].trim() : ""}`.trim(), item: m[2].trim() };
}
function ingRow(amt = "", item = "") {
  const a = el("input", { className: "ing-amt", value: amt, placeholder: "Amount", autocomplete: "off", enterKeyHint: "next" });
  const it = el("input", { className: "ing-item", value: item, placeholder: "Ingredient", autocomplete: "off", enterKeyHint: "next" });
  const x = el("button", { type: "button", className: "x", textContent: "✕" });
  const sug = el("div", { className: "ing-sug" }), hint = el("div", { className: "ing-hint" });
  a.setAttribute("aria-label", "Amount"); it.setAttribute("aria-label", "Ingredient"); x.setAttribute("aria-label", "Remove ingredient");
  const r = el("div", { className: "ing-row" }, el("div", { className: "ing-line" }, a, it, x), sug, hint);
  const set = (name) => { it.value = name; refresh(false); };
  // Under the box: what it matches in the inventory, a "did you mean" for a likely typo, or that it's new.
  function refresh(open = true) {
    const v = it.value.trim(), match = v && findItem(db.items, v), near = v && !match && closeItem(db.items, v);
    hint.replaceChildren();
    if (match) hint.append(`✓ ${match.name} · ${LABEL[match.status] || ""}`);
    else if (near) { const b = el("button", { type: "button", textContent: `Did you mean ${near.name}?` }); b.addEventListener("click", () => set(near.name)); hint.append(b); }
    const list = open && v ? suggestItems(db.items, v).filter((i) => !match || i.id !== match.id) : [];
    if (v && !match && !near && !list.length) hint.append("New: added to your inventory as Out");
    sug.replaceChildren(...list.map((i) => {
      const b = el("button", { type: "button", className: "btn chip", textContent: i.name });
      b.addEventListener("pointerdown", (e) => e.preventDefault()); // keep the keyboard up
      b.addEventListener("click", () => { set(i.name); next(); });
      return b;
    }));
  }
  // Enter: amount → ingredient → a new row (or the next one).
  function next() {
    const n = r.nextElementSibling || ingList.appendChild(ingRow());
    n.querySelector(".ing-amt").focus();
  }
  a.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); it.focus(); } });
  it.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const first = sug.querySelector("button");
    if (first && !findItem(db.items, it.value)) set(first.textContent); // take the top suggestion
    if (it.value.trim()) next();
  });
  it.addEventListener("input", () => refresh());
  it.addEventListener("blur", () => setTimeout(() => sug.replaceChildren(), 150));
  x.addEventListener("click", () => { r.remove(); if (!ingList.children.length) ingList.append(ingRow()); });
  refresh(false);
  return r;
}
$("#ing-add").addEventListener("click", () => { const n = ingRow(); ingList.append(n); n.querySelector(".ing-amt").focus(); });
// The rows as ingredient lines, each item spelled as it is in the inventory: "2 cups [Oats]".
function ingText() {
  return [...ingList.children].map((r) => {
    const amt = r.querySelector(".ing-amt").value.trim(), v = r.querySelector(".ing-item").value.trim();
    if (!v) return amt;
    return `${amt ? amt + " " : ""}[${findItem(db.items, v)?.name || v}]`;
  }).filter(Boolean).join("\n");
}

// Tagged ingredients not in the pantry are added to it as Out (so they're on the grocery list).
// Planning a recipe also puts its Not Needed ingredients on the list.
// forPlan remembers that a plan put the item on the list (and what it was before), so taking the meal off can undo it.
function addMissing(d, names, planning = false) {
  for (const name of names) {
    const x = findItem(d.items, name);
    if (!x) d.items.push({ id: crypto.randomUUID(), name, cat: DEFAULT_CAT, status: "out", ...(planning ? { forPlan: "none" } : {}), updated: stamp() });
    else if (planning && x.status === "none") Object.assign(x, { status: "out", forPlan: "none", updated: stamp() });
  }
}
// A meal came off the plan: its ingredients that only it put on the list (and not yet bought) go back to how they were.
function releaseMissing(d, names) {
  const still = new Set(upcomingPlan(d).flatMap((m) => entryNames(d, m)).map(key));
  for (const name of names || []) {
    const x = findItem(d.items, name);
    if (!x || !x.forPlan || x.status !== "out" || still.has(key(name))) continue;
    Object.assign(x, { status: x.forPlan, forPlan: undefined, updated: stamp() });
    d.checked = d.checked.filter((id) => id !== x.id);
  }
}
recipeForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const name = fr.name.value.trim();
  if (!name) return;
  const ingredientText = ingText(), ingredients = tagsIn(ingredientText);
  const data = { name, cat: fr.meal.value || DEFAULT_MEAL, cuisine: fr.cuisine.value || DEFAULT_CUISINE, ingredients, ingredientText, steps: parseSteps(fr.steps.value), notes: undefined, updated: stamp() }; // notes: the old single-text format
  const id = editingRecipe || crypto.randomUUID(), then = afterSave;
  afterSave = null;
  recipeDialog.close();
  change((d) => {
    const x = d.recipes.find((y) => y.id === id);
    if (x) Object.assign(x, data); else d.recipes.push({ id, ...data });
    addMissing(d, ingredients);
  });
  if (then) then(db.recipes.find((y) => y.id === id));
});
$("#recipe-delete").addEventListener("click", () => {
  const id = editingRecipe;
  recipeDialog.close();
  change((d) => { Object.assign(d.recipes.find((y) => y.id === id), { deleted: true, updated: stamp() }); });
});
$("#recipe-cancel").addEventListener("click", () => recipeDialog.close());

// Tap outside a popup (on the dimmed backdrop) closes it without saving.
const phone = matchMedia("(max-width: 599px)");
const settingsDialog = $("#settings-dialog"), settingsForm = $("#settings-form");
for (const d of [itemDialog, recipeDialog, viewDialog, pickDialog, itemsDialog, settingsDialog]) {
  let downOutside = false;
  const outside = (e) => { const r = d.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom; };
  d.addEventListener("pointerdown", (e) => { downOutside = e.target === d && outside(e); });
  d.addEventListener("click", (e) => { if (downOutside && e.target === d && outside(e)) d.close(); downOutside = false; });
}

// ---------- settings ----------
function openSettings() {
  const s = settings();
  settingsForm.elements.repo.value = s.repo || "";
  settingsForm.elements.branch.value = s.branch;
  settingsForm.elements.token.value = s.token || "";
  settingsDialog.showModal();
}
$("#settings-btn").addEventListener("click", (e) => { e.preventDefault(); openSettings(); });
$("#settings-cancel").addEventListener("click", () => settingsDialog.close());
settingsForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const s = settingsForm.elements;
  localStorage.setItem(LS.repo, s.repo.value.trim());
  localStorage.setItem(LS.branch, s.branch.value.trim() || "main");
  localStorage.setItem(LS.token, s.token.value.trim());
  settingsDialog.close();
  sync();
});

window.addEventListener("hashchange", render);
window.addEventListener("online", sync);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") sync(); });
setInterval(() => { if (document.visibilityState === "visible") sync(); }, 60_000); // pick up the household's edits
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
render();
sync();
