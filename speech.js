'use strict';
/* SPEECH TO TEXT for M TECH Lyrics: the speech models.
   The controller writes what the microphone hears with Vosk (app/speech/): free and private, and no internet is
   needed once a language is on this computer. Each language has a speech model of about 40 MB, downloaded once
   from the Vosk project (alphacephei.com) the first time that language is used, and kept with the program's data
   (an update of the program does not download it again). The local server (server.js) hands a model to the
   controller at /speech/model/<file>.zip. */
const { app, net } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');

const SOURCE = 'https://alphacephei.com/vosk/models/';
// Small models (Apache 2.0). mb is about the download size.
const MODELS = {
  en: { file: 'vosk-model-small-en-us-0.15', mb: 40, name: 'English' },
  fr: { file: 'vosk-model-small-fr-0.22', mb: 41, name: 'Français' },
  es: { file: 'vosk-model-small-es-0.42', mb: 39, name: 'Español' },
  it: { file: 'vosk-model-small-it-0.22', mb: 48, name: 'Italiano' },
  pt: { file: 'vosk-model-small-pt-0.3', mb: 31, name: 'Português' },
  de: { file: 'vosk-model-small-de-0.15', mb: 45, name: 'Deutsch' },
  nl: { file: 'vosk-model-small-nl-0.22', mb: 39, name: 'Nederlands' },
  pl: { file: 'vosk-model-small-pl-0.22', mb: 50, name: 'Polski' },
  ru: { file: 'vosk-model-small-ru-0.22', mb: 45, name: 'Русский' },
  tr: { file: 'vosk-model-small-tr-0.3', mb: 35, name: 'Türkçe' },
  hi: { file: 'vosk-model-small-hi-0.22', mb: 42, name: 'हिन्दी' },
  zh: { file: 'vosk-model-small-cn-0.22', mb: 42, name: '中文' }
};
const ZIP_MAGIC = 0x04034b50; // "PK\3\4", the start of a zip file

// The messages the controller shows (it has them in every language of SETTINGS > LANGUAGE)
const ERR = {
  lang: 'This language is not available.',
  offline: 'No internet connection. Connect to the internet once to download this language.',
  server: 'The speech model server is not answering. Try again later.',
  cut: 'The download stopped before the end. Check the internet connection and try again.',
  bad: 'The downloaded file is not a speech model. Try again later.',
  disk: 'The speech model could not be saved on this computer. Check that the disk has free space.',
  stopped: 'Download stopped.'
};

function createSpeech({ onProgress = () => {} } = {}) {
  const folder = () => path.join(app.getPath('userData'), 'Speech models');
  const zipName = (m) => m.file + '.zip';
  const zipPath = (m) => path.join(folder(), zipName(m));
  const downloads = new Map(); // id -> { ctl, pct }

  async function isZip(file) {
    let fh = null;
    try {
      fh = await fs.promises.open(file, 'r');
      const b = Buffer.alloc(4);
      const { bytesRead } = await fh.read(b, 0, 4, 0);
      return bytesRead === 4 && b.readUInt32LE(0) === ZIP_MAGIC;
    } catch (e) { return false; } finally { if (fh) await fh.close().catch(() => {}); }
  }
  async function ready(m) {
    try { const st = await fs.promises.stat(zipPath(m)); return st.isFile() && st.size > 1e6; } catch (e) { return false; }
  }

  // Every language, and whether it is on this computer
  async function list() {
    return Promise.all(Object.entries(MODELS).map(async ([id, m]) => {
      const d = downloads.get(id);
      return { id, name: m.name, mb: m.mb, ready: await ready(m), downloading: !!d, pct: d ? d.pct : 0, url: '/speech/model/' + zipName(m) };
    }));
  }

  // Downloads one language. Resolves { ok: true } or { ok: false, error }.
  async function download(id) {
    const m = Object.prototype.hasOwnProperty.call(MODELS, id) ? MODELS[id] : null;
    if (!m) return { ok: false, error: ERR.lang };
    if (await ready(m)) return { ok: true };
    if (downloads.has(id)) return { ok: false, error: '', busy: true }; // already on its way (the controller follows it)
    const ctl = new AbortController(), state = { ctl, pct: 0 };
    downloads.set(id, state);
    const part = zipPath(m) + '.part';
    const tell = (pct, mb) => { state.pct = pct; try { onProgress({ id, pct, mb: Math.round(mb * 10) / 10 }); } catch (e) {} };
    let out = null;
    try {
      try { await fs.promises.mkdir(folder(), { recursive: true }); } catch (e) { throw new Error(ERR.disk); }
      let res;
      try { res = await net.fetch(SOURCE + zipName(m), { signal: ctl.signal, redirect: 'follow', cache: 'no-store' }); } catch (e) {
        throw new Error(ctl.signal.aborted ? ERR.stopped : ERR.offline);
      }
      if (!res.ok || !res.body) throw new Error(ERR.server);
      const expected = res.headers.get('content-encoding') ? 0 : Number(res.headers.get('content-length')) || 0;
      const total = expected || m.mb * 1048576;
      out = fs.createWriteStream(part);
      const failed = new Promise((resolve, reject) => out.once('error', () => reject(new Error(ERR.disk))));
      failed.catch(() => {});
      const reader = res.body.getReader();
      ctl.signal.addEventListener('abort', () => { reader.cancel().catch(() => {}); });
      let got = 0, last = -1;
      tell(0, 0);
      for (;;) {
        let r;
        try { r = await Promise.race([reader.read(), failed]); } catch (e) {
          if (ctl.signal.aborted) throw new Error(ERR.stopped);
          throw e && e.message === ERR.disk ? e : new Error(ERR.cut);
        }
        if (ctl.signal.aborted) throw new Error(ERR.stopped);
        if (r.done) break;
        got += r.value.length;
        if (!out.write(r.value)) await Promise.race([new Promise((resolve) => out.once('drain', resolve)), failed]);
        const pct = Math.min(99, Math.floor(got / total * 100));
        if (pct !== last) { last = pct; tell(pct, got / 1048576); }
      }
      await new Promise((resolve, reject) => { out.once('error', () => reject(new Error(ERR.disk))); out.end(resolve); });
      out = null;
      if (expected && got !== expected) throw new Error(ERR.cut);
      if (got < 1e6 || !(await isZip(part))) throw new Error(ERR.bad);
      try { await fs.promises.rename(part, zipPath(m)); } catch (e) { throw new Error(ERR.disk); }
      tell(100, got / 1048576);
      return { ok: true };
    } catch (e) {
      if (out) out.destroy();
      await fs.promises.rm(part, { force: true }).catch(() => {});
      const msg = ctl.signal.aborted ? ERR.stopped : Object.values(ERR).includes(e && e.message) ? e.message : ERR.offline;
      if (!Object.values(ERR).includes(e && e.message)) console.error('[M TECH Lyrics] speech model', e);
      return { ok: false, error: msg };
    } finally {
      downloads.delete(id);
    }
  }

  function cancel(id) { const d = downloads.get(id); if (d) d.ctl.abort(); return !!d; }
  async function remove(id) {
    const m = Object.prototype.hasOwnProperty.call(MODELS, id) ? MODELS[id] : null;
    if (!m || downloads.has(id)) return false;
    try { await fs.promises.rm(zipPath(m), { force: true }); return true; } catch (e) { return false; }
  }
  // For the local server: the model file behind /speech/model/<name>, when it is on this computer
  function file(name) {
    const m = Object.values(MODELS).find((x) => zipName(x) === name);
    if (!m) return null;
    const f = zipPath(m);
    try { return fs.statSync(f).isFile() ? f : null; } catch (e) { return null; }
  }
  function stopAll() { for (const d of downloads.values()) d.ctl.abort(); }

  return { list, download, cancel, remove, file, stopAll };
}

