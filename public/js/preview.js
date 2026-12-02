/**
 * Vista previa de cartas al pasar el cursor por cualquier carta listada (sugerencias, combos,
 * resultados, chips, IA…). Los elementos indican la carta con data-preview-id (carta ya cargada)
 * o con data-name / data-card (nombre: se busca en Scryfall con caché).
 */
const SELECTOR = '[data-preview-id],[data-name],[data-card]';
let node = null;
let target = null;
let timer = null;
let last = { clientX: 0, clientY: 0 };
let resolveCard = () => null;
let imageOf = () => '';

function place(ev = last) {
  if (!node) return;
  const w = node.offsetWidth || 280;
  const h = node.offsetHeight || 390;
  const x = ev.clientX + 24 + w > innerWidth ? ev.clientX - w - 24 : ev.clientX + 24;
  const y = Math.min(Math.max(8, ev.clientY - h / 3), innerHeight - h - 8);
  node.style.transform = `translate(${Math.max(8, x)}px, ${Math.max(8, y)}px)`;
}

export function hidePreview() {
  clearTimeout(timer);
  target = null;
  node?.classList.remove('show');
}

/** Muestra una carta concreta (para quien ya la tiene a mano). */
export function showPreview(card, ev) {
  const url = imageOf(card);
  if (!url || matchMedia('(hover: none)').matches) return;
  node.innerHTML = `<div class="pv-skeleton"></div><img alt="" src="${url.replace(/"/g, '&quot;')}">`;
  const img = node.querySelector('img');
  img.onload = () => node.classList.add('loaded');
  node.classList.remove('loaded');
  node.classList.add('show');
  place(ev);
}

export function initPreview({ container, resolve, image }) {
  node = container;
  resolveCard = resolve;
  imageOf = image;
  if (matchMedia('(hover: none)').matches) return;
  document.addEventListener('mousemove', (ev) => {
    last = ev;
    if (node.classList.contains('show')) place(ev);
  }, { passive: true });
  document.addEventListener('mouseover', (ev) => {
    const el = ev.target.closest?.(SELECTOR);
    if (el === target) return;
    clearTimeout(timer);
    target = el;
    if (!el || el.closest('.no-preview, dialog .card-big')) {
      node.classList.remove('show');
      return;
    }
    timer = setTimeout(async () => {
      const card = await resolveCard(el);
      if (target !== el || !card) return;
      showPreview(card, last);
    }, 140);
  });
  document.addEventListener('scroll', hidePreview, { passive: true, capture: true });
  document.addEventListener('mousedown', hidePreview);
}
