/**
 * Memoria de traducción de Magic aprendida de cartas oficiales.
 *
 * Scryfall da, para cada impresión no inglesa, el texto impreso (printed_text) y el
 * texto Oracle en inglés. Emparejando línea a línea y frase a frase aprendemos cómo
 * traduce Wizards cada plantilla ("Draw a card." → "Roba una carta."). Para que una
 * plantilla sirva a otras cartas, se generalizan los símbolos de maná, los números y
 * el nombre de la propia carta.
 */

const SENTENCE_SPLIT = /(?<=[.!?。！？])\s*(?=[^\s"”»」)）])/u;

/** Separa una línea en segmentos: texto normal y recordatorios entre paréntesis. */
export function splitReminder(line) {
  const parts = [];
  const re = /(\s*[(（][^()（）]*[)）])/gu;
  let last = 0;
  let m;
  while ((m = re.exec(line))) {
    if (m.index > last) parts.push({ text: line.slice(last, m.index), reminder: false });
    parts.push({ text: m[1], reminder: true });
    last = m.index + m[1].length;
  }
  if (last < line.length) parts.push({ text: line.slice(last), reminder: false });
  return parts.filter((p) => p.text.trim());
}

export function splitSentences(text) {
  return text.split(SENTENCE_SPLIT).filter((s) => s.trim());
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Versión del formato de las memorias: si cambia, las guardadas se reconstruyen. */
export const MEMORY_VERSION = 3;

/**
 * Autorreferencias: el Oracle actual dice "this creature" donde las cartas impresas antiguas
 * ponen el nombre; las nuevas en español, "esta criatura". Todas viajan como "~".
 */
export const SELF_EN = /\b[Tt]his (creature|artifact|enchantment|land|permanent|spell|card|Equipment|Vehicle|Aura|planeswalker|token|Saga|battle|Siege|Room|Class|Case|Spacecraft|Mount)\b/g;
const SELF_TR = {
  es: /\b[Ee]st[ae] (criatura|artefacto|encantamiento|tierra|permanente|hechizo|carta|Equipo|Vehículo|Aura|planeswalker|ficha|Saga|batalla|Asedio|Habitación|Clase|Caso|Nave espacial|Montura)\b/gu,
  pt: /\b[Ee]st[ae] (criatura|artefato|encantamento|terreno|permanente|mágica|card|Equipamento|Veículo|Aura|planeswalker|ficha|Saga|batalha)\b/gu,
  fr: /\b[Cc](?:ette|et|e) (créature|artefact|enchantement|terrain|permanent|sort|carte|Équipement|Véhicule|Aura|planeswalker|jeton|saga|bataille)\b/gu,
  it: /\b[Qq]uest[oa] (creatura|artefatto|incantesimo|terra|permanente|magia|carta|Equipaggiamento|Veicolo|Aura|planeswalker|pedina|Saga|battaglia)\b/gu,
  de: /\b[Dd]ies(?:e|er|es) (Kreatur|Artefakt|Verzauberung|Land|bleibende Karte|Zauberspruch|Karte|Ausrüstung|Fahrzeug|Aura|Planeswalker|Spielstein|Saga|Schlacht)\b/gu,
};

/** Cómo se dice "esta criatura" en cada idioma (para el texto Oracle moderno). */
export const SELF_PHRASE = {
  es: { creature: 'esta criatura', artifact: 'este artefacto', enchantment: 'este encantamiento', land: 'esta tierra', permanent: 'este permanente', spell: 'este hechizo', card: 'esta carta', Equipment: 'este Equipo', Vehicle: 'este Vehículo', Aura: 'esta Aura', planeswalker: 'este planeswalker', token: 'esta ficha', Saga: 'esta Saga', battle: 'esta batalla', Siege: 'este Asedio', Room: 'esta Habitación', Class: 'esta Clase', Case: 'este Caso', Mount: 'esta Montura' },
  pt: { creature: 'esta criatura', artifact: 'este artefato', enchantment: 'este encantamento', land: 'este terreno', permanent: 'esta permanente', spell: 'esta mágica', card: 'este card', Equipment: 'este Equipamento', Vehicle: 'este Veículo', Aura: 'esta Aura', planeswalker: 'este planeswalker', token: 'esta ficha', Saga: 'esta Saga', battle: 'esta batalha' },
  fr: { creature: 'cette créature', artifact: 'cet artefact', enchantment: 'cet enchantement', land: 'ce terrain', permanent: 'ce permanent', spell: 'ce sort', card: 'cette carte', Equipment: 'cet Équipement', Vehicle: 'ce Véhicule', Aura: 'cette Aura', planeswalker: 'ce planeswalker', token: 'ce jeton', Saga: 'cette saga', battle: 'cette bataille' },
  it: { creature: 'questa creatura', artifact: 'questo artefatto', enchantment: 'questo incantesimo', land: 'questa terra', permanent: 'questo permanente', spell: 'questa magia', card: 'questa carta', Equipment: 'questo Equipaggiamento', Vehicle: 'questo Veicolo', Aura: 'questa Aura', planeswalker: 'questo planeswalker', token: 'questa pedina', Saga: 'questa Saga', battle: 'questa battaglia' },
};

const ARTICLES = {
  es: [[/\b(?:[Ee]l|[Ll]a|[Ll]os|[Ll]as) ~/g, '~'], [/\b([Aa])l ~/g, '$1 ~'], [/\b([Dd])el ~/g, '$1e ~']],
  pt: [[/\b(?:[Oo]|[Aa]|[Oo]s|[Aa]s) ~/g, '~'], [/\b([Aa])o ~|\bà ~/g, 'a ~'], [/\b([Dd])[oa] ~/g, '$1e ~']],
  it: [[/\b(?:[Ii]l|[Ll]o|[Ll]a|[Ll]') ?~/g, '~'], [/\b([Aa])(?:l|llo|lla) ~/g, '$1 ~'], [/\b([Dd])(?:el|ello|ella) ~/g, '$1i ~']],
  fr: [[/\b(?:[Ll]e|[Ll]a|[Ll]') ?~/g, '~'], [/\b[Aa]u ~/g, 'à ~'], [/\b([Dd])u ~/g, '$1e ~']],
};

/**
 * Sustituye "~" por la autorreferencia moderna ("esta criatura") si el inglés la usaba,
 * quitando el artículo que llevaba el nombre ("la ~" → "esta criatura"); si no, por el nombre.
 */
export function fillSelf(text, lang, selfRef, name) {
  const phrase = selfRef && SELF_PHRASE[lang]?.[selfRef];
  if (!phrase) return text.replace(/~/g, name);
  let out = text;
  for (const [re, rep] of ARTICLES[lang] || []) out = out.replace(re, rep);
  return out.replace(/(^|[.!?:]\s+|[—•]\s*|\(\s*|"\s*)?~/g, (m, start) => (start !== undefined ? start + phrase.charAt(0).toUpperCase() + phrase.slice(1) : phrase));
}

/** Primera autorreferencia moderna de un texto en inglés ("creature", "artifact"…), o null. */
export function selfRefOf(text) {
  SELF_EN.lastIndex = 0;
  const m = SELF_EN.exec(text);
  SELF_EN.lastIndex = 0;
  return m ? m[1] : null;
}

/**
 * Generaliza un texto: nombre propio → ~, símbolos → ⟨n⟩, números → ⟦n⟧.
 * Devuelve la clave y los valores sustituidos (para restaurarlos después).
 */
export function mask(text, names = [], lang = 'en') {
  let out = text.trim();
  for (const n of names.filter(Boolean).sort((a, b) => b.length - a.length)) {
    out = out.replace(new RegExp(escapeRe(n), 'g'), '~');
  }
  const self = lang === 'en' ? SELF_EN : SELF_TR[lang];
  if (self) out = out.replace(self, '~');
  const symbols = [];
  const numbers = [];
  // Una sola pasada: los marcadores no deben volver a enmascararse.
  out = out.replace(/\{[^}]+\}|\d+/g, (s) =>
    s.startsWith('{') ? `⟨${symbols.push(s) - 1}⟩` : `⟦${numbers.push(s) - 1}⟧`,
  );
  return { key: out, symbols, numbers };
}

export function unmask(text, { symbols, numbers }, name = '~') {
  return text
    .replace(/⟨(\d+)⟩/g, (m, i) => symbols[Number(i)] ?? m)
    .replace(/⟦(\d+)⟧/g, (m, i) => numbers[Number(i)] ?? m)
    .replace(/~/g, name);
}

const sameList = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

const capFirst = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const lowerFirst = (s) => (s.startsWith('⟪') || s.startsWith('~') ? s : s.charAt(0).toLowerCase() + s.slice(1));

/** Primer separador fuera de comillas y paréntesis. */
function topLevelIndex(s, sep) {
  let depth = 0;
  let quote = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '"' || ch === '“' || ch === '”' || ch === '«' || ch === '»' || ch === '「' || ch === '」') quote = !quote;
    else if (ch === '(' || ch === '（') depth++;
    else if (ch === ')' || ch === '）') depth--;
    else if (!quote && depth === 0 && s.startsWith(sep, i)) return i;
  }
  return -1;
}

const CONDITION_START = {
  en: /^(?:When|Whenever|At|If|As long as|As|Until|During|Each time|Once)\b/,
};

/**
 * Divide una frase en { kind, head, tail }:
 *  - 'cost': "{T}, Sacrifice ~: Draw a card." (habilidad activada)
 *  - 'cond': "When ~ enters, draw a card." (disparada / condicional)
 */
export function clauses(s, lang) {
  const colonSep = ['ja', 'zhs', 'zht'].includes(lang) ? /[:：]/ : /: /;
  const colonStr = s.match(colonSep)?.[0];
  if (colonStr) {
    const i = topLevelIndex(s, colonStr);
    // El coste es corto y no es una frase ("Choose one —" o "Note:" no cuentan).
    if (i > 0 && i < 80 && !/[.!?。]/.test(s.slice(0, i))) return { kind: 'cost', head: s.slice(0, i), tail: s.slice(i + colonStr.length).trim() };
  }
  if (lang === 'en' && !CONDITION_START.en.test(s)) return null;
  const commaSep = lang === 'ja' ? '、' : ['zhs', 'zht'].includes(lang) ? '，' : ', ';
  const i = topLevelIndex(s, commaSep);
  if (i <= 0) return null;
  return { kind: 'cond', head: s.slice(0, i), tail: s.slice(i + commaSep.length).trim() };
}

/** Subtipos y tipos frecuentes (traducción oficial) por si la memoria aún no los ha visto. */
const SEED = {
  es: {
    types: {
      Creature: 'Criatura', Instant: 'Instantáneo', Sorcery: 'Conjuro', Artifact: 'Artefacto', Enchantment: 'Encantamiento',
      Land: 'Tierra', Planeswalker: 'Planeswalker', Battle: 'Batalla', 'Legendary Creature': 'Criatura legendaria',
      'Artifact Creature': 'Criatura artefacto', 'Legendary Artifact': 'Artefacto legendario', 'Legendary Enchantment': 'Encantamiento legendario',
      'Enchantment Creature': 'Criatura encantamiento', 'Legendary Planeswalker': 'Planeswalker legendario', 'Legendary Land': 'Tierra legendaria',
      'Kindred Instant': 'Instantáneo tribal', 'Kindred Sorcery': 'Conjuro tribal', 'Legendary Artifact Creature': 'Criatura artefacto legendaria',
      'Legendary Enchantment Creature': 'Criatura encantamiento legendaria', 'Basic Land': 'Tierra básica', 'Legendary Sorcery': 'Conjuro legendario',
      'Token Creature': 'Criatura ficha', 'Token Artifact Creature': 'Criatura artefacto ficha', 'Token Artifact': 'Artefacto ficha',
      'Token Enchantment': 'Encantamiento ficha', 'Token Enchantment Creature': 'Criatura encantamiento ficha', 'Token Legendary Creature': 'Criatura legendaria ficha',
      'Token Land': 'Tierra ficha', 'Token Legendary Artifact': 'Artefacto legendario ficha',
    },
    subtypes: {
      Goblin: 'Trasgo', Merfolk: 'Tritón', Faerie: 'Hada', Sliver: 'Fragmentado', Zombie: 'Zombie', Vampire: 'Vampiro', Shaman: 'Chamán',
      Warrior: 'Guerrero', Wizard: 'Hechicero', Rogue: 'Pícaro', Cleric: 'Clérigo', Soldier: 'Soldado', Knight: 'Caballero', Druid: 'Druida',
      Elf: 'Elfo', Human: 'Humano', Dragon: 'Dragón', Angel: 'Ángel', Demon: 'Demonio', Beast: 'Bestia', Spirit: 'Espíritu',
      Elemental: 'Elemental', Equipment: 'Equipo', Aura: 'Aura', Saga: 'Saga', Treefolk: 'Silvano', Dinosaur: 'Dinosaurio', Pirate: 'Pirata',
      Artificer: 'Artífice', Advisor: 'Consejero', Assassin: 'Asesino', Ally: 'Aliado', Construct: 'Constructo', Horror: 'Horror', Ogre: 'Ogro',
      Giant: 'Gigante', Dwarf: 'Enano', Cat: 'Felino', Bird: 'Ave', Insect: 'Insecto', Snake: 'Serpiente', Wolf: 'Lobo', Werewolf: 'Hombre lobo',
      Eldrazi: 'Eldrazi', Phyrexian: 'Pirexiano', Noble: 'Noble', Monk: 'Monje', Berserker: 'Berserker', Scout: 'Explorador', Warlock: 'Brujo',
      Barbarian: 'Bárbaro', Ninja: 'Ninja', Samurai: 'Samurái', Food: 'Comida', Treasure: 'Tesoro', Clue: 'Pista', Vehicle: 'Vehículo',
      Shapeshifter: 'Cambiaformas', Mutant: 'Mutante', Hydra: 'Hidra', Wurm: 'Sierpe', Sphinx: 'Esfinge', Golem: 'Gólem', Thopter: 'Tóptero',
      Servo: 'Servo', Myr: 'Myr', Rat: 'Rata', Squirrel: 'Ardilla', Fungus: 'Hongo', Saproling: 'Saprolín', Plant: 'Planta', Ooze: 'Cieno',
      Kraken: 'Kraken', Octopus: 'Pulpo', Serpent: 'Serpiente marina', Leviathan: 'Leviatán', Minotaur: 'Minotauro', Centaur: 'Centauro',
      Kor: 'Kor', Vedalken: 'Vedalken', Viashino: 'Viashino', Orc: 'Orco', Halfling: 'Mediano', Peasant: 'Campesino', Citizen: 'Ciudadano',
      Detective: 'Detective', Mercenary: 'Mercenario', Archer: 'Arquero', Horse: 'Caballo', Dog: 'Perro', Elk: 'Alce', Bear: 'Oso',
      Spider: 'Araña', Skeleton: 'Esqueleto', Specter: 'Espectro', Shade: 'Sombra', Imp: 'Diablillo', Devil: 'Diablo', Gargoyle: 'Gárgola',
      Gorgon: 'Gorgona', Nightmare: 'Pesadilla', Avatar: 'Avatar', God: 'Dios', Incarnation: 'Encarnación', Illusion: 'Ilusión',
      Gnome: 'Gnomo', Kithkin: 'Kithkin', Changeling: 'Cambiante', Elder: 'Antiguo', Rebel: 'Rebelde', Pilot: 'Piloto', Bard: 'Bardo',
      Forest: 'Bosque', Island: 'Isla', Swamp: 'Pantano', Mountain: 'Montaña', Plains: 'Llanura', Cave: 'Cueva', Desert: 'Desierto',
      Gate: 'Portal', Town: 'Pueblo', Lesson: 'Lección', Adventure: 'Aventura', Arcane: 'Arcano', Trap: 'Trampa', Shrine: 'Santuario',
      Spawn: 'Engendro', Scion: 'Vástago', Drone: 'Zángano', Germ: 'Germen', Soldier: 'Soldado', Copy: 'Copia', Incubator: 'Incubadora',
      Map: 'Mapa', Blood: 'Sangre', Powerstone: 'Piedra de poder', Junk: 'Chatarra', Gold: 'Oro', Shard: 'Fragmento',
      Curse: 'Maldición', Class: 'Clase', Case: 'Caso', Room: 'Habitación', Background: 'Trasfondo', Role: 'Rol', Cartouche: 'Cartucho',
    },
  },
};

export class TranslationMemory {
  constructor(lang) {
    this.lang = lang;
    this.entries = new Map(); // clave inglesa generalizada → Map(traducción generalizada → veces vista)
    this.types = new Map(); // "Legendary Creature" → "Criatura legendaria"
    this.subtypes = new Map(); // "Elf" → "Elfo"
    this.subtypeSep = ' ';
    this.cards = 0;
  }

  #learn(en, tr) {
    if (!en.key || !tr.key || en.key.length > 400) return;
    // Solo aceptamos el par si los símbolos y números coinciden en orden.
    if (!sameList(en.symbols, tr.symbols) || !sameList(en.numbers, tr.numbers)) return;
    let candidates = this.entries.get(en.key);
    if (!candidates) this.entries.set(en.key, (candidates = new Map()));
    candidates.set(tr.key, (candidates.get(tr.key) || 0) + 1);
  }

  /** La traducción más repetida para una clave. */
  #best(key) {
    const candidates = this.entries.get(key);
    if (!candidates) return null;
    let best = null;
    let n = 0;
    for (const [t, c] of candidates) if (c > n) [best, n] = [t, c];
    return best;
  }

  #learnPair(enText, trText, enNames, trNames) {
    const L = this.lang;
    this.#learn(mask(enText, enNames), mask(trText, trNames, L));
    // Frases y recordatorios por separado, si la estructura coincide.
    const enParts = splitReminder(enText);
    const trParts = splitReminder(trText);
    if (enParts.length !== trParts.length || enParts.some((p, i) => p.reminder !== trParts[i].reminder)) return;
    enParts.forEach((p, i) => {
      if (enParts.length > 1) this.#learn(mask(p.text, enNames), mask(trParts[i].text, trNames, L));
      const es = splitSentences(p.text);
      const ts = splitSentences(trParts[i].text);
      if (es.length === ts.length) {
        es.forEach((s, j) => {
          if (es.length > 1) this.#learn(mask(s, enNames), mask(ts[j], trNames, L));
          this.#learnClauses(s, ts[j], enNames, trNames);
        });
      }
    });
  }

  /** Aprende por separado coste y efecto ("{T}: …") y condición y efecto ("Cuando …, …"). */
  #learnClauses(en, tr, enNames, trNames) {
    const a = clauses(en, 'en');
    const b = clauses(tr, this.lang);
    if (!a || !b || a.kind !== b.kind) return;
    this.#learn(mask(a.head, enNames), mask(b.head, trNames, this.lang));
    this.#learn(mask(capFirst(a.tail), enNames), mask(capFirst(b.tail), trNames, this.lang));
  }

  #learnType(en, tr) {
    if (!en || !tr || en.includes(' // ')) return;
    const [enMain, enSub] = en.split(' — ');
    const [trMain, trSub] = tr.split(/\s*[—–―－]\s*/u);
    if (!enMain || !trMain || (enSub === undefined) !== (trSub === undefined)) return;
    this.#count(this.types, enMain, trMain.trim());
    // El orden de los subtipos cambia entre idiomas: solo aprendemos de líneas con un subtipo.
    if (enSub && !enSub.trim().includes(' ') && trSub) {
      const sep = /・/.test(trSub) ? '・' : ' ';
      if (sep === '・') this.subtypeSep = sep;
      if (trSub.split(sep === '・' ? '・' : /\s+/).length <= 2) this.#count(this.subtypes, enSub.trim(), trSub.trim());
    }
  }

  #count(map, key, value) {
    let c = map.get(key);
    if (!c) map.set(key, (c = new Map()));
    c.set(value, (c.get(value) || 0) + 1);
  }

  #pick(map, key) {
    const c = map.get(key);
    if (!c) return undefined;
    let best;
    let n = 0;
    for (const [v, k] of c) if (k > n) [best, n] = [v, k];
    return best;
  }

  /** Aprende de una carta de Scryfall en este idioma (con printed_text). */
  addCard(card) {
    const faces = card.card_faces?.length ? card.card_faces : [card];
    let learned = false;
    for (const f of faces) {
      const en = f.oracle_text;
      const tr = f.printed_text;
      this.#learnType(f.type_line, f.printed_type_line);
      if (!en || !tr) continue;
      const enNames = [f.name, f.name?.split(',')[0]];
      const trNames = [f.printed_name, f.printed_name?.split(/[,，、]/)[0]];
      const enLines = en.split('\n');
      const trLines = tr.split('\n');
      if (enLines.length !== trLines.length) continue;
      enLines.forEach((l, i) => this.#learnPair(l, trLines[i], enNames, trNames));
      learned = true;
    }
    if (learned) this.cards++;
  }

  lookup(text, names, translatedName) {
    const m = mask(text, names);
    const hit = this.#best(m.key);
    return hit ? unmask(hit, m, translatedName) : null;
  }

  /**
   * Traduce una frase: entera, como lista de palabras clave o por cláusulas. Lo que no
   * encuentra lo deja pendiente (⟪i⟫) para la traducción automática.
   */
  #sentence(s, names, translatedName, pending, depth = 0, lower = false) {
    const hit = this.lookup(s, names, translatedName) ?? this.#keywordList(s, names, translatedName);
    if (hit) return { text: hit, found: true };
    const c = depth < 2 ? clauses(s, 'en') : null;
    if (c) {
      const head = this.lookup(c.head, names, translatedName);
      if (head) {
        const low = c.kind === 'cond' && !this.#noCase();
        const tail = this.#sentence(capFirst(c.tail), names, translatedName, pending, depth + 1, low);
        const sep = c.kind === 'cost' ? (this.#noCase() && this.lang !== 'ko' ? '：' : ': ') : this.#comma();
        const tailText = low ? lowerFirst(tail.text) : tail.text;
        return { text: `${head}${sep}${tailText}`, found: tail.found };
      }
    }
    return { text: `⟪${pending.push(lower ? lowerFirst(s) : s) - 1}⟫`, found: false };
  }

  #comma() {
    return ['ja', 'zhs', 'zht'].includes(this.lang) ? (this.lang === 'ja' ? '、' : '，') : ', ';
  }

  #noCase() {
    return ['ja', 'ko', 'zhs', 'zht'].includes(this.lang);
  }

  /**
   * Traduce una línea con la memoria. Devuelve { text, pending } donde pending son los
   * fragmentos que no se encontraron (marcados como ⟪i⟫ en text).
   */
  translateLine(line, names, translatedName) {
    const pending = [];
    const whole = this.lookup(line, names, translatedName);
    if (whole) return { text: whole, pending };
    const out = [];
    for (const part of splitReminder(line)) {
      const lead = part.text.match(/^\s*/)[0];
      const hit = this.lookup(part.text, names, translatedName);
      if (hit) {
        out.push(lead + hit);
        continue;
      }
      // Frase a frase (y, dentro de cada frase, por cláusulas)
      const sentences = splitSentences(part.text.trim());
      out.push(lead + sentences.map((s) => this.#sentence(s, names, translatedName, pending).text).join(' '));
    }
    return { text: out.join(''), pending };
  }

  /** "Flying, haste" → cada palabra clave por separado. */
  #keywordList(text, names, translatedName) {
    if (!/^[^.:]+$/.test(text) || !text.includes(',')) return null;
    const parts = text.split(/,\s*/);
    const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
    const tr = parts.map((p) => this.lookup(cap(p.trim()), names, translatedName)?.replace(/[.。]$/, ''));
    if (!tr.every(Boolean)) return null;
    const end = /[.。]$/.test(this.lookup('Flying', [], '') || '.') ? '.' : '';
    const keepCase = ['de', 'ja', 'ko', 'zhs', 'zht', 'ru'].includes(this.lang);
    const joiner = ['ja', 'zhs', 'zht'].includes(this.lang) ? '、' : ', ';
    return tr.map((t, i) => (i === 0 || keepCase ? t : t.charAt(0).toLowerCase() + t.slice(1))).join(joiner) + end;
  }

  /** Nombre de una ficha ("Spirit", "Eldrazi Spawn") con los subtipos oficiales, o null. */
  tokenName(name) {
    const words = name.trim().split(/\s+/);
    const tr = words.map((w) => this.#pick(this.subtypes, w) ?? SEED[this.lang]?.subtypes[w]);
    if (!tr.every(Boolean)) return null;
    // "Eldrazi Spawn" → "Engendro Eldrazi": en español el sustantivo va delante.
    const ordered = ['es', 'pt', 'fr', 'it'].includes(this.lang) && tr.length === 2 ? [tr[1], tr[0]] : tr;
    return ordered.join(' ');
  }

  /** Traduce la línea de tipo. Devuelve { text, pending } igual que translateLine. */
  translateType(typeLine) {
    const pending = [];
    const [main, sub] = typeLine.split(' — ');
    let mainTr = this.#pick(this.types, main) ?? SEED[this.lang]?.types[main];
    if (!mainTr) {
      // Tipos con supertipo: prueba quitando palabras de la izquierda ("Legendary Snow Creature")
      mainTr = `⟪${pending.push(main) - 1}⟫`;
    }
    if (!sub) return { text: mainTr, pending };
    const words = sub.trim().split(/\s+/).map((w) => this.#pick(this.subtypes, w) ?? SEED[this.lang]?.subtypes[w] ?? `⟪${pending.push(w) - 1}⟫`);
    // En español y portugués solo va en mayúscula el primer subtipo (en italiano, todos).
    const lowerRest = ['es', 'pt'].includes(this.lang);
    const subs = words.map((w, i) => (lowerRest && i > 0 && !w.startsWith('⟪') ? w.toLowerCase() : w));
    return { text: `${mainTr} — ${subs.join(this.subtypeSep)}`, pending };
  }

  toJSON() {
    return {
      version: MEMORY_VERSION,
      lang: this.lang,
      cards: this.cards,
      subtypeSep: this.subtypeSep,
      entries: [...this.entries].map(([k, v]) => [k, [...v]]),
      types: [...this.types].map(([k, v]) => [k, [...v]]),
      subtypes: [...this.subtypes].map(([k, v]) => [k, [...v]]),
    };
  }

  static fromJSON(data) {
    const m = new TranslationMemory(data.lang);
    m.cards = data.cards;
    m.subtypeSep = data.subtypeSep || ' ';
    for (const [k, v] of data.entries) m.entries.set(k, new Map(v));
    m.types = new Map(data.types.map(([k, v]) => [k, new Map(v)]));
    m.subtypes = new Map(data.subtypes.map(([k, v]) => [k, new Map(v)]));
    return m;
  }

  get size() {
    return this.entries.size;
  }
}
