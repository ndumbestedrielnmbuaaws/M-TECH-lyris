'use strict';
/* BACKGROUND pictures and videos chosen on this computer (STYLE > BACKGROUND). Each one is copied into the program's own
   folder (Backgrounds), so the outputs keep showing it even if the original file is moved or its USB stick is removed.
   The server shows them at /media/<name> (server.js). media.json keeps each one's original name, for the chooser. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const KINDS = { jpg: 'image', jpeg: 'image', png: 'image', gif: 'image', webp: 'image', bmp: 'image', mp4: 'video', m4v: 'video', webm: 'video', mov: 'video', ogv: 'video' };
const TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp',
  mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', ogv: 'video/ogg' };
const NAME = /^[a-z0-9-]{1,60}\.(jpg|jpeg|png|gif|webp|bmp|mp4|m4v|webm|mov|ogv)$/;
const EXTENSIONS = Object.keys(KINDS);

function createMedia({ dir }) {
  const index = () => path.join(dir(), 'media.json');
  async function readIndex() {
    try { const j = JSON.parse(await fs.promises.readFile(index(), 'utf8')); return j && typeof j === 'object' ? j : {}; } catch (e) { return {}; }
  }
  async function writeIndex(j) {
    const tmp = index() + '.part';
    await fs.promises.writeFile(tmp, JSON.stringify(j));
    await fs.promises.rename(tmp, index());
  }
  // the file for a name in a link, or null (only names this module makes, so nothing else on the computer can be read)
  function file(name) {
    if (!NAME.test(String(name || ''))) return null;
    const f = path.join(dir(), name);
    try { return fs.statSync(f).isFile() ? f : null; } catch (e) { return null; }
  }
  const type = (name) => TYPES[String(name).split('.').pop()] || 'application/octet-stream';
  // Copy a chosen file in. The same file chosen again is kept once.
  async function add(src) {
    const ext = path.extname(src).slice(1).toLowerCase();
    if (!KINDS[ext]) throw new Error('kind');
    const st = await fs.promises.stat(src);
    if (!st.isFile() || !st.size) throw new Error('empty');
    const base = path.basename(src, path.extname(src));
    const slug = base.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'background';
    const hash = crypto.createHash('sha1').update(path.resolve(src) + '|' + st.size + '|' + st.mtimeMs).digest('hex').slice(0, 10);
    const name = slug + '-' + hash + '.' + ext;
    await fs.promises.mkdir(dir(), { recursive: true });
    const dest = path.join(dir(), name);
    if (!file(name)) {
      const part = dest + '.part';
      await fs.promises.copyFile(src, part);
      await fs.promises.rename(part, dest);
    }
    const j = await readIndex();
    j[name] = { label: base.slice(0, 80), kind: KINDS[ext], at: Date.now() };
    await writeIndex(j);
    return { name, label: j[name].label, kind: KINDS[ext] };
  }
  // The ones kept, newest first
  async function list() {
    const j = await readIndex();
    return Object.keys(j).filter((n) => file(n)).map((n) => ({ name: n, label: String(j[n].label || n), kind: KINDS[n.split('.').pop()], at: +j[n].at || 0 }))
      .sort((a, b) => b.at - a.at);
  }
  async function remove(name) {
    const f = file(name);
    const j = await readIndex();
    delete j[name];
    await writeIndex(j).catch(() => {});
    if (f) await fs.promises.unlink(f).catch(() => {});
    return true;
  }
  return { add, list, remove, file, type };
}

module.exports = { createMedia, EXTENSIONS };
