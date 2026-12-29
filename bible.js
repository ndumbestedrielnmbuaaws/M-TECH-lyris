'use strict';
/* BIBLE for M TECH Lyrics: the Bible versions, from two free sources.
   - getBible (api.getbible.net), which shares the Bibles of the CrossWire project: about 115 versions.
   - eBible.org, the free Bibles of Bible societies and translators: more than 1,300, in more than 1,000 languages,
     each downloaded as one USFX file (<id>_usfx.zip).
   Each version is downloaded once and kept with the program's data, so the Bible works without internet afterwards.
   The local server (server.js) hands a version to the controller at /bible/<id>.json, in a small form:
   { id, name, lang, language, dir, books: [{ nr, name, ch: [{ c, v: [[verse, text], …] }] }] }
   The ids: getBible's own (kjv, basicenglish…), and eb- + eBible's (eb-fralsg, eb-engwebp…). */
const { app, net } = require('electron');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');

// MTECH_GETBIBLE_URL and MTECH_EBIBLE_URL: other addresses for the two sources (for tests)
const SOURCE = process.env.MTECH_GETBIBLE_URL || 'https://api.getbible.net/v2/';
const EBIBLE = process.env.MTECH_EBIBLE_URL || 'https://ebible.org/Scriptures/';
const ID = /^[a-z0-9][a-z0-9_-]{1,44}$/;     // a version on this computer, from either source
const GB_ID = /^[a-z0-9]{2,24}$/;            // getBible
const EB_KEY = /^[A-Za-z0-9][A-Za-z0-9_-]{0,40}$/; // eBible's own id (letter case kept: its file names use it)
const CATALOG_DAYS = 7; // the lists of versions are asked for again after a week
const ZIP_MAX = 300 * 1024 * 1024; // a Bible file is about 2 to 20 MB
// The messages the controller shows (it has them in every language of SETTINGS > LANGUAGE)
const ERR = {
  unknown: 'This Bible version is not available.',
  offline: 'No internet connection. Connect to the internet once to download this Bible version.',
  server: 'The Bible server is not answering. Try again later.',
  cut: 'The download stopped before the end. Check the internet connection and try again.',
  bad: 'The downloaded file is not a Bible. Try another version, or try again later.',
  disk: 'The Bible could not be saved on this computer. Check that the disk has free space.',
  stopped: 'Download stopped.'
};

const tidy = (t) => String(t == null ? '' : t).replace(/<[^>]*>/g, ' ').replace(/\u00b6/g, '').replace(/\s+/g, ' ').trim();

/* ---------- getBible ---------- */
// getBible's form of a whole Bible → the small form
function compact(j, id) {
  if (!j || !Array.isArray(j.books)) return null;
  const books = [];
  for (const b of j.books) {
    if (!b || !Array.isArray(b.chapters)) continue;
    const ch = [];
    for (const c of b.chapters) {
      if (!c || !Array.isArray(c.verses)) continue;
      const v = c.verses.map((x) => [Number(x && x.verse) || 0, tidy(x && x.text)]).filter((x) => x[0] > 0 && x[1]);
      if (v.length) ch.push({ c: Number(c.chapter) || ch.length + 1, v });
    }
    if (ch.length) books.push({ nr: Number(b.nr) || books.length + 1, name: tidy(b.name) || String(b.nr), ch });
  }
  if (!books.length) return null;
  return { id, name: tidy(j.translation) || id, lang: String(j.lang || ''), language: tidy(j.language), dir: /rtl/i.test(String(j.direction || '')) ? 'rtl' : 'ltr', books };
}
// getBible's list of versions → [{ id, src, abbr, name, lang, language, license, dir }]
function cleanCatalog(j) {
  const list = Array.isArray(j) ? j : j && typeof j === 'object' ? Object.values(j) : [];
  return list.map((t) => {
    const id = String((t && t.abbreviation) || '').toLowerCase();
    if (!GB_ID.test(id)) return null;
    return { id, src: 'getbible', abbr: (tidy(t.distribution_abbreviation) || id).toUpperCase().slice(0, 14), name: tidy(t.translation) || id, lang: String(t.lang || ''),
      language: tidy(t.language), license: tidy(t.distribution_license), dir: /rtl/i.test(String(t.direction || '')) ? 'rtl' : 'ltr' };
  }).filter(Boolean);
}

