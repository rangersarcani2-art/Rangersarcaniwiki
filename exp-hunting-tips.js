/* Rangers Arcani Wiki – standalone EXP Spot Hunting Tips adapter. */
(function (root) {
  'use strict';
  const elements = ['fire','ice','energy','earth','toxic','holy','death','physical'];
  const labels = Object.fromEntries(elements.map(x => [x, x[0].toUpperCase()+x.slice(1)]));
  const variants = {
    aoe: ['AoE', 'Use area abilities against groups that you can safely handle.'],
    single: ['Single Target', 'Focus on individual enemies, especially dangerous targets.'],
    hybrid: ['Hybrid', 'Use area abilities for groups and focused damage for tougher enemies.'],
    sustain: ['Sustain', 'Prioritize recovery and controlled pulls when incoming damage is high.']
  };
  function compare(monsters) {
    // Input is already normalized: negative = weakness, positive = resistance.
    // Explicit damage immunities override resistance. Unknown values stay unknown.
    const targets = Array.isArray(monsters) ? monsters.filter(Boolean) : [];
    const rows = elements.map(element => {
      let known = 0, total = 0, immune = 0, weak = 0;
      for (const m of targets) {
        const immunity = Array.isArray(m.damageImmunities) && m.damageImmunities.some(x => String(x).toLowerCase() === element);
        const v = m.resistances?.[element];
        if (immunity) { immune++; known++; total += 100; }
        else if (typeof v === 'number' && Number.isFinite(v)) { known++; total += v; if (v < 0) weak++; }
      }
      return {element, known, total, immune, weak};
    });
    const ranked = rows.filter(r => targets.length && r.known === targets.length && !r.immune && r.weak > 0 && r.total < 0).sort((a,b) => a.total-b.total);
    const best = ranked.length ? ranked.filter(r=>r.total===ranked[0].total).map(r=>r.element) : [];
    const avoid = rows.filter(r=>r.immune>0).map(r=>r.element);
    return {best, avoid};
  }
  function render(mount, data = {}) {
    if (!mount || typeof mount.replaceChildren !== 'function') throw new TypeError('Hunting Tips requires a mount element.');
    const doc = mount.ownerDocument;
    function el(tag, cls, text) { const n=doc.createElement(tag); if(cls)n.className=cls; if(text)n.textContent=text; return n; }
    const panel=el('section','ra-hunting-tips'); panel.setAttribute('aria-label','Hunting Tips');
    panel.append(el('h3','ra-ht-heading','Hunting Tips'));
    const grid=el('div','ra-ht-grid'); panel.append(grid);
    function card(title, main, description) { const c=el('div','ra-ht-card'); c.append(el('span','ra-ht-label',title),el('strong','ra-ht-main',main)); if(description)c.append(el('p','ra-ht-description',description)); grid.append(c); }
    const {best,avoid}=compare(data.primaryMonsters);
    card('Recommended damage',best.length?best.map(x=>labels[x]).join(' / '):'Check the Bestiary',best.length?'Based on documented weaknesses of the main targets. Actual performance depends on your build.':'Not enough comparable weakness data to recommend one damage type confidently.');
    if(avoid.length) card('Watch out for immunities',avoid.map(x=>labels[x]).join(' / '),'At least one main target is immune to these damage types. Switch damage when needed.');
    const variant=variants[data.buildVariant];
    if(variant) card('Build variation',variant[0],variant[1]);
    else card('Build variation','Adapt to the encounter','Use focused damage for isolated targets; try area abilities only when groups are safe.');
    if(typeof data.combatTip==='string' && data.combatTip.trim()) card('Combat tip','Hunting strategy',data.combatTip.trim());
    mount.replaceChildren(panel);
    return panel;
  }
  root.RAHuntingTips=Object.freeze({render,compare});
})(typeof window !== 'undefined' ? window : globalThis);
