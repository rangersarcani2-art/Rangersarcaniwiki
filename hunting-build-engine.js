// Read-only adapter of the existing Build Planner calculation, no storage writes.
export function calculateBuild(D,KS,input,E){
  var S,byId,known,runeById,jewelById,wordByName,setByItem,B,R;
  var FORMAT='rangers-arcani-build';
  var BBQ = [0, 1, 2, 2, 3];                                      // the engine keeps Perfect and Legendary together, as equipment.lua does
  var SOCKET_ROLL = [[0, 1], [1, 2], [1, 3], [0, 1], [1, 3]];     // Item::setJewelSlots, added to ITEM_JEWEL_SLOTS
  var START_OF = { VOCATION_ELEMENTALIST: "Mage", VOCATION_WARLOCK: "Mage", VOCATION_NECROMANCER: "Mage", VOCATION_TRACKER: "Hunter", VOCATION_VANGUARD: "Hunter", VOCATION_CRUSADER: "Warrior", VOCATION_MONK: "Warrior" };
  // Jewels::generateJewel: these attributes take the jewel's element when the pool gives no type
  var TYPED_BY_JEWEL = { ITEM_CONVERT: 1, ITEM_BONUS_DAMAGE: 1, ITEM_REDUCE_RESISTANCES: 1, ITEM_REFLECT: 1, ITEM_MAX_RESISTANCES: 1, ITEM_INCREMENT_COMBAT_DAMAGE: 1, ITEM_RESISTANCES: 1, ITEM_RESISTANCES_RATING: 1, ITEM_RESISTANCES_RATING_MULTIPLIER: 1 };
  var KS_MAX_LEVEL = 150;  // 1 keystone point per level, up to level 150 (game_keystones.lua)
  var RUNE_SLOTS = 10;     // two rune words of five runes; slot N opens at level 5 x N (Player::canRuneUse)
  var GRID = [["neck", "head", null], ["lhand", "armor", "rhand"], ["ring1", "legs", "ring2"], ["ammo", "feet", null]];
  var SLOT_LABEL = { neck: "Amulet", head: "Helmet", lhand: "Weapon", armor: "Armor", rhand: "Off-hand", ring1: "Ring", legs: "Legs", ring2: "Ring", feet: "Boots", ammo: "Ammunition" };

  function clamp(v, lo, hi) { v = parseInt(v, 10); if (!isFinite(v)) { v = lo; } return Math.max(lo, Math.min(hi, v)); }

  function socketRange(it, q5, slot) {
    if (!it || slot === "ammo") { return [0, 0]; }
    var base = 0;
    E.itemAt(it, BBQ[q5]).a.forEach(function (x) { if (x[0] === "ITEM_JEWEL_SLOTS") { base += +x[2] || 0; } });
    return [base + SOCKET_ROLL[q5][0], base + SOCKET_ROLL[q5][1]];
  }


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


  function blank(cls) { var r = []; for (var i = 0; i < RUNE_SLOTS; i += 1) { r.push(null); } return { v: 1, cls: cls, level: 100, equip: {}, spells: {}, tree: { alloc: [], bonus: 0, jewels: {} }, runes: r }; }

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


  S=E.blankState();Object.assign(S,{items:D.seed.items,voc:D.seed.voc,spells:D.seed.spells,spellRaw:D.seed.spellRaw,tree:D.seed.tree,sources:D.seed.sources});
  S=E.normalizeState(S);S.opts.spellPoints=true;
  byId=E.indexItems(S.items);known=E.knownNames(S);
  runeById=new Map(D.runes.map(r=>[r.id,r]));jewelById=new Map(D.jewels.map(j=>[j.id,j]));wordByName=new Map(D.runewords.map(w=>[w.name,w]));setByItem=new Map();D.sets.forEach(s=>s.items.forEach(id=>setByItem.set(id,s)));
  B=clean(input);if(!B)throw Error('Unsupported saved build.');
  const result=compute();return {build:B,ctx:result.ctx,spellUsed:result.spellUsed,spellBudget:result.spellBudget,tree:result.ts,engine:E,state:S,items:byId,extras:result.x.parts,sets:activeSets(),words:runeWords(),data:D};
}