/* ---------- eBible.org ---------- */
// ISO 639-3 language codes (eBible's) → the two-letter codes the rest of the program uses, where there is one
const LANG2 = {
  aar: 'aa', abk: 'ab', afr: 'af', aka: 'ak', alb: 'sq', als: 'sq', amh: 'am', ara: 'ar', arb: 'ar', arg: 'an', arm: 'hy', asm: 'as',
  ava: 'av', ave: 'ae', aym: 'ay', aze: 'az', azj: 'az', bak: 'ba', bam: 'bm', baq: 'eu', bel: 'be', ben: 'bn', bis: 'bi', bod: 'bo',
  bos: 'bs', bre: 'br', bul: 'bg', bur: 'my', cat: 'ca', ces: 'cs', cha: 'ch', che: 'ce', chi: 'zh', chu: 'cu', chv: 'cv', cmn: 'zh',
  cor: 'kw', cos: 'co', cre: 'cr', cym: 'cy', cze: 'cs', dan: 'da', deu: 'de', div: 'dv', dut: 'nl', dzo: 'dz', ekk: 'et', ell: 'el',
  eng: 'en', epo: 'eo', esk: 'ik', est: 'et', eus: 'eu', ewe: 'ee', fao: 'fo', fas: 'fa', fij: 'fj', fin: 'fi', fra: 'fr', fre: 'fr',
  fry: 'fy', ful: 'ff', geo: 'ka', ger: 'de', gla: 'gd', gle: 'ga', glg: 'gl', glv: 'gv', gre: 'el', grn: 'gn', gug: 'gn', guj: 'gu',
  hat: 'ht', hau: 'ha', hbs: 'sh', heb: 'he', her: 'hz', hin: 'hi', hmo: 'ho', hrv: 'hr', hun: 'hu', hye: 'hy', ibo: 'ig', ice: 'is',
  ido: 'io', iii: 'ii', iku: 'iu', ile: 'ie', ina: 'ia', ind: 'id', ipk: 'ik', isl: 'is', ita: 'it', jav: 'jv', jpn: 'ja', kal: 'kl',
  kan: 'kn', kas: 'ks', kat: 'ka', kau: 'kr', kaz: 'kk', khk: 'mn', khm: 'km', kik: 'ki', kin: 'rw', kir: 'ky', kmr: 'ku', kom: 'kv',
  kon: 'kg', kor: 'ko', kua: 'kj', kur: 'ku', lao: 'lo', lat: 'la', lav: 'lv', lim: 'li', lin: 'ln', lit: 'lt', ltz: 'lb', lub: 'lu',
  lug: 'lg', lvs: 'lv', mac: 'mk', mah: 'mh', mal: 'ml', mao: 'mi', mar: 'mr', may: 'ms', mkd: 'mk', mlg: 'mg', mlt: 'mt', mon: 'mn',
  mri: 'mi', msa: 'ms', mya: 'my', nau: 'na', nav: 'nv', nbl: 'nr', nde: 'nd', ndo: 'ng', nep: 'ne', nld: 'nl', nno: 'nn', nob: 'nb',
  nor: 'no', npi: 'ne', nya: 'ny', oci: 'oc', oji: 'oj', ori: 'or', orm: 'om', ory: 'or', oss: 'os', pan: 'pa', pbt: 'ps', per: 'fa',
  pes: 'fa', pli: 'pi', plt: 'mg', pol: 'pl', por: 'pt', prs: 'fa', pus: 'ps', que: 'qu', quz: 'qu', roh: 'rm', ron: 'ro', rum: 'ro',
  run: 'rn', rus: 'ru', sag: 'sg', san: 'sa', sin: 'si', slk: 'sk', slo: 'sk', slv: 'sl', sme: 'se', smo: 'sm', sna: 'sn', snd: 'sd',
  som: 'so', sot: 'st', spa: 'es', sqi: 'sq', srd: 'sc', srp: 'sr', ssw: 'ss', sun: 'su', swa: 'sw', swe: 'sv', swh: 'sw', tah: 'ty',
  tam: 'ta', tat: 'tt', tel: 'te', tgk: 'tg', tgl: 'tl', tha: 'th', tib: 'bo', tir: 'ti', ton: 'to', tsn: 'tn', tso: 'ts', tuk: 'tk',
  tur: 'tr', twi: 'tw', uig: 'ug', ukr: 'uk', urd: 'ur', uzb: 'uz', uzn: 'uz', ven: 've', vie: 'vi', vol: 'vo', wel: 'cy', wln: 'wa',
  wol: 'wo', xho: 'xh', ydd: 'yi', yid: 'yi', yor: 'yo', zha: 'za', zho: 'zh', zsm: 'ms', zul: 'zu'
};
// A CSV file (RFC 4180: quotes, "" inside quotes, line breaks inside quotes) → rows of fields
function parseCsv(text) {
  const s = String(text || '').replace(/^\uFEFF/, ''), rows = [];
  let row = [], f = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"') { if (s[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(f); f = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; row.push(f); f = ''; if (row.length > 1 || row[0]) rows.push(row); row = []; }
    else f += ch;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}
