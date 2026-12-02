/**
 * Adaptadores de fuentes externas (EDHREC, Commander Spellbook), comunes al servidor y al navegador.
 */

export const EDHREC_URL = (slug) => `https://json.edhrec.com/pages/commanders/${slug}.json`;
export const SPELLBOOK_URL = 'https://backend.commanderspellbook.com/find-my-combos';

/** Reduce la página de EDHREC de un comandante a listas de cartas recomendadas. */
export function simplifyEdhrec(d) {
  const dict = d?.container?.json_dict || {};
  return {
    numDecks: dict.card?.num_decks ?? null,
    lists: (dict.cardlists || []).map((l) => ({
      header: l.header,
      tag: l.tag,
      cards: (l.cardviews || []).map((c) => ({
        name: c.name,
        synergy: c.synergy ?? null,
        inclusion: c.potential_decks ? c.num_decks / c.potential_decks : null,
        numDecks: c.num_decks ?? null,
      })),
    })),
  };
}

export function spellbookBody(commanders, main) {
  return {
    commanders: commanders.slice(0, 4).map((card) => ({ card: String(card) })),
    main: main.slice(0, 250).map((card) => ({ card: String(card) })),
  };
}

/** Reduce la respuesta de "find my combos" de Commander Spellbook. */
export function simplifyCombos(d) {
  const simplify = (v) => ({
    id: v.id,
    cards: (v.uses || []).map((u) => u.card.name),
    // Requisitos genéricos ("una criatura con persistir"): no son cartas concretas.
    requires: (v.requires || []).map((r) => ({ name: r.template?.name || '', query: r.template?.scryfallQuery || '' })).filter((r) => r.name),
    produces: (v.produces || []).map((p) => p.feature.name),
    description: v.description,
    prerequisites: v.easyPrerequisites || v.notablePrerequisites || '',
    manaNeeded: v.manaNeeded || '',
    identity: v.identity,
    bracketTag: v.bracketTag,
    url: `https://commanderspellbook.com/combo/${v.id}/`,
  });
  const r = d?.results || {};
  return {
    included: (r.included || []).slice(0, 60).map(simplify),
    almostIncluded: (r.almostIncluded || []).slice(0, 60).map(simplify),
  };
}

// ---------------------------------------------------------------- combos de EDHREC (permite CORS)

export const EDHREC_COMBOS_URL = (slug) => `https://json.edhrec.com/pages/combos/${slug}.json`;

const COLOR_SLUGS = {
  '': 'colorless', W: 'mono-white', U: 'mono-blue', B: 'mono-black', R: 'mono-red', G: 'mono-green',
  WU: 'azorius', UB: 'dimir', BR: 'rakdos', RG: 'gruul', WG: 'selesnya', WB: 'orzhov', UR: 'izzet', BG: 'golgari', WR: 'boros', UG: 'simic',
  WUB: 'esper', UBR: 'grixis', BRG: 'jund', WRG: 'naya', WUG: 'bant', WBG: 'abzan', WUR: 'jeskai', UBG: 'sultai', WBR: 'mardu', URG: 'temur',
  WUBR: 'yore-tiller', UBRG: 'glint-eye', WBRG: 'dune-brood', WURG: 'ink-treader', WUBG: 'witch-maw', WUBRG: 'five-color',
};

/** Página de combos de EDHREC para una identidad de color (['B','G'] → golgari). */
export function colorComboSlug(identity) {
  const key = ['W', 'U', 'B', 'R', 'G'].filter((c) => identity.includes(c)).join('');
  return COLOR_SLUGS[key] || null;
}

/** Combos de una página de EDHREC → [{ id, cards, produces, count, url }]. */
export function simplifyEdhrecCombos(d) {
  return (d?.container?.json_dict?.cardlists || [])
    .filter((l) => l.combo && l.cardviews?.length)
    .map((l) => ({
      id: l.combo.comboId,
      cards: l.cardviews.map((c) => c.name),
      // "628-2292--5": además de las cartas pide una pieza genérica (plantilla 5 de Spellbook).
      requires: /--\d+$/.test(l.combo.comboId) ? [{ name: '', query: '', url: `https://commanderspellbook.com/combo/${l.combo.comboId}/` }] : [],
      produces: l.combo.results || [],
      count: l.combo.count ?? null,
      prerequisites: l.combo.nonCardPrerequisiteCount ? '…' : '',
      description: '',
      manaNeeded: '',
      identity: l.combo.colors || '',
      url: `https://edhrec.com${l.href || ''}`,
      spellbook: `https://commanderspellbook.com/combo/${l.combo.comboId}/`,
      source: 'edhrec',
    }));
}

/** Clasifica combos según el mazo: completos o a falta de una carta. */
export function matchCombos(combos, names) {
  const key = (n) => String(n).split(' // ')[0].toLowerCase();
  const owned = new Set(names.map(key));
  const seen = new Set();
  const included = [];
  const almostIncluded = [];
  for (const c of combos) {
    const sig = c.cards.map(key).sort().join('|');
    if (seen.has(sig)) continue;
    seen.add(sig);
    const missing = c.cards.filter((n) => !owned.has(key(n)));
    const extra = (c.requires || []).length;
    if (!missing.length && !extra) included.push(c);
    else if (missing.length + extra === 1) almostIncluded.push({ ...c, missing });
  }
  const byPop = (a, b) => (b.count || 0) - (a.count || 0);
  return { included: included.sort(byPop), almostIncluded: almostIncluded.sort(byPop).slice(0, 60), source: 'edhrec' };
}