/* AUDIO INPUT, Windows: every recording device Windows knows, also the ones the controller cannot see because Windows
   switched them off (Stereo Mix often is) or nothing is plugged into them. Read from the registry (MMDevices) with
   PowerShell, as UTF-8 JSON: s = DeviceState (1 on, 2 switched off, 4 not there, 8 nothing plugged in), n = the input's
   name ("Microphone", "Stereo Mix"), a = its sound card ("Realtek(R) Audio"). */
const CAPTURE_PS = [
  "$ErrorActionPreference = 'SilentlyContinue'",
  "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
  "$k = Get-Item -LiteralPath 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\MMDevices\\Audio\\Capture'",
  "$list = @(foreach ($id in $k.GetSubKeyNames()) {",
  "  $d = $null; $p = $null",
  "  try { $d = $k.OpenSubKey($id) } catch { }",
  "  if (-not $d) { continue }",
  "  try { $p = $d.OpenSubKey('Properties') } catch { }",
  "  $n = ''; $a = ''",
  "  if ($p) { $n = [string]$p.GetValue('{a45c254e-df1c-4efd-8020-67d146a850e0},2'); $a = [string]$p.GetValue('{b3f8fa53-0004-438e-9003-51a46e139bfc},6') }",
  "  [pscustomobject]@{ s = [int64]$d.GetValue('DeviceState', 0); n = $n; a = $a }",
  "})",
  "ConvertTo-Json -InputObject $list -Compress"
].join('\n');
const CAPTURE_STATE = { 1: 'on', 2: 'off', 4: 'gone', 8: 'unplugged' };
function parseCapture(out) {
  let j;
  try { j = JSON.parse(String(out || '').replace(/^\uFEFF/, '').trim() || '[]'); } catch (e) { return []; }
  if (!Array.isArray(j)) j = j && typeof j === 'object' ? [j] : [];
  return j.map((x) => {
    const n = String((x && x.n) || '').trim(), a = String((x && x.a) || '').trim();
    return { state: CAPTURE_STATE[Number(x && x.s) & 0xF] || '', name: n && a ? n + ' (' + a + ')' : n || a };
  }).filter((x) => x.state && x.name);
}
function captureDevices() {
  if (process.platform !== 'win32') return Promise.resolve(null);
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', CAPTURE_PS],
      { timeout: 10000, windowsHide: true, maxBuffer: 1 << 20 }, (err, out) => resolve(err ? [] : parseCapture(out)));
  });
}
// Windows' sound settings, on the Recording tab (where switched-off inputs are turned on)
function openSoundSettings() {
  if (process.platform !== 'win32') return false;
  execFile('control.exe', ['mmsys.cpl,,1'], () => {});
  return true;
}

module.exports = { createSpeech, MODELS, ERR, captureDevices, openSoundSettings, parseCapture };