// A short name for the screen: eBible's id without the language code (fraLSG → LSG), else the whole id (hausa → HAUSA)
function ebAbbr(key, code) {
  const flat = key.replace(/[-_]/g, ''), rest = code && flat.toLowerCase().startsWith(code) ? flat.slice(code.length) : '';
  return (rest.length >= 3 && /[a-z]/i.test(rest) ? rest : flat).toUpperCase().slice(0, 14);
}
// eBible's list (translations.csv) → [{ id, src, key, abbr, name, lang, language, local, license, about, dir, part }]
// part: 'bible' (Old and New Testaments), 'nt', 'ot' or 'part' (some books). Only the Bibles eBible lets people download.
function cleanEbible(text) {
  const rows = parseCsv(text);
  if (rows.length < 2) return [];
  const head = rows[0].map((h) => h.trim()), col = (n) => head.indexOf(n);
  const c = { code: col('languageCode'), key: col('translationId'), local: col('languageName'), lang: col('languageNameInEnglish'), title: col('title'), short: col('shortTitle'),
    about: col('description'), copy: col('Copyright'), ot: col('OTbooks'), nt: col('NTbooks'), dc: col('DCbooks'), dir: col('textDirection'), dl: col('downloadable') };
  if (c.key < 0 || c.code < 0) return [];
  const out = [], seen = new Set(), get = (r, k) => (c[k] >= 0 ? String(r[c[k]] || '') : '');
  for (const r of rows.slice(1)) {
    const key = get(r, 'key').trim(), code = get(r, 'code').trim().toLowerCase(), id = 'eb-' + key.toLowerCase();
    if (!EB_KEY.test(key) || !ID.test(id) || seen.has(id)) continue;
    if (c.dl >= 0 && !/^true$/i.test(get(r, 'dl').trim())) continue;
    const ot = Number(get(r, 'ot')) || 0, nt = Number(get(r, 'nt')) || 0, dc = Number(get(r, 'dc')) || 0;
    if (ot + nt + dc < 1) continue;
    seen.add(id);
    out.push({ id, src: 'ebible', key, abbr: ebAbbr(key, code), name: tidy(get(r, 'title')) || tidy(get(r, 'short')) || key, lang: LANG2[code] || code,
      language: tidy(get(r, 'lang')), local: tidy(get(r, 'local')), license: tidy(get(r, 'copy')), about: tidy(get(r, 'about')), dir: /rtl/i.test(get(r, 'dir')) ? 'rtl' : 'ltr',
      part: ot >= 39 && nt >= 27 ? 'bible' : nt >= 27 && !ot ? 'nt' : ot >= 39 && !nt ? 'ot' : 'part' });
  }
  return out;
}

