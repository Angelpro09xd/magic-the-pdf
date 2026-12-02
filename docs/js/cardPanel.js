/**
 * Panel lateral (izquierda) con toda la información de una carta: imagen (y reverso), texto,
 * legalidades, precios de cada impresión, todas las artes, reglas oficiales, la carta en otros
 * idiomas, fichas que crea, funciones según la IA y datos de EDHREC con tu comandante.
 */
import * as sf from './scryfall.js';
import { slimCard, canBeCommander } from './deck.js';
import { t } from './i18n.js';
import { getLanguage } from './languages.js';
import { rolesOf, loadRolesModel } from './ai/roles.js';

let deps = null;
let panel = null;
let current = null; // { raw, prints, tab }
let seq = 0;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const sym = (s) => `<img class="sym" src="https://svgs.scryfall.io/card-symbols/${s.slice(1, -1).replace(/\//g, '')}.svg" alt="${esc(s)}" loading="lazy">`;
const mana = (cost) => (cost || '').replace(/\{[^}]+\}/g, (m) => sym(m));
const rich = (text) => esc(text).replace(/\{[^}]+\}/g, (m) => sym(m)).replace(/\n/g, '<br>');
const img = (c, size = 'normal') => c?.image_uris?.[size] || c?.card_faces?.[0]?.image_uris?.[size] || '';
const money = (v, cur) => (v ? (cur === '€' ? `${v} €` : `${cur}${v}`) : '—');

const FORMATS = ['commander', 'standard', 'pioneer', 'modern', 'legacy', 'vintage', 'pauper', 'brawl', 'historic', 'timeless', 'oathbreaker', 'predh'];

/** deps: { addCard(card), setCommander(card), findEntry(card), openEntry(entry), deckLang(), edhrecFor(name), toast } */
export function initCardPanel(container, d) {
  panel = container;
  deps = d;
  panel.addEventListener('click', onClick);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && panel.classList.contains('open') && !document.querySelector('dialog[open]')) closeCardPanel();
  });
}

export function closeCardPanel() {
  panel.classList.remove('open');
  panel.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('panel-open');
}

/** Abre el panel con una carta (slim, raw o solo { id }). */
export async function openCardPanel(card) {
  if (!card?.id) return;
  const my = ++seq;
  panel.classList.add('open');
  panel.setAttribute('aria-hidden', 'false');
  document.body.classList.add('panel-open');
  panel.innerHTML = `<div class="cp-head"><button class="btn icon cp-close" data-cp="close" aria-label="Cerrar">✕</button></div>
    <div class="cp-skel"><div class="shimmer cp-skel-img"></div><div class="shimmer cp-skel-line"></div><div class="shimmer cp-skel-line short"></div><div class="shimmer cp-skel-line"></div></div>`;
  panel.scrollTop = 0;
  let raw;
  try {
    raw = await sf.rawCard(card.id);
  } catch (err) {
    if (my === seq) panel.innerHTML = `<div class="cp-head"><button class="btn icon cp-close" data-cp="close">✕</button></div><p class="muted">${esc(err.message)}</p>`;
    return;
  }
  if (my !== seq) return;
  current = { raw, shown: raw, face: 0, tab: 'info', prints: null, langs: null, rulings: null };
  render();
}

