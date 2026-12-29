'use strict';
/* SPEECH TO TEXT, online: Google Chrome or Microsoft Edge writes the words with its own online speech service, which
   is more accurate than the speech models on this computer and keeps up with the speaker. The program opens a small
   window of that browser with the listening page (app/listen.html, served by server.js); the page listens to the
   input chosen in AUDIO INPUT and sends the words back through the local server (ws://localhost:4747/speech/link),
   and they reach the controller like the words of the speech models do. It needs internet.
   The browser keeps its own folder in the program's data ("Online speech"), apart from the person's own browser, so
   it remembers that the microphone may be used and never touches their tabs, sign-ins or history. */
const { app } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');

const GONE_AFTER = 3000; // the page's link stays away this long: its window was closed
const STOP_GRACE = 1500; // after STOP, the last words still come in before the window closes
const MAX_TEXT = 4000;

/** Where Chrome and Edge are installed, best first. MTECH_SPEECH_BROWSER (a path) comes first, for testing. */
function candidates() {
  const env = process.env, list = [];
  if (env.MTECH_SPEECH_BROWSER) list.push({ name: env.MTECH_SPEECH_BROWSER_NAME || 'Google Chrome', exe: env.MTECH_SPEECH_BROWSER });
  if (process.platform === 'win32') {
    const roots = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean);
    for (const r of roots) list.push({ name: 'Google Chrome', exe: path.join(r, 'Google', 'Chrome', 'Application', 'chrome.exe') });
    for (const r of roots) list.push({ name: 'Microsoft Edge', exe: path.join(r, 'Microsoft', 'Edge', 'Application', 'msedge.exe') });
  } else if (process.platform === 'darwin') {
    list.push({ name: 'Google Chrome', exe: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
    list.push({ name: 'Microsoft Edge', exe: '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge' });
  } else {
    for (const p of ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/opt/google/chrome/chrome']) list.push({ name: 'Google Chrome', exe: p });
    for (const p of ['/usr/bin/microsoft-edge', '/usr/bin/microsoft-edge-stable', '/opt/microsoft/msedge/msedge']) list.push({ name: 'Microsoft Edge', exe: p });
  }
  return list;
}
function findBrowser() {
  for (const c of candidates()) {
    try { if (fs.statSync(c.exe).isFile()) return c; } catch (e) { /* not installed there */ }
  }
  return null;
}

/**
 * @param {{ url: () => string, onEvent: (m: object) => void }} o
 *   url: the local server's address (http://localhost:4747/), or '' when this program does not serve it;
 *   onEvent: the words and states for the controller ({ t: 'partial' | 'final', text } or { t: 'state', s }).
 */
function createOnline({ url, onEvent }) {
  let child = null, token = '', link = null, want = false, goneT = null, killT = null, resetNext = false;
  const dir = () => path.join(app.getPath('userData'), 'Online speech');
  const tell = (m) => { try { onEvent(m); } catch (e) { /* the controller is closing */ } };

  /** Ends the browser window; resolves once it is gone (at most 3 s), so the next one can use the same folder */
  function kill() {
    clearTimeout(killT); killT = null;
    const c = child; child = null;
    if (!c || c.exitCode != null || c.signalCode != null) return Promise.resolve();
    return new Promise((resolve) => {
      const t = setTimeout(resolve, 3000);
      c.once('exit', () => { clearTimeout(t); resolve(); });
      if (process.platform === 'win32' && c.pid) execFile('taskkill', ['/pid', String(c.pid), '/T', '/F'], { windowsHide: true }, () => {});
      else { try { c.kill('SIGTERM'); } catch (e) {} }
    });
  }
  function drop() { // forget the page that was listening
    clearTimeout(goneT); goneT = null;
    const l = link; link = null;
    if (l) { try { l.close(); } catch (e) {} }
  }
  function stopNow() { want = false; drop(); return kill(); }

  return {
    /** The browser that writes the words, or null: { name } */
    which() {
      if (!url()) return null;
      const b = findBrowser();
      return b ? { name: b.name } : null;
    },

    /** Opens the listening window. o: { lang: 'en-US', mic: the input's name ('' = the default), ui: 'en' } */
    async start(o) {
      await stopNow();
      const b = findBrowser(), base = url();
      if (!b || !base) return { ok: false, error: 'nobrowser' };
      token = crypto.randomBytes(16).toString('hex');
      if (resetNext) { // the microphone was blocked last time: a fresh folder asks again
        resetNext = false;
        await fs.promises.rm(dir(), { recursive: true, force: true }).catch(() => {});
      }
      const q = new URLSearchParams({
        k: token,
        lang: /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(String(o && o.lang)) ? o.lang : 'en-US',
        mic: String((o && o.mic) || '').slice(0, 200),
        ui: /^[a-z]{2,3}$/.test(String(o && o.ui)) ? o.ui : 'en',
        by: b.name
      });
      const args = ['--app=' + base + 'listen.html?' + q.toString(), '--user-data-dir=' + dir(), '--no-first-run',
        '--no-default-browser-check', '--disable-search-engine-choice-screen', '--hide-crash-restore-bubble',
        '--disable-features=Translate', '--window-size=500,360', '--window-position=60,60'];
      want = true;
      try {
        const c = spawn(b.exe, args, { stdio: 'ignore', windowsHide: false });
        child = c;
        c.on('error', (e) => {
          console.error('[M TECH Lyrics] online speech', e.message);
          if (child === c) child = null;
          if (want && !link) { want = false; tell({ t: 'state', s: 'closed' }); }
        });
        c.on('exit', () => { if (child === c) child = null; }); // the page's link tells whether the window is still there
      } catch (e) {
        want = false;
        return { ok: false, error: 'start' };
      }
      return { ok: true, browser: b.name };
    },

    /** STOP: the page stops listening (the last words still come), then its window closes */
    stop() {
      want = false;
      clearTimeout(goneT); goneT = null;
      if (link && link.readyState === 1) { try { link.send(JSON.stringify({ cmd: 'stop' })); } catch (e) {} }
      clearTimeout(killT);
      killT = setTimeout(() => { drop(); kill(); }, STOP_GRACE);
      return true;
    },

    /** At once (another START, or the program closing) */
    stopNow,

    /** server.js: a listening page connected (ws://…/speech/link?k=…); only the page this program opened is heard */
    link(ws, k) {
      k = String(k || '');
      if (!token || k.length !== token.length || !crypto.timingSafeEqual(Buffer.from(k), Buffer.from(token))) { try { ws.close(); } catch (e) {} return; }
      if (link && link !== ws) { try { link.close(); } catch (e) {} }
      link = ws;
      clearTimeout(goneT); goneT = null;
      if (!want) { try { ws.send(JSON.stringify({ cmd: 'stop' })); } catch (e) {} } // STOP came first
      ws.on('message', (data) => {
        if (ws !== link) return;
        let m; try { m = JSON.parse(String(data)); } catch (e) { return; }
        if (!m || typeof m !== 'object') return;
        if ((m.t === 'partial' || m.t === 'final') && typeof m.text === 'string') tell({ t: m.t, text: m.text.slice(0, MAX_TEXT) });
        else if (m.t === 'state' && /^[a-z-]{2,20}$/.test(String(m.s))) {
          if (m.s === 'blocked') resetNext = true;
          tell({ t: 'state', s: m.s });
        }
      });
      ws.on('close', () => {
        if (ws !== link) return;
        link = null;
        if (!want) return;
        clearTimeout(goneT);
        goneT = setTimeout(() => { goneT = null; if (want && !link) { want = false; kill(); tell({ t: 'state', s: 'closed' }); } }, GONE_AFTER);
      });
      ws.on('error', () => {});
    }
  };
}

module.exports = { createOnline, findBrowser };