// A zip file (eBible's downloads) → its entries; then one entry's bytes. Only what eBible's files use: stored or deflated.
function zipEntries(buf) {
  let e = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('not a zip file');
  const n = buf.readUInt16LE(e + 10), out = [];
  let p = buf.readUInt32LE(e + 16);
  for (let k = 0; k < n; k++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new Error('damaged zip file');
    const nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32);
    out.push({ name: buf.toString('utf8', p + 46, p + 46 + nl), method: buf.readUInt16LE(p + 10), csize: buf.readUInt32LE(p + 20), size: buf.readUInt32LE(p + 24), at: buf.readUInt32LE(p + 42) });
    p += 46 + nl + xl + cl;
  }
  return out;
}
function zipRead(buf, x) {
  if (x.at + 30 > buf.length || buf.readUInt32LE(x.at) !== 0x04034b50) throw new Error('damaged zip file');
  const start = x.at + 30 + buf.readUInt16LE(x.at + 26) + buf.readUInt16LE(x.at + 28), data = buf.subarray(start, start + x.csize);
  if (data.length !== x.csize) throw new Error('damaged zip file');
  if (x.method === 0) return Buffer.from(data);
  if (x.method === 8) return zlib.inflateRawSync(data, { maxOutputLength: ZIP_MAX });
  throw new Error('zip method ' + x.method);
}
// The USFX file in one of eBible's zips (next to signature.txt.asc, BookNames.xml…): the biggest file that is USFX
function usfxFromZip(buf) {
  const list = zipEntries(buf).filter((x) => !/\/$/.test(x.name) && x.size > 0 && x.size < ZIP_MAX).sort((a, b) => b.size - a.size).slice(0, 4);
  for (const x of list) {
    const b = zipRead(buf, x);
    if (/<usfx[\s>]/.test(b.subarray(0, 4096).toString('utf8'))) return b.toString('utf8');
  }
  return null;
}

// The books, by their USFM codes: 1–66 as in getBible, then the deuterocanonical and other books
const USFM = ('GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL ' +
  'MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV ' +
  'TOB JDT ESG WIS SIR BAR LJE S3Y SUS BEL 1MA 2MA 3MA 4MA 1ES 2ES MAN PS2 ODA PSS EZA 5EZ 6EZ DAG PS3 2BA LBA JUB ENO 1MQ 2MQ 3MQ REP 4BA LAO').split(' ');
const BOOK_NR = new Map(USFM.map((b, i) => [b, i + 1]));
// other spellings some files use
for (const [k, v] of Object.entries({ EZE: 'EZK', JOE: 'JOL', NAH: 'NAM', SOS: 'SNG', SON: 'SNG', JAM: 'JAS', JOH: 'JHN', JDE: 'JUD', ECL: 'ECC', PSM: 'PSA', '1JO': '1JN', '2JO': '2JN', '3JO': '3JN' })) BOOK_NR.set(k, BOOK_NR.get(v));
const BOOK_EN = ('Genesis|Exodus|Leviticus|Numbers|Deuteronomy|Joshua|Judges|Ruth|1 Samuel|2 Samuel|1 Kings|2 Kings|1 Chronicles|2 Chronicles|Ezra|Nehemiah|Esther|Job|Psalms|' +
  'Proverbs|Ecclesiastes|Song of Solomon|Isaiah|Jeremiah|Lamentations|Ezekiel|Daniel|Hosea|Joel|Amos|Obadiah|Jonah|Micah|Nahum|Habakkuk|Zephaniah|Haggai|Zechariah|Malachi|' +
  'Matthew|Mark|Luke|John|Acts|Romans|1 Corinthians|2 Corinthians|Galatians|Ephesians|Philippians|Colossians|1 Thessalonians|2 Thessalonians|1 Timothy|2 Timothy|Titus|' +
  'Philemon|Hebrews|James|1 Peter|2 Peter|1 John|2 John|3 John|Jude|Revelation').split('|');
// Words that are not part of a verse: notes, cross references, headings, chapter and verse labels, figures, remarks
const USFX_SKIP = new Set(['f', 'fe', 'ef', 'x', 'ex', 'note', 's', 'ms', 'mr', 'sr', 'r', 'sp', 'cl', 'cp', 'vp', 'ca', 'va', 'fig', 'rem', 'h', 'toc', 'id', 'ide',
  'generated', 'rq', 'sts', 'restore', 'languagecode', 'qa', 'cd', 'sd', 'lit', 'cls']);
