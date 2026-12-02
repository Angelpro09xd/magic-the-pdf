#!/usr/bin/env node
/**
 * Evalúa el traductor propio contra el texto oficial impreso.
 *
 * Toma cartas al azar impresas en el idioma, construye la memoria SIN esas cartas
 * (para que no haga trampa) y mide, línea a línea:
 *   - cobertura: líneas que la memoria traduce entera (sin recurrir a la traducción automática)
 *   - exactas: líneas traducidas idénticas a la oficial
 *   - chrF: parecido por n-gramas de caracteres (0-100) de lo que traduce la memoria
 *
 *   node scripts/eval-translator.js [--lang es] [--n 150] [--pages 24] [--show 10]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildMemory } from '../public/js/translator/store.js';
import { fillSelf, selfRefOf } from '../public/js/translator/memory.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, def) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : def;
};
const LANG = arg('--lang', 'es');
const N = Number(arg('--n', 150));
const PAGES = Number(arg('--pages', 24));
const SHOW = Number(arg('--show', 8));
const CACHE = path.join(ROOT, '.cache/eval');
fs.mkdirSync(path.join(CACHE, 'pages'), { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const H = { Accept: 'application/json', 'User-Agent': 'MagicThePDF/1.0 (eval)' };

async function getJson(url) {
  for (let attempt = 0; ; attempt++) {
    await sleep(110);
    const res = await fetch(url, { headers: H });
    if (res.ok) return res.json();
    if (res.status === 404) return null;
    if (attempt > 4) throw new Error(`${res.status} ${url}`);
    await sleep(1500 * 2 ** attempt);
  }
}

// ---------------------------------------------------------------- cartas de prueba
const testFile = path.join(CACHE, `${LANG}-test-${N}.json`);
let test;
if (fs.existsSync(testFile)) test = JSON.parse(fs.readFileSync(testFile, 'utf8'));
else {
  test = [];
  const seen = new Set();
  while (test.length < N) {
    const c = await getJson(`https://api.scryfall.com/cards/random?q=${encodeURIComponent(`lang:${LANG} game:paper -is:digital`)}`);
    if (!c || seen.has(c.oracle_id)) continue;
    const faces = c.card_faces?.length && !c.printed_text ? c.card_faces : [c];
    if (!faces.every((f) => f.printed_text && f.oracle_text)) continue;
    seen.add(c.oracle_id);
    test.push({ oracle_id: c.oracle_id, name: c.name, set: c.set, faces: faces.map((f) => ({ name: f.name, printed_name: f.printed_name, oracle_text: f.oracle_text, printed_text: f.printed_text, type_line: f.type_line, printed_type_line: f.printed_type_line })) });
    process.stdout.write(`\rcartas de prueba: ${test.length}/${N}`);
  }
  fs.writeFileSync(testFile, JSON.stringify(test));
  console.log();
}
const exclude = new Set(test.map((c) => c.oracle_id));

// ---------------------------------------------------------------- memoria sin las cartas de prueba
async function fetchPage(q, page) {
  const file = path.join(CACHE, 'pages', `${Buffer.from(`${q}#${page}`).toString('base64url')}.json`);
  let data;
  if (fs.existsSync(file)) data = JSON.parse(fs.readFileSync(file, 'utf8'));
  else {
    data = await getJson(`https://api.scryfall.com/cards/search?q=${encodeURIComponent(q)}&unique=prints&order=released&dir=desc&page=${page}`);
    data ??= { data: [], has_more: false };
    fs.writeFileSync(file, JSON.stringify(data));
  }
  return { ...data, data: data.data.filter((c) => !exclude.has(c.oracle_id)) };
}
const t0 = Date.now();
const { memory } = await buildMemory(LANG, { pages: PAGES, fetchPage });
console.log(`memoria: ${memory.cards} cartas, ${memory.size} plantillas (${((Date.now() - t0) / 1000).toFixed(1)} s)`);

// ---------------------------------------------------------------- métrica chrF
function chrF(hyp, ref, n = 6, beta = 2) {
  const grams = (s, k) => {
    const m = new Map();
    const t = s.replace(/\s+/g, ' ');
    for (let i = 0; i + k <= t.length; i++) m.set(t.slice(i, i + k), (m.get(t.slice(i, i + k)) || 0) + 1);
    return m;
  };
  let p = 0;
  let r = 0;
  let cnt = 0;
  for (let k = 1; k <= n; k++) {
    const h = grams(hyp, k);
    const g = grams(ref, k);
    let match = 0;
    let hs = 0;
    let rs = 0;
    for (const [x, c] of h) {
      hs += c;
      match += Math.min(c, g.get(x) || 0);
    }
    for (const c of g.values()) rs += c;
    if (!hs || !rs) continue;
    p += match / hs;
    r += match / rs;
    cnt++;
  }
  if (!cnt) return 0;
  p /= cnt;
  r /= cnt;
  return p + r ? ((1 + beta ** 2) * p * r) / (beta ** 2 * p + r) : 0;
}

// ---------------------------------------------------------------- evaluación
const norm = (s) => s.replace(/[‘’]/g, "'").replace(/[“”«»]/g, '"').replace(/\s+/g, ' ').trim();
let lines = 0;
let covered = 0;
let exact = 0;
let chrfSum = 0;
let partialChars = 0;
let totalChars = 0;
const misses = [];
for (const card of test) {
  for (const f of card.faces) {
    const en = f.oracle_text.split('\n');
    const tr = f.printed_text.split('\n');
    if (en.length !== tr.length) continue;
    const names = [f.name, f.name.split(',')[0]].filter((n) => n.length > 2);
    en.forEach((line, i) => {
      lines++;
      totalChars += line.length;
      const r = memory.translateLine(line, names, '~');
      if (!r.pending.length) {
        covered++;
        const out = norm(fillSelf(r.text, LANG, selfRefOf(line), f.printed_name || f.name).replace(/^./, (ch) => ch.toUpperCase()));
        const ref = norm(tr[i]);
        if (out === ref) exact++;
        chrfSum += chrF(out, ref);
      } else {
        partialChars += r.pending.reduce((n, p) => n + p.length, 0);
        misses.push(...r.pending);
      }
    });
  }
}
const pct = (a, b) => `${((100 * a) / Math.max(1, b)).toFixed(1)}%`;
console.log(`líneas: ${lines}`);
console.log(`cubiertas por la memoria: ${covered} (${pct(covered, lines)}); texto que va a la traducción automática: ${pct(partialChars, totalChars)}`);
console.log(`exactas: ${exact} (${pct(exact, covered)} de las cubiertas); chrF medio de las cubiertas: ${(100 * chrfSum / Math.max(1, covered)).toFixed(1)}`);
if (SHOW) {
  console.log('\nEjemplos sin cubrir:');
  for (const m of misses.slice(0, SHOW)) console.log(`  · ${m}`);
}
