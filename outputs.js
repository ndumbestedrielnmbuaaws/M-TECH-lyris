'use strict';
/* NDI / WINDOWS CAPTURE for M TECH Lyrics: the destinations people tick in the controller.
   - Display window: the output page in a window titled "M TECH Lyrics Output", on green or black, either as a
     window to capture or full screen on a chosen screen (projector, TV).
   - NDI output: the output page drawn off screen at 1920×1080 with a see-through background, sent as an NDI
     source (name and frame rate chosen in the controller). The NDI Video Monitor shows the frames being sent. */
const { BrowserWindow, screen } = require('electron');
const path = require('path');

const W = 1920, H = 1080;
const BG = { green: '#00b140', black: '#000000' };
const FPS = [15, 25, 30, 50, 60];
const NAME = 'M TECH Lyrics';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cleanName = (n) => String(n || '').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 40) || NAME;
const cleanFps = (f) => (FPS.includes(+f) ? +f : 30);

// Chromium paints with the colour already multiplied by the alpha; NDI expects plain colour plus alpha.
function unpremultiply(d) {
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (a === 0 || a === 255) continue;
    const f = 255 / a;
    d[i] = Math.min(255, Math.round(d[i] * f));
    d[i + 1] = Math.min(255, Math.round(d[i + 1] * f));
    d[i + 2] = Math.min(255, Math.round(d[i + 2] * f));
  }
}