// …and paragraphs marked as one of those (<p sfm="s1">), or as part of a book's introduction (is, ip, io1…)
const USFX_SKIP_STYLE = /^(?:mt|mte|ms|mr|s|sr|r|sp|sd|cl|cd|qa|rem|lit|cls|restore|i[a-z]+)\d*$/;
// Elements that start or end a line: a space between their words
const USFX_BREAK = new Set(['p', 'q', 'b', 'li', 'pi', 'm', 'mi', 'pm', 'pc', 'pr', 'qc', 'qr', 'qm', 'nb', 'table', 'tr', 'th', 'tc', 'thr', 'tcr', 'd', 'lh', 'lf', 'lim', 'ph', 'pmo', 'pmc', 'pmr']);
const ENTITY = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const unent = (t) => t.indexOf('&') < 0 ? t : t.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); try { return String.fromCodePoint(n); } catch (er) { return ''; } }
  return ENTITY[e.toLowerCase()] !== undefined ? ENTITY[e.toLowerCase()] : m;
});
const ATTR = {};
for (const n of ['id', 'sfm', 'style', 'level']) ATTR[n] = new RegExp('(?:^|\\s)' + n + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')');
const attrOf = (a, n) => { const m = a && a.match(ATTR[n]); return m ? (m[1] !== undefined ? m[1] : m[2]) : ''; };

// A USFX file (eBible) → the small form. meta: { id, name, lang, language, dir } from eBible's list.
function fromUsfx(xml, meta) {
  const books = new Map(), stack = [];
  let book = null, code = '', c = 0, v = 0, text = '', skip = 0, cap = null, capText = '', langCode = '';
  const end = () => {
    if (book && c > 0 && v > 0) {
      const t = text.replace(/\u00b6/g, '').replace(/\s+/g, ' ').trim();
      if (t) { let ch = book.ch.get(c); if (!ch) book.ch.set(c, ch = new Map()); ch.set(v, ch.has(v) ? ch.get(v) + ' ' + t : t); }
    }
    v = 0; text = '';
  };
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<![^>]*>|<(\/?)([A-Za-z_][\w.:-]*)([^>]*?)(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(xml))) {
    const words = m[6] !== undefined ? m[6] : m[1];
    if (words !== undefined) { // words
      if (cap) capText += words;
      else if (v > 0 && !skip) text += unent(words);
      continue;
    }
    if (!m[3]) continue; // a comment or a declaration
    const closing = m[2] === '/', name = m[3].toLowerCase(), attrs = m[4] || '', single = m[5] === '/' || /\/\s*$/.test(attrs);
    if (closing) {
      // the element closes, and any left open inside it (a file that does not close every element)
      let k = stack.length - 1;
      while (k >= 0 && stack[k].name !== name) k--;
      if (k >= 0) {
        while (stack.length > k) { const o = stack.pop(); if (o.skip) skip--; if (o.cap) { if (cap) store(); cap = null; } }
      }
      if (name === 'book') { end(); book = null; code = ''; }
      else if (USFX_BREAK.has(name) && v > 0 && !skip) text += ' ';
      continue;
    }
    if (name === 'v') { end(); const n = parseInt(attrOf(attrs, 'id'), 10); if (n > 0 && book && c > 0) v = n; if (!single) stack.push({ name, skip: false }); continue; }
    if (name === 've') { end(); if (!single) stack.push({ name, skip: false }); continue; }
    if (name === 'c') { end(); c = parseInt(attrOf(attrs, 'id'), 10) || 0; if (!single) stack.push({ name, skip: false }); continue; }
    if (name === 'book') {
      end(); stack.length = 0; skip = 0; cap = null; c = 0;
      code = attrOf(attrs, 'id').toUpperCase().trim();
      const nr = BOOK_NR.get(code);
      book = nr ? (books.get(nr) || { nr, code, names: {}, ch: new Map() }) : null;
      if (book) books.set(nr, book);
      if (!single) stack.push({ name, skip: false });
      continue;
    }
    if (USFX_BREAK.has(name) && v > 0 && !skip) text += ' ';
    if (single) continue;
    const skips = USFX_SKIP.has(name) || (name === 'p' && USFX_SKIP_STYLE.test((attrOf(attrs, 'sfm') || attrOf(attrs, 'style')).toLowerCase()));
    // the book's name: <toc level="2"> (short), else <h>, else <toc level="1">; and the language, if eBible's list did not give it
    let k = '';
    if (!skip && book && name === 'h') k = 'h';
    else if (!skip && book && name === 'toc') k = 'toc' + (attrOf(attrs, 'level') || '1');
    else if (name === 'languagecode' && !book) k = 'lang';
    if (k) { if (cap) store(); cap = k; capText = ''; }
    stack.push({ name, skip: skips, cap: !!k });
    if (skips) skip++;
  }
  end();
  function store() {
    const t = unent(capText).replace(/\s+/g, ' ').trim();
    if (cap === 'lang') langCode = t.toLowerCase();
    else if (book && t && !book.names[cap]) book.names[cap] = t;
    capText = '';
  }
  const out = [...books.values()].sort((a, b) => a.nr - b.nr).map((b) => ({
    nr: b.nr,
    name: b.names.toc2 || b.names.h || b.names.toc1 || BOOK_EN[b.nr - 1] || b.code,
    ch: [...b.ch.entries()].sort((x, y) => x[0] - y[0]).map(([cn, vs]) => ({ c: cn, v: [...vs.entries()].sort((x, y) => x[0] - y[0]) }))
  })).filter((b) => b.ch.length);
  if (!out.length) return null;
  meta = meta || {};
  const lang = meta.lang || LANG2[langCode] || langCode;
  return { id: meta.id || '', name: meta.name || meta.id || '', lang, language: meta.language || '', dir: meta.dir === 'rtl' ? 'rtl' : 'ltr', books: out };
}