function render() {
  const { raw, shown } = current;
  const slim = slimCard(raw);
  const entry = deps.findEntry(slim);
  const faces = raw.card_faces?.length ? raw.card_faces : [raw];
  const imgFaces = shown.card_faces?.[0]?.image_uris ? shown.card_faces : null;
  const pic = imgFaces ? imgFaces[current.face]?.image_uris?.large || imgFaces[current.face]?.image_uris?.normal : img(shown, 'large') || img(shown);
  const isCmd = canBeCommander(slim) || /Background/.test(raw.type_line || '');
  const tabs = ['info', 'arts', 'prices', 'rulings', 'langs'];
  panel.innerHTML = `
    <div class="cp-head">
      <div class="cp-title"><h2>${esc(raw.name)}</h2><span class="mana big">${mana(raw.mana_cost || faces.map((f) => f.mana_cost).filter(Boolean).join(' // '))}</span></div>
      <button class="btn icon cp-close" data-cp="close" aria-label="Cerrar">✕</button>
    </div>
    <p class="cp-type">${esc(raw.type_line)}</p>
    <div class="cp-image">
      ${pic ? `<img src="${esc(pic)}" alt="${esc(raw.name)}">` : ''}
      ${imgFaces && imgFaces.length > 1 ? `<button class="btn small cp-flip" data-cp="flip">↻ ${esc(t('cpFlip'))}</button>` : ''}
      ${shown !== raw ? `<span class="cp-print-tag">${esc(shown.set_name)} · #${esc(shown.collector_number)}</span>` : ''}
    </div>
    <div class="cp-actions">
      ${entry ? `<button class="btn primary" data-cp="openEntry">📋 ${esc(t('cpInDeck'))}</button>` : `<button class="btn primary" data-cp="add">＋ ${esc(t('addToDeck'))}</button>`}
      ${isCmd ? `<button class="btn" data-cp="cmd">👑 ${esc(t('setCommander'))}</button>` : ''}
      ${shown !== raw ? `<button class="btn" data-cp="addPrint">🎨 ${esc(t('cpAddThisPrint'))}</button>` : ''}
    </div>
    <div class="cp-links">
      <a href="${esc(raw.scryfall_uri)}" target="_blank" rel="noopener">Scryfall ↗</a>
      ${raw.related_uris?.edhrec ? `<a href="${esc(raw.related_uris.edhrec)}" target="_blank" rel="noopener">EDHREC ↗</a>` : ''}
      ${raw.purchase_uris?.cardmarket ? `<a href="${esc(raw.purchase_uris.cardmarket)}" target="_blank" rel="noopener">Cardmarket ↗</a>` : ''}
      ${raw.purchase_uris?.tcgplayer ? `<a href="${esc(raw.purchase_uris.tcgplayer)}" target="_blank" rel="noopener">TCGplayer ↗</a>` : ''}
      ${raw.related_uris?.gatherer ? `<a href="${esc(raw.related_uris.gatherer)}" target="_blank" rel="noopener">Gatherer ↗</a>` : ''}
    </div>
    <nav class="cp-tabs">${tabs.map((k) => `<button class="${k === current.tab ? 'active' : ''}" data-cp-tab="${k}">${esc(t(`cpTab_${k}`))}</button>`).join('')}</nav>
    <div class="cp-body"></div>`;
  renderTab();
}

async function renderTab() {
  const body = panel.querySelector('.cp-body');
  const tab = current.tab;
  const my = seq;
  if (tab === 'info') return renderInfo(body);
  body.innerHTML = '<div class="loader"><div class="loader-cards"><i></i><i></i><i></i></div></div>';
  try {
    if (tab === 'arts' || tab === 'prices') current.prints ??= (await sf.rawPrints(current.raw.oracle_id, 'en')).filter((p) => !p.digital);
    if (tab === 'langs') current.langs ??= (await sf.rawPrints(current.raw.oracle_id, 'any')).filter((p) => p.lang !== 'en');
    if (tab === 'rulings') current.rulings ??= await sf.rulings(current.raw.id);
  } catch (err) {
    body.innerHTML = `<p class="muted">${esc(err.message)}</p>`;
    return;
  }
  if (my !== seq || tab !== current.tab) return;
  if (tab === 'arts') renderArts(body);
  if (tab === 'prices') renderPrices(body);
  if (tab === 'rulings') renderRulings(body);
  if (tab === 'langs') renderLangs(body);
}

async function renderInfo(body) {
  const raw = current.raw;
  const faces = raw.card_faces?.length ? raw.card_faces : [raw];
  const p = raw.prices || {};
  const stat = (f) => (f.power != null ? `${f.power}/${f.toughness}` : f.loyalty != null ? `${t('loyalty')}: ${f.loyalty}` : f.defense != null ? `${t('fieldDefense')}: ${f.defense}` : '');
  const legal = raw.legalities || {};
  body.innerHTML = `
    ${faces
      .map(
        (f) => `<section class="cp-face">
          ${faces.length > 1 ? `<h3>${esc(f.name)} <span class="mana">${mana(f.mana_cost)}</span></h3><p class="cp-type small">${esc(f.type_line)}</p>` : ''}
          <div class="cp-oracle">${rich(f.oracle_text || '')}</div>
          ${f.flavor_text ? `<p class="cp-flavor">${rich(f.flavor_text)}</p>` : ''}
          ${stat(f) ? `<p class="cp-stat">${esc(stat(f))}</p>` : ''}
        </section>`,
      )
      .join('')}
    <div class="cp-grid">
      <div><span>${esc(t('cpSet'))}</span><b>${esc(raw.set_name)} (${esc(raw.set.toUpperCase())}) #${esc(raw.collector_number)}</b></div>
      <div><span>${esc(t('cpRarity'))}</span><b>${esc(t(`rarity_${raw.rarity}`) === `rarity_${raw.rarity}` ? raw.rarity : t(`rarity_${raw.rarity}`))}</b></div>
      <div><span>${esc(t('cpReleased'))}</span><b>${esc(raw.released_at || '—')}</b></div>
      <div><span>${esc(t('fieldArtist'))}</span><b>${esc(raw.artist || faces[0].artist || '—')}</b></div>
      <div><span>${esc(t('cpIdentity'))}</span><b class="mana">${raw.color_identity?.length ? mana(raw.color_identity.map((c) => `{${c}}`).join('')) : mana('{C}')}</b></div>
      <div><span>${esc(t('cpMv'))}</span><b>${raw.cmc ?? 0}</b></div>
      <div><span>EDHREC</span><b>${raw.edhrec_rank ? `#${raw.edhrec_rank.toLocaleString()}` : '—'}</b></div>
      <div><span>${esc(t('cpPrice'))}</span><b>${money(p.eur, '€')} · ${money(p.usd, '$')}</b></div>
      ${raw.keywords?.length ? `<div class="wide"><span>${esc(t('cpKeywords'))}</span><b>${esc(raw.keywords.join(', '))}</b></div>` : ''}
    </div>
    <div class="cp-tags">
      ${raw.game_changer ? `<span class="tag warn">Game Changer</span>` : ''}
      ${raw.reserved ? `<span class="tag">${esc(t('cpReserved'))}</span>` : ''}
      <span class="cp-roles"></span>
    </div>
    <div class="cp-edhrec"></div>
    <h3>${esc(t('cpLegal'))}</h3>
    <div class="cp-legal">${FORMATS.filter((f) => legal[f]).map((f) => `<span class="lg ${legal[f]}">${esc(f)}<small>${esc(t(`legal_${legal[f]}`) === `legal_${legal[f]}` ? legal[f] : t(`legal_${legal[f]}`))}</small></span>`).join('')}</div>
    ${(raw.all_parts || []).filter((x) => x.id !== raw.id).length ? `<h3>${esc(t('cpRelated'))}</h3><div class="chips">${raw.all_parts.filter((x) => x.id !== raw.id).map((x) => `<button class="chip" data-cp-open="${esc(x.id)}" data-name="${esc(x.name)}">${esc(x.name)} <small class="muted">${esc(x.type_line || '')}</small></button>`).join('')}</div>` : ''}`;
  // Funciones según la IA propia y datos de EDHREC con el comandante del mazo
  loadRolesModel()
    .then(() => {
      const roles = rolesOf(slimCard(raw)).filter((r) => !['massLand'].includes(r));
      const node = body.querySelector('.cp-roles');
      if (node) node.innerHTML = roles.map((r) => `<span class="tag">🤖 ${esc(t(`role_${r}`))}</span>`).join(' ');
    })
    .catch(() => {});
  const ed = await deps.edhrecFor(raw.name).catch(() => null);
  const node = body.querySelector('.cp-edhrec');
  if (ed && node) node.innerHTML = `<p class="small">📈 ${esc(t('cpEdhrecLine', { pct: Math.round((ed.inclusion || 0) * 100), syn: `${ed.synergy >= 0 ? '+' : ''}${Math.round((ed.synergy || 0) * 100)}` }))}</p>`;
}

function renderArts(body) {
  const list = current.prints;
  body.innerHTML = `<p class="small muted">${esc(t('cpArtsHelp', { n: list.length }))}</p>
    <div class="cp-arts">${list
      .map(
        (p) => `<button class="cp-art ${p.id === current.shown.id ? 'active' : ''}" data-cp-print="${esc(p.id)}" title="${esc(`${p.set_name} #${p.collector_number}`)}">
          <img src="${esc(img(p, 'small'))}" alt="" loading="lazy">
          <span>${esc(p.set.toUpperCase())} · ${esc((p.released_at || '').slice(0, 4))}</span>
          <small>${p.prices?.eur ? `${p.prices.eur} €` : p.prices?.usd ? `$${p.prices.usd}` : '—'}</small>
        </button>`,
      )
      .join('')}</div>`;
}

function renderPrices(body) {
  const list = [...current.prints];
  const val = (p) => parseFloat(p.prices?.eur) || parseFloat(p.prices?.usd) || Infinity;
  const cheapest = list.reduce((a, b) => (val(b) < val(a) ? b : a), list[0]);
  body.innerHTML = `<p class="small muted">${esc(t('cpPricesHelp'))}</p>
    <div class="cp-table-wrap"><table class="cp-table">
      <thead><tr><th>${esc(t('cpSet'))}</th><th>€</th><th>€ foil</th><th>$</th><th>$ foil</th><th>MTGO</th></tr></thead>
      <tbody>${list
        .map(
          (p) => `<tr class="${p === cheapest ? 'best' : ''}" data-cp-print="${esc(p.id)}">
            <td><b>${esc(p.set.toUpperCase())}</b> #${esc(p.collector_number)}<br><small>${esc(p.set_name)}</small></td>
            <td>${money(p.prices?.eur, '€')}</td><td>${money(p.prices?.eur_foil, '€')}</td>
            <td>${money(p.prices?.usd, '$')}</td><td>${money(p.prices?.usd_foil, '$')}</td><td>${p.prices?.tix ? `${p.prices.tix} tix` : '—'}</td>
          </tr>`,
        )
        .join('')}</tbody></table></div>
    ${cheapest && val(cheapest) < Infinity ? `<p class="small">💰 ${esc(t('cpCheapest', { set: cheapest.set_name, price: cheapest.prices.eur ? `${cheapest.prices.eur} €` : `$${cheapest.prices.usd}` }))}</p>` : ''}`;
}

function renderRulings(body) {
  const list = current.rulings || [];
  body.innerHTML = list.length
    ? `<ul class="cp-rulings">${list.map((r) => `<li><small>${esc(r.published_at)}</small> ${rich(r.comment)}</li>`).join('')}</ul>`
    : `<p class="muted">${esc(t('cpNoRulings'))}</p>`;
}

function renderLangs(body) {
  const seen = new Set();
  const list = current.langs.filter((p) => !seen.has(p.lang) && seen.add(p.lang));
  const want = deps.deckLang();
  list.sort((a, b) => (b.lang === want) - (a.lang === want));
  body.innerHTML = list.length
    ? list
        .map((p) => {
          const L = getLanguage(p.lang);
          const f = p.card_faces?.length && !p.printed_name ? p.card_faces : [p];
          return `<section class="cp-lang ${p.lang === want ? 'mine' : ''}">
            <img src="${esc(img(p, 'small'))}" alt="" loading="lazy" data-cp-print="${esc(p.id)}">
            <div><h4>${L ? `${L.flag} ${esc(L.name)}` : esc(p.lang)}</h4>
              ${f.map((x) => `<b>${esc(x.printed_name || x.name)}</b><p class="small muted">${esc(x.printed_type_line || x.type_line || '')}</p><p class="small">${rich(x.printed_text || '')}</p>`).join('')}
              <small class="muted">${esc(p.set_name)}</small></div>
          </section>`;
        })
        .join('')
    : `<p class="muted">${esc(t('cpNoLangs'))}</p>`;
}

async function onClick(e) {
  const btn = e.target.closest('[data-cp],[data-cp-tab],[data-cp-print],[data-cp-open]');
  if (!btn) return;
  const { raw, shown } = current || {};
  if (btn.dataset.cp === 'close') return closeCardPanel();
  if (btn.dataset.cpTab) {
    current.tab = btn.dataset.cpTab;
    panel.querySelectorAll('[data-cp-tab]').forEach((b) => b.classList.toggle('active', b === btn));
    return renderTab();
  }
  if (btn.dataset.cpOpen) return openCardPanel({ id: btn.dataset.cpOpen });
  if (btn.dataset.cpPrint) {
    const p = [...(current.prints || []), ...(current.langs || [])].find((x) => x.id === btn.dataset.cpPrint);
    if (!p) return;
    current.shown = p;
    current.face = 0;
    const tab = current.tab;
    render();
    current.tab = tab;
    panel.querySelector('.cp-image')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return;
  }
  const act = btn.dataset.cp;
  if (act === 'flip') {
    current.face = current.face ? 0 : 1;
    return render();
  }
  if (act === 'add') deps.addCard(slimCard(raw));
  if (act === 'addPrint') deps.addCard(slimCard(shown));
  if (act === 'cmd') deps.setCommander(slimCard(shown || raw));
  if (act === 'openEntry') deps.openEntry(deps.findEntry(slimCard(raw)));
  if (['add', 'addPrint', 'cmd'].includes(act)) render();
}