function createOutputs({ baseUrl, icon, onChange, t = (s) => s, lang = () => 'en' }) {
  let grandi = null, ndi = null, ndiError = '', ndiName = NAME, fps = 30, lastReceivers = -1;
  let capWin = null, capBg = 'green', capScreen = 'window';
  let monWin = null, monAt = 0;

  const page = (room, bg) => baseUrl + 'live.html?room=' + encodeURIComponent(room) + (bg ? '&bg=' + bg : '');
  const alive = (w) => !!(w && !w.isDestroyed());
  function receivers() { try { return ndi && ndi.sender ? ndi.sender.connections() : 0; } catch (e) { return 0; } }
  function displays() {
    const main = screen.getPrimaryDisplay().id;
    return screen.getAllDisplays().map((d, i) => ({
      id: String(d.id),
      label: 'Screen ' + (i + 1) + ' · ' + Math.round(d.size.width * d.scaleFactor) + '×' + Math.round(d.size.height * d.scaleFactor) + (d.id === main ? ' (this screen)' : '')
    }));
  }
  function status() {
    return {
      win: alive(capWin), bg: capBg, screen: capScreen, displays: displays(),
      ndi: !!ndi, ndiName, fps, ndiReceivers: receivers(), ndiError, monitor: alive(monWin)
    };
  }
  const changed = () => { try { onChange(status()); } catch (e) {} };
  setInterval(() => { const n = receivers(); if (n !== lastReceivers) { lastReceivers = n; if (ndi) changed(); } }, 1000).unref();
  try { screen.on('display-added', changed); screen.on('display-removed', changed); } catch (e) {}

  /* ── NDI output ── */
  function loadGrandi() {
    if (!grandi) { const m = require('grandi'); grandi = m.default || m; }
    return grandi;
  }
  async function startNdi(room) {
    ndiError = '';
    let g, sender;
    try { g = loadGrandi(); } catch (e) { console.error('[NDI]', e); ndiError = 'NDI could not start on this computer.'; return; }
    if (!g.isSupportedCPU()) { ndiError = 'This computer’s processor cannot run NDI.'; return; }
    try { sender = await g.send({ name: ndiName, clockVideo: true, clockAudio: false }); } catch (e) { console.error('[NDI]', e); ndiError = 'NDI could not start: ' + e.message; return; }
    // drawn at half size and twice the pixel density: exactly 1920×1080, and small enough that no screen cuts it down
    const win = new BrowserWindow({
      show: false, width: W / 2, height: H / 2, useContentSize: true, frame: false, transparent: true, backgroundColor: '#00000000',
      webPreferences: { offscreen: { deviceScaleFactor: 2 }, backgroundThrottling: false, sandbox: true, contextIsolation: true }
    });
    const state = { room, name: ndiName, win, sender, frame: null, running: true, done: null };
    ndi = state;
    win.webContents.setFrameRate(fps);
    win.webContents.on('paint', (e, dirty, image) => {
      if (!state.running) return;
      const size = image.getSize();
      if (!size.width || !size.height) return;
      const data = image.toBitmap(); // BGRA
      unpremultiply(data);
      state.frame = {
        xres: size.width, yres: size.height, frameRateN: fps * 1000, frameRateD: 1000, pictureAspectRatio: size.width / size.height,
        fourCC: g.FourCC.BGRA, frameFormatType: g.FrameType.Progressive, lineStrideBytes: size.width * 4, data
      };
      if (alive(monWin) && Date.now() - monAt > 100) { // the monitor gets a small copy, ten times a second at most
        monAt = Date.now();
        try { monWin.webContents.send('ndi:frame', image.resize({ width: 960 }).toDataURL()); } catch (err) {}
      }
    });
    win.webContents.on('render-process-gone', () => { if (state.running && !win.isDestroyed()) win.reload(); });
    win.loadURL(page(room));
    // send the latest picture again and again, like a camera: receivers get a steady frame rate
    state.done = (async () => {
      while (state.running) {
        if (!state.frame) { await sleep(50); continue; }
        const t = Date.now(), frame = state.frame;
        if (frame.frameRateN !== fps * 1000) frame.frameRateN = fps * 1000;
        try { await state.sender.video(frame); } catch (e) { await sleep(100); }
        const left = 1000 / fps - (Date.now() - t);
        if (left > 2) await sleep(left);
      }
    })();
    lastReceivers = -1;
  }
  async function stopNdi() {
    const s = ndi;
    ndi = null;
    if (!s) return;
    s.running = false;
    try { if (!s.win.isDestroyed()) s.win.destroy(); } catch (e) {}
    try { await Promise.race([s.done, sleep(1500)]); } catch (e) {}
    try { s.sender.destroy(); } catch (e) {}
    if (alive(monWin)) monWin.webContents.send('ndi:off');
  }
  async function setNdi(on, room, opts) {
    const name = cleanName(opts && opts.name), rate = cleanFps(opts && opts.fps);
    fps = rate;
    if (ndi) ndi.win.webContents.setFrameRate(fps);
    if (!on) { await stopNdi(); ndiName = name; ndiError = ''; return status(); }
    if (ndi && ndi.room === room && ndi.name === name) return status(); // a new frame rate needs no restart
    await stopNdi();
    ndiName = name;
    await startNdi(room);
    return status();
  }

  function monitorTexts() {
    if (!alive(monWin)) return;
    monWin.setTitle(t('NDI Video Monitor') + ' · ' + NAME);
    monWin.webContents.send('ndi:texts', { lang: lang(), tag: t('NDI VIDEO MONITOR'), wait: t('Waiting for the NDI picture…'), off: t('NDI output is off. Tick NDI output under Destinations.') });
  }

  function openMonitor() {
    if (alive(monWin)) { if (monWin.isMinimized()) monWin.restore(); monWin.focus(); return status(); }
    monWin = new BrowserWindow({
      width: 800, height: 450, useContentSize: true, title: t('NDI Video Monitor') + ' · ' + NAME, backgroundColor: '#202020', icon, autoHideMenuBar: true,
      webPreferences: { preload: path.join(__dirname, 'monitor-preload.js'), sandbox: true, contextIsolation: true }
    });
    monWin.setMenu(null);
    monWin.setAspectRatio(16 / 9);
    monWin.on('page-title-updated', (e) => e.preventDefault());
    monWin.on('closed', () => { monWin = null; changed(); });
    monWin.webContents.once('did-finish-load', () => {
      monitorTexts();
      if (!ndi) monWin.webContents.send('ndi:off');
      else if (ndi.win && !ndi.win.isDestroyed()) ndi.win.webContents.invalidate(); // paint once so the monitor fills at once
    });
    monWin.loadFile(path.join(__dirname, 'app', 'monitor.html'));
    return status();
  }

  /* ── Display window ── */
  function openWindow(room, bg, screenId) {
    capBg = BG[bg] ? bg : 'green';
    const disp = screenId && screenId !== 'window' ? screen.getAllDisplays().find((d) => String(d.id) === String(screenId)) : null;
    capScreen = disp ? String(disp.id) : 'window';
    const url = page(room, capBg);
    if (alive(capWin)) {
      if (capWin.__screen === capScreen) {
        capWin.setBackgroundColor(BG[capBg]);
        if (capWin.webContents.getURL() !== url) capWin.loadURL(url);
        if (capWin.isMinimized()) capWin.restore();
        capWin.showInactive();
        return status();
      }
      const old = capWin; capWin = null; old.destroy(); // moving to another screen: a new window there
    }
    const common = { title: NAME + ' Output', backgroundColor: BG[capBg], icon, autoHideMenuBar: true, webPreferences: { backgroundThrottling: false, sandbox: true, contextIsolation: true } };
    let win;
    if (disp) { // full screen on the chosen screen, for a projector or TV
      const b = disp.bounds;
      const mac = process.platform === 'darwin'; // a Mac's own full screen moves the window to a new desktop Space
      win = new BrowserWindow(Object.assign({ x: b.x, y: b.y, width: b.width, height: b.height, frame: false, show: false }, mac ? { simpleFullscreen: true } : { fullscreen: true }, common));
      win.once('ready-to-show', () => { win.setBounds(b); if (mac) win.setSimpleFullScreen(true); else win.setFullScreen(true); win.showInactive(); });
    } else { // a window to capture
      const area = screen.getPrimaryDisplay().workAreaSize;
      let w = Math.min(W, Math.round(area.width * 0.8)), h = Math.round(w * 9 / 16);
      if (h > area.height * 0.8) { h = Math.round(area.height * 0.8); w = Math.round(h * 16 / 9); }
      win = new BrowserWindow(Object.assign({ width: w, height: h, useContentSize: true }, common));
      win.setAspectRatio(16 / 9);
    }
    win.__screen = capScreen;
    win.setMenu(null);
    win.on('page-title-updated', (e) => e.preventDefault()); // the broadcast software finds it by this title
    win.on('closed', () => { if (capWin === win) { capWin = null; changed(); } });
    capWin = win;
    win.loadURL(url);
    return status();
  }
  function closeWindow() {
    const w = capWin; capWin = null;
    if (alive(w)) w.destroy();
    return status();
  }

  return {
    status,
    ndi: setNdi,
    capture: (open, room, opts) => (open ? openWindow(room, opts && opts.bg, opts && opts.screen) : closeWindow()),
    monitor: openMonitor,
    retext: monitorTexts, // the language changed
    // closing the program: stop NDI and close the windows right away
    shutdown() {
      const s = ndi; ndi = null;
      if (s) { s.running = false; try { if (!s.win.isDestroyed()) s.win.destroy(); } catch (e) {} }
      closeWindow();
      if (alive(monWin)) monWin.destroy();
    }
  };
}

module.exports = { createOutputs, unpremultiply, cleanName, cleanFps };