/* ---------- on this computer ---------- */
function createBibles({ onProgress = () => {} } = {}) {
  const folder = () => path.join(app.getPath('userData'), 'Bibles');
  const file = (id) => path.join(folder(), id + '.json');
  const downloads = new Map(); // id -> AbortController
  let ebInfo = new Map(); // eBible's versions, by id (for their file names)

  async function have(id) { try { return (await fs.promises.stat(file(id))).size > 1000; } catch (e) { return false; } }
  async function writeAtomic(f, text) {
    await fs.promises.mkdir(path.dirname(f), { recursive: true });
    await fs.promises.writeFile(f + '.part', text, 'utf8');
    await fs.promises.rename(f + '.part', f);
  }
  // One source's list: kept for a week, and kept for when there is no internet
  async function listOf(cacheName, url, clean) {
    const cacheFile = path.join(folder(), cacheName);
    let list = null, fresh = false, online = true;
    try {
      const st = await fs.promises.stat(cacheFile);
      list = clean(await fs.promises.readFile(cacheFile, 'utf8'));
      fresh = Date.now() - st.mtimeMs < CATALOG_DAYS * 864e5 && list.length > 0;
    } catch (e) { list = null; }
    if (!fresh) {
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 20000);
      try {
        const res = await net.fetch(url, { signal: ctl.signal, cache: 'no-store' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const body = await res.text(), got = clean(body);
        if (got.length) { list = got; await writeAtomic(cacheFile, body).catch(() => {}); }
      } catch (e) { online = false; } finally { clearTimeout(t); }
    }
    return { online, list: list || [] };
  }

  // Every version of both sources (each list asked for once a week), with the ones on this computer
  async function catalog() {
    const safe = (f) => (t) => { try { return f(t); } catch (e) { return []; } };
    const [gb, eb] = await Promise.all([
      listOf('versions.json', SOURCE + 'translations.json', safe((t) => cleanCatalog(JSON.parse(t)))),
      listOf('ebible.csv', EBIBLE + 'translations.csv', safe(cleanEbible))
    ]);
    if (eb.list.length) ebInfo = new Map(eb.list.map((x) => [x.id, x]));
    const list = gb.list.concat(eb.list);
    // versions on this computer that the lists no longer have still show
    let mine = [];
    try { mine = (await fs.promises.readdir(folder())).filter((n) => /\.json$/.test(n) && n !== 'versions.json').map((n) => n.slice(0, -5)).filter((id) => ID.test(id)); } catch (e) {}
    for (const id of mine) if (!list.some((x) => x.id === id)) list.push({ id, src: id.startsWith('eb-') ? 'ebible' : 'getbible', abbr: id.replace(/^eb-/, '').toUpperCase().slice(0, 14), name: id, lang: '', language: '', license: '', dir: 'ltr' });
    return { online: gb.online && eb.online, sources: { getbible: gb.online, ebible: eb.online }, list: list.map((x) => Object.assign({}, x, { ready: mine.includes(x.id), downloading: downloads.has(x.id) })) };
  }

  // The whole file at url, with the download's progress
  async function fetchAll(url, id, ctl) {
    let res;
    try { res = await net.fetch(url, { signal: ctl.signal, cache: 'no-store' }); } catch (e) { throw new Error(ctl.signal.aborted ? ERR.stopped : ERR.offline); }
    if (res.status === 404) throw new Error(ERR.unknown);
    if (!res.ok || !res.body) throw new Error(ERR.server);
    const total = res.headers.get('content-encoding') ? 0 : Number(res.headers.get('content-length')) || 0;
    const reader = res.body.getReader(), chunks = [];
    ctl.signal.addEventListener('abort', () => { reader.cancel().catch(() => {}); });
    let got = 0, last = -2;
    for (;;) {
      let r;
      try { r = await reader.read(); } catch (e) { throw new Error(ctl.signal.aborted ? ERR.stopped : ERR.cut); }
      if (ctl.signal.aborted) throw new Error(ERR.stopped);
      if (r.done) break;
      chunks.push(Buffer.from(r.value)); got += r.value.length;
      if (got > ZIP_MAX) throw new Error(ERR.bad);
      const pct = total ? Math.min(99, Math.floor(got / total * 100)) : -1;
      if (pct !== last || !total) { last = pct; try { onProgress({ id, pct, mb: Math.round(got / 104857.6) / 10 }); } catch (e) {} }
    }
    if (total && got !== total) throw new Error(ERR.cut);
    return Buffer.concat(chunks);
  }

  // Downloads one version (about 1 to 6 MB) and keeps it. Resolves { ok: true } or { ok: false, error }.
  async function download(id) {
    id = String(id || '').toLowerCase();
    if (!ID.test(id)) return { ok: false, error: ERR.unknown };
    if (await have(id)) return { ok: true };
    if (downloads.has(id)) return { ok: false, error: '', busy: true };
    const ctl = new AbortController();
    downloads.set(id, ctl);
    try {
      let small = null, size = 0;
      if (id.startsWith('eb-')) {
        if (!ebInfo.has(id)) await catalog().catch(() => {});
        const info = ebInfo.get(id);
        if (!info) throw new Error(ERR.unknown);
        const zip = await fetchAll(EBIBLE + encodeURIComponent(info.key) + '_usfx.zip', id, ctl);
        size = zip.length;
        try { const xml = usfxFromZip(zip); small = xml ? fromUsfx(xml, info) : null; } catch (e) { console.error('[M TECH Lyrics] bible', id, e); small = null; }
      } else {
        if (!GB_ID.test(id)) throw new Error(ERR.unknown);
        const buf = await fetchAll(SOURCE + id + '.json', id, ctl);
        size = buf.length;
        try { small = compact(JSON.parse(buf.toString('utf8')), id); } catch (e) { small = null; }
      }
      if (ctl.signal.aborted) throw new Error(ERR.stopped);
      if (!small) throw new Error(ERR.bad);
      try { await writeAtomic(file(id), JSON.stringify(small)); } catch (e) { throw new Error(ERR.disk); }
      try { onProgress({ id, pct: 100, mb: Math.round(size / 104857.6) / 10 }); } catch (e) {}
      return { ok: true };
    } catch (e) {
      const msg = ctl.signal.aborted ? ERR.stopped : Object.values(ERR).includes(e && e.message) ? e.message : ERR.offline;
      if (!Object.values(ERR).includes(e && e.message)) console.error('[M TECH Lyrics] bible', e);
      return { ok: false, error: msg };
    } finally {
      downloads.delete(id);
    }
  }
  function cancel(id) { const c = downloads.get(String(id)); if (c) c.abort(); return !!c; }
  async function remove(id) {
    id = String(id || '');
    if (!ID.test(id) || downloads.has(id)) return false;
    try { await fs.promises.rm(file(id), { force: true }); return true; } catch (e) { return false; }
  }
  // For the local server: the file behind /bible/<id>.json, when that version is on this computer
  function served(id) {
    if (!ID.test(id)) return null;
    try { return fs.statSync(file(id)).isFile() ? file(id) : null; } catch (e) { return null; }
  }
  function stopAll() { for (const c of downloads.values()) c.abort(); }

  return { catalog, download, cancel, remove, file: served, stopAll };
}

module.exports = { createBibles, compact, cleanCatalog, cleanEbible, parseCsv, fromUsfx, usfxFromZip, zipEntries, ebAbbr, LANG2, ERR };
