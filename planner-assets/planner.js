/* Rangers Arcani - Build Planner.
   Equipment with qualities, sockets and jewels; class, spells and upgrades; keystones; runes and rune words.
   The numbers come from assets/js/planner-engine.js (BalanceBench's maths, which follows the server code);
   jewels, runes, rune words and sets are added the way the server adds them (jewels.cpp, runewords.cpp, sets.cpp, item.cpp). */
(function () {
  "use strict";

  var U = window.RangersArcaniFeatures.util;
  var h = U.h, markup = U.markup, norm = U.norm, iconSprite = U.iconSprite;
  var E = window.RAEngine;
  var IMG = "planner-assets/";
  var STORE_KEY = "ra-wiki-build-planner";
  var FORMAT = "rangers-arcani-build";

  var QUALITY = ["Common", "Rare", "Perfect", "Legendary", "Mythic"];
  var DEFAULT_QUALITY = 0; // Common is the existing Normal tier; numeric save format stays unchanged.
  var QCOL = ["#8fd47a", "#4fa8ff", "#a571e0", "#ffa64d", "#ff4d57"];
  var BBQ = [0, 1, 2, 2, 3];                                      // the engine keeps Perfect and Legendary together, as equipment.lua does
  var SOCKET_ROLL = [[0, 1], [1, 2], [1, 3], [0, 1], [1, 3]];     // Item::setJewelSlots, added to ITEM_JEWEL_SLOTS
  var START_OF = { VOCATION_ELEMENTALIST: "Mage", VOCATION_WARLOCK: "Mage", VOCATION_NECROMANCER: "Mage", VOCATION_TRACKER: "Hunter", VOCATION_VANGUARD: "Hunter", VOCATION_CRUSADER: "Warrior", VOCATION_MONK: "Warrior" };
  // Jewels::generateJewel: these attributes take the jewel's element when the pool gives no type
  var TYPED_BY_JEWEL = { ITEM_CONVERT: 1, ITEM_BONUS_DAMAGE: 1, ITEM_REDUCE_RESISTANCES: 1, ITEM_REFLECT: 1, ITEM_MAX_RESISTANCES: 1, ITEM_INCREMENT_COMBAT_DAMAGE: 1, ITEM_RESISTANCES: 1, ITEM_RESISTANCES_RATING: 1, ITEM_RESISTANCES_RATING_MULTIPLIER: 1 };
  var KS_MAX_LEVEL = 150;  // 1 keystone point per level, up to level 150 (game_keystones.lua)
  var RUNE_SLOTS = 10;     // two rune words of five runes; slot N opens at level 5 x N (Player::canRuneUse)
  var GRID = [["neck", "head", null], ["lhand", "armor", "rhand"], ["ring1", "legs", "ring2"], ["ammo", "feet", null]];
  var SLOT_LABEL = { neck: "Amulet", head: "Helmet", lhand: "Weapon", armor: "Armor", rhand: "Off-hand", ring1: "Ring", legs: "Legs", ring2: "Ring", feet: "Boots", ammo: "Ammunition" };
  var TABS = [["overview","Overview"],["gear","Equipment"],["development","Development"],["rotation","Rotation"],["runes","Runes"],["compare","Compare"],["advisor","Advisor"],["stats","All stats"],["spells","Skills"],["tree","Passive tree"]];
  var UX_INFO={overview:["01 / OVERVIEW","Your build at a glance","Review your character and choose what to work on next."],gear:["02 / EQUIPMENT","Equip your character","Choose a slot, preview an item and equip it when you are ready."],development:["03 / DEVELOPMENT","Develop your character","Spend skill and passive points together. Preview the impact before applying."],spells:["03 / DEVELOPMENT","Skills & talents","Choose abilities, ranks and talents for your class."],tree:["03 / DEVELOPMENT","Passive tree","Explore connected paths and preview point investments."],rotation:["04 / ROTATION","Plan your spell sequence","Follow the recommended skill sequence for your current build and goal."],runes:["05 / RUNES","Runes & rune words","Choose runes and discover bonuses from completed words."],compare:["06 / ANALYSIS","Compare builds","See what changed since your last edit or against a pinned reference."],advisor:["06 / ANALYSIS","Find improvements","Scan legal changes for your selected build goal."],stats:["06 / ANALYSIS","Detailed statistics","Inspect all calculated attributes and their sources."]};
  var ELEMENT_COLORS = { physical: "#c9c2b2", fire: "#ff8c2a", ice: "#88b0ef", energy: "#c06ae0", earth: "#7fbf3f", holy: "#f2d36b", death: "#9c86c9", bleed: "#d9534f", toxic: "#a6d13a", lifedrain: "#e0607e", manadrain: "#5f8fe0" };

  var D = null, KS = null, S = null, byId = null, known = null, runeById = null, jewelById = null, wordByName = null, setByItem = null;
  var B = null;           // the build
  var R = null;           // last computed result
  var ui = { tab: "overview", panel: null, msg: null, open: {}, wide:false, tipOpen:false, compareMode:"all" };
  var root = null, tree = null;

  /* ---------- helpers ---------- */
  function fmtNum(v, d) {
    if (typeof v !== "number" || !isFinite(v)) { return "–"; }
    var p = Math.pow(10, d === undefined ? 2 : d);
    return String(Math.round(v * p) / p);
  }
  function big(v) { return typeof v === "number" && isFinite(v) ? Math.round(v).toLocaleString(window.RA_I18N ? window.RA_I18N.locale : "en-US") : "–"; }
  function className(id) { var v = S.voc.find(function (x) { return x.id === id; }); return v ? v.name : id; }
  function clamp(v, lo, hi) { v = parseInt(v, 10); if (!isFinite(v)) { v = lo; } return Math.max(lo, Math.min(hi, v)); }
  function el(tag, cls, text) { return h(tag, { class: cls, text: text }); }
  // the item's picture from the client's sprites (tools/sprites.py)
  function icon(id, size) { return U.itemIcon(D.itemIcons ? D.itemIcons[id] : null, D.itemIconCols, size || 32); }
  // brings an element into view below the totals, which stay at the top of the panel
  function show(node) {
    U.reveal(node);
    var pane = node.closest(".tab-panel");
    if (pane && strip && strip.isConnected) { pane.scrollTop -= strip.offsetHeight + 6; }
    // the panel can be taller than the window: then the window scrolls too, to just below the site's navigation
    var r = node.getBoundingClientRect();
    if (r.top > window.innerHeight - 160) {
      var nav = document.querySelector(".nav-frame");
      window.scrollBy(0, r.top - (nav ? nav.getBoundingClientRect().bottom : 0) - 12);
    }
  }

  function label(id, type, value) {
    var t = D.labels[id + "|" + (type || "")] || D.labels[id + "|"] || (String(id).replace(/^ITEM_/, "").replace(/_/g, " ").toLowerCase() + ": {v}");
    if (id === "ITEM_STATISTICS" || t.indexOf("{v}") === 0) { return t.replace("{v}", (value > 0 ? "+" : "") + fmtNum(value)); }
    return t.replace("{v}", fmtNum(value));
  }
  function attrLine(a) {
    if (a[0] === "ITEM_CONDITION") {
      var x = a[3] || {};
      var t = (D.labels["ITEM_CONDITION|" + (a[1] || "")] || "{v}% chance to apply damage over time").replace("{v}", fmtNum(+x.chance || 0));
      return t + " for " + fmtNum(a[2] * 100) + "% of weapon damage every " + fmtNum((+x.ticks || 2000) / 1000) + " s, " + (x.count || 1) + " times";
    }
    return label(a[0], a[1], a[2]);
  }
  function itemLines(it, q5) {
    var a = E.itemAt(it, BBQ[q5]).a;
    var mn = null, mx = null, out = [];
    a.forEach(function (x) { if (x[0] === "ITEM_MIN_DAMAGE") { mn = x[2]; } else if (x[0] === "ITEM_MAX_DAMAGE") { mx = x[2]; } });
    if (mn !== null || mx !== null) { out.push("Damage: " + (mn !== null ? mn : mx) + (mx !== null && mx !== mn ? "–" + mx : "")); }
    a.forEach(function (x) { if (x[0] !== "ITEM_MIN_DAMAGE" && x[0] !== "ITEM_MAX_DAMAGE" && x[0] !== "ITEM_JEWEL_SLOTS") { out.push(attrLine(x)); } });
    return out;
  }
  function socketRange(it, q5, slot) {
    if (!it || slot === "ammo") { return [0, 0]; }
    var base = 0;
    E.itemAt(it, BBQ[q5]).a.forEach(function (x) { if (x[0] === "ITEM_JEWEL_SLOTS") { base += +x[2] || 0; } });
    return [base + SOCKET_ROLL[q5][0], base + SOCKET_ROLL[q5][1]];
  }

  /* ---------- jewels ---------- */
  function jewelValue(j, p) { return p[0] === "ITEM_SUPPRESS" ? p[2] : Math.floor(p[2] * (1 + j.level / 100) * 100) / 100; }
  function jewelAttrs(j) {
    var def = jewelById.get(j.id);
    if (!def) { return []; }
    return (j.attrs || []).map(function (i) {
      var p = def.pool[i];
      if (!p || p[3] > j.level) { return null; }
      return [p[0], p[1] || (TYPED_BY_JEWEL[p[0]] ? def.el : null), jewelValue(j, p), null];
    }).filter(Boolean);
  }
  function jewelName(j) { var d = jewelById.get(j.id); return d ? d.name + " " + roman(d.tier) + " (level " + j.level + ")" : "Jewel"; }
  function roman(n) { return ["", "I", "II", "III", "IV", "V", "VI"][n] || String(n); }

  /* ---------- runes ---------- */
  function runeUnlocked(i) { return B.level >= (i + 1) * 5; }
  function runeWords() {
    var out = [];
    [0, 1].forEach(function (row) {
      var words = [], all = true;
      for (var i = row * 5; i < row * 5 + 5; i += 1) {
        var r = B.runes[i], def = r && runeById.get(r.id);
        if (def && runeUnlocked(i)) { words.push(def.word); } else { all = false; }
      }
      var name = words.join(" ");
      var rw = all ? wordByName.get(name) : null;
      var dup = rw && row === 1 && out[0] && out[0].rw === rw;   // the same rune word twice counts once
      out.push({ row: row, full: all, name: name, rw: dup ? null : rw, dup: !!dup });
    });
    return out;
  }
  function runeCounts() { var c = new Map(); B.runes.forEach(function (r) { if (r) { c.set(r.id, (c.get(r.id) || 0) + 1); } }); return c; }

  /* ---------- sets ---------- */
  function activeSets() {
    var count = new Map();
    Object.keys(B.equip).forEach(function (k) { var e = B.equip[k]; if (e && setByItem.has(e.id)) { var s = setByItem.get(e.id); count.set(s, (count.get(s) || 0) + 1); } });
    return Array.from(count).map(function (x) { return { set: x[0], n: x[1], on: x[0].b.filter(function (b) { return b[0] <= x[1]; }) }; });
  }

  /* ---------- everything that isn't an item or a keystone, as attributes ---------- */
  function extras(ts) {
    var parts = { jewels: [], tree: [], runes: [], words: [], sets: [] };
    Object.keys(B.equip).forEach(function (k) { var e = B.equip[k]; if (!e || !byId.has(e.id)) { return; } (e.jewels || []).slice(0, e.sockets || 0).forEach(function (j) { if (j) { parts.jewels = parts.jewels.concat(jewelAttrs(j)); } }); });
    Object.keys(B.tree.jewels || {}).forEach(function (id) { var j = B.tree.jewels[id]; if (j && ts && ts.live.has(+id)) { parts.tree = parts.tree.concat(jewelAttrs(j)); } });
    B.runes.forEach(function (r, i) {
      var def = r && runeById.get(r.id);
      if (!def || !runeUnlocked(i)) { return; }
      var q = def.q[BBQ[r.q]] || def.q.find(Boolean) || [];
      q.forEach(function (a) { parts.runes.push(a.slice()); });
    });
    runeWords().forEach(function (w) { if (w.rw) { w.rw.a.forEach(function (a) { parts.words.push([a[0], a[1], a[2], null]); }); } });
    activeSets().forEach(function (s) { s.on.forEach(function (b) { parts.sets.push([b[1], b[2], b[3], null]); }); });
    var all = [].concat(parts.jewels, parts.tree, parts.runes, parts.words, parts.sets);
    return { parts: parts, all: all };
  }

  /* ---------- the engine ---------- */
  function startKey() { return (START_OF[B.cls] || "Mage").toLowerCase(); }
  function sync() {
    S.player.voc = B.cls;
    S.player.level = B.level;
    S.equip = {};
    Object.keys(B.equip).forEach(function (k) { var e = B.equip[k]; if (e && byId.has(e.id)) { S.equip[k] = { id: e.id, q: BBQ[e.q] }; } });
    S.spellSel = {};
    S.spells.forEach(function (sp) {
      if (sp.voc !== B.cls) { return; }
      var s = B.spells[sp.id] || {};
      var tal = {};
      (s.tal || []).forEach(function (n) { tal[n] = true; });
      S.spellSel[sp.id] = { rank: s.rank || 0, tal: tal };
      if (s.on !== undefined) { S.spellSel[sp.id].on = s.on; }
    });
    S.treeSel = {};
    S.treeSel[B.cls] = { start: startKey(), alloc: B.tree.alloc.slice() };
  }
  function compute() {
    sync();
    var ts = E.treeState(S), KT = E.treeTotals(S, ts);
    var x = extras(ts);
    var pre = { ts: ts, KT: KT, extra: { k: "extra", it: { id: 0, name: "Jewels, runes and sets", weight: 0, slot: "none", voc: [], tier: 0, level: 0 }, r: { a: x.all, used: 0 } } };
    var ctx = E.playerContext(S, byId, known, pre);
    R = { ctx: ctx, ts: ts, KT: KT, x: x, spellUsed: E.spellCost(S, B.cls, B.level), spellBudget: E.spellBudget(B.level) };
    return R;
  }

  /* ---------- builds ---------- */
  function blank(cls) { var r = []; for (var i = 0; i < RUNE_SLOTS; i += 1) { r.push(null); } return { v: 1, cls: cls, level: 100, equip: {}, spells: {}, tree: { alloc: [], bonus: 0, jewels: {} }, runes: r }; }
  function equipEntry(k, id, q) {
    var it = byId.get(id);
    var rg = socketRange(it, q, k);
    return { id: id, q: q, sockets: rg[1], jewels: [] };
  }
  // A starting set for a class and level: the highest tier that fits, the class's own items first
  function example(cls, level) {
    var b = blank(cls);
    b.level = level;
    B = b;
    sync();
    var order = function (a, c) { return (+c.tier || 0) - (+a.tier || 0) || (+c.level || 0) - (+a.level || 0) || a.name.localeCompare(c.name); };
    var ok = function (it) { return E.fitsVoc(it, cls) && (+it.level || 0) <= level && !/depleted/i.test(it.name); };
    var bestOf = function (list) { var l = list.filter(ok); var own = l.filter(function (it) { return it.voc && it.voc.indexOf(cls) >= 0; }); return (own.length ? own : l).sort(order); };
    ["neck", "head", "armor", "legs", "feet"].forEach(function (k) { var c = bestOf(E.candidates(S, byId, k)); if (c[0]) { b.equip[k] = equipEntry(k, c[0].id, DEFAULT_QUALITY); } });
    var rings = bestOf(E.candidates(S, byId, "ring1"));
    if (rings[0]) { b.equip.ring1 = equipEntry("ring1", rings[0].id, DEFAULT_QUALITY); }
    if (rings[1]) { b.equip.ring2 = equipEntry("ring2", rings[1].id, DEFAULT_QUALITY); }
    var weapons = bestOf(E.candidates(S, byId, "lhand").filter(function (i) { return E.itemAt(i, 0).a.some(function (a) { return a[0] === "ITEM_MIN_DAMAGE"; }); }));
    var w = weapons.find(function (i) { return i.voc && i.voc.indexOf(cls) >= 0; }) || weapons[0];
    if (w) {
      sync(); E.equipItem(S, byId, "lhand", w.id); b.equip.lhand = equipEntry("lhand", w.id, DEFAULT_QUALITY);
      var offs = bestOf(E.candidates(S, byId, "rhand").filter(function (i) { return ["shield", "spellbook", "orb", "quiver"].indexOf(i.wtype) >= 0 && i.wtype !== w.wtype; }))
        .filter(function (i) { return w.slot !== "two" || (i.wtype === "quiver" && w.group === "distance"); });
      if (w.slot !== "two" || w.group === "distance") { if (offs[0]) { b.equip.rhand = equipEntry("rhand", offs[0].id, DEFAULT_QUALITY); } }
      sync();
      var need = E.ammoNeed(S, byId);
      if (need) { var am = bestOf(E.candidates(S, byId, "ammo")); if (am[0]) { b.equip.ammo = equipEntry("ammo", am[0].id, DEFAULT_QUALITY); } }
    }
    fillSpells();
    return b;
  }

  // Spends the spell points for damage. Spells share a cooldown (2 s), so the rotation is filled with the spells that hit
  // hardest per cast, as the game's rotation would cast them; the points left go to upgrades and buffs that add the most
  // damage per point, then to healing.
  function talentOk(sp, t) {
    if (t.level > B.level) { return false; }
    return (t.req || []).every(function (name) {
      var other = S.spells.find(function (x) { return x.voc === sp.voc && x.name === name; });
      return !other || (B.spells[other.id] && B.spells[other.id].rank > 0);
    });
  }
  function fillSpells() {
    var budget = E.spellBudget(B.level);
    var mine = S.spells.filter(function (sp) { return sp.voc === B.cls && !sp.via; });
    var avail = function (sp) { return sp.level.filter(function (l) { return l <= B.level; }).length; };
    var cost = function () { sync(); return E.spellCost(S, B.cls, B.level); };
    B.spells = {};
    mine.forEach(function (sp) { if (avail(sp)) { B.spells[sp.id] = { rank: avail(sp) }; } });
    compute();
    var gcd = +S.opts.gcd || 0, room = gcd > 0 ? 1 / gcd : Infinity;
    var dmg = R.ctx.plans.filter(function (p) { return !p.sp.via && p.avail > 0 && p.dpc > 0; }).sort(function (a, c) { return c.dpc - a.dpc; });
    B.spells = {};
    var left = budget;
    dmg.forEach(function (p) {
      if (room <= 1e-9 || left <= 0) { return; }
      var r = Math.min(p.avail, left);
      B.spells[p.sp.id] = { rank: r, tal: [] };
      left -= r;
      room -= Math.min(room, p.cd > 0 ? 1 / Math.max(p.cd, gcd) : room);
    });
    compute();
    var base = R.ctx.dps;
    var cands = [];
    mine.forEach(function (sp) {
      var cur = B.spells[sp.id];
      if (cur && cur.rank) { sp.talents.forEach(function (t) { cands.push({ sp: sp, tal: t.name, t: t, cost: 1 }); }); }
      else if (avail(sp)) { cands.push({ sp: sp, rank: avail(sp), cost: avail(sp) }); }
    });
    var apply = function (c) {
      var s = B.spells[c.sp.id] = B.spells[c.sp.id] || { rank: 0, tal: [] };
      if (c.tal) { s.tal = (s.tal || []).concat([c.tal]); } else { s.rank = c.rank; s.tal = s.tal || []; }
    };
    var undo = JSON.stringify(B.spells);
    cands.forEach(function (c) {
      if (c.tal && !talentOk(c.sp, c.t)) { c.gain = 0; return; }
      apply(c); compute(); c.gain = (R.ctx.dps - base) / c.cost;
      B.spells = JSON.parse(undo);
    });
    cands.filter(function (c) { return c.gain > 0.5; }).sort(function (a, c) { return c.gain - a.gain; }).forEach(function (c) {
      if (c.cost > budget - cost()) { return; }
      if (c.tal && !talentOk(c.sp, c.t)) { return; }
      var keep = JSON.stringify(B.spells);
      apply(c); compute();
      if (R.ctx.dps <= base + 0.5) { B.spells = JSON.parse(keep); return; }
      base = R.ctx.dps;
    });
    // a heal with what is left
    mine.filter(function (sp) { return sp.group === "healing" && !(B.spells[sp.id] && B.spells[sp.id].rank); }).forEach(function (sp) {
      var r = Math.min(avail(sp), budget - cost());
      if (r > 0) { B.spells[sp.id] = { rank: r, tal: [] }; }
    });
    compute();
  }

  function save() { try { window.localStorage.setItem(STORE_KEY, JSON.stringify(B)); } catch (error) { /* optional */ } }

  // Accepts a build from a file or from this browser, keeping only what exists in the game data
  function clean(x) {
    if (!x || typeof x !== "object") { return null; }
    if (x.format === FORMAT && x.build) { x = x.build; }
    if (!S.voc.some(function (v) { return v.id === x.cls; })) { return null; }
    var b = blank(x.cls);
    b.level = clamp(x.level, 1, 999);
    Object.keys(SLOT_LABEL).forEach(function (k) {
      var e = x.equip && x.equip[k];
      if (!e || !byId.has(+e.id)) { return; }
      var q = clamp(e.q, 0, 4), rg = socketRange(byId.get(+e.id), q, k);
      var n = clamp(e.sockets === undefined ? rg[1] : e.sockets, 0, rg[1]);
      b.equip[k] = { id: +e.id, q: q, sockets: n, jewels: (Array.isArray(e.jewels) ? e.jewels : []).slice(0, n).map(cleanJewel) };
    });
    S.spells.forEach(function (sp) {
      var s = x.spells && x.spells[sp.id];
      if (sp.voc !== b.cls || !s) { return; }
      var t = (Array.isArray(s.tal) ? s.tal : []).filter(function (n) { return sp.talents.some(function (tt) { return tt.name === n; }); });
      b.spells[sp.id] = { rank: clamp(s.rank, 0, sp.ranks), tal: t };
      if (typeof s.on === "boolean") { b.spells[sp.id].on = s.on; }
    });
    var ids = new Set(KS.nodes.map(function (n) { return n.id; }));
    if (x.tree) {
      b.tree.alloc = (Array.isArray(x.tree.alloc) ? x.tree.alloc : []).map(Number).filter(function (id) { return ids.has(id); });
      b.tree.bonus = clamp(x.tree.bonus, 0, 99);
      Object.keys(x.tree.jewels || {}).forEach(function (id) { if (ids.has(+id)) { b.tree.jewels[id] = cleanJewel(x.tree.jewels[id]); } });
    }
    if (Array.isArray(x.runes)) { x.runes.slice(0, RUNE_SLOTS).forEach(function (r, i) { if (r && runeById.has(+r.id)) { b.runes[i] = { id: +r.id, q: clamp(r.q, 0, 4) }; } }); }
    return b;
  }
  function cleanJewel(j) {
    if (!j || !jewelById.has(+j.id)) { return null; }
    var def = jewelById.get(+j.id);
    var out = { id: +j.id, level: clamp(j.level, 1, KS_MAX_LEVEL), attrs: [] };
    (Array.isArray(j.attrs) ? j.attrs : []).slice(0, def.tier).forEach(function (i) { i = parseInt(i, 10); if (def.pool[i]) { out.attrs.push(i); } });
    return out;
  }

  /* ---------- page ---------- */
  function render(container, opts) {
    root = container;
    downloads();
    if (opts && TABS.some(function (t) { return t[0] === opts.tab; })) { ui.tab = opts.tab; }
    tree = null; ui.panel = null;
    U.loading(root, "Loading the build planner...");
    Promise.all([U.load("planner"), U.load("keystones")]).then(function (res) {
      D = res[0]; KS = res[1];
      S = E.blankState();
      Object.assign(S, { items: D.seed.items, voc: D.seed.voc, spells: D.seed.spells, spellRaw: D.seed.spellRaw, tree: D.seed.tree, sources: D.seed.sources });
      S = E.normalizeState(S);
      S.opts.spellPoints = true;
      byId = E.indexItems(S.items);
      known = E.knownNames(S);
      runeById = new Map(D.runes.map(function (r) { return [r.id, r]; }));
      jewelById = new Map(D.jewels.map(function (j) { return [j.id, j]; }));
      wordByName = new Map(D.runewords.map(function (w) { return [w.name, w]; }));
      setByItem = new Map();
      D.sets.forEach(function (s) { s.items.forEach(function (id) { setByItem.set(id, s); }); });
      var saved = null;
      try { saved = JSON.parse(window.localStorage.getItem(STORE_KEY) || "null"); } catch (error) { saved = null; }
      B = clean(saved) || example(S.voc[0].id, 100);
      var guideNotice = "";
      if (new URLSearchParams(location.search).get("guideImport") === "1") {
        try {
          var pending = sessionStorage.getItem("ra-wiki-guide-import");
          sessionStorage.removeItem("ra-wiki-guide-import");
          var incoming = pending ? clean(JSON.parse(pending)) : null;
          if (incoming && confirm("Open this guide build? This replaces your locally saved build. Cancel to keep it. Export your current build first if you want to keep a copy.")) {
            B = incoming; save(); guideNotice = "Guide build imported. You can now use the Smart Build Advisor.";
          } else if (pending && !incoming) { guideNotice = "Guide build could not be imported. Try downloading the JSON instead."; }
          var url = new URL(location.href); url.searchParams.delete("guideImport"); history.replaceState(null, "", url);
        } catch (error) { guideNotice = "Guide import unavailable. Use Import build with the downloaded JSON."; }
      }
      page();
      if (guideNotice) { setNotice(guideNotice); }
      openCodexPreview();
    }).catch(function (error) {
      root.replaceChildren(h("p", { class: "empty-message", text: "The build planner could not be loaded. Refresh the page to try again." }));
      if (window.console) { console.error(error); }
    });
  }

  var head, strip, tabsEl, body, fileInput, notice, livePanel, tipPanel, skillHost, workspace, heading, rail, stage, goalSelect, expandButton, devSummary, smartBanner;
  function uxButton(label,action,cls){return h('button',{type:'button',class:cls||'fx-chip',onclick:action},label);}
  function navigate(tab,scroll){if(!TABS.some(t=>t[0]===tab))return; if(ui.tab!==tab){tree=null;skillHost=null;ui.panel=null;advisor.serial++;}ui.tab=tab;renderTabs();renderBody();smartMark();if(scroll&&stage){stage.scrollIntoView({block:'start'});}}
  function saveUXGoal(){try{localStorage.setItem('ra-wiki-planner-goal',liveState.goal);}catch(e){}}
  function page() {
    restoreHybrid();
    try{var goal=localStorage.getItem('ra-wiki-planner-goal');if(Object.prototype.hasOwnProperty.call(goals,goal)){liveState.goal=goal;advisor.goal=goal;}}catch(e){}
    fileInput = h("input", { type: "file", accept: ".json,application/json", hidden: true, id: "bp-file" });
    fileInput.addEventListener("change", importFile);
    head = h("div", { class: "fx-filters bp-head" });
    strip = h("div", { class: "bp-strip", "aria-label":"Current build totals" });
    livePanel = h("section", {class:"live-lab", "aria-label":"Live build comparison"});
    tipPanel = h("section", {class:"live-tips", "aria-label":"Automatic build tips"});
    smart.last=null;smart.unlocks=[];smart.rows=[];smart.key='';smart.levelEvent=null; liveState.last = null; liveState.before = null; liveState.pin = null;
    tabsEl = h("nav", { class: "fx-tabs", "aria-label": "Build workspace" });
    notice = h("p", { class: "bp-notice", hidden: true, "aria-live": "polite" });
    body = h("div", { class: "bp-body", id:"bp-work-area" });
    heading=h('div',{class:'ux-heading'});
    expandButton=uxButton('Focus mode',()=>{ui.wide=!ui.wide;workspace.classList.toggle('ux-wide',ui.wide);expandButton.textContent=ui.wide?'Show side panel':'Focus mode';expandButton.setAttribute('aria-pressed',String(ui.wide));if(tree)requestAnimationFrame(()=>tree&&tree.update());},'fx-chip ux-expand');
    expandButton.setAttribute('aria-pressed','false');
    stage=h('section',{class:'ux-stage'},heading,body);
    rail=h('aside',{class:'ux-rail','aria-label':'Build insights'},tipPanel,livePanel);
    smartBanner=h('div',{class:'smart-banner',hidden:true,'aria-live':'polite'});
    workspace=h('div',{class:'ux-workspace'},h('aside',{class:'ux-sidebar'},head,tabsEl,el('p','ux-local','Saved in this browser. Export a copy to share or keep.')),stage,rail);
    root.replaceChildren(strip,notice,smartBanner,workspace,fileInput);
    renderHead(); refresh();
  }

  function setNotice(text, bad) {
    ui.msg = text ? { text: text, bad: !!bad } : null;
    notice.hidden = !ui.msg;
    if (ui.msg) { notice.textContent = ui.msg.text; notice.classList.toggle("is-bad", ui.msg.bad); }
  }

  function renderHead() {
    var cls = h("select", { id: "bp-class", class: "fx-select" }, S.voc.map(function (v) { return h("option", { value: v.id, text: v.name, selected: v.id === B.cls }); }));
    cls.addEventListener("change", function () {
      if(cls.value===B.cls)return;
      if(!confirm('Switch class and start a suggested build? Your current build will be replaced. You can undo this change.')){cls.value=B.cls;return;}
      B=example(cls.value,B.level);tree=null;skillHost=null;
      setNotice("Started a " + className(B.cls) + " build at level " + B.level + ".");changed();
    });
    var lvl = h("input", { id: "bp-level", class: "fx-search bp-num", type: "number", min: "1", max: "999", value: String(B.level), inputmode: "numeric" });
    lvl.addEventListener("change", function () { B.level = clamp(lvl.value, 1, 999); lvl.value = String(B.level); changed(); });
    goalSelect=h('select',{id:'live-goal',class:'fx-select',onchange:function(e){changeGoal(e.target.value);}},Object.keys(goals).map(k=>h('option',{value:k,text:k==='hybrid'?'Hybrid build':goals[k].name,selected:k===liveState.goal})));
    head.replaceChildren(el('span','ux-eyebrow','BUILD SETUP'),h('div',{class:'bp-head-row'},
      h('label',{class:'fx-field'},el('span','fx-field-label','Class'),cls),h('label',{class:'fx-field'},el('span','fx-field-label','Level'),lvl),uxButton('↑ Level up',()=>{if(B.level<999){B.level++;lvl.value=String(B.level);changed();}},'fx-chip smart-level-up'),
      h('label',{class:'fx-field'},el('span','fx-field-label','Build goal'),goalSelect)),...(liveState.goal==='hybrid'?[hybridControls()]:[el('p','fx-small','Choose Hybrid build to combine multiple goals.')]),
      h('details',{class:'ux-disclosure'},h('summary',null,'Build files'),h('div',{class:'ux-file-actions'},uxButton('Import build',()=>{fileInput.value='';fileInput.click();}),uxButton('Export build',exportBuild),uxButton('New build',()=>{if(!confirm('Start a new suggested build? You can undo this change.'))return;B=example(B.cls,B.level);tree=null;skillHost=null;setNotice('Started a new suggested build.');changed();}))));
  }

  function changed() { save(); refresh(); }

  function refresh() {
    var focusId = document.activeElement && document.activeElement.id;
    compute();
    liveCommit();
    renderStrip();
    renderTabs();
    renderBody();smartMark();
    if (focusId) { var f = document.getElementById(focusId); if (f && f !== document.activeElement && root.contains(f)) { try { f.focus({ preventScroll: true }); } catch (e) { f.focus(); } } }
  }

  function renderStrip() {
    var c = R.ctx;
    var cell = function (lab, val, sub) { return h("div", { class: "bp-cell" }, el("span", "fx-field-label", lab), el("strong", null, val), sub ? el("span", "bp-sub", sub) : null); };
    strip.replaceChildren(
      cell("Total DPS", big(c.dps), "auto " + big(c.basicDps) + " · spells " + big(c.spellDps)),
      cell("Health", big(c.hp)), cell("Mana", big(c.mana)), cell("Barrier", big(c.barrier)), cell("Armor", big(c.sc.armor)),
      cell("Spell points", R.spellUsed + " / " + R.spellBudget, R.spellUsed > R.spellBudget ? (R.spellUsed - R.spellBudget) + " too many" : (R.spellBudget - R.spellUsed) + " left"),
      cell("Keystones", treeUsed() + " / " + treeBudget(), treeLeft() < 0 ? (-treeLeft()) + " too many" : treeLeft() + " left"));
    if(liveState.last){var ref=liveState.pin||liveState.before||liveState.last;["dps","hp","mana","barrier","armor"].forEach(function(k,i){var diff=liveState.last.m[k]-ref.m[k];strip.children[i].appendChild(el("span","live-strip-delta "+liveClass(diff),liveDelta(k,diff)));});}
    strip.children[5].classList.toggle("is-over", R.spellUsed > R.spellBudget);
    strip.children[6].classList.toggle("is-over", treeLeft() < 0);
    renderDevSummary();
  }

  function renderTabs() {
    var groups=[['WORKSPACE',['overview','gear','development','rotation','runes']],['ANALYSIS',['compare','advisor','stats']]];
    var symbols={overview:'⌂',gear:'◇',development:'✦',rotation:'↻',runes:'◈',compare:'⇄',advisor:'✧',stats:'▤'};
    tabsEl.replaceChildren(...groups.map(([name,ids])=>h('div',{class:'ux-nav-group'},el('span','ux-nav-label',name),...ids.map(id=>{
      var selected=ui.tab===id||(id==='development'&&['spells','tree'].includes(ui.tab));
      return h('button',{type:'button',class:'fx-tab',id:'bp-tab-'+id,'aria-current':selected?'page':null,'aria-selected':String(selected),onclick:()=>navigate(id,true)},el('span','ux-nav-icon',symbols[id]),el('span',null,TABS.find(t=>t[0]===id)[1]));
    }))));
  }
  function renderBody() {
    if (ui.tab !== "tree" && ui.tab !== "development") { tree = null; skillHost=null; }
    var info=UX_INFO[ui.tab]||UX_INFO.overview;
    heading.replaceChildren(h('div',null,el('span','ux-eyebrow',info[0]),el('h2',null,info[1]),el('p',null,info[2])),h('div',{class:'ux-heading-actions'},uxButton('Sections',()=>tabsEl.scrollIntoView({block:'start'}),'fx-chip ux-mobile-nav'),expandButton));
    if(ui.tab==='rotation')heading.append(h('div',{class:'ux-subnav ux-context-link'},uxButton('Review skills & talents',()=>navigate('development',true))));
    var dev=['development','spells','tree'].includes(ui.tab);
    if(dev)heading.append(h('div',{class:'ux-subnav'},...['development','spells','tree'].map(k=>h('button',{type:'button',id:'bp-sub-'+k,class:'fx-chip','aria-pressed':String(ui.tab===k),onclick:()=>navigate(k,false)},({development:'Side by side',spells:'Skills only',tree:'Passive tree only'})[k]))));
    if(dev)heading.append(h('div',{class:'ux-subnav ux-context-link'},uxButton('Test spell rotation →',()=>navigate('rotation',true))));
    var fn = {overview:renderOverview,compare:renderCompare,advisor: renderAdvisor, gear: renderGear, development: renderDevelopment, rotation: function(target){if(window.RARotationStudio)window.RARotationStudio.render(target,B,R.ctx,D,goals[liveState.goal]);else target.appendChild(el("p","fx-small","Rotation Studio script missing."));}, spells: renderSpells, tree: renderTree, runes: renderRunes, stats: renderStats }[ui.tab]||renderOverview;
    if ((ui.tab === "tree" || ui.tab === "development") && tree && body.contains(treeSide)) { tree.update(); renderTreeSide(); if(ui.tab==="development") renderLabSkills(); return; }
    body.replaceChildren(); fn(body);smartMark();
  }
  function renderOverview(target){
    var m=advMetrics(R), count=Object.keys(SLOT_LABEL).filter(k=>B.equip[k]&&byId.has(B.equip[k].id)).length, portrait=PORTRAITS[START_OF[B.cls]], learned=R.ctx.plans.filter(p=>p.rank&&!p.sp.via).length;
    var metric=(k)=>h('div',{class:'ux-over-metric'},el('span','fx-small',LIVE_NAMES[k]),el('strong',null,liveFormat(k,m[k])));
    var cards=[['gear','Equipment',count+' / 10 slots equipped','Review gear and compare upgrades.'],['development','Development',learned+' skills learned','Spend '+Math.max(0,R.spellBudget-R.spellUsed)+' skill and '+Math.max(0,treeLeft())+' passive points.'],['rotation','Rotation',B.cls==='VOCATION_ELEMENTALIST'?'Rotation & Invocation':'Advanced rotation','Plan and simulate a cast sequence.'],['runes','Runes',(B.runes||[]).filter(Boolean).length+' / 10 placed','Configure rune words and bonuses.'],['compare','Compare',liveState.pin?'Pinned reference':'Last edit','Review before and after values.'],['advisor','Advisor',goals[liveState.goal].name,'Find improvements for your goal.']];
    target.append(h('section',{class:'ux-character'},h('div',{class:'ux-character-art'},portrait?h('img',{src:portrait.src,alt:'',onerror:e=>e.target.hidden=true}):null),h('div',{class:'ux-character-copy'},el('span','ux-eyebrow',START_OF[B.cls]+' · LEVEL '+B.level),el('h3',null,className(B.cls)),el('p','fx-small','Focus: '+goals[liveState.goal].name),h('div',{class:'ux-over-metrics'},['dps','crit','pool','sustain'].map(metric)),uxButton('Edit equipment',()=>navigate('gear',true),'fx-chip adv-primary'))),el('h3','ux-section-title','Choose your next step'),h('div',{class:'ux-over-grid'},cards.map(([id,n,value,desc])=>h('button',{type:'button',class:'ux-over-card',onclick:()=>navigate(id,true)},el('span','ux-eyebrow',n),el('strong',null,value),el('span','fx-small',desc),el('span','ux-over-link','Open '+n+' →')))));
    if(R.spellUsed>R.spellBudget||treeLeft()<0||(R.ts&&R.ts.dead))target.prepend(el('p','adv-warning','Some allocated points exceed the budget or are disconnected. Review Development before sharing this build.'));
    target.append(el('p','ux-footnote','DPS is an engine estimate, not a complete combat simulation. Invocation effects and conditional defenses may be excluded.'));
  }
  function compareActions(){return h('div',{class:'ux-compare-actions'},uxButton(liveState.pin?'Unpin reference':'Pin current build',()=>{liveState.pin=liveState.pin?null:liveState.last;renderLive();renderStrip();if(ui.tab==='compare'||ui.tab==='overview')renderBody();}),h('button',{type:'button',class:'fx-chip',disabled:!liveState.before||liveState.before.key===liveState.last.key,onclick:()=>{B=advCopy(liveState.before.build);tree=null;skillHost=null;renderHead();changed();}},'Undo last change'));}
  function compareReference(){return liveState.pin||liveState.before||liveState.last;}
  function renderCompare(target){var m=liveState.last.m,a=compareReference().m;var groups=[['Offense',['dps','spell','basic','crit','multi','double']],['Defense',['hp','barrier','armor']],['Resources',['mana','sustain']]];
    target.append(h('section',{class:'ux-compare-intro'},el('span','ux-eyebrow',liveState.pin?'PINNED REFERENCE':'LAST CHANGE'),el('p',null,'Reference: '+className(compareReference().build.cls)+' · Level '+compareReference().build.level),compareActions(),liveHint(a,m),h('label',{class:'bp-check'},h('input',{type:'checkbox',checked:ui.compareMode==='changed',onchange:e=>{ui.compareMode=e.target.checked?'changed':'all';renderBody();}}),'Show only changed statistics')));
    groups.forEach(([name,keys])=>{
      var rows=keys.filter(k=>ui.compareMode==='all'||Math.abs(m[k]-a[k])>.00005);if(!rows.length)return;
      var header=h('thead',null,h('tr',null,['Statistic','Before','Current','Change'].map(x=>el('th',null,x))));
      var values=h('tbody',null,rows.map(k=>h('tr',null,el('td',null,LIVE_NAMES[k]),el('td',null,liveFormat(k,a[k])),el('td',null,liveFormat(k,m[k])),el('td',liveClass(m[k]-a[k]),liveDelta(k,m[k]-a[k])))));
      target.append(h('section',{class:'ux-compare-group'},el('h3',null,name),h('div',{class:'bp-table-wrap'},h('table',{class:'fx-table ux-compare-table'},header,values))));
    });
    if(ui.compareMode==='changed'&&!LIVE_KEYS.some(k=>Math.abs(m[k]-a[k])>.00005))target.append(el('p','fx-small','No modeled statistic changed.'));
    target.append(el('p','ux-footnote','Changes in critical and double hit chance are percentage points (pp). Positive numbers mean a numeric increase, not necessarily a better build.'));
  }

  /* Build Advisor: compares one legal change at a time against the current build. */
  var advisor = { goal: 'dps', scope: 'gear', quality: String(DEFAULT_QUALITY), serial: 0, undo: null };
  var goals = {
    crit: {name:'Critical Strike', desc:'Prioritise critical chance and multiplier while retaining useful damage.', w:{crit:0.25, effectiveCrit:0.20, multi:0.20, dps:0.35}},
    dps: {name:'Maximum DPS', desc:'Prioritise estimated total damage in the current rotation.', w:{dps:1}},
    bleed: {name:'Bleeding', desc:'Prioritise estimated bleeding damage per second, with total DPS as a secondary goal.', w:{bleed:0.75,dps:0.25}},
    dot: {name:'Damage over time', desc:'Prioritise estimated damage over time across elements.', w:{dot:0.75,dps:0.25}},
    spell: {name:'Spell damage', desc:'Prioritise the damage of your class spells, not auto attacks.', w:{spell:0.8,dps:0.2}},
    double: {name:'Double Hit', desc:'Prioritise double hit chance and total DPS.', w:{double:0.6,dps:0.4}},
    tank: {name:'Survivability', desc:'Prioritise health + barrier and armor. Does not model healing, dodge or every defensive effect.', w:{pool:0.65,armor:0.35}},
    mana: {name:'Mana sustain', desc:'Prioritise mana regeneration relative to consumption, while retaining damage.', w:{sustain:0.7,dps:0.3}},
    barrier: {name:'Barrier recovery',desc:'Prioritise recorded flat and percent barrier regeneration, plus maximum barrier. Conditional recovery is not simulated.',w:{barrierFlat:0.35,barrierPct:0.35,barrier:0.3}}
  };
  var hybridIds=['bleed','crit','barrier'];
  function updateHybrid(){var v=window.RABuildGoalRotation.hybrid(goals,hybridIds);if(v)goals.hybrid=v;}
  updateHybrid();
  function restoreHybrid(){try{var v=JSON.parse(localStorage.getItem('ra-wiki-planner-hybrid-goals'));if(Array.isArray(v)){var valid=[...new Set(v)].filter(k=>k!=='hybrid'&&goals[k]).slice(0,3);if(valid.length>=2)hybridIds=valid;}}catch(e){}updateHybrid();}
  function changeGoal(v){liveState.goal=v;advisor.goal=v;saveUXGoal();renderHead();renderLive();scheduleTips();if(tree)tree.update();renderDevSummary();if(['overview','advisor','compare','rotation','gear'].includes(ui.tab))renderBody();}
  function hybridControls(){if(liveState.goal!=='hybrid')return null;var keys=Object.keys(goals).filter(k=>k!=='hybrid');return h('div',{class:'ra61-hybrid'},el('span','fx-field-label','Hybrid priorities'),...['Primary','Secondary','Optional third'].map((label,i)=>h('label',{class:'fx-field'},el('span','fx-field-label',label),h('select',{class:'fx-select',onchange:e=>{var next=hybridIds.slice();next[i]=e.target.value;next=next.filter(Boolean);if(new Set(next).size!==next.length||next.length<2){renderHead();return;}hybridIds=next;updateHybrid();try{localStorage.setItem('ra-wiki-planner-hybrid-goals',JSON.stringify(hybridIds));}catch(e){}changeGoal('hybrid');}},...(i===2?[h('option',{value:'',selected:!hybridIds[i]},'None')]:[]),...keys.filter(k=>k===hybridIds[i]||!hybridIds.includes(k)).map(k=>h('option',{value:k,selected:k===hybridIds[i]},goals[k].name))))),el('p','fx-small','Primary focus is strongest. Secondary and optional third guide trade-offs.'))}
  function advCopy(x){return JSON.parse(JSON.stringify(x));}
  function advMetrics(r){
    var c=r.ctx, bleed=0,dot=0, critHits=0,hitCount=0;
    function hits(hs,rate,fraction){(hs||[]).forEach(function(h){if(!h.dot&&!h.cond&&h.dmg>0&&Number.isFinite(h.c)){var n=(h.eff==null?h.hits||0:h.eff)*(h.tgt||1)*rate;hitCount+=n;critHits+=n*h.c;}if(!h.dot&&!h.cond&&h.el!=='bleed')return;var v=(h.dmg||0)*(h.bf==null?1:h.bf)*(h.eff==null?h.hits||0:h.eff)*(h.tgt||1)*rate*(h.dot&&fraction!=null?fraction:1);if(h.dot||h.cond)dot+=v;if(h.el==='bleed')bleed+=v;});}
    (c.basicHitsOut||[]).length&&hits(c.basicHitsOut,c.rate||0,1);
    (c.plans||[]).forEach(function(p){if(p.on&&p.rank&&p.rate>0)hits(p.hitsOut,p.rate,p.dotFrac);});
    (c.extras||[]).forEach(function(x){hits(x.hitsOut,x.rate||0,1);});
    return {...window.RABuildGoalRotation.barrierMetrics(c),dps:c.dps||0,spell:c.spellDps||0,crit:c.critChance||0,effectiveCrit:hitCount?100*critHits/hitCount:c.critChance||0,multi:c.critMulti||1,double:c.doubleChance||0,bleed:bleed,dot:dot,pool:(c.hp||0)+(c.barrier||0),armor:c.sc.armor||0,sustain:(c.manaRegen||0)-(c.manaNeed||0),mana:c.mana||0,hp:c.hp||0,barrier:c.barrier||0,basic:c.basicDps||0};
  }
  var advFloor={dps:25,spell:25,crit:10,effectiveCrit:10,multi:1,double:10,bleed:25,dot:25,pool:100,armor:50,sustain:10,barrier:50,barrierFlat:5,barrierPct:1};
  var advNames={dps:'Total DPS',spell:'Spell DPS',crit:'Crit chance',effectiveCrit:'Rotation crit chance*',multi:'Crit multiplier',double:'Double hit',bleed:'Bleed DPS*',dot:'DoT DPS*',pool:'Health + barrier',armor:'Armor',sustain:'Net mana/s',barrier:'Maximum barrier',barrierFlat:'Flat barrier regeneration',barrierPct:'Percent barrier regeneration'};
  function advFormat(k,v){return fmtNum(v,k==='multi'?3:1)+(k==='crit'||k==='effectiveCrit'||k==='double'?'%':k==='multi'?'×':'');}
  function advScore(m,base,goal){return Object.keys(goal.w).reduce(function(s,k){return s+goal.w[k]*(m[k]-base[k])/Math.max(advFloor[k],Math.abs(base[k]));},0)*100;}
  // Reuse the full planner calculation, but never save a trial or leave it active.
  function advEvaluate(draft){var live=B, previous=R;try{B=draft;var r=compute();return {m:advMetrics(r),used:r.spellUsed,budget:r.spellBudget,tree:r.ts?r.ts.live.size:0,dead:r.ts?r.ts.dead:0};}finally{B=live;R=previous;sync();}}
  function advGear(base,quality){var out=[];sync();Object.keys(SLOT_LABEL).forEach(function(k){
    if(k==='ammo'&&!E.ammoNeed(S,byId))return;
    var cur=base.equip[k], q=quality==='same'?(cur?cur.q:0):+quality;
    E.candidates(S,byId,k).filter(function(it){return E.fitsVoc(it,base.cls)&&(+it.level||0)<=base.level&&!/depleted/i.test(it.name)&&!(cur&&cur.id===it.id&&cur.q===q);}).forEach(function(it){
      // Validate hand rules without changing live equipment. Skip swaps that would remove a second slot.
      var sim={equip:advCopy(S.equip)};E.equipItem(sim,byId,k,it.id);
      if(!sim.equip[k]||sim.equip[k].id!==it.id||Object.keys(SLOT_LABEL).some(function(s){return s!==k&&((sim.equip[s]||{}).id!==(S.equip[s]||{}).id);}))return;
      if(k==='lhand'||k==='rhand'){var oldNeed=E.ammoNeed(S,byId),newNeed=E.ammoNeed(sim,byId);if(newNeed!==oldNeed&&(newNeed||base.equip.ammo))return;}
      var draft=advCopy(base);draft.equip[k]=equipEntry(k,it.id,q);if(cur&&cur.id===it.id){draft.equip[k].jewels=(cur.jewels||[]).slice(0,draft.equip[k].sockets);}
      out.push({build:draft,title:it.name,sub:SLOT_LABEL[k]+' · '+QUALITY[q]+' · level '+(it.level||0)+' · replaces '+(cur?byId.get(cur.id).name:'empty slot')+(cur&&cur.id!==it.id&&(cur.jewels||[]).some(Boolean)?' · removes old jewels':''),pic:()=>icon(it.id,40),cost:0});
    });
  });return out;}
  function advSpellChanges(base){var add=[],rem=[];var mine=S.spells.filter(function(sp){return sp.voc===base.cls&&!sp.via;});
    mine.forEach(function(sp){var cur=base.spells[sp.id]||{},rank=cur.rank||0,tals=cur.tal||[],available=sp.level.filter(function(l){return l<=base.level;}).length;
      function pic(){return D.icons[sp.id]==null?null:iconSprite(IMG+'spell-icons.webp',D.icons[sp.id],D.spellAtlasCols,40);}
      function setRank(d,n){var v=d.spells[sp.id]||(d.spells[sp.id]={rank:0,tal:[]});v.rank=n;if(n===0)v.tal=[];if(n>rank)v.on=true;}
      if(rank<available)add.push({id:sp.id,title:sp.name+' · Rank '+(rank+1),sub:'Learn or upgrade class spell',pic:pic,apply:function(d){setRank(d,rank+1);}});
      if(rank>0&&cur.on===false)add.push({id:sp.id,title:sp.name+' · Enable in rotation',sub:'Already learned · no extra points',pic:pic,apply:function(d){d.spells[sp.id].on=true;}});
      if(rank>0&&(rank>1||!tals.length))rem.push({id:sp.id,title:sp.name+' rank '+rank,apply:function(d){setRank(d,rank-1);}});
      sp.talents.forEach(function(t){
        if(tals.includes(t.name)){rem.push({id:sp.id,title:t.name,apply:function(d){d.spells[sp.id].tal=d.spells[sp.id].tal.filter(function(n){return n!==t.name;});}});return;}
        if(rank>0&&t.level<=base.level&&(t.req||[]).every(function(n){var other=mine.find(function(p){return p.name===n;});return !other||((base.spells[other.id]||{}).rank>0);}))add.push({id:sp.id,title:t.name,sub:sp.name+' · talent · '+String(talentText(t,t.desc||'')).replace(/\[\/?v\]/g,''),pic:pic,apply:function(d){var v=d.spells[sp.id];v.tal=(v.tal||[]).concat(t.name);}});
      });
    });return {add:add,rem:rem};
  }
  function advSpellValid(d){return S.spells.filter(function(sp){return sp.voc===d.cls&&!sp.via;}).every(function(sp){var v=d.spells[sp.id]||{};return (v.tal||[]).every(function(n){var t=sp.talents.find(function(x){return x.name===n;});return t&&v.rank>0&&t.level<=d.level&&(t.req||[]).every(function(name){var other=S.spells.find(function(x){return x.voc===d.cls&&x.name===name;});return !other||((d.spells[other.id]||{}).rank>0);});});});}
  function advSpells(base,metric,goal,initial){var sets=advSpellChanges(base),out=[];
    var refunds=initial.used>=initial.budget?sets.rem.map(function(r){var d=advCopy(base);r.apply(d);if(!advSpellValid(d))return null;var e=advEvaluate(d);return {r:r,score:advScore(e.m,metric,goal)};}).filter(Boolean).sort(function(a,b){return b.score-a.score;}).slice(0,4):[];
    sets.add.forEach(function(a){var d=advCopy(base);a.apply(d);if(advSpellValid(d))out.push({build:d,title:a.title,sub:a.sub,pic:a.pic,cost:1});
      refunds.forEach(function(x){if(x.r.id===a.id)return;var d=advCopy(base);x.r.apply(d);a.apply(d);if(advSpellValid(d))out.push({build:d,title:a.title,sub:a.sub+' · refund '+x.r.title,pic:a.pic,cost:0});});
    });return out;
  }
  function advTree(base,initial){var out=[],ts=R.ts;if(!ts||ts.dead||initial.tree>=treeBudget())return out;var prev=new Map(),queue=[ts.start].concat(Array.from(ts.live));queue.forEach(function(id){prev.set(id,null);});
    for(var i=0;i<queue.length;i++){var n=ts.M.get(queue[i]);if(!n)continue;(n.adj||[]).forEach(function(id){var v=ts.M.get(id);if(!v||v.kind==='start'||prev.has(id))return;prev.set(id,n.id);queue.push(id);});}
    S.tree.nodes.filter(function(n){return n.kind==='big'&&!ts.live.has(n.id)&&prev.has(n.id);}).forEach(function(n){var path=[],id=n.id;while(prev.get(id)!=null){path.push(id);id=prev.get(id);}if(!path.length||path.length>treeBudget()-initial.tree)return;
      var d=advCopy(base);d.tree.alloc=Array.from(new Set(d.tree.alloc.concat(path.reverse())));var art=KS.nodes.find(function(x){return x.id===n.id;});out.push({build:d,title:n.name,sub:path.length+' keystone point(s) · '+(n.desc||'')+' · conditional effects may not be scored',pic:()=>art?iconSprite(IMG+'keystone-icons.webp',art.i,KS.atlasCols,40):null,cost:path.length});
    });return out;
  }
  function renderAdvisor(target){
    var run=++advisor.serial, base=advCopy(B), snapshot=JSON.stringify(B), goal=goals[advisor.goal], metric=advMetrics(R), initial={used:R.spellUsed,budget:R.spellBudget,tree:treeUsed()};
    var status=el('p','fx-muted','Choose a goal and scan for upgrades. Nothing is changed until you apply a suggestion.');status.setAttribute('role','status');
    var results=h('div',{class:'adv-results'}), progress=h('progress',{max:1,value:0,hidden:true,'aria-label':'Scanning candidates'});
    function selector(id,options,current,fn){return h('select',{id:id,class:'fx-select',onchange:function(e){fn(e.target.value);renderBody();}},options.map(function(o){return h('option',{value:o[0],text:o[1],selected:o[0]===current});}));}
    var scan=h('button',{class:'fx-chip adv-primary',id:'adv-scan',type:'button',onclick:analyze},'Find upgrades');
    var stats=Array.from(new Set(Object.keys(goal.w).concat(['dps','crit','multi','sustain'])));
    target.appendChild(h('section',{class:'adv-hero'},el('span','adv-eyebrow','BUILD INTELLIGENCE · '+className(B.cls)+' · LEVEL '+B.level),el('h2','adv-title','Build Advisor'),el('p','fx-muted',goal.desc),h('div',{class:'adv-controls'},h('label',{class:'fx-field'},el('span','fx-field-label','Build goal'),selector('adv-goal',Object.keys(goals).map(k=>[k,goals[k].name]),advisor.goal,v=>changeGoal(v))),h('label',{class:'fx-field'},el('span','fx-field-label','What to improve'),selector('adv-scope',[['spells','Class spells & talents'],['gear','Equipment'],['tree','Keystones']],advisor.scope,v=>advisor.scope=v)),advisor.scope==='gear'?h('label',{class:'fx-field'},el('span','fx-field-label','Compare quality'),selector('adv-quality',[['same','Same as equipped (empty: Common)']].concat(QUALITY.map((q,i)=>[String(i),q])),advisor.quality,v=>advisor.quality=v)):null,scan,advisor.undo&&advisor.after===JSON.stringify(B)?h('button',{class:'fx-chip',type:'button',onclick:function(){B=advCopy(advisor.undo);advisor.undo=null;renderHead();changed();}},'Undo last applied change'):null),h('div',{class:'adv-metrics'},stats.map(k=>h('div',null,el('span','fx-field-label',advNames[k]),el('strong',null,advFormat(k,metric[k]))))),status,progress));
    var mine=S.spells.filter(sp=>sp.voc===B.cls&&!sp.via);var learned=mine.filter(sp=>(B.spells[sp.id]||{}).rank>0);
    target.appendChild(h('div',{class:'adv-summary'},el('span',null,'Class skills: '+learned.length+' / '+mine.length+' learned'),el('span',null,'Spell points: '+initial.used+' / '+initial.budget),el('span',null,'Keystones: '+initial.tree+' / '+treeBudget()),h('button',{class:'fx-link',type:'button',onclick:function(){navigate('spells',true);}},'Review class spells →')));
    if(metric.sustain<0)target.appendChild(el('p','adv-warning','Mana warning: the current rotation consumes more mana than it regenerates. DPS assumes the engine’s rotation model.'));
    target.appendChild(results);target.appendChild(el('p','fx-muted fx-small','* Bleed / DoT estimates use damage events from the engine, not measured combat. Rotation crit chance is the hit-frequency-weighted chance of modeled non-DoT hits, including class-specific effects. Keystone suggestions are sorted by score per point. Goal score is a weighted relative change, not a percent DPS increase. Scans are local one-change comparisons (spell swaps use up to four low-cost refunds); they do not prove a global optimum. Conditional effects, unmodelled skills, monster resistances, healing and real combat positioning are not fully represented.'));
    async function analyze(){
      scan.disabled=true;progress.hidden=false;results.replaceChildren();status.textContent='Preparing candidates…';await new Promise(r=>setTimeout(r,0));
      if(run!==advisor.serial||!target.isConnected||ui.tab!=='advisor')return;
      try{
        var candidates=advisor.scope==='gear'?advGear(base,advisor.quality):advisor.scope==='tree'?advTree(base,initial):advSpells(base,metric,goal,initial);
        var ranked=[],checked=0;progress.max=Math.max(1,candidates.length);
        for(var i=0;i<candidates.length;i++){
          if(run!==advisor.serial||!target.isConnected||ui.tab!=='advisor'||JSON.stringify(B)!==snapshot)return;
          var c=candidates[i];var r=advEvaluate(c.build);checked++;var score=advScore(r.m,metric,goal);
          if(Number.isFinite(score)&&score>0.005&&r.used<=r.budget&&r.tree<=Math.min(KS_MAX_LEVEL,base.level)+(base.tree.bonus||0)&&!r.dead){ranked.push({c:c,m:r.m,score:score,used:r.used});}
          if(i%8===7||i===candidates.length-1){progress.value=i+1;status.textContent='Comparing '+(i+1)+' / '+candidates.length+' candidates…';await new Promise(r=>setTimeout(r,0));}
        }
        if(run!==advisor.serial||ui.tab!=='advisor'||JSON.stringify(B)!==snapshot)return;
        ranked.sort((a,b)=>advisor.scope==='tree'?b.score/Math.max(1,b.c.cost)-a.score/Math.max(1,a.c.cost):b.score-a.score);var seen=new Set(),top=ranked.filter(x=>{var k=x.c.title+'|'+x.c.sub;if(seen.has(k))return false;seen.add(k);return true;}).slice(0,12);
        status.textContent=checked+' candidates compared · '+ranked.length+' positive changes'+(!checked&&advisor.scope==='tree'?' · no reachable nodes within the remaining budget':'');
        if(!top.length)results.appendChild(el('p','fx-muted','No positive legal change in this scan. Try another goal, quality, free spell points or equipment.'));
        top.forEach(function(x,i){var c=x.c;var keys=Array.from(new Set(Object.keys(goal.w).concat(['dps','crit','sustain'])));var changes=keys.map(function(k){return h('div',null,el('span','fx-field-label',advNames[k]),el('span',null,advFormat(k,metric[k])+' → '+advFormat(k,x.m[k])),el('small',x.m[k]>=metric[k]?'adv-up':'adv-down',(x.m[k]-metric[k]>=0?'+':'')+fmtNum(x.m[k]-metric[k],k==='multi'?3:1)+(k==='crit'||k==='effectiveCrit'||k==='double'?' pp':'')));});
          results.appendChild(h('article',{class:'adv-card'},h('div',{class:'adv-card-head'},c.pic?c.pic():null,h('div',{class:'bp-grow'},el('span','adv-eyebrow','OPTION '+(i+1)+' · SCORE +'+fmtNum(x.score,2)+(advisor.scope==='tree'?' · '+fmtNum(x.score/Math.max(1,c.cost),2)+' per point':'')),el('h3',null,c.title),el('p','fx-muted fx-small',c.sub)),h('button',{class:'fx-chip adv-primary',type:'button',onclick:function(){if(JSON.stringify(B)!==snapshot){renderBody();return;}advisor.undo=advCopy(B);B=advCopy(c.build);advisor.after=JSON.stringify(B);changed();setNotice('Applied '+c.title+'. Undo is available in Build Advisor.');}},'Apply change')),h('div',{class:'adv-deltas'},changes)));
        });
      }catch(e){status.textContent='Scan failed: '+e.message;console.error(e);}finally{if(run===advisor.serial&&ui.tab==='advisor'){compute();scan.disabled=false;progress.hidden=true;}}
    }
  }

  /* Live Lab: immutable reference snapshots and engine-scored local suggestions. */
  var LIVE_KEYS=['dps','spell','basic','crit','multi','double','hp','barrier','armor','mana','sustain'];
  var LIVE_NAMES={dps:'Total DPS',spell:'Spell DPS',basic:'Auto DPS',crit:'Crit chance',multi:'Crit multiplier',double:'Double hit',hp:'Health',barrier:'Barrier',armor:'Armor',mana:'Mana',sustain:'Net mana/s',pool:'Health + barrier'};
  var liveState={last:null,before:null,pin:null,goal:'dps',serial:0,timer:null,selected:null};
  function liveFormat(k,v){return advFormat(k,v);}
  function liveDelta(k,v){if(Math.abs(v)<0.00005)return '—';return (v>0?'+':'')+fmtNum(v,k==='multi'?3:1)+(k==='crit'||k==='double'||k==='effectiveCrit'?' pp':k==='multi'?'×':'');}
  function liveClass(v){return v>0.00005?'adv-up':v< -0.00005?'adv-down':'fx-muted';}
  function liveCompact(a,b,keys){return h('div',{class:'live-mini'},keys.map(function(k){var diff=b[k]-a[k];return h('div',null,el('span','fx-small',LIVE_NAMES[k]),el('strong',liveClass(diff),liveDelta(k,diff)));}));}
  function liveHint(a,b){var d=b.dps-a.dps,p=b.pool-a.pool,ar=b.armor-a.armor,goal=goals[liveState.goal],score=advScore(b,a,goal);var text=score>0.005?'Tip: improves your '+goal.name.toLowerCase()+' goal.':score<-.005?'Tip: this is weaker for your '+goal.name.toLowerCase()+' goal.':'Tip: no modeled improvement for this goal.';text+=' DPS '+liveDelta('dps',d)+' · HP + barrier '+liveDelta('pool',p)+' · armor '+liveDelta('armor',ar)+'.';if(b.sustain<a.sustain-.01&&b.sustain<0)text+=' Mana sustain worsens.';return el('p','live-hint',text);}
  function liveCommit(){var now={build:advCopy(B),key:JSON.stringify(B),m:advMetrics(R)};if(!liveState.last){liveState.last=now;liveState.before=now;}else if(now.key!==liveState.last.key){liveState.before=liveState.last;liveState.last=now;}else{liveState.last=now;}renderLive();scheduleTips();}
  function renderLive(){if(!livePanel||!liveState.last)return;var m=liveState.last.m,a=compareReference().m,keys=LIVE_KEYS.filter(k=>Math.abs(m[k]-a[k])>.00005);var top=keys.slice(0,5);
    livePanel.replaceChildren(el('span','ux-eyebrow','LIVE INSIGHTS'),el('h3',null,liveState.pin?'Pinned comparison':'Last change'),el('p','fx-small',liveState.pin?'Against your pinned build':'Against your previous build'),top.length?h('div',{class:'ux-delta-list'},top.map(k=>h('div',{class:'ux-delta-row'},el('span',null,LIVE_NAMES[k]),el('strong',liveClass(m[k]-a[k]),liveDelta(k,m[k]-a[k]))))):el('p','ux-empty','Make a change to see its impact.'),...(keys.length?[liveHint(a,m)]:[]),compareActions(),uxButton('View full comparison'+(keys.length>5?' ('+keys.length+')':''),()=>navigate('compare',true),'fx-chip ux-full-link'));
  }

  function liveValid(r,d){return !r.dead&&r.used<=r.budget&&r.tree<=Math.min(KS_MAX_LEVEL,d.level)+(d.tree.bonus||0);}
  function liveTreeImpact(n,ids,remove){var d=advCopy(B),old=advMetrics(R),set=new Set(ids);d.tree.alloc=remove?d.tree.alloc.filter(id=>!set.has(id)):Array.from(new Set(d.tree.alloc.concat(ids)));try{var r=advEvaluate(d),cost=ids.length;return h('div',{class:'live-impact'},el('span','fx-small',(remove?'Remove ':'Allocate ')+cost+' point(s) · predicted change'),liveCompact(old,r.m,['dps','crit','hp','barrier','armor','sustain']),liveHint(old,r.m));}catch(e){return el('p','fx-small','Numerical preview unavailable.');}}
  function renderDevSummary(){if(!devSummary||!devSummary.isConnected)return;var m=advMetrics(R);var learned=R.ctx.plans.filter(p=>p.rank&&!p.sp.via).length;devSummary.replaceChildren(h('div',null,el('span','ux-eyebrow','BUILD FOCUS'),el('strong',null,goals[liveState.goal].name)),h('div',null,el('span','fx-small','Learned skills'),el('strong',null,learned)),h('div',null,el('span','fx-small','Skill points left'),el('strong',R.spellUsed>R.spellBudget?'adv-down':'',R.spellBudget-R.spellUsed)),h('div',null,el('span','fx-small','Passive points left'),el('strong',treeLeft()<0?'adv-down':'',treeLeft())),h('div',null,el('span','fx-small','Net mana/s'),el('strong',m.sustain<0?'adv-down':'',fmtNum(m.sustain,1))));}
  function renderDevelopment(target){devSummary=h('section',{class:'ux-dev-summary','aria-label':'Development summary'});target.append(devSummary);renderDevSummary();var wrap=h('div',{class:'lab-columns'}),left=h('section',{class:'lab-pane'}),right=h('section',{class:'lab-pane lab-passive'});skillHost=h('div',{class:'lab-skill-host'});left.appendChild(h('div',{class:'lab-section-head'},el('span','inv-kicker','CLASS ABILITIES'),el('h2',null,'Skill Tree')));left.appendChild(skillHost);right.appendChild(h('div',{class:'lab-section-head'},el('span','inv-kicker','CONNECTED PASSIVES'),el('h2',null,'Passive Tree')));wrap.append(left,right);target.appendChild(wrap);renderLabSkills();renderTree(right);}
  function renderLabSkills(){if(!skillHost||!skillHost.isConnected)return;var base=advMetrics(R),plans=R.ctx.plans.filter(p=>!p.sp.via),remaining=R.spellBudget-R.spellUsed;var selected=plans.find(p=>p.sp.id===liveState.selected)||plans[0];if(!selected)return;liveState.selected=selected.sp.id;
    var detail=h('div',{class:'lab-skill-detail'}),preview=h('div',{class:'lab-skill-preview','aria-live':'polite'},el('p','fx-small','Preview a rank or talent to see its impact on the entire build.'));
    function proposal(mut,title){var d=advCopy(B);mut(d);try{var r=advEvaluate(d);if(!liveValid(r,d)||!advSpellValid(d)){preview.replaceChildren(el('p','inv-warning','This change exceeds a point budget or removes a required skill.'));return;}preview.replaceChildren(el('strong',null,title),liveCompact(base,r.m,['dps','spell','crit','hp','barrier','armor','sustain']),liveHint(base,r.m),h('button',{class:'fx-chip adv-primary',type:'button',onclick:function(){B=d;changed();}},'Apply change'));preview.scrollIntoView({block:'nearest'});}catch(e){preview.replaceChildren(el('p','inv-warning','Unable to calculate this change.'));}}
    var p=selected,sp=p.sp,sel=B.spells[sp.id]||{},rank=sel.rank||0,maxRank=sp.level.filter(l=>l<=B.level).length;function rankChange(n){proposal(function(d){var v=d.spells[sp.id]||(d.spells[sp.id]={rank:0,tal:[]});v.rank=n;if(!n)v.tal=[];if(n>rank)v.on=true;},sp.name+' · Rank '+n);}
    var grid=h('div',{class:'lab-skill-grid'},plans.map(function(q){var v=B.spells[q.sp.id]||{},on=q.sp.id===sp.id;return h('button',{class:'lab-skill'+(on?' is-selected':'')+(q.avail?'':' is-locked'),type:'button','aria-pressed':on,onclick:function(){liveState.selected=q.sp.id;renderLabSkills();}},iconSprite(IMG+'spell-icons.webp',D.icons[q.sp.id],D.spellAtlasCols,40),el('strong',null,q.sp.name),el('small','fx-muted',(v.rank||0)+' / '+q.sp.level.length+' · Lv '+q.sp.level[0]));}));
    detail.appendChild(h('div',{class:'lab-selected-head'},iconSprite(IMG+'spell-icons.webp',D.icons[sp.id],D.spellAtlasCols,48),h('div',null,el('h3',null,sp.name),el('span','fx-small','Rank '+rank+' · '+(p.on&&rank?big((p.rate||0)*(p.dpc||0)+(p.extraDps||0)):0)+' modeled DPS'))));
    if(D.texts[sp.id])detail.appendChild(h('p',{class:'fx-small'},markup(D.texts[sp.id])));
    detail.appendChild(h('div',{class:'fx-chips'},h('button',{type:'button',class:'fx-chip',disabled:rank<=0,onclick:()=>rankChange(rank-1)},'− Rank'),h('button',{type:'button',class:'fx-chip',disabled:rank>=maxRank||remaining<=0,onclick:()=>rankChange(rank+1)},'+ Rank'),rank?h('button',{type:'button',class:'fx-chip',onclick:()=>proposal(d=>{d.spells[sp.id].on=sel.on===false;},sel.on===false?'Enable in rotation':'Disable in rotation')},sel.on===false?'Enable rotation':'Disable rotation'):null));
    detail.appendChild(preview);
    if(sp.talents.length)detail.appendChild(h('div',{class:'lab-talents'},el('span','inv-kicker','TALENTS · 1 POINT EACH'),sp.talents.map(function(t){var on=(sel.tal||[]).includes(t.name),need=(t.req||[]).filter(n=>{var other=S.spells.find(x=>x.voc===B.cls&&x.name===n);return other&&!(B.spells[other.id]||{}).rank;});return h('div',{class:'lab-talent'+(on?' is-learned':'')},h('div',null,el('strong',null,t.name),el('small','fx-muted','Lv '+t.level+(need.length?' · Requires '+need.join(', '):'')),h('details',{class:'ux-talent-details'},h('summary',null,'Talent effect'),h('p',{class:'fx-small'},markup(talentText(t,t.desc||''))))),h('button',{type:'button',class:'fx-chip',disabled:!rank||(!on&&(t.level>B.level||remaining<=0||need.length>0)),onclick:()=>proposal(d=>{var v=d.spells[sp.id];v.tal=(v.tal||[]).filter(n=>n!==t.name);if(!on)v.tal.push(t.name);},(on?'Remove ':'Learn ')+t.name)},on?'−':'+'));})));
    var visualHost=el('div','ra-st-planner-host');
    skillHost.replaceChildren(visualHost,el('p','lab-budget',R.spellUsed+' / '+R.spellBudget+' spell points · '+remaining+' left'),grid,detail,el('p','fx-small','Class abilities and talents from the game data. Conditional effects and healing may not be reflected in DPS.'));
    var treeBuild=advCopy(B);smartMountTree(visualHost,treeBuild,function(n){liveState.selected=n.owner;renderLabSkills();var target=skillHost.querySelector('.lab-skill-detail');if(target)target.scrollIntoView({block:'start'});});smartMark();
  }
  function liveNearby(base){var ts=R.ts,left=treeLeft();if(!ts||ts.dead||left<=0)return [];var prev=new Map(),dist=new Map(),queue=[ts.start].concat(Array.from(ts.live));queue.forEach(id=>{prev.set(id,null);dist.set(id,0);});var out=[];
    for(var i=0;i<queue.length;i++){var n=ts.M.get(queue[i]);if(!n||dist.get(n.id)>=8)continue;(n.adj||[]).forEach(id=>{var v=ts.M.get(id);if(!v||v.kind==='start'||prev.has(id))return;prev.set(id,n.id);dist.set(id,dist.get(n.id)+1);queue.push(id);});}
    queue.forEach(id=>{var distance=dist.get(id),n=ts.M.get(id);if(!distance||distance>left||!(distance===1||n.kind==='big'))return;var path=[],x=id;while(prev.get(x)!=null){path.push(x);x=prev.get(x);}var d=advCopy(base);d.tree.alloc=Array.from(new Set(d.tree.alloc.concat(path.reverse())));var art=KS.nodes.find(a=>a.id===id);out.push({build:d,title:n.name||(art&&art.n)||(art&&art.a&&art.a.join(' / '))||'Passive #'+id,cost:path.length,kind:'passive',node:id});});return out.sort((a,b)=>a.cost-b.cost||a.node-b.node).slice(0,40);
  }
  /* Adaptive Intelligence 6.0 — transient advice, never writes the build during a scan. */
  var smart={serial:0,timer:null,key:'',rows:[],unlocks:[],last:null,progress:'',reviewed:new Set(),checked:0,total:0,failed:0,done:false,levelEvent:null};
  function smartKey(){return liveState.goal+'|'+JSON.stringify(goals[liveState.goal].w)+'|'+JSON.stringify(B);}
  function smartSlot(k){return SLOT_LABEL[k]+(k==='ring1'?' I':k==='ring2'?' II':'');}
  function smartValidRows(){return smart.key===smartKey()?smart.rows:[];}
  function smartTop(kind,slot){return smartValidRows().filter(x=>x.kind===kind&&(!slot||x.slot===slot)).sort((a,b)=>b.score-a.score);}
  function smartPreview(x){var previewKey=x.key;if(previewKey!==smartKey())return;smart.reviewed.add(x.kind+'|'+(x.slot||''));if(x.kind==='gear'){navigate('gear',true);inventorySlot=x.slot;renderBody();openPicker(x.slot,{id:x.item,q:x.quality,smart:true});return;}smartPaint();var before=advMetrics(R);var d=h('dialog',{class:'inv-dialog smart-dialog','aria-label':'Preview suggested change'});var note=h('p',{class:'fx-small'},'Your build remains unchanged until you apply. Model estimates may omit conditional effects.');var close=()=>d.close();d.append(h('div',{class:'inv-dialog-top'},h('div',null,el('span','inv-kicker','LIVE BUILD ADVISOR'),el('h2',null,x.title)),uxButton('Close',close)),el('p','fx-muted',x.sub||''),el('p','smart-positive','Improves '+goals[liveState.goal].name+' in the current model.'),h('details',{class:'ux-disclosure'},h('summary',null,'View calculated trade-offs'),liveCompact(before,x.m,['dps','crit','pool','armor','sustain'])),note,h('div',{class:'inv-dialog-foot'},uxButton('Cancel',close),uxButton('Apply change',()=>{if(previewKey!==smartKey()){close();return;}advisor.undo=advCopy(B);B=advCopy(x.build);advisor.after=JSON.stringify(B);close();changed();setNotice('Applied '+x.title+'. Undo is available in Build Advisor.');},'fx-chip adv-primary')));d.addEventListener('close',()=>d.remove());document.body.append(d);d.showModal();}
  function smartMark(){if(!root)return;var rows=smartValidRows();var groups={gear:'gear',development:'skill',runes:'rune'};Object.keys(groups).forEach(tab=>{var b=root.querySelector('#bp-tab-'+tab);if(!b)return;var n=tab==='development'?rows.filter(x=>x.kind==='skill'||x.kind==='passive').length:tab==='runes'?rows.filter(x=>x.kind==='rune'||x.kind==='word').length: new Set(rows.filter(x=>x.kind==='gear').map(x=>x.slot)).size;var old=b.querySelector('.smart-dot');if(old)old.remove();b.classList.toggle('smart-nav-ready',n>0);if(n)b.append(el('span','smart-dot','✦'));});
    Object.keys(SLOT_LABEL).forEach(k=>{var b=root.querySelector('.inv-slot.inv-'+k);if(!b)return;var x=smartTop('gear',k)[0],jewel=smartTop('jewel',k)[0],fresh=smart.unlocks.some(u=>u.slot===k);var old=b.querySelector('.smart-slot-tag');if(old)old.remove();b.classList.toggle('smart-upgrade',!!(x||jewel));b.classList.toggle('smart-fresh',!!(x||jewel)&&!smart.reviewed.has('gear|'+k));b.classList.toggle('smart-unlocked',!x&&!jewel&&fresh);if(x||jewel||fresh)b.append(el('span','smart-slot-tag',x?'✦ Upgrade':jewel?'✦ Jewel':'New options'));});
    root.querySelectorAll('.lab-skill').forEach(b=>{var n=b.querySelector('strong')?.textContent;var yes=rows.some(x=>x.kind==='skill'&&x.ownerName===n);b.classList.toggle('smart-upgrade',yes);});
    root.querySelectorAll('.bp-rune').forEach((b,i)=>b.classList.toggle('smart-upgrade',rows.some(x=>(x.kind==='rune'&&x.slot===String(i))||(x.kind==='word'&&Number(x.slot)===Math.floor(i/5)))));
  }
  function smartPaint(){if(!tipPanel)return;var rows=smartValidRows(),goal=goals[liveState.goal],gear=rows.filter(x=>x.kind==='gear').sort((a,b)=>b.score-a.score);var slots=[...new Set(gear.map(x=>x.slot))];var groups=[['Equipment',slots.map(k=>gear.find(x=>x.slot===k)).slice(0,3)],['Spells & talents',smartTop('skill').slice(0,3)],['Passive tree',smartTop('passive').slice(0,2)],['Runes & runewords',rows.filter(x=>x.kind==='rune'||x.kind==='word').sort((a,b)=>b.score-a.score).slice(0,2)],['Jewels',smartTop('jewel').slice(0,2)]];
    var status=el('p','smart-status',smart.progress||'Waiting for build…');status.setAttribute('role','status');tipPanel.replaceChildren(el('span','ux-eyebrow','ADAPTIVE INTELLIGENCE · LIVE'),el('h3',null,goal.name),status);var conflicts=[];Object.entries(B.equip).forEach(([k,e])=>{var it=byId.get(e.id);if(it&&(!E.fitsVoc(it,B.cls)||(+it.level||0)>B.level))conflicts.push(smartSlot(k)+': class or level requirement not met');});if(R.spellUsed>R.spellBudget)conflicts.push('Spell point budget exceeded');if(treeLeft()<0||R.ts?.dead)conflicts.push('Review passive tree requirements');if(conflicts.length){var w=h('details',{class:'smart-conflict'},h('summary',null,'⚠ Build requirements to review'));conflicts.forEach(t=>w.append(el('p','fx-small',t)));tipPanel.append(w);}
    if(smart.unlocks.length){var d=h('details',{class:'smart-unlock-note'},h('summary',null,'✦ New at level '+B.level+' · '+smart.unlocks.length+' unlocked options'),el('p','fx-small','Newly available does not necessarily mean stronger.'));smart.unlocks.slice(0,12).forEach(u=>d.append(el('p','fx-small',u.title)));if(smart.unlocks.length>12)d.append(el('p','fx-small','More in the existing equipment / skill library.'));tipPanel.append(d);}
    groups.forEach(([label,arr])=>{if(!arr.length)return;var section=h('section',{class:'smart-group'},el('h4',null,label));arr.forEach(x=>{var caption=x.kind==='gear'?smartSlot(x.slot)+(x.newly?' · Newly available':''):x.kind==='skill'?x.ownerName:x.kind==='rune'?'Rune slot '+(+x.slot+1):x.kind==='word'?'Rune row '+(+x.slot+1):x.kind==='jewel'?'Socket upgrade':'Connected passive path';section.append(h('button',{type:'button',class:'smart-rec',onclick:()=>smartPreview(x)},x.pic?x.pic():null,h('span',null,el('small',null,caption),el('strong',null,x.title),el('small','smart-positive',x.kind==='gear'?'Preview item →':'Preview change →'))));});tipPanel.append(section);});
    if(smart.done&&!rows.length)tipPanel.append(el('p','fx-small','No positive legal change found in this scan. Try a different goal or correct unmet requirements.'));
    if(smart.done)tipPanel.append(el('p','ux-footnote','Compared '+smart.checked+' local options · '+smart.failed+' skipped calculation errors. Common equipment quality; bounded rune and jewel scan; not a global optimum.'),el('p','fx-small','Each suggestion is an independent change. Apply one to recalculate the rest.'));
    tipPanel.append(uxButton('Open detailed Advisor',()=>navigate('advisor',true),'fx-chip ux-full-link'));smartMark();
    if(smartBanner){var ev=smart.levelEvent;smartBanner.hidden=!ev||ev.dismissed;if(ev&&!ev.dismissed){var fresh=gear.filter(x=>x.newly),freshSlots=new Set(fresh.map(x=>x.slot));smartBanner.replaceChildren(el('span','smart-banner-icon','✦'),h('div',{class:'smart-banner-copy'},el('strong',null,'Level '+ev.level+' reached'),el('span',null,!smart.done?'Checking new opportunities…':freshSlots.size?freshSlots.size+' equipment slot'+(freshSlots.size===1?'':'s')+' with newly available upgrades':smart.unlocks.length?smart.unlocks.length+' new level options · review recommendations':'No new level-locked items found; current upgrades still checked')),uxButton('Review upgrades',()=>{if(ui.wide){ui.wide=false;workspace.classList.remove('ux-wide');expandButton.textContent='Focus mode';expandButton.setAttribute('aria-pressed','false');}if(freshSlots.size)navigate('gear',true);else tipPanel.scrollIntoView({block:'start'});},'fx-chip'),h('button',{type:'button',class:'fx-chip smart-dismiss','aria-label':'Dismiss level notification',onclick:()=>{ev.dismissed=true;smartBanner.hidden=true;}},'×'));}}

  }
  function smartUnlocks(base,old){if(!old||old.cls!==base.cls||old.level>=base.level)return [];var out=[],seen=new Set();sync();Object.keys(SLOT_LABEL).filter(k=>k!=='ammo'||E.ammoNeed(S,byId)).forEach(k=>E.candidates(S,byId,k).forEach(it=>{if(E.fitsVoc(it,base.cls)&&it.level>old.level&&it.level<=base.level&&!seen.has(k+'|'+it.id)){seen.add(k+'|'+it.id);out.push({slot:k,title:smartSlot(k)+': '+it.name});}}));S.spells.filter(sp=>sp.voc===base.cls&&!sp.via).forEach(sp=>{if(sp.level.some(l=>l>old.level&&l<=base.level))out.push({title:sp.name+' — rank level requirement reached'});sp.talents.filter(t=>t.level>old.level&&t.level<=base.level).forEach(t=>out.push({title:t.name+' — level requirement reached'}));});for(var i=0;i<10;i++)if((i+1)*5>old.level&&(i+1)*5<=base.level)out.push({title:'Rune slot '+(i+1)+' unlocked'});return out;}
  function smartExtra(base){var out=[],add=(kind,slot,title,sub,edit,pic)=>{var d=advCopy(base);edit(d);if(JSON.stringify(d)!==JSON.stringify(base))out.push({kind,slot:String(slot),title,sub,build:d,pic});};
    function legalRunes(d){var counts=new Map();return d.runes.every((r,i)=>!r||(d.level>=(i+1)*5&&counts.set(r.id,(counts.get(r.id)||0)+1).get(r.id)<=5));}
    // Bounded quick scan: two slots (prefer empty slots), both unlocked word rows, first eligible jewel socket.
    var open=base.runes.map((r,i)=>i).filter(i=>base.level>=(i+1)*5).sort((a,b)=>Number(!!base.runes[a])-Number(!!base.runes[b])||a-b).slice(0,2);
    open.forEach(i=>{var q=DEFAULT_QUALITY;D.runes.filter(r=>r.id!==base.runes[i]?.id&&r.q[BBQ[q]]?.length).forEach(r=>add('rune',i,r.name,'Replace rune in slot '+(i+1)+' at '+QUALITY[q]+' quality.',d=>d.runes[i]={id:r.id,q},()=>icon(r.id,32)));});
    [0,1].filter(row=>base.level>=(row+1)*25).forEach(row=>{var map=new Map(D.runes.map(r=>[r.word,r]));D.runewords.forEach(w=>{var rs=w.name.split(' ').map(p=>map.get(p));if(rs.length!==5||rs.some((r,j)=>!r||!r.q[BBQ[base.runes[row*5+j]?.id===r.id?base.runes[row*5+j].q:DEFAULT_QUALITY]]?.length))return;var other=base.runes.slice((1-row)*5,(1-row)*5+5).map(r=>r&&runeById.get(r.id)?.word).join(' ');if(other===w.name)return;add('word',row,w.name,'Replace all five runes in row '+(row+1)+', new runes at Common quality.',d=>rs.forEach((r,j)=>d.runes[row*5+j]={id:r.id,q:base.runes[row*5+j]?.id===r.id?base.runes[row*5+j].q:DEFAULT_QUALITY}),()=>icon(rs[0].id,32));});});
    var legal=out.filter(c=>legalRunes(c.build));out=legal;
    var slot=Object.keys(base.equip).find(k=>base.equip[k].sockets>0&&k!=='ammo'&&!(base.equip[k].jewels||[])[0])||Object.keys(base.equip).find(k=>base.equip[k].sockets>0&&k!=='ammo');if(slot){var j=base.equip[slot].jewels?.[0],lv=j?.level||Math.min(150,base.level);var defs=j?D.jewels.filter(d=>d.id===j.id):D.jewels.filter(d=>d.tier===1);var count=0;defs.forEach(def=>def.pool.forEach((p,i)=>{if(count>=60||p[3]>lv||(j&&j.attrs.includes(i)))return;count++;add('jewel',slot,def.name+' · '+label(p[0],p[1]||(TYPED_BY_JEWEL[p[0]]?def.el:null),jewelValue({level:lv},p)),smartSlot(slot)+' · socket 1; '+(j?'replace first attribute, preserve others':'new tier-one jewel')+'.',d=>{var x=d.equip[slot];x.jewels=x.jewels||[];x.jewels[0]={id:def.id,level:lv,attrs:j?[i,...j.attrs.slice(1)]:[i]};},()=>icon(def.id,32));}));}return out;
  }
  function scheduleTips(){if(!tipPanel)return;clearTimeout(smart.timer);var run=++smart.serial,key=smartKey(),base=advCopy(B),goal=goals[liveState.goal],metric=advMetrics(R),old=smart.last;smart.last={cls:base.cls,level:base.level};if(old&&(old.cls!==base.cls||old.level>base.level)){smart.unlocks=[];smart.levelEvent=null;}if(old&&old.cls===base.cls&&old.level<base.level){smart.unlocks=smartUnlocks(base,old);smart.levelEvent={level:base.level,dismissed:false};}if(smart.key!==key){smart.reviewed.clear();smart.rows=[];}smart.key=key;smart.done=false;smart.checked=0;smart.failed=0;smart.progress='Checking your build…';smartPaint();if(ui.tab==='development'||ui.tab==='spells')smartTreeRefresh();smart.timer=setTimeout(async()=>{try{var req=await import('./spell-requirements.js?v=1.5');if(run!==smart.serial||key!==smartKey())return;var baseErrors=req.checkRawRequirements(D.seed,base);var groups=[[],[],[]];
      advGear(base,String(DEFAULT_QUALITY)).forEach(c=>{var slot=Object.keys(SLOT_LABEL).find(k=>JSON.stringify(base.equip[k])!==JSON.stringify(c.build.equip[k]));if(!slot)return;var item=c.build.equip[slot],it=byId.get(item.id);if(slot==='ammo'&&it.ammo!==E.ammoNeed(S,byId))return;groups[0].push({...c,kind:'gear',slot,item:item.id,quality:item.q,newly:smart.unlocks.some(u=>u.slot===slot&&u.title===smartSlot(slot)+': '+it.name)});});
      var sp=advSpellChanges(base);sp.add.forEach(a=>{var d=advCopy(base);a.apply(d);if(advSpellValid(d)&&req.checkRawRequirements(D.seed,d).length===0){groups[1].push({build:d,title:a.title,sub:a.sub,pic:a.pic,kind:'skill',ownerName:S.spells.find(s=>s.id===a.id)?.name});}});liveNearby(base).forEach(c=>groups[1].push({...c,kind:'passive'}));groups[2]=smartExtra(base);
      smart.total=groups.reduce((n,g)=>n+g.length,0);smart.rows=[];var labels=['equipment','skills and passive tree','runes and jewels'];
      for(var gi=0;gi<groups.length;gi++){var chunk=groups[gi],start=performance.now();for(var c of chunk){if(run!==smart.serial||key!==smartKey())return;try{var r=advEvaluate(c.build);var score=advScore(r.m,metric,goal);if(Number.isFinite(score)&&score>.005&&liveValid(r,c.build)){var x={...c,m:r.m,score,key};smart.rows.push(x);}}catch(e){smart.failed++;}smart.checked++;if(performance.now()-start>18){smart.progress='Reviewing '+labels[gi]+' · '+smart.checked+' / '+smart.total;await new Promise(r=>setTimeout(r,0));start=performance.now();}}if(run!==smart.serial||key!==smartKey())return;smart.progress='Reviewed '+labels[gi]+'; checking remaining options…';smartPaint();}
      smart.done=true;smart.progress='Recommendations up to date';if(baseErrors.length)smart.progress+=' · review existing spell requirements';smartPaint();if(ui.tab==='development'||ui.tab==='spells')smartTreeRefresh();
    }catch(e){if(run===smart.serial){smart.progress='Live scan unavailable: '+e.message;smart.done=true;smartPaint();}console.error(e);}},220);}
  function smartTreeRefresh(){if(ui.tab==='spells'){var v=body.querySelector('.ra-st-planner-host');if(v)smartMountTree(v,advCopy(B),function(n){ui.open['sp:'+n.owner]=true;renderBody();document.getElementById('bp-sp-'+n.owner)?.scrollIntoView({block:'start'});});return;}if(ui.tab==='development'&&skillHost?.isConnected){var host=skillHost.querySelector('.ra-st-planner-host');if(host)smartMountTree(host,advCopy(B),function(n){liveState.selected=n.owner;renderLabSkills();skillHost.querySelector('.lab-skill-detail')?.scrollIntoView({block:'start'});});}}
  function smartMountTree(host,build,onEdit){var proposal=smartTop('skill')[0]?.build||null;import('./visual-spell-tree.js?v=1.5').then(m=>{if(host.isConnected)m.mountSpellTree(host,{build,proposal,onEdit});}).catch(()=>{host.textContent='Visual tree unavailable; existing editor remains available.';});}

  /* ---------- equipment ---------- */
  var inventorySlot = "armor";
  var inventorySymbols = {neck:"◇",head:"♜",lhand:"⚔",armor:"▣",rhand:"⛨",ring1:"○",ring2:"○",legs:"▥",feet:"⌑",ammo:"➶"};
  function renderGear(target) {
    var count = Object.keys(SLOT_LABEL).filter(function(k){return B.equip[k] && byId.has(B.equip[k].id);}).length;
    var board = h("div", {class:"inv-board"});
    var portrait = PORTRAITS[START_OF[B.cls]];
    board.appendChild(h("div", {class:"inv-portrait"}, portrait ? h("img", {src:portrait.src,alt:"",onerror:function(e){e.target.hidden=true;}}) : null,
      h("div", {class:"inv-character"}, el("span","inv-kicker",START_OF[B.cls]||""),el("strong",null,className(B.cls)),el("span","fx-small","Level "+B.level))));
    Object.keys(SLOT_LABEL).forEach(function(k){
      var e=B.equip[k], it=e&&byId.get(e.id), name=it?it.name:"Empty slot";
      var button=h("button",{type:"button",class:"inv-slot inv-"+k+(inventorySlot===k?" is-selected":""),style:"--rarity:"+(it?QCOL[e.q]:"#486279"),title:SLOT_LABEL[k]+": "+name+" — choose item", "aria-label":"Choose "+SLOT_LABEL[k]+(k==='ring1'?' 1':k==='ring2'?' 2':'')+": "+name,onclick:function(){smart.reviewed.add('gear|'+k);inventorySlot=k;renderBody();openPicker(k);}},
        el("span","inv-slot-label",SLOT_LABEL[k]+(k==='ring1'?' I':k==='ring2'?' II':'')),h("span",{class:"inv-slot-icon"},it?icon(it.id,48):el("span","inv-empty-icon",inventorySymbols[k])),el("span","inv-slot-name",it?it.name:"+ Choose"));
      board.appendChild(button);
    });
    var details=h("section",{class:"inv-details"},h("div",{class:"inv-detail-top"},el("span","inv-kicker","SELECTED SLOT"),el("span","fx-small","Quality · sockets · jewels")),
      h("div",{class:"inv-select-row"},h("label",{class:"fx-field"},el("span","fx-field-label","Inspect slot"),h("select",{class:"fx-select", "aria-label":"Inspect equipment slot",onchange:function(e){inventorySlot=e.target.value;ui.panel=null;renderBody();}},Object.keys(SLOT_LABEL).map(function(k){return h("option",{value:k,selected:k===inventorySlot,text:SLOT_LABEL[k]+(k==='ring1'?' I':k==='ring2'?' II':'')});})))),slotCard(inventorySlot));
    target.appendChild(h("div",{class:"inv-layout"},h("section",{class:"inv-main"},h("div",{class:"inv-heading"},h("div",null,el("span","inv-kicker","CHARACTER EQUIPMENT"),el("h2",null,"Inventory")),el("span","inv-count",count+" / 10 equipped")),board,el("p","fx-small","Click a slot to browse compatible items. Inspect a slot to edit its quality and jewels.")),details));
    if(ui.panel){target.appendChild(ui.panel());}smartMark();
    var sets = activeSets();
    if (sets.length) {
      target.appendChild(h("h3", { class: "fx-h3", text: "Sets" }));
      target.appendChild(h("div", { class: "bp-sets" }, sets.map(function (s) {
        return h("div", { class: "fx-card" }, h("strong", { class: "fx-tip-title", text: s.set.name + " (" + s.n + " of " + s.set.items.length + ")" }),
          h("ul", { class: "fx-list" }, s.set.b.map(function (b) { return h("li", { class: b[0] <= s.n ? "is-on" : "fx-muted", text: b[0] + " pieces: " + label(b[1], b[2], b[3]) }); })));
      })));
    }
  }

  function slotCard(k) {
    var e = B.equip[k], it = e && byId.get(e.id);
    var card = h("div", { class: "bp-slot" + (it ? "" : " is-empty") });
    card.appendChild(el("span", "fx-field-label", SLOT_LABEL[k]));
    if (k === "ammo" && !E.ammoNeed(S, byId) && !it) {
      card.appendChild(el("p", "fx-muted fx-small", "Only for weapons using ammunition."));
      return card;
    }
    if (!it) {
      card.appendChild(h("button", { type: "button", class: "fx-chip", id: "bp-pick-" + k, onclick: function () { openPicker(k); } }, "Choose item"));
      return card;
    }
    card.appendChild(h("div", { class: "bp-item-head" }, icon(it.id, 32),
      h("button", { type: "button", class: "bp-item-name", id: "bp-pick-" + k, style: "color:" + QCOL[e.q], title: "Change item", onclick: function () { openPicker(k); } }, it.name)));
    card.appendChild(el("span", "bp-item-meta", ["Tier " + (it.tier || 0), it.level ? "level " + it.level : null, it.level > B.level ? "needs level " + it.level : null].filter(Boolean).join(" · ")));
    if (it.level > B.level) { card.classList.add("is-warn"); }
    var qSel = h("select", { id: "bp-q-" + k, class: "fx-select bp-mini", "aria-label": SLOT_LABEL[k] + " quality" }, QUALITY.map(function (q, i) { return h("option", { value: String(i), text: q, selected: i === e.q }); }));
    qSel.addEventListener("change", function () {
      e.q = +qSel.value;
      var rg = socketRange(it, e.q, k);
      e.sockets = Math.max(rg[0], Math.min(rg[1], e.sockets));
      changed();
    });
    var row = h("div", { class: "bp-slot-row" }, qSel);
    var rg = socketRange(it, e.q, k);
    if (rg[1] > 0) {
      var sSel = h("select", { id: "bp-s-" + k, class: "fx-select bp-mini", "aria-label": SLOT_LABEL[k] + " sockets" });
      for (var n = 0; n <= rg[1]; n += 1) { sSel.appendChild(h("option", { value: String(n), text: n + (n === 1 ? " socket" : " sockets"), selected: n === e.sockets })); }
      sSel.addEventListener("change", function () { e.sockets = +sSel.value; changed(); });
      row.appendChild(sSel);
    }
    card.appendChild(row);
    if (e.sockets > 0) {
      var socks = h("div", { class: "bp-sockets" });
      for (var i = 0; i < e.sockets; i += 1) {
        (function (i) {
          var j = (e.jewels || [])[i];
          socks.appendChild(h("button", { type: "button", class: "bp-socket" + (j ? " is-full" : ""), id: "bp-j-" + k + "-" + i, title: j ? jewelName(j) : "Add a jewel",
            onclick: function () { openJewel({ key: k, where: SLOT_LABEL[k] + ", socket " + (i + 1), get: function () { return (e.jewels || [])[i]; }, set: function (v) { e.jewels = e.jewels || []; e.jewels[i] = v; } }); } },
            j ? [icon(j.id, 18), jewelShort(j)] : "+ Jewel"));
        })(i);
      }
      card.appendChild(socks);
    }
    var lines = itemLines(it, e.q);
    var open = !!ui.open[k];
    card.appendChild(h("ul", { class: "fx-list bp-attrs" }, (open ? lines : lines.slice(0, 5)).map(function (l) { return h("li", { text: l }); })));
    var extra = [];
    if (lines.length > 5) { extra.push(h("button", { type: "button", class: "fx-link fx-small", id: "bp-more-" + k, onclick: function () { ui.open[k] = !open; renderBody(); } }, open ? "Show less" : "Show all " + lines.length)); }
    extra.push(h("button", { type: "button", class: "fx-link fx-small bp-remove", onclick: function () { delete B.equip[k]; changed(); } }, "Remove"));
    card.appendChild(h("div", { class: "bp-slot-foot" }, extra));
    return card;
  }
  function jewelShort(j) { var d = jewelById.get(j.id); return d ? d.name.replace(/ jewel$/i, "") + " " + roman(d.tier) : "Jewel"; }

  // Prepare a complete trial using the very same hand rules as the live planner.
  function inventoryTrial(k,id,q) {
    sync();
    var sim={equip:advCopy(S.equip)}, draft=advCopy(B), previous=B.equip[k];
    var note=E.equipItem(sim,byId,k,id);
    // Two-handed items selected from the off-hand are moved to the weapon slot.
    var actual=sim.equip[k]&&sim.equip[k].id===id?k:(sim.equip.lhand&&sim.equip.lhand.id===id?"lhand":k);
    Object.keys(SLOT_LABEL).forEach(function(slot){
      var e=sim.equip[slot], old=draft.equip[slot];
      if(!e){delete draft.equip[slot];return;}
      if(slot===actual){
        if(old&&old.id===id){old.q=q;var rg=socketRange(byId.get(id),q,slot);old.sockets=Math.max(rg[0],Math.min(rg[1],old.sockets));}
        else draft.equip[slot]=equipEntry(slot,id,q);
      }else if(!old||old.id!==e.id){draft.equip[slot]=equipEntry(slot,e.id, DEFAULT_QUALITY);}
    });
    var warnings=[];if(note)warnings.push(note);
    if(actual!==k)warnings.push("This item will occupy the weapon slot.");
    Object.keys(B.equip).forEach(function(slot){var old=B.equip[slot],next=draft.equip[slot];if(old&&(old.jewels||[]).some(Boolean)&&(!next||next.id!==old.id))warnings.push(SLOT_LABEL[slot]+": old jewels will be removed.");else if(old&&next&&old.id===next.id&&(old.jewels||[]).slice(next.sockets).some(Boolean))warnings.push(SLOT_LABEL[slot]+": jewels beyond the new socket count will be inactive.");});
    if(k==='ammo'&&!E.ammoNeed(sim,byId))warnings.push("No equipped weapon uses ammunition; this item will not contribute to damage.");
    return {draft:draft,actual:actual,note:warnings.join(" ")};
  }
  // Optional deep link from Item Codex. Preview only; apply remains the normal picker action.
  function openCodexPreview(){
    var params=new URLSearchParams(location.search);if(!params.has('previewItem'))return;
    var id=Number(params.get('previewItem')),it=byId.get(id),slot=params.get('slot'),q=QUALITY.indexOf(params.get('quality')==='Normal'?'Common':params.get('quality'));
    try{var url=new URL(location.href);['previewItem','slot','quality'].forEach(k=>url.searchParams.delete(k));history.replaceState(null,'',url);}catch(e){}
    navigate('gear',false);
    if(!Number.isSafeInteger(id)||!it){setNotice('Item is not available in this planner dataset.',true);return;}
    var slots=Object.keys(SLOT_LABEL).filter(k=>E.candidates(S,byId,k).some(x=>x.id===id));
    if(it.slot==='two')slots=slots.filter(k=>k==='lhand');
    if(!slots.length){setNotice('This item has no compatible equipment slot in your current build. Check ammunition and weapon type.',true);return;}
    if(!slots.includes(slot))slot=slots[0];inventorySlot=slot;renderBody();
    setNotice('Previewing '+it.name+' from Item Codex. Your equipment has not changed.');
    openPicker(slot,{id:id,q:q>=0?q:DEFAULT_QUALITY});
  }
  function openPicker(k,initial) {
    var oldDialog=document.getElementById("inv-picker");if(oldDialog)oldDialog.remove();
    var before=B.equip[k], current=before&&byId.get(before.id), base=advMetrics(R);
    var st={query:initial&&!initial.smart?norm(byId.get(initial.id).name):"",own:!initial||!!initial.smart,level:!initial||!!initial.smart,tier:"",sort:initial?.smart||smartTop("gear",k).length?"recommended":"tier",q:initial?initial.q:DEFAULT_QUALITY,id:initial?initial.id:current&&before.q===DEFAULT_QUALITY?current.id:null};
    var available=E.candidates(S,byId,k), dialog=h("dialog",{id:"inv-picker",class:"inv-dialog","aria-labelledby":"inv-picker-title"});
    var list=h("div",{class:"inv-list","aria-label":"Available items"}),preview=h("div",{class:"inv-preview","aria-live":"polite"}),num=el("span","fx-small",""),applyBtn=h("button",{type:"button",class:"fx-chip inv-equip",disabled:true},"Equip selected item");
    var rankNote=el("p","smart-rank-note","");
    var search=U.search("inv-search","Search "+SLOT_LABEL[k].toLowerCase()+"…",st.query,function(v){st.query=norm(v.trim());fill();});
    function select(label,values,val,cb){return h("label",{class:"fx-field"},el("span","fx-field-label",label),h("select",{class:"fx-select","aria-label":label,onchange:function(e){cb(e.target.value);}},values.map(function(v){return h("option",{value:String(v[0]),text:v[1],selected:String(v[0])===String(val)});})));}
    function check(label,key){return h("label",{class:"bp-check"},h("input",{type:"checkbox",checked:st[key],onchange:function(e){st[key]=e.target.checked;fill();}}),label);}
    function fill(){
      var scores=new Map(smartTop("gear",k).filter(x=>x.quality===st.q).map(x=>[x.item,x.score]));
      var candidates=available.filter(function(it){return (!st.own||E.fitsVoc(it,B.cls))&&(!st.level||(+it.level||0)<=B.level)&&(!st.tier||+it.tier===+st.tier)&&(!st.query||norm(it.name).includes(st.query));});
      candidates.sort(function(a,b){return st.sort==="recommended"?((scores.get(b.id)||0)-(scores.get(a.id)||0)||(+b.level||0)-(+a.level||0)||a.name.localeCompare(b.name)):st.sort==="name"?a.name.localeCompare(b.name):st.sort==="level"?(+b.level||0)-(+a.level||0)||a.name.localeCompare(b.name):(+b.tier||0)-(+a.tier||0)||(+b.level||0)-(+a.level||0)||a.name.localeCompare(b.name);});
      num.textContent=candidates.length+" items";rankNote.textContent=st.sort==="recommended"?(scores.size?"Best modeled alternatives for "+goals[liveState.goal].name+" at "+QUALITY[st.q]+" quality. Other items follow by level.":"Live rankings evaluate Common items. Choose Common for live recommendations, or scan a different quality in the detailed Advisor."):"";rankNote.hidden=st.sort!=="recommended";
      list.replaceChildren();if(!candidates.length)list.appendChild(el("p","fx-muted","No matching items. Change the filters."));
      candidates.forEach(function(it){var ok=E.fitsVoc(it,B.cls)&&(+it.level||0)<=B.level;
        list.appendChild(h("button",{type:"button",class:"inv-item"+(it.id===st.id?" is-picked":""),"aria-pressed":it.id===st.id?"true":"false",onclick:function(){st.id=it.id;Array.from(list.children).forEach(function(row){var picked=row.dataset.item===String(st.id);row.classList.toggle("is-picked",picked);row.setAttribute("aria-pressed",String(picked));});renderPreview();},"data-item":it.id},icon(it.id,36),h("span",{class:"inv-item-text"},el("strong",null,it.name),el("span","fx-small","Tier "+(it.tier||0)+" · Level "+(it.level||0)+(ok?"":" · Requirements not met"))),it.id===(before&&before.id)?el("span","inv-current","Equipped · "+QUALITY[before.q]):scores.has(it.id)?el("span","smart-item-tag","Recommended"):null));
      });
      if(st.id!==null&&!candidates.some(function(it){return it.id===st.id;}))st.id=null;
      renderPreview();
    }
    function renderPreview(){
      var it=st.id!==null&&byId.get(st.id);preview.replaceChildren();applyBtn.disabled=true;
      if(!it){preview.appendChild(el("p","fx-muted","Select an item to inspect its attributes and compare the build."));return;}
      var ok=E.fitsVoc(it,B.cls)&&(+it.level||0)<=B.level;
      preview.appendChild(h("div",{class:"inv-preview-head",style:"--rarity:"+QCOL[st.q]},icon(it.id,64),h("div",null,el("span","inv-kicker",QUALITY[st.q]),el("h3",null,it.name),el("span","fx-small","Tier "+(it.tier||0)+" · Level "+(it.level||0)))));
      preview.appendChild(el("div","fx-small",it.voc&&it.voc.length?it.voc.map(className).join(", "):"All classes"));
      preview.appendChild(h("a",{class:"fx-chip",href:"items.html?id="+encodeURIComponent(it.id)+"&quality="+encodeURIComponent(st.q===DEFAULT_QUALITY?"Normal":QUALITY[st.q])+"&view=sources",target:"_blank",rel:"noopener"},"Find item sources ↗"));
      preview.appendChild(h("ul",{class:"fx-list inv-preview-attrs"},itemLines(it,st.q).map(function(t){return el("li",null,t);}))); 
      if(!ok){preview.appendChild(el("p","inv-warning","Your class or level does not meet the requirements. Preview only."));return;}
      try{var trial=inventoryTrial(k,it.id,st.q), result=advEvaluate(trial.draft).m;
        var g=goals[liveState.goal],score=advScore(result,base,g),good=Object.keys(g.w).filter(k=>result[k]>base[k]+.00005).map(k=>advNames[k]||LIVE_NAMES[k]||k),trade=['dps','pool','armor','sustain'].filter(k=>result[k]<base[k]-.00005).map(k=>LIVE_NAMES[k]||advNames[k]);
        preview.appendChild(h('section',{class:'smart-impact '+(score>.005?'is-positive':score<-.005?'is-negative':'')},el('strong',null,score>.005?'Recommended for '+g.name:score<-.005?'Less suited to '+g.name:'No clear modeled improvement'),el('p','fx-small',good.length?'Improves '+good.join(', ')+'.':'No modeled improvement to the selected goal attributes.'),trade.length?el('p','fx-small','Trade-offs: lower '+trade.join(', ')+'.'):null));
        var rows=LIVE_KEYS.map(k=>[k,LIVE_NAMES[k]]),calc=h('details',{class:'ux-disclosure'},h('summary',null,'Detailed build impact'),el('span','fx-small',current?'Compared with '+current.name:'Compared with empty slot'));
        calc.append(h("div",{class:"inv-compare"},rows.map(function(r){var d=result[r[0]]-base[r[0]],v=Math.abs(d)<0.00001?0:d;return h("div",{class:"inv-compare-row"},el("span",null,r[1]),el("span","inv-compare-value",liveFormat(r[0],base[r[0]])+" → "+liveFormat(r[0],result[r[0]])),el("strong",v>0?"adv-up":v<0?"adv-down":"fx-muted",liveDelta(r[0],v)));})),liveHint(base,result));preview.appendChild(calc);
        if(before&&before.id===it.id&&before.q!==st.q)preview.appendChild(el("p","inv-warning","This changes the equipped item quality from "+QUALITY[before.q]+" to "+QUALITY[st.q]+". Apply only if intended."));
        if(trial.note)preview.appendChild(el("p","inv-warning",trial.note));
        applyBtn.disabled=false;
      }catch(err){preview.appendChild(el("p","inv-warning","Unable to calculate this comparison."));console.error(err);}
    }
    applyBtn.addEventListener("click",function(){if(applyBtn.disabled||st.id===null)return;var t=inventoryTrial(k,st.id,st.q);B=t.draft;inventorySlot=t.actual;ui.panel=null;dialog.close();setNotice(t.note||("Equipped "+byId.get(st.id).name+"."));changed();});
    dialog.addEventListener("close",function(){dialog.remove();var btn=body.querySelector(".inv-"+inventorySlot);if(btn)btn.focus({preventScroll:true});});
    dialog.addEventListener("click",function(e){if(e.target===dialog){var r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
    var tiers=Array.from(new Set(available.map(function(i){return +i.tier||0;}))).sort(function(a,b){return b-a;});
    dialog.appendChild(h("div",{class:"inv-dialog-top"},h("div",null,el("span","inv-kicker","EQUIPMENT LIBRARY"),h("h2",{id:"inv-picker-title",text:"Choose "+SLOT_LABEL[k]})),h("button",{type:"button",class:"fx-chip", "aria-label":"Close item picker",onclick:function(){dialog.close();}},"×")));
    dialog.appendChild(h("div",{class:"inv-filters"},search,select("Tier",[["","All tiers"]].concat(tiers.map(function(t){return [t,"Tier "+t];})),st.tier,function(v){st.tier=v;fill();}),select("Sort",[["recommended","Recommended for your goal"],["tier","Highest tier"],["level","Highest level"],["name","Name A–Z"]],st.sort,function(v){st.sort=v;fill();}),select("Quality",QUALITY.map(function(q,i){return [i,q];}),st.q,function(v){st.q=+v;fill();})));
    dialog.appendChild(h("div",{class:"inv-filter-checks"},check("My class","own"),check("My level","level"),num));dialog.appendChild(rankNote);
    dialog.appendChild(h("div",{class:"inv-dialog-body"},list,preview));
    dialog.appendChild(h("div",{class:"inv-dialog-foot"},el("span","fx-small","Preview does not change your build until you equip. Estimates exclude some conditional effects."),h("button",{type:"button",class:"fx-chip",onclick:function(){dialog.close();}},"Cancel"),applyBtn));
    document.body.appendChild(dialog);fill();dialog.showModal();search.focus();
  }

  /* ---------- jewel editor ---------- */
  function openJewel(slot) {
    ui.panelAt = slot.key;
    var cur = slot.get();
    var draft = cur ? JSON.parse(JSON.stringify(cur)) : { id: D.jewels[0].id, level: Math.min(KS_MAX_LEVEL, B.level), attrs: [] };
    ui.panel = function () {
      var def = jewelById.get(draft.id);
      var jSel = h("select", { id: "bp-jw-type", class: "fx-select" });
      var groups = {};
      D.jewels.forEach(function (j) { var g = j.name; if (!groups[g]) { groups[g] = h("optgroup", { label: g }); jSel.appendChild(groups[g]); } groups[g].appendChild(h("option", { value: String(j.id), text: j.name + " " + roman(j.tier) + " · " + j.tier + " attribute" + (j.tier > 1 ? "s" : ""), selected: j.id === draft.id })); });
      jSel.addEventListener("change", function () { draft.id = +jSel.value; draft.attrs = draft.attrs.slice(0, jewelById.get(draft.id).tier); renderBody(); });
      var lvl = h("input", { id: "bp-jw-level", class: "fx-search bp-num", type: "number", min: "1", max: String(KS_MAX_LEVEL), value: String(draft.level) });
      lvl.addEventListener("change", function () { draft.level = clamp(lvl.value, 1, KS_MAX_LEVEL); renderBody(); });
      var attrs = h("div", { class: "bp-jw-attrs" });
      for (var i = 0; i < def.tier; i += 1) {
        (function (i) {
          var s = h("select", { id: "bp-jw-a" + i, class: "fx-select bp-wide", "aria-label": "Attribute " + (i + 1) });
          s.appendChild(h("option", { value: "", text: "Choose attribute " + (i + 1) }));
          def.pool.forEach(function (p, pi) {
            var type = p[1] || (TYPED_BY_JEWEL[p[0]] ? def.el : null);
            var txt = label(p[0], type, jewelValue(draft, p)) + (p[3] > draft.level ? " (from jewel level " + p[3] + ")" : "");
            s.appendChild(h("option", { value: String(pi), text: txt, disabled: p[3] > draft.level, selected: draft.attrs[i] === pi }));
          });
          s.addEventListener("change", function () { draft.attrs[i] = s.value === "" ? undefined : +s.value; });
          attrs.appendChild(s);
        })(i);
      }
      return h("div", { class: "fx-card bp-panel" },
        h("button", { type: "button", class: "fx-close", "aria-label": "Close", onclick: function () { ui.panel = null; renderBody(); } }, "×"),
        h("h3", { class: "fx-h3 fx-icon-line" }, icon(draft.id, 32), "Jewel: " + slot.where),
        h("p", { class: "fx-muted fx-small", text: "A jewel rolls one attribute per tier from its list; the jewel's level decides which attributes it can roll and adds 1% to their values per level." }),
        h("div", { class: "fx-toolbar" },
          h("label", { class: "fx-field" }, el("span", "fx-field-label", "Jewel"), jSel),
          h("label", { class: "fx-field" }, el("span", "fx-field-label", "Jewel level"), lvl)),
        attrs,
        h("div", { class: "fx-chips" },
          h("button", { type: "button", class: "fx-chip is-on", onclick: function () {
            draft.attrs = draft.attrs.filter(function (a) { return a !== undefined && a !== null; });
            slot.set(cleanJewel(draft)); ui.panel = null; changed();
          } }, "Save jewel"),
          cur ? h("button", { type: "button", class: "fx-chip ks-remove", onclick: function () { slot.set(null); ui.panel = null; changed(); } }, "Remove jewel") : null));
    };
    renderBody();
    var p = body.querySelector(".bp-panel");
    if (p) { show(p); }
  }

  /* ---------- spells ---------- */
  var GROUP_ORDER = { attack: 0, offensive: 0, damage: 0, support: 1, buff: 1, healing: 2, passive: 3 };
  function renderSpells(target) {
    var visualHost=el('div','ra-st-planner-host'),treeBuild=advCopy(B);target.append(visualHost);
    smartMountTree(visualHost,treeBuild,function(n){ui.open['sp:'+n.owner]=true;renderBody();var b=document.getElementById('bp-sp-'+n.owner);if(b){b.scrollIntoView({block:'start'});b.focus({preventScroll:true});}});
    var c = R.ctx;
    var plans = c.plans.slice().sort(function (a, b) { return (a.avail > 0 ? 0 : 1) - (b.avail > 0 ? 0 : 1) || a.sp.level[0] - b.sp.level[0] || a.sp.name.localeCompare(b.sp.name); });
    target.appendChild(h("div", { class: "bp-spell-head" },
      h("p", { class: "fx-muted", text: "One spell point every 2 levels: " + R.spellBudget + " at level " + B.level + ". Each rank and each upgrade costs a point. Spells share a 2-second cooldown, so DPS counts how often each spell gets cast in your rotation." }),
      h("div", { class: "fx-chips" },
        h("button", { type: "button", class: "fx-chip", onclick: function () {
          fillSpells(); changed();
          var left = R.spellBudget - R.spellUsed;
          setNotice("Spell points spent for the most damage." + (left > 0 ? " " + left + " point" + (left > 1 ? "s are" : " is") + " left: more ranks or upgrades add no damage to this rotation, so place them where you like (healing, buffs, movement)." : ""));
        } }, "Spend points for damage"),
        h("button", { type: "button", class: "fx-chip", onclick: function () { B.spells = {}; changed(); } }, "Clear spells"))));
    var rows = [];
    var w = c.weapon;
    rows.push(h("tr", { class: "bp-auto" },
      h("td", null, h("span", { class: "bp-spell-name" }, h("span", null, el("strong", null, "Auto attack"), el("span", "fx-muted fx-small", w ? w.it.name + (c.wand ? ", casts its wand spell" : "") : "no weapon")))),
      el("td", null, ""), el("td", "fx-num", "–"), el("td", "fx-num", w ? fmtNum(1 / Math.max(0.01, c.rate), 2) + " s" : "–"),
      el("td", "fx-num", big((c.basicHit || 0) * (c.basicBf || 1))), el("td", "fx-num", fmtNum(c.rate || 0, 2)), h("td", { class: "fx-num" }, h("strong", { text: big(c.basicDps) }))));
    plans.forEach(function (p) {
      var sp = p.sp, sel = B.spells[sp.id] || {};
      var dps = p.on && p.rank ? (p.rate || 0) * (p.dpc || 0) + (p.extraDps || 0) : 0;
      var icon = D.icons[sp.id];
      var rankCell;
      if (sp.via) { rankCell = el("span", "fx-muted fx-small", p.rank ? "Rank " + p.rank + " (upgrade)" : "Needs its upgrade"); }
      else {
        rankCell = h("select", { id: "bp-r-" + sp.id, class: "fx-select bp-mini", "aria-label": sp.name + " rank" },
          h("option", { value: "0", text: p.avail ? "Not learned" : "Level " + sp.level[0] }),
          sp.level.map(function (L, k) { return h("option", { value: String(k + 1), text: "Rank " + (k + 1), disabled: L > B.level, selected: (sel.rank || 0) === k + 1 }); }));
        rankCell.addEventListener("change", function () { var s = B.spells[sp.id] = B.spells[sp.id] || {}; s.rank = +rankCell.value; if (!s.rank) { s.tal = []; } changed(); });
      }
      var open = !!ui.open["sp:" + sp.id];
      var nameBtn = h("button", { type: "button", class: "bp-spell-name fx-link-plain", id: "bp-sp-" + sp.id, "aria-expanded": open ? "true" : "false", onclick: function () { ui.open["sp:" + sp.id] = !open; renderBody(); } },
        icon !== undefined ? iconSprite(IMG + "spell-icons.webp", icon, D.spellAtlasCols, 28) : null,
        h("span", null, el("strong", null, sp.name), el("span", "fx-muted fx-small", [sp.group, (sp.el || []).filter(function (x) { return x !== "healing"; }).join("/")].filter(Boolean).join(" · ") + ((sel.tal || []).length ? " · " + sel.tal.length + " upgrade" + (sel.tal.length > 1 ? "s" : "") : ""))));
      var useBox = null;
      if (p.rank && !sp.via) {
        useBox = h("input", { type: "checkbox", id: "bp-on-" + sp.id, checked: !!p.on, "aria-label": "Use " + sp.name + " in the rotation" });
        useBox.addEventListener("change", function () { var s = B.spells[sp.id] = B.spells[sp.id] || {}; s.on = useBox.checked; changed(); });
      }
      rows.push(h("tr", { class: (p.avail ? "" : "is-locked") + (open ? " is-open" : "") },
        h("td", null, nameBtn), h("td", null, rankCell, useBox ? h("label", { class: "bp-check fx-small" }, useBox, " use") : null),
        el("td", "fx-num", p.rank ? fmtNum(p.mana, 0) : "–"), el("td", "fx-num", p.rank ? fmtNum(p.cd, 1) + " s" : "–"),
        el("td", "fx-num", p.rank && p.dpc ? big(p.dpc) : "–"), el("td", "fx-num", p.rank && p.on && p.dpc ? fmtNum(p.rate || 0, 2) : "–"),
        h("td", { class: "fx-num" }, dps ? h("strong", { text: big(dps) }) : "–")));
      if (open) { rows.push(h("tr", { class: "bp-spell-detail" }, h("td", { colspan: "7" }, spellDetail(sp, p, sel)))); }
    });
    target.appendChild(h("div", { class: "bp-table-wrap" }, h("table", { class: "fx-table bp-spells" },
      h("thead", null, h("tr", null, el("th", null, "Spell"), el("th", null, "Rank"), el("th", "fx-num", "Mana"), el("th", "fx-num", "Cooldown"), el("th", "fx-num", "Damage per cast"), el("th", "fx-num", "Casts per s"), el("th", "fx-num", "DPS"))),
      h("tbody", null, rows),
      h("tfoot", null, h("tr", null, h("td", { colspan: "6" }, el("strong", null, "Total: auto attacks " + big(c.basicDps) + " + spells " + big(c.spellDps))), h("td", { class: "fx-num" }, h("strong", { text: big(c.dps) })))))));
    var blind = plans.filter(function (p) { return !p.sp.via && /offensive|summon/.test(p.sp.group || "") && !(p.sp.parts || []).length; });
    if (blind.length) {
      target.appendChild(el("p", "fx-muted fx-small", "No damage numbers in the game files the planner reads for " + blind.map(function (p) { return p.sp.name; }).join(", ") + ", so they show \u2013 and add nothing to the DPS."));
    }
    if (c.manaNeed > 0) {
      target.appendChild(el("p", "fx-muted fx-small", "Your rotation uses " + fmtNum(c.manaNeed, 1) + " mana per second and you regenerate " + fmtNum(c.manaRegen, 1) + "." + (c.manaNeed > c.manaRegen ? " Your " + big(c.mana) + " mana lasts about " + fmtNum(c.manaLasts, 0) + " s at this pace." : "")));
    }
  }

  // an upgrade's text with its numbers: «0» is the first value list (one value, or one per rank)
  function talentText(t, txt) {
    return String(txt).replace(/«(\d+)»/g, function (m, i) {
      var v = (t.F || [])[+i], sym = (t.symbol || [])[+i] || "";
      if (!v || !v.length) { return "X"; }
      return "[v]" + v.map(function (x) { return fmtNum(+x) + sym; }).join("/") + "[/v]";
    });
  }

  function spellDetail(sp, p, sel) {
    var box = h("div", { class: "bp-spell-text" });
    var txt = D.texts[sp.id];
    if (txt) { box.appendChild(h("p", null, markup(txt))); }
    box.appendChild(el("p", "fx-muted fx-small", "Ranks unlock at level " + sp.level.join(", ") + "."));
    if (sp.talents && sp.talents.length) {
      box.appendChild(el("strong", "fx-field-label", "Upgrades (1 point each)"));
      box.appendChild(h("div", { class: "bp-upgrades" }, sp.talents.map(function (t) {
        var on = (sel.tal || []).indexOf(t.name) >= 0;
        var cb = h("input", { type: "checkbox", id: "bp-t-" + sp.id + "-" + t.name, checked: on, disabled: !p.rank || t.level > B.level });
        var need = (t.req || []).filter(function (name) { var o = S.spells.find(function (x) { return x.voc === sp.voc && x.name === name; }); return o && !(B.spells[o.id] && B.spells[o.id].rank > 0); });
        cb.addEventListener("change", function () {
          var s = B.spells[sp.id] = B.spells[sp.id] || { rank: 0 };
          s.tal = (s.tal || []).filter(function (n) { return n !== t.name; });
          if (cb.checked) { s.tal.push(t.name); }
          changed();
        });
        var ttxt = t.desc || "";
        return h("label", { class: "bp-upgrade" + (on ? " is-on" : "") }, cb,
          h("span", null, el("strong", null, t.name), el("span", "fx-muted fx-small", t.level > 1 ? " level " + t.level : ""),
            need.length ? el("span", "bp-spell-note", "Works with " + need.join(", ") + ", which you haven't learned") : null,
            ttxt ? h("span", { class: "bp-upgrade-text" }, markup(talentText(t, ttxt))) : null));
      })));
      if (!p.rank) { box.appendChild(el("p", "fx-muted fx-small", "Learn the spell to pick upgrades.")); }
    }
    return box;
  }

  /* ---------- keystones ---------- */
  function treeUsed() { return R && R.ts ? R.ts.live.size : 0; }
  function treeBudget() { return Math.min(KS_MAX_LEVEL, B.level) + (B.tree.bonus || 0); }
  function treeLeft() { return treeBudget() - treeUsed(); }

  var treeSide = null;
  function renderTree(target) {
    var bonus = h("input", { id: "bp-ks-bonus", class: "fx-search bp-num", type: "number", min: "0", max: "99", value: String(B.tree.bonus || 0) });
    bonus.addEventListener("change", function () { B.tree.bonus = clamp(bonus.value, 0, 99); bonus.value = String(B.tree.bonus); changed(); });
    var host = h("div", { class: "bp-tree" });
    treeSide = h("div", { class: "bp-tree-side" });
    target.appendChild(h("div", { class: "fx-toolbar" },
      el("p", "fx-muted bp-grow", "Start: " + START_OF[B.cls] + ". One point per level up to level " + KS_MAX_LEVEL + "; some items give more. Click a node to preview its path and numerical impact, then Add to build. Right-click a learned node to remove it."),
      h("label", { class: "fx-field" }, el("span", "fx-field-label", "Bonus points"), bonus),
      h("button", { type: "button", class: "fx-chip", onclick: function () { B.tree.alloc = []; changed(); } }, "Reset keystones")));
    target.appendChild(host);
    target.appendChild(treeSide);
    tree = TreeWidget(host, KS, {
      start: function () { return START_OF[B.cls] || "Mage"; },
      left: function () { return treeLeft(); },
      alloc: function () { return B.tree.alloc; },
      set: function (ids) { B.tree.alloc = ids; save(); compute(); liveCommit(); renderStrip(); renderTreeSide(); if(ui.tab==="development")renderLabSkills(); },
      impact: function(n,ids,remove){ return liveTreeImpact(n,ids,remove); },
      jewel: function (id) { return B.tree.jewels[id]; },
      editJewel: function (n) { openTreeJewel(n); }
    });
    renderTreeSide();
  }

  // a keystone socket's jewel: the editor opens next to the tree, which stays as it is
  function openTreeJewel(n) {
    openJewelPanel({ where: "keystone socket " + n.id, get: function () { return B.tree.jewels[n.id]; },
      set: function (v) { if (v) { B.tree.jewels[n.id] = v; } else { delete B.tree.jewels[n.id]; } } }, treeSide);
  }
  function openJewelPanel(slot, where) {
    var cur = slot.get();
    var draft = cur ? JSON.parse(JSON.stringify(cur)) : { id: D.jewels[0].id, level: Math.min(KS_MAX_LEVEL, B.level), attrs: [] };
    var paint = function () {
      var def = jewelById.get(draft.id);
      var jSel = h("select", { id: "bp-tj-type", class: "fx-select" });
      var groups = {};
      D.jewels.forEach(function (j) { var g = j.name; if (!groups[g]) { groups[g] = h("optgroup", { label: g }); jSel.appendChild(groups[g]); } groups[g].appendChild(h("option", { value: String(j.id), text: j.name + " " + roman(j.tier), selected: j.id === draft.id })); });
      jSel.addEventListener("change", function () { draft.id = +jSel.value; draft.attrs = draft.attrs.slice(0, jewelById.get(draft.id).tier); paint(); });
      var lvl = h("input", { id: "bp-tj-level", class: "fx-search bp-num", type: "number", min: "1", max: String(KS_MAX_LEVEL), value: String(draft.level) });
      lvl.addEventListener("change", function () { draft.level = clamp(lvl.value, 1, KS_MAX_LEVEL); paint(); });
      var attrs = h("div", { class: "bp-jw-attrs" });
      for (var i = 0; i < def.tier; i += 1) {
        (function (i) {
          var s = h("select", { id: "bp-tj-a" + i, class: "fx-select bp-wide", "aria-label": "Attribute " + (i + 1) });
          s.appendChild(h("option", { value: "", text: "Choose attribute " + (i + 1) }));
          def.pool.forEach(function (p, pi) {
            var type = p[1] || (TYPED_BY_JEWEL[p[0]] ? def.el : null);
            s.appendChild(h("option", { value: String(pi), text: label(p[0], type, jewelValue(draft, p)) + (p[3] > draft.level ? " (from jewel level " + p[3] + ")" : ""), disabled: p[3] > draft.level, selected: draft.attrs[i] === pi }));
          });
          s.addEventListener("change", function () { draft.attrs[i] = s.value === "" ? undefined : +s.value; });
          attrs.appendChild(s);
        })(i);
      }
      var panel = h("div", { class: "fx-card bp-panel" },
        h("button", { type: "button", class: "fx-close", "aria-label": "Close", onclick: function () { panel.remove(); } }, "×"),
        h("h3", { class: "fx-h3 fx-icon-line" }, icon(draft.id, 32), "Jewel: " + slot.where),
        h("div", { class: "fx-toolbar" },
          h("label", { class: "fx-field" }, el("span", "fx-field-label", "Jewel"), jSel),
          h("label", { class: "fx-field" }, el("span", "fx-field-label", "Jewel level"), lvl)),
        attrs,
        h("div", { class: "fx-chips" },
          h("button", { type: "button", class: "fx-chip is-on", onclick: function () { draft.attrs = draft.attrs.filter(function (a) { return a !== undefined && a !== null; }); slot.set(cleanJewel(draft)); panel.remove(); treeChanged(); } }, "Save jewel"),
          cur ? h("button", { type: "button", class: "fx-chip ks-remove", onclick: function () { slot.set(null); panel.remove(); treeChanged(); } }, "Remove jewel") : null));
      var old = where.querySelector(".bp-panel");
      if (old) { old.replaceWith(panel); } else { where.insertBefore(panel, where.firstChild); }
      show(panel);
    };
    paint();
  }

  function treeChanged() { save(); compute(); liveCommit(); renderStrip(); renderTreeSide(); if (tree) { tree.update(); } if(ui.tab==="development")renderLabSkills(); }

  function renderTreeSide() {
    if (!treeSide) { return; }
    var keep = treeSide.querySelector(".bp-panel");
    treeSide.replaceChildren();
    if (keep) { treeSide.appendChild(keep); }
    var ts = R.ts;
    if (!ts) { return; }
    var nodes = Array.from(ts.live).map(function (id) { return tree ? tree.node(id) : null; }).filter(Boolean);
    var keys = B.tree.alloc.map(function (id) { return tree && ts.live.has(id) ? tree.node(id) : null; }).filter(function (n) { return n && n.k === "big"; });
    var jewels = nodes.filter(function (n) { return n.k === "jewel"; });
    if (keys.length) {
      treeSide.appendChild(h("h3", { class: "fx-h3", text: "Keystones in your build (" + keys.length + ")" }));
      treeSide.appendChild(h("div", { class: "ks-index-list" }, keys.map(function (n) {
        return h("div", { class: "ks-build-row" },
          h("button", { type: "button", class: "ks-index-row", onclick: function () { tree.locate(n); } },
            iconSprite(IMG + "keystone-icons.webp", n.i, KS.atlasCols, 32),
            h("span", { class: "ks-index-name" }, n.n, h("span", { class: "ks-tier", text: "Tier " + n.t })),
            h("span", { class: "ks-index-desc" }, markup(n.d))),
          h("button", { type: "button", class: "fx-chip ks-remove", onclick: function () { tree.remove(n.id); } }, "Remove"));
      })));
    }
    if (jewels.length) {
      treeSide.appendChild(h("h3", { class: "fx-h3", text: "Jewel sockets in your build" }));
      treeSide.appendChild(h("div", { class: "bp-sockets" }, jewels.map(function (n) {
        var j = B.tree.jewels[n.id];
        return h("button", { type: "button", class: "bp-socket" + (j ? " is-full" : ""), onclick: function () { openTreeJewel(n); } }, j ? [icon(j.id, 18), jewelShort(j)] : "+ Jewel");
      })));
    }
    var sums = new Map();
    R.KT.forEach(function (t) { sums.set(t.id + "|" + (t.type || ""), t); });
    if (sums.size) {
      treeSide.appendChild(h("h3", { class: "fx-h3", text: "What your keystones give" }));
      treeSide.appendChild(h("ul", { class: "fx-list ks-totals" }, Array.from(sums.values()).map(function (t) { return h("li", { text: label(t.id, t.type, t.sum) }); })));
      treeSide.appendChild(el("p", "fx-muted fx-small", "Keystone effects that depend on a situation (on kill, below some health, per stack) are listed with the keystone and aren't added to the totals."));
    }
    if (!ts.live.size) { treeSide.appendChild(el("p", "fx-muted", "No keystones yet. Click a node to preview its path before allocating.")); }
  }

  /* ---------- runes ---------- */
  function renderRunes(target) {
    var counts = runeCounts();
    var words = runeWords();
    target.appendChild(el("p", "fx-muted", "Ten rune slots in two rows. Slot 1 opens at level 5 and each next slot 5 levels later. Five runes in a row, in the right order, make a rune word with extra bonuses. You can use the same rune at most five times."));
    [0, 1].forEach(function (row) {
      var slots = h("div", { class: "bp-runes" });
      for (var i = row * 5; i < row * 5 + 5; i += 1) {
        (function (i) {
          var r = B.runes[i], open = runeUnlocked(i);
          var sel = h("select", { id: "bp-rune-" + i, class: "fx-select bp-wide", disabled: !open, "aria-label": "Rune slot " + (i + 1) },
            h("option", { value: "", text: open ? "Empty" : "Opens at level " + (i + 1) * 5 }),
            D.runes.slice().sort(function (a, b) { return a.name.localeCompare(b.name); }).map(function (rn) { return h("option", { value: String(rn.id), text: rn.name + " (" + rn.word + ")", selected: r && r.id === rn.id }); }));
          sel.addEventListener("change", function () { B.runes[i] = sel.value ? { id: +sel.value, q: r && r.id===+sel.value ? r.q : DEFAULT_QUALITY } : null; changed(); });
          var cell = h("div", { class: "bp-rune" + (open ? "" : " is-locked") }, h("span", { class: "bp-rune-head" }, r && open ? icon(r.id, 32) : U.itemIcon(null, 1, 32), el("span", "fx-field-label", "Slot " + (i + 1))), sel);
          if (r && open) {
            var q = h("select", { id: "bp-rq-" + i, class: "fx-select bp-mini", "aria-label": "Rune quality" }, QUALITY.map(function (n, k) { return h("option", { value: String(k), text: n, selected: k === r.q }); }));
            q.addEventListener("change", function () { r.q = +q.value; changed(); });
            cell.appendChild(q);
            var def = runeById.get(r.id);
            var a = def ? (def.q[BBQ[r.q]] || []) : [];
            cell.appendChild(h("ul", { class: "fx-list fx-small" }, a.map(function (x) { return h("li", { text: attrLine(x) }); })));
            if ((counts.get(r.id) || 0) > 5) { cell.appendChild(el("p", "ks-status is-bad", "More than five of this rune.")); cell.classList.add("is-warn"); }
          }
          slots.appendChild(cell);
        })(i);
      }
      var w = words[row];
      target.appendChild(h("h3", { class: "fx-h3", text: "Rune word " + (row + 1) }));
      target.appendChild(slots);
      target.appendChild(w.rw ? h("div", { class: "fx-card bp-word is-on" }, el("strong", "fx-tip-title", w.name),
        h("ul", { class: "fx-list" }, w.rw.a.map(function (a) { return h("li", { text: label(a[0], a[1], a[2]) }); })))
        : el("p", "fx-muted", w.dup ? "This is the same rune word as the first row, so it counts only once." : w.full ? "“" + w.name + "â€ is not a rune word." : "Fill all five slots to form a rune word."));
    });
    // the list of rune words, to fill a row from
    var q = "";
    var listBox = h("div", { class: "bp-wordlist" });
    var byWord = new Map();
    D.runes.forEach(function (r) { if (!byWord.has(r.word)) { byWord.set(r.word, r); } });
    var paint = function () {
      listBox.replaceChildren();
      D.runewords.filter(function (w) { return !q || norm(w.name + " " + w.a.map(function (a) { return label(a[0], a[1], a[2]); }).join(" ")).indexOf(q) >= 0; }).forEach(function (w) {
        var parts = w.name.split(" ");
        var can = parts.every(function (p) { return byWord.has(p); });
        listBox.appendChild(h("div", { class: "bp-word-row" },
          h("div", null,
            h("div", { class: "bp-word-runes", "aria-hidden": "true" }, parts.map(function (p) { return byWord.has(p) ? icon(byWord.get(p).id, 24) : U.itemIcon(null, 1, 24); })),
            el("strong", null, w.name), h("ul", { class: "fx-list fx-small" }, w.a.map(function (a) { return h("li", { text: label(a[0], a[1], a[2]) }); }))),
          h("div", { class: "fx-chips" }, [0, 1].map(function (row) {
            return h("button", { type: "button", class: "fx-chip", disabled: !can, onclick: function () {
              parts.forEach(function (p, k) { var old = B.runes[row * 5 + k]; B.runes[row * 5 + k] = { id: byWord.get(p).id, q: old && old.id===byWord.get(p).id ? old.q : DEFAULT_QUALITY }; });
              changed();
            } }, "Use in row " + (row + 1));
          }))));
      });
    };
    target.appendChild(h("h3", { class: "fx-h3", text: "All rune words" }));
    target.appendChild(h("div", { class: "fx-toolbar" }, U.search("bp-rw-q", "Find a rune word or bonus", "", function (v) { q = norm(v.trim()); paint(); })));
    target.appendChild(listBox);
    paint();
  }

  /* ---------- all stats ---------- */
  function groupOf(id) {
    if (/MAXIMUM_STATISTICS/.test(id)) { return "other"; }
    if (/TAKEN|HEALTH|MANA_MAX|BARRIER|ARMOR|BLOCK|DODGE|REFLECT|THORNS|REGENERATION|ABSORB|SUPPRESS|STEAL|LEECH|MAX_RESISTANCES|^ITEM_RESISTANCES|REDUCE_CRITICAL/.test(id) && !/REDUCE_RESISTANCES|PENETRATE/.test(id)) { return "def"; }
    if (/DAMAGE|CRITICAL|DOUBLE|ATTACK|BOUNCE|PIERCE|CULLING|DEATH_HIT|LUCKY|CONDITION|CONVERT|PENETRATE|REDUCE_RESISTANCES|STATISTICS|HIT|SPELL_CAST/.test(id)) { return "off"; }
    return "other";
  }
  function renderStats(target) {
    var c = R.ctx, sc = c.sc;
    var row = function (l, v) { return [el("dt", null, l), el("dd", null, v)]; };
    var resRows = [];
    E.RES_ELEMENTS.forEach(function (e) {
      var v = (sc["g_resistances_" + e] || 0) + (sc["k_resistances_" + e] || 0);
      if (v) { resRows.push(row(e.charAt(0).toUpperCase() + e.slice(1) + " resistance", fmtNum(v) + "%")); }
    });
    var allRes = (sc.g_resistances || 0) + (sc.k_resistances || 0) + (sc.g_resistances_all || 0) + (sc.k_resistances_all || 0);
    if (allRes) { resRows.push(row("All resistances", "+" + fmtNum(allRes) + "%")); }
    var statRows = E.STATS.map(function (s) { return row(s[1], String(Math.round(sc[s[0]] || 0))); });
    target.appendChild(h("div", { class: "bp-stat-grid" },
      h("div", { class: "fx-card" }, el("h3", "fx-h3", "Offensive"), h("dl", { class: "fx-facts" },
        row("Total DPS", big(c.dps)), row("Auto attack DPS", big(c.basicDps)), row("Spell DPS", big(c.spellDps)),
        c.weapon ? row("Weapon damage", fmtNum(sc.weapon_min, 0) + "–" + fmtNum(sc.weapon_max, 0) + " (" + (c.weapon.el || "physical") + ")") : row("Weapon", "none"),
        row("Average hit", big(c.hit)), row("Attacks per second", fmtNum(c.rate, 2)),
        row("Critical hit chance", fmtNum(c.critChance) + "%"), row("Critical hit multiplier", "×" + fmtNum(c.critMulti)),
        row("Double hit chance", fmtNum(c.doubleChance) + "%"), row("Weapon damage from statistics and items", "+" + fmtNum(sc.weapon_dmg) + "%"),
        sc.magic_voc ? row("Magic damage from statistics", "+" + fmtNum(sc.magic_voc) + "%") : null,
        sc.dot_voc ? row("Damage over time from statistics", "+" + fmtNum(sc.dot_voc) + "%") : null,
        (c.bonus || []).length ? row("Bonus damage", c.bonus.map(function (b) { return fmtNum(b.pct) + "% " + b.el; }).join(", ")) : null)),
      h("div", { class: "fx-card" }, el("h3", "fx-h3", "Defensive"), h("dl", { class: "fx-facts" },
        row("Health", big(c.hp)), row("Mana", big(c.mana)), row("Barrier", big(c.barrier)), row("Armor", big(sc.armor)),
        row("Mana regeneration", fmtNum(c.manaRegen, 1) + " per second"), resRows)),
      h("div", { class: "fx-card" }, el("h3", "fx-h3", "Statistics"), h("dl", { class: "fx-facts" }, statRows,
        sc.itemstat_rolled ? row("From item rolls", sc.itemstat_rolled + " points (average of each item's 1 to maximum)") : null,
        row("Equipment weight", fmtNum(sc.weight / 100, 2) + " oz")))));
    // every bonus, added up, with where it comes from
    var map = new Map();
    var add = function (id, type, v, from) {
      if (typeof v !== "number" || id === "ITEM_MIN_DAMAGE" || id === "ITEM_MAX_DAMAGE" || id === "ITEM_JEWEL_SLOTS" || id === "ITEM_ATTACK_SPEED" || id === "ITEM_CONDITION") { return; }
      var k = id + "|" + (type || "");
      var t = map.get(k);
      if (!t) { t = { id: id, type: type, sum: 0, from: {} }; map.set(k, t); }
      t.sum += v; t.from[from] = (t.from[from] || 0) + v;
    };
    c.eq.forEach(function (x) { if (x.k !== "extra") { x.r.a.forEach(function (a) { add(a[0], a[1], a[2], "items"); }); } });
    R.KT.forEach(function (t) { add(t.id, t.type, t.sum, "keystones"); });
    var P = R.x.parts;
    P.jewels.concat(P.tree).forEach(function (a) { add(a[0], a[1], a[2], "jewels"); });
    P.runes.forEach(function (a) { add(a[0], a[1], a[2], "runes"); });
    P.words.forEach(function (a) { add(a[0], a[1], a[2], "rune words"); });
    P.sets.forEach(function (a) { add(a[0], a[1], a[2], "sets"); });
    var groups = { off: [], def: [], other: [] };
    map.forEach(function (t) { groups[groupOf(t.id)].push(t); });
    var dots = [];
    c.eq.forEach(function (x) { x.r.a.forEach(function (a) { if (a[0] === "ITEM_CONDITION") { dots.push(attrLine(a)); } }); });
    [["off", "Offensive bonuses"], ["def", "Defensive bonuses"], ["other", "Other bonuses"]].forEach(function (g) {
      var list = groups[g[0]].sort(function (a, b) { return label(a.id, a.type, 0).localeCompare(label(b.id, b.type, 0)); });
      if (!list.length && !(g[0] === "off" && dots.length)) { return; }
      target.appendChild(el("h3", "fx-h3", g[1]));
      target.appendChild(h("div", { class: "bp-table-wrap" }, h("table", { class: "fx-table bp-bonus" },
        h("thead", null, h("tr", null, el("th", null, "Bonus"), el("th", null, "From"))),
        h("tbody", null, list.map(function (t) {
          return h("tr", null, el("td", null, label(t.id, t.type, t.sum)), el("td", "fx-muted fx-small", Object.keys(t.from).length > 1 ? Object.keys(t.from).map(function (f) { return f + " " + fmtNum(t.from[f]); }).join(" \u00b7 ") : Object.keys(t.from)[0]));
        }), g[0] === "off" ? dots.map(function (d) { return h("tr", null, el("td", null, d), el("td", "fx-muted fx-small", "items or runes")); }) : null))));
    });
    var bonusHeadings=Array.from(target.children).filter(n=>n.matches('h3.fx-h3'));bonusHeadings.forEach(n=>{var table=n.nextElementSibling;if(table&&table.classList.contains('bp-table-wrap')){var details=h('details',{class:'ux-stat-details'},h('summary',null,n.textContent));n.replaceWith(details);details.append(table);}});
    target.appendChild(el("p", "fx-muted fx-small", "Totals before any monster's resistances. Item statistics count the average of each item's roll. Spell buffs, keystone effects that depend on a situation and conditional upgrades are counted in DPS where the game data allows, and listed as text otherwise."));
  }

  /* ---------- export and import ---------- */
  function exportBuild() {
    var data = JSON.stringify({ format: FORMAT, version: 1, game: "Rangers Arcani", saved: new Date().toISOString(), summary: className(B.cls) + ", level " + B.level, build: B }, null, 2);
    var name = "rangers-arcani-" + className(B.cls).toLowerCase() + "-level-" + B.level + ".json";
    saveFile(name, data).then(function (ok) {
      setNotice(ok === "saved" ? "Saved " + name + "." : ok === "declined" ? null : "Your browser saves " + name + " to its downloads.");
    }, function () { setNotice("The file couldn't be saved here. Try again from the website.", true); });
  }
  function saveFile(name, text) {
    var viaBlob = function () {
      var url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      var a = h("a", { href: url, download: name, hidden: true });
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      return "download";
    };
    // inside a claude.ai preview the page can't download by itself; the preview's save prompt does it
    return downloads().then(function (d) {
      if (!d) { return viaBlob(); }
      return d.save({ filename: name, data: text }).then(function () { return "saved"; }, function (e) { return e && e.code === "declined" ? "declined" : viaBlob(); });
    }, viaBlob);
  }
  var dl = null;
  function downloads() {
    if (!dl) { dl = Promise.resolve(null); }
    return dl;
  }
  function importFile() {
    var f = fileInput.files && fileInput.files[0];
    if (!f) { return; }
    if (f.size > 2e6) { setNotice("That file is too big to be a build.", true); return; }
    var rd = new FileReader();
    rd.onload = function () {
      var x = null;
      try { x = JSON.parse(String(rd.result)); } catch (e) { x = null; }
      var b = x && (x.format === FORMAT || x.cls) ? clean(x) : null;
      if (!b) { setNotice(f.name + " isn't a Rangers Arcani build. Pick a file made with Export build.", true); return; }
      B = b; tree = null; ui.panel = null;
      renderHead();
      setNotice("Imported " + f.name + ": " + className(B.cls) + ", level " + B.level + ".");
      changed();
    };
    rd.onerror = function () { setNotice("The file couldn't be read.", true); };
    rd.readAsText(f);
  }

  /* =====================================================================
     The keystone tree (keystones.json, layout from game_keystones.lua)
     ===================================================================== */
  var PORTRAITS = {
    Mage: { src: IMG + "portraits/elementalist.webp", w: 572, h: 687 },
    Hunter: { src: IMG + "portraits/tracker.webp", w: 572, h: 686 },
    Warrior: { src: IMG + "portraits/crusader.webp", w: 512, h: 768 }
  };
  var NODE_SIZE = { small: 30, big: 64, jewel: 52, start: 76 };
  var C_ALLOC = "#ffd86b", C_ADD = "#9fe06a", C_BAD = "#ff6a5d";

  function TreeWidget(host, data, api) {
    var nodes = data.nodes;
    var byNode = new Map(nodes.map(function (n) { return [n.id, n]; }));
    var adj = new Map(nodes.map(function (n) { return [n.id, []]; }));
    data.edges.forEach(function (e) { adj.get(e[0]).push(e[1]); adj.get(e[1]).push(e[0]); });
    var starts = nodes.filter(function (n) { return n.k === "start"; });
    var startOf = {};
    starts.forEach(function (s) { startOf[s.s] = s; });
    var atlas = new Image(); if (window.RAWikiArt && window.RAWikiArt.keystones) { atlas.src = IMG + "keystone-icons.webp"; atlas.onload = draw; }
    var portraits = {};
    Object.keys(PORTRAITS).forEach(function (key) { var im = new Image(); if (window.RAWikiArt && window.RAWikiArt.portraits) { im.src = PORTRAITS[key].src; im.onload = draw; } portraits[key] = im; });
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    nodes.forEach(function (n) {
      var p = n.s && PORTRAITS[n.s], r = (NODE_SIZE[n.k] || 30) / 2;
      var rx = p ? p.w / 2 : r, ry = p ? p.h / 2 : r;
      minX = Math.min(minX, n.x - rx); maxX = Math.max(maxX, n.x + rx); minY = Math.min(minY, n.y - ry); maxY = Math.max(maxY, n.y + ry);
    });
    var st = { query: "", hover: null, selected: null, preview: null, note: null };
    var allocSet = new Set();
    function startId() { return startOf[api.start()].id; }
    function syncAlloc() { allocSet = new Set(api.alloc()); }
    function inTree(id) { return id === startId() || allocSet.has(id); }

    function pathTo(id) {
      var sid = startId();
      if (inTree(id)) { return []; }
      var prev = new Map([[id, null]]), queue = [id];
      for (var i = 0; i < queue.length; i += 1) {
        var c = queue[i], nbs = adj.get(c);
        for (var j = 0; j < nbs.length; j += 1) {
          var nb = nbs[j];
          if (prev.has(nb)) { continue; }
          if (byNode.get(nb).k === "start" && nb !== sid) { continue; }
          prev.set(nb, c);
          if (inTree(nb)) { var path = [], x = c; while (x !== null) { path.push(x); x = prev.get(x); } return path; }
          queue.push(nb);
        }
      }
      return null;
    }
    function removalSet(id) {
      var sid = startId(), keep = new Set([sid]), queue = [sid];
      for (var i = 0; i < queue.length; i += 1) { adj.get(queue[i]).forEach(function (nb) { if (nb !== id && allocSet.has(nb) && !keep.has(nb)) { keep.add(nb); queue.push(nb); } }); }
      return api.alloc().filter(function (x) { return !keep.has(x); });
    }
    function allocate(id) {
      var n = byNode.get(id);
      if (!n || n.k === "start" || allocSet.has(id)) { return; }
      var path = pathTo(id);
      if (!path) { return; }
      if (path.length > api.left()) { st.note = "This needs " + path.length + " points and you have " + Math.max(0, api.left()) + " left."; return; }
      st.note = null;
      api.set(api.alloc().concat(path));
      syncAlloc();
    }
    function remove(id) {
      var gone = new Set(removalSet(id));
      api.set(api.alloc().filter(function (x) { return !gone.has(x); }));
      syncAlloc();
      st.preview = null;
      if (st.selected !== null) { showInfo(byNode.get(st.selected)); }
      draw();
    }

    var canvas = h("canvas", { class: "ks-canvas", role: "img", "aria-label": "Keystone tree. The list next to the tree shows your keystones as text." });
    var tooltip = h("div", { class: "fx-tooltip", hidden: true });
    var info = h("div", { class: "ks-info", hidden: true });
    var counter = h("div", { class: "ks-counter", "aria-live": "polite" });
    var stage = h("div", { class: "ks-stage" }, canvas, tooltip, info, counter,
      h("div", { class: "ks-zoom" },
        h("button", { type: "button", class: "fx-btn", "aria-label": "Zoom in", onclick: function () { zoomBy(1.3); } }, "+"),
        h("button", { type: "button", class: "fx-btn", "aria-label": "Zoom out", onclick: function () { zoomBy(1 / 1.3); } }, "−"),
        h("button", { type: "button", class: "fx-btn fx-btn-text", onclick: fit }, "Fit")));
    host.replaceChildren(h("div", { class: "fx-toolbar" }, U.search("bp-ks-q", "Find a keystone or effect", "", function (v) { st.query = norm(v.trim()); draw(); })), stage);

    var ctx = canvas.getContext("2d");
    var view = { s: 0.2, x: 0, y: 0 }, W = 0, H = 0;
    function matches(n) { if (!st.query) { return true; } return norm((n.n || "") + " " + (n.d || "") + " " + (n.a || []).join(" ")).indexOf(st.query) >= 0; }
    function resize() { var r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1; W = r.width; H = r.height; canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); draw(); }
    function fit() { var s = Math.min(W / (maxX - minX), H / (maxY - minY)) * 0.96; view.s = s; view.x = W / 2 - ((minX + maxX) / 2) * s; view.y = H / 2 - ((minY + maxY) / 2) * s; draw(); }
    function clampScale(s) { var lo = Math.min(W / (maxX - minX), H / (maxY - minY)) * 0.6; return Math.max(lo, Math.min(2.2, s)); }
    function zoomBy(f, cx, cy) { cx = cx === undefined ? W / 2 : cx; cy = cy === undefined ? H / 2 : cy; var s2 = clampScale(view.s * f); view.x = cx - (cx - view.x) * (s2 / view.s); view.y = cy - (cy - view.y) * (s2 / view.s); view.s = s2; draw(); }
    function centerOn(n, scale) { if (scale) { view.s = clampScale(scale); } view.x = W / 2 - n.x * view.s; view.y = H / 2 - n.y * view.s; draw(); }

    var frame = 0;
    function draw() { if (!frame) { frame = requestAnimationFrame(paint); } }
    function paint() {
      frame = 0;
      if (!W) { return; }
      var left = api.left();
      counter.textContent = (allocSet.size) + " points used · " + left + " left";
      counter.classList.toggle("is-over", left < 0);
      ctx.clearRect(0, 0, W, H);
      ctx.save(); ctx.translate(view.x, view.y); ctx.scale(view.s, view.s);
      var dim = !!st.query, sid = startId();
      var pv = st.preview, pvSet = new Set(pv ? pv.ids : []), pvColor = pv ? (pv.remove || !pv.ok ? C_BAD : C_ADD) : null;
      starts.forEach(function (n) { var p = PORTRAITS[n.s], im = portraits[n.s]; if (p && im.complete && im.naturalWidth) { ctx.globalAlpha = n.id === sid ? 0.85 : 0.3; ctx.drawImage(im, n.x - p.w / 2, n.y - p.h / 2, p.w, p.h); } });
      ctx.lineCap = "round";
      data.edges.forEach(function (e) {
        var a = byNode.get(e[0]), b = byNode.get(e[1]);
        var tA = inTree(e[0]), tB = inTree(e[1]);
        var color = "#7A6650", width = 3, alpha = dim && !(matches(a) && matches(b)) ? 0.18 : 0.55;
        if (pv && pv.remove && ((pvSet.has(e[0]) && (pvSet.has(e[1]) || tB)) || (pvSet.has(e[1]) && tA))) { color = C_BAD; width = 5; alpha = 1; }
        else if (tA && tB) { color = C_ALLOC; width = 5; alpha = 1; }
        else if (pv && !pv.remove && (pvSet.has(e[0]) || tA) && (pvSet.has(e[1]) || tB) && (pvSet.has(e[0]) || pvSet.has(e[1]))) { color = pvColor; width = 5; alpha = 1; }
        ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = width;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      });
      var cols = data.atlasCols, showLabels = view.s >= 0.5;
      nodes.forEach(function (n) {
        var size = NODE_SIZE[n.k] || 30, r = size / 2, mine = inTree(n.id), inPv = pvSet.has(n.id), hit = matches(n);
        var faded = !mine && !inPv;
        ctx.globalAlpha = dim && !hit && !mine && !inPv ? 0.2 : (faded ? 0.6 : 1);
        if (n.k === "jewel") {
          ctx.fillStyle = "#1c120b"; ctx.beginPath(); ctx.arc(n.x, n.y, r, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = mine && api.jewel(n.id) ? "#5fe0c2" : faded ? "#5d6f69" : "#3fb59a";
          ctx.beginPath(); ctx.moveTo(n.x, n.y - r * 0.55); ctx.lineTo(n.x + r * 0.45, n.y); ctx.lineTo(n.x, n.y + r * 0.55); ctx.lineTo(n.x - r * 0.45, n.y); ctx.closePath(); ctx.fill();
        } else if (atlas.complete && atlas.naturalWidth) {
          ctx.save(); ctx.beginPath(); ctx.arc(n.x, n.y, r - 1, 0, Math.PI * 2); ctx.clip();
          if (faded) { ctx.filter = "grayscale(1)"; }
          ctx.drawImage(atlas, (n.i % cols) * 32, Math.floor(n.i / cols) * 32, 32, 32, n.x - r, n.y - r, size, size);
          ctx.restore();
        } else { ctx.fillStyle = n.k === "small" ? (mine ? "#ffd86b" : "#60798c") : "#142e43"; ctx.beginPath(); ctx.arc(n.x,n.y,r-1,0,Math.PI*2); ctx.fill(); if(n.k!=="small"){ctx.fillStyle=mine?"#ffd86b":"#b6dbea";ctx.font="bold "+(n.k==="start"?28:22)+"px Georgia";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(n.k==="start"?n.n[0]:"✦",n.x,n.y);}
        }
        var selected = st.selected === n.id, hovered = st.hover === n.id;
        if (mine || inPv) { ctx.globalAlpha = 1; }
        ctx.lineWidth = (n.k === "small" ? 2 : 3.5) + (mine || inPv ? 1.5 : 0) + (selected || hovered ? 2 : 0);
        ctx.strokeStyle = inPv ? pvColor : mine ? C_ALLOC : hovered ? "#ffe17a" : (dim && hit) ? "#ffd86b" : n.k === "small" ? "#7A6650" : "#c9a227";
        ctx.beginPath(); ctx.arc(n.x, n.y, r, 0, Math.PI * 2); ctx.stroke();
        if (selected) { ctx.strokeStyle = "#fff6c4"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(n.x, n.y, r + 5, 0, Math.PI * 2); ctx.stroke(); }
        if (n.k === "big" && n.t && view.s >= 0.32) {
          var bx = n.x + r * 0.72, by = n.y - r * 0.72;
          ctx.fillStyle = "#2a1609"; ctx.beginPath(); ctx.arc(bx, by, 12, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = "#c9a227"; ctx.lineWidth = 2; ctx.stroke();
          ctx.fillStyle = "#ffe9a3"; ctx.font = "bold 15px Georgia, serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(String(n.t), bx, by + 1);
        }
        if (showLabels && (n.k === "big" || n.k === "start") && n.n) {
          ctx.font = (n.k === "start" ? "bold 20px" : "15px") + " Georgia, serif"; ctx.textAlign = "center"; ctx.textBaseline = "top";
          ctx.lineWidth = 4; ctx.strokeStyle = "rgba(10,6,3,.9)"; ctx.strokeText(n.n, n.x, n.y + r + 5);
          ctx.fillStyle = mine ? "#fff3c0" : "#ffe9a3"; ctx.fillText(n.n, n.x, n.y + r + 5);
        }
      });
      ctx.restore(); ctx.globalAlpha = 1;
    }

    function worldAt(px, py) { return { x: (px - view.x) / view.s, y: (py - view.y) / view.s }; }
    function nodeAt(px, py) { var p = worldAt(px, py), best = null, bestD = Infinity; nodes.forEach(function (n) { var r = (NODE_SIZE[n.k] || 30) / 2 + 4 / view.s, dx = n.x - p.x, dy = n.y - p.y, d = dx * dx + dy * dy; if (d <= r * r && d < bestD) { best = n; bestD = d; } }); return best; }

    function describe(n, target) {
      target.replaceChildren();
      var kind = n.k === "big" ? "Keystone" + (n.t ? " · tier " + n.t : "") : n.k === "small" ? "Small passive · 1 point" : n.k === "jewel" ? "Jewel socket · 1 point" : "Start node";
      target.appendChild(h("strong", { class: "fx-tip-title", text: n.n || (n.k === "jewel" ? "Jewel socket" : n.a && n.a.length ? n.a.join(", ") : "Passive") }));
      target.appendChild(el("span", "fx-tip-kind", kind));
      if (n.d) { target.appendChild(h("p", null, markup(n.d))); }
      if (n.k === "jewel") { var j = api.jewel(n.id); target.appendChild(el("p", null, j ? jewelName(j) + ": " + jewelAttrs(j).map(function (a) { return label(a[0], a[1], a[2]); }).join(", ") : "Holds one jewel while it is allocated.")); }
      return target;
    }
    function status(n) {
      if (n.k === "start") { return { text: n.id === startId() ? "Your class starts here." : "Start of other classes." }; }
      if (allocSet.has(n.id)) { var g = removalSet(n.id).length; return { text: "In your build. Removing it frees " + g + " point" + (g === 1 ? "" : "s") + "." }; }
      var p = pathTo(n.id);
      if (!p) { return { bad: true, text: "Can't be reached from your start." }; }
      if (p.length > api.left()) { return { bad: true, text: "Needs " + p.length + " points, " + Math.max(0, api.left()) + " left." }; }
      return { text: "Adds " + p.length + " point" + (p.length === 1 ? "" : "s") + "." };
    }
    function showInfo(n) {
      if (!n) { info.hidden = true; return; }
      describe(n, info);
      var s = status(n);
      info.appendChild(el("p", "ks-status" + (s.bad ? " is-bad" : ""), (st.note && st.selected === n.id && !allocSet.has(n.id)) ? st.note : s.text));
      if(n.k!=="start" && !s.bad && api.impact){var removing=allocSet.has(n.id), ids=removing?removalSet(n.id):pathTo(n.id);if(ids&&ids.length)info.appendChild(api.impact(n,ids,removing));}
      var act = h("div", { class: "fx-chips" });
      if (allocSet.has(n.id)) {
        act.appendChild(h("button", { type: "button", class: "fx-chip ks-remove", onclick: function () { remove(n.id); } }, "Remove from build"));
        if (n.k === "jewel") { act.appendChild(h("button", { type: "button", class: "fx-chip", onclick: function () { api.editJewel(n); } }, api.jewel(n.id) ? "Change jewel" : "Add jewel")); }
      } else if (n.k !== "start" && !s.bad) {
        act.appendChild(h("button", { type: "button", class: "fx-chip", onclick: function () { allocate(n.id); showInfo(n); draw(); } }, "Add to build"));
      }
      if (act.firstChild) { info.appendChild(act); }
      info.appendChild(h("button", { type: "button", class: "fx-close", "aria-label": "Close details", onclick: function () { st.selected = null; info.hidden = true; draw(); } }, "×"));
      info.hidden = false;
    }
    function setPreview(n) {
      if (!n || n.k === "start") { st.preview = null; return; }
      if (allocSet.has(n.id)) { st.preview = { ids: removalSet(n.id), remove: true }; return; }
      var p = pathTo(n.id);
      st.preview = p ? { ids: p, ok: p.length <= api.left() } : null;
    }
    function click(n) {
      if (!n) { st.selected = null; info.hidden = true; draw(); return; }
      st.selected = n.id;
      // Selection is a preview; commit with Add to build.
      setPreview(st.hover !== null ? byNode.get(st.hover) : null);
      showInfo(n);
      draw();
    }

    function local(e) { var r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, k: r.width ? canvas.offsetWidth / r.width : 1 }; }
    var pointers = new Map(), drag = null, moved = false, pinch = null;
    canvas.addEventListener("pointerdown", function (e) {
      if (e.button === 2) { return; }
      var pt = local(e); canvas.setPointerCapture(e.pointerId); pointers.set(e.pointerId, pt);
      if (pointers.size === 1) { drag = { x: pt.x, y: pt.y, vx: view.x, vy: view.y }; moved = false; }
      if (pointers.size === 2) { var p = Array.from(pointers.values()); pinch = { d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), s: view.s }; drag = null; }
    });
    canvas.addEventListener("pointermove", function (e) {
      var pt = local(e);
      if (pointers.has(e.pointerId)) { pointers.set(e.pointerId, pt); }
      if (pinch && pointers.size === 2) { var p = Array.from(pointers.values()), d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y); zoomBy((pinch.s * d / pinch.d) / view.s, (p[0].x + p[1].x) / 2, (p[0].y + p[1].y) / 2); moved = true; return; }
      if (drag) { var dx = pt.x - drag.x, dy = pt.y - drag.y; if (Math.abs(dx) + Math.abs(dy) > 4) { moved = true; } if (moved) { view.x = drag.vx + dx; view.y = drag.vy + dy; tooltip.hidden = true; draw(); } return; }
      var n = nodeAt(pt.x, pt.y), id = n ? n.id : null;
      canvas.style.cursor = n ? "pointer" : "grab";
      if (id !== st.hover) { st.hover = id; setPreview(n); draw(); }
      if (n) {
        describe(n, tooltip);
        var s = status(n);
        tooltip.appendChild(el("p", "ks-status" + (s.bad ? " is-bad" : ""), s.text + (allocSet.has(n.id) ? " Right-click to remove." : "")));
        tooltip.hidden = false;
        var tw = 316 / pt.k, th = tooltip.offsetHeight / pt.k, tx = pt.x + 16, ty = pt.y + 16;
        if (tx + tw > W) { tx = pt.x - tw; }
        if (ty + th > H) { ty = Math.max(8, H - th - 8); }
        tooltip.style.left = (tx * pt.k) + "px"; tooltip.style.top = (ty * pt.k) + "px";
      } else { tooltip.hidden = true; }
    });
    function release(e) {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) { pinch = null; }
      if (drag && !moved && e.type === "pointerup" && e.button !== 2) { var pt = local(e); click(nodeAt(pt.x, pt.y)); }
      if (pointers.size === 0) { drag = null; }
    }
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", release);
    canvas.addEventListener("contextmenu", function (e) { e.preventDefault(); var pt = local(e), n = nodeAt(pt.x, pt.y); if (n && allocSet.has(n.id)) { remove(n.id); st.hover = n.id; setPreview(n); tooltip.hidden = true; draw(); } });
    canvas.addEventListener("pointerleave", function () { tooltip.hidden = true; if (st.hover !== null) { st.hover = null; st.preview = null; draw(); } });
    canvas.addEventListener("wheel", function (e) { e.preventDefault(); var pt = local(e); zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15, pt.x, pt.y); }, { passive: false });

    syncAlloc();
    if (window.ResizeObserver) {
      var observer = new ResizeObserver(function () {
        if(!canvas.isConnected){observer.disconnect();return;}
        var first = !W; resize();
        if (first) {
          var al = api.alloc();
          if (al.length) { centerOn(byNode.get(al[al.length - 1]), 0.4); }
          else {
            // a new tree: the start's portrait would fill the view, so look a little towards the nodes around it
            var st0 = byNode.get(startId()), near = nodes.filter(function (n) { return n.k !== "start" && Math.hypot(n.x - st0.x, n.y - st0.y) < 1400; });
            var cx = near.reduce(function (t, n) { return t + n.x; }, 0) / (near.length || 1), cy = near.reduce(function (t, n) { return t + n.y; }, 0) / (near.length || 1);
            centerOn(near.length ? { x: st0.x + (cx - st0.x) * 0.7, y: st0.y + (cy - st0.y) * 0.7 } : st0, 0.4);
          }
        }
      });observer.observe(canvas);
    } else { resize(); fit(); }

    return {
      update: function () { syncAlloc(); if (st.selected !== null) { showInfo(byNode.get(st.selected)); } draw(); },
      node: function (id) { return byNode.get(id); },
      locate: function (n) { centerOn(n, Math.max(view.s, 0.7)); st.selected = n.id; showInfo(n); show(stage); draw(); },
      remove: function (id) { remove(id); }
    };
  }

  window.RAPlanner = { render: render };
})();