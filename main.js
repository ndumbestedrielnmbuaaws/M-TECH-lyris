'use strict';
/* M TECH Lyrics for Windows — opens the lyrics controller in its own window and runs the local server
   (server.js) that output screens on this computer connect to. No internet needed (SPEECH TO TEXT needs it once
   per language, to download its speech model: speech.js). */
const { app, BrowserWindow, Menu, dialog, shell, ipcMain, systemPreferences } = require('electron');
const path = require('path');
const http = require('http');
const fs = require('fs');
const { createServer } = require('./server');
const { createOutputs } = require('./outputs');
const { createSpeech, captureDevices, openSoundSettings } = require('./speech');
const { createOnline } = require('./online');
const { createBibles } = require('./bible');
const { createMedia, EXTENSIONS: MEDIA_EXT } = require('./media');

const PORT = 4747; // fixed, so outputs already set up and the saved songs (kept per address) stay the same
const NAME = 'M TECH Lyrics';
const MAC = process.platform === 'darwin';
const ICON = path.join(__dirname, 'app', process.platform === 'win32' ? 'icon.ico' : 'icon.png');
const ROOM = /^[A-Za-z0-9_-]{1,40}$/;
let win = null, srv = null, info = null, outputs = null, closing = false; // closing: the user agreed to close (or Windows is shutting down)
// SPEECH TO TEXT: the speech models, downloaded once per language (speech.js); the controller follows each download
const speech = createSpeech({ onProgress: (p) => { if (win && !win.isDestroyed()) win.webContents.send('mtech:speech-progress', p); } });
// SPEECH TO TEXT online: Chrome or Edge writes the words (online.js); they go to the controller like the models' words.
// Only while this program serves the pages itself (srv), since the listening page sends the words to this server.
const online = createOnline({
  url: () => (srv && info ? info.url : ''),
  onEvent: (m) => { if (win && !win.isDestroyed()) win.webContents.send('mtech:speech-online', m); }
});
// BIBLE: the Bible versions, downloaded once each (bible.js)
const bibles = createBibles({ onProgress: (p) => { if (win && !win.isDestroyed()) win.webContents.send('mtech:bible-progress', p); } });
// BACKGROUND: the pictures and videos chosen on this computer, kept in the program's folder (media.js)
const media = createMedia({ dir: () => path.join(app.getPath('userData'), 'Backgrounds') });

// The language people tick in the controller (SETTINGS > LANGUAGE). The controller sends its words; they are kept
// in language.json so the menus and the first messages are right from the start next time.
let uiLang = 'en', words = {};
const LANG_FILE = () => path.join(app.getPath('userData'), 'language.json');
function L(s, ...args) {
  const w = words['app:' + s] || words[s];
  return (typeof w === 'string' && w ? w : s).replace(/\{n?(\d)\}/g, (m, i) => (args[i] != null ? String(args[i]) : m));
}
function loadLanguage() {
  try {
    const j = JSON.parse(fs.readFileSync(LANG_FILE(), 'utf8'));
    if (j && typeof j.lang === 'string' && j.words && typeof j.words === 'object') { uiLang = j.lang; words = j.words; }
  } catch (e) { /* first start: English */ }
}
function setLanguage(lang, given) {
  const clean = {}; let size = 0;
  if (lang !== 'en' && given && typeof given === 'object') {
    for (const [k, v] of Object.entries(given)) {
      if (typeof v !== 'string' || k.length > 400 || v.length > 1000) continue;
      size += k.length + v.length; if (size > 300000) break;
      clean[k] = v;
    }
  }
  const before = JSON.stringify({ lang: uiLang, words });
  uiLang = lang; words = clean;
  const now = JSON.stringify({ lang: uiLang, words });
  if (now === before) return;
  try { fs.writeFileSync(LANG_FILE(), now); } catch (e) { console.error('[M TECH Lyrics] language', e.message); }
  Menu.setApplicationMenu(appMenu());
  if (outputs) outputs.retext();
}

process.on('uncaughtException', (e) => console.error('[M TECH Lyrics]', e)); // keep the lyrics running
if (process.platform === 'win32') app.setAppUserModelId('inc.mtech.lyrics'); // taskbar and shortcuts group under one program

if (!app.requestSingleInstanceLock()) app.quit(); // already open: the open copy comes to the front
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
  app.on('web-contents-created', (e, wc) => guard(wc));
  app.on('before-quit', (e) => { if (!closing && !confirmClose()) e.preventDefault(); else closing = true; }); // File > Exit
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => { online.stopNow(); speech.stopAll(); bibles.stopAll(); if (outputs) outputs.shutdown(); if (srv) srv.close(); });
  app.whenReady().then(boot);
}

async function boot() {
  loadLanguage();
  Menu.setApplicationMenu(appMenu());
  srv = createServer({ root: path.join(__dirname, 'app'), speechFile: speech.file, bibleFile: bibles.file, mediaFile: media.file, mediaType: media.type, speechLink: online.link });
  try {
    info = await srv.start(PORT);
  } catch (e) {
    srv = null;
    if (e.code === 'EADDRINUSE' && await ping(PORT)) { // M TECH Lyrics is already serving here (another Windows user): use it
      info = { port: PORT, url: 'http://localhost:' + PORT + '/' };
    } else {
      dialog.showErrorBox(NAME, e.code === 'EADDRINUSE'
        ? L('M TECH Lyrics cannot start because another program on this computer is using port {n0}.', PORT) + '\n\n' + L('Close that program or restart the computer, then open M TECH Lyrics again.')
        : L('M TECH Lyrics cannot start.') + '\n\n' + e.message);
      app.quit();
      return;
    }
  }
  // Destinations (SETTINGS > NDI / WINDOWS CAPTURE), asked for by the controller window only
  // (while the program closes, windows closing on their own are not news: the controller keeps them on for next time)
  outputs = createOutputs({ baseUrl: info.url, icon: ICON, t: L, lang: () => uiLang, onChange: (s) => { if (!closing && win && !win.isDestroyed()) win.webContents.send('mtech:status', s); } });
  const fromMain = (e) => !!win && e.sender === win.webContents;
  const ok = (e, on, room) => fromMain(e) && (!on || ROOM.test(room));
  const opts = (o) => (o && typeof o === 'object' ? o : {});
  ipcMain.handle('mtech:capture', (e, open, room, o) => (ok(e, open, room) ? outputs.capture(open, room, opts(o)) : outputs.status()));
  ipcMain.handle('mtech:ndi', (e, on, room, o) => (ok(e, on, room) ? outputs.ndi(on, room, opts(o)) : outputs.status()));
  ipcMain.handle('mtech:monitor', (e) => (fromMain(e) ? outputs.monitor() : outputs.status()));
  ipcMain.handle('mtech:status', () => outputs.status());
  ipcMain.handle('mtech:speech-models', (e) => (fromMain(e) ? speech.list() : []));
  ipcMain.handle('mtech:speech-download', (e, id) => (fromMain(e) ? speech.download(String(id)) : { ok: false, error: '' }));
  ipcMain.handle('mtech:speech-cancel', (e, id) => (fromMain(e) ? speech.cancel(String(id)) : false));
  ipcMain.handle('mtech:speech-remove', (e, id) => (fromMain(e) ? speech.remove(String(id)) : false));
  ipcMain.handle('mtech:speech-online-which', (e) => (fromMain(e) ? online.which() : null));
  ipcMain.handle('mtech:speech-online-start', (e, o) => (fromMain(e) ? online.start(opts(o)) : { ok: false, error: '' }));
  ipcMain.handle('mtech:speech-online-stop', (e) => (fromMain(e) ? online.stop() : false));
  // A Mac asks the person once before a program may use the microphone; Windows and Linux follow their own settings
  ipcMain.handle('mtech:bible-catalog', (e) => (fromMain(e) ? bibles.catalog() : { online: false, list: [] }));
  ipcMain.handle('mtech:bible-download', (e, id) => (fromMain(e) ? bibles.download(String(id)) : { ok: false, error: '' }));
  ipcMain.handle('mtech:bible-cancel', (e, id) => (fromMain(e) ? bibles.cancel(String(id)) : false));
  ipcMain.handle('mtech:bible-remove', (e, id) => (fromMain(e) ? bibles.remove(String(id)) : false));
  // BACKGROUND: a picture or video from this computer is copied into the program's folder; the outputs show it from there
  const mediaUrl = (name) => info.url + 'media/' + encodeURIComponent(name);
  ipcMain.handle('mtech:media-pick', async (e) => {
    if (!fromMain(e)) return { ok: false };
    const r = await dialog.showOpenDialog(win, { title: L('Choose a picture or video'), properties: ['openFile'], filters: [{ name: L('Pictures and videos'), extensions: MEDIA_EXT }] });
    if (r.canceled || !r.filePaths || !r.filePaths[0]) return { ok: false, cancel: true };
    try { const m = await media.add(r.filePaths[0]); return { ok: true, url: mediaUrl(m.name), name: m.name, label: m.label, kind: m.kind }; } catch (err) {
      console.error('[M TECH Lyrics] background', err && err.message);
      return { ok: false, error: 'This file cannot be used as a background. Choose a picture (JPG, PNG) or a video (MP4, WEBM).' };
    }
  });
  ipcMain.handle('mtech:media-list', async (e) => (fromMain(e) ? (await media.list()).map((m) => Object.assign(m, { url: mediaUrl(m.name) })) : []));
  ipcMain.handle('mtech:media-remove', (e, name) => (fromMain(e) ? media.remove(String(name || '')) : false));
  // AUDIO INPUT: Windows' own list (also the inputs it switched off), and its sound settings
  ipcMain.handle('mtech:audio-inputs', (e) => (fromMain(e) ? captureDevices() : null));
  ipcMain.handle('mtech:sound-settings', (e) => (fromMain(e) ? openSoundSettings() : false));
  ipcMain.handle('mtech:speech-mic', async (e) => {
    if (!fromMain(e)) return false;
    if (!MAC) return true;
    try { return systemPreferences.getMediaAccessStatus('microphone') === 'granted' || await systemPreferences.askForMediaAccess('microphone'); } catch (err) { return true; }
  });
  ipcMain.handle('mtech:lang', (e, lang, given) => {
    if (!fromMain(e) || !/^[a-z]{2,3}$/.test(lang)) return false;
    setLanguage(lang, given);
    return true;
  });
  openMain();
}

function ping(port) {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/mtech-ping', timeout: 1500 }, (res) => {
      let body = '';
      res.on('data', (d) => { body += d; });
      res.on('end', () => { try { resolve(JSON.parse(body).app === NAME); } catch (e) { resolve(false); } });
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(false));
  });
}

function openMain() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 820, minHeight: 560, show: false, title: NAME,
    backgroundColor: '#0b1a2d', icon: ICON, autoHideMenuBar: true,
    // keep the connection and timers running while another window covers this one
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, preload: path.join(__dirname, 'preload.js') }
  });
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.on('close', (e) => { if (!closing && !confirmClose()) e.preventDefault(); else closing = true; });
  win.on('session-end', () => { closing = true; }); // Windows is shutting down or signing out: do not hold it up
  win.on('closed', () => { win = null; app.quit(); }); // the TEST view and other windows close with it
  win.webContents.on('render-process-gone', () => { if (win) win.reload(); });
  win.loadURL(info.url);
}

// Pages from this program open in a window of their own; everything else opens in the web browser.
function isOurs(url) {
  try { const u = new URL(url); return u.protocol === 'http:' && +u.port === info.port; } catch (e) { return false; }
}
function openOutside(url) {
  if (/^(https?|mailto):/i.test(url)) shell.openExternal(url).catch(() => {});
}
function guard(wc) {
  wc.setWindowOpenHandler(({ url }) => {
    if (info && isOurs(url)) {
      return { action: 'allow', overrideBrowserWindowOptions: { width: 1280, height: 760, icon: ICON, autoHideMenuBar: true, backgroundColor: '#000000' } };
    }
    openOutside(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e, url) => { if (!info || !isOurs(url)) { e.preventDefault(); openOutside(url); } });
  wc.on('context-menu', (e, p) => editMenu(wc, p));
}

// Right-click menu for typing lyrics: spelling suggestions, cut, copy, paste
function editMenu(wc, p) {
  const items = [];
  if (p.misspelledWord) {
    for (const s of p.dictionarySuggestions.slice(0, 5)) items.push({ label: s, click: () => wc.replaceMisspelling(s) });
    if (items.length) items.push({ type: 'separator' });
  }
  if (p.isEditable) items.push({ role: 'undo', label: L('Undo') }, { role: 'redo', label: L('Redo') }, { type: 'separator' }, { role: 'cut', label: L('Cut') }, { role: 'copy', label: L('Copy') }, { role: 'paste', label: L('Paste') }, { type: 'separator' }, { role: 'selectAll', label: L('Select All') });
  else if (p.selectionText && p.selectionText.trim()) items.push({ role: 'copy', label: L('Copy') });
  if (items.length) Menu.buildFromTemplate(items).popup({ window: BrowserWindow.fromWebContents(wc) || undefined });
}

// Closing stops the lyrics for output screens, so ask first while one is connected.
function confirmClose() {
  const others = srv ? srv.clientCount() - 1 : 0; // this window is one connection
  if (others <= 0) return true;
  const opts = {
    type: 'warning', title: NAME, buttons: [L('Keep open'), L('Close')], defaultId: 0, cancelId: 0, noLink: true,
    message: L('Close M TECH Lyrics?'),
    detail: L('An output screen is still connected. While M TECH Lyrics is closed it cannot get lyrics.')
  };
  return (win ? dialog.showMessageBoxSync(win, opts) : dialog.showMessageBoxSync(opts)) === 1;
}

function showAbout() {
  dialog.showMessageBox(win, {
    type: 'info', title: NAME, noLink: true, message: NAME + '  ' + L('Version {0}', srv && srv.version ? srv.version : app.getVersion()),
    detail: [L('M TECH INC lyrics controller.'), L('Lyrics go from this window to your output screens through this computer, with or without internet.'), L('Searching lyrics online and translating need internet.'), '', L('NDI® is a registered trademark of Vizrt NDI AB (ndi.video).')].join('\n')
  });
}

function appMenu() {
  // Mac: the first menu carries the program's name (About, Hide, Quit); Windows and Linux: File > Exit
  const first = MAC
    ? { label: NAME, submenu: [{ label: L('About M TECH Lyrics'), click: showAbout }, { type: 'separator' }, { role: 'hide', label: L('Hide M TECH Lyrics') }, { role: 'hideOthers', label: L('Hide Others') }, { role: 'unhide', label: L('Show All') }, { type: 'separator' }, { role: 'quit', label: L('Quit M TECH Lyrics') }] }
    : { label: L('File'), submenu: [{ role: 'quit', label: L('Exit') }] };
  return Menu.buildFromTemplate([
    first,
    { label: L('Edit'), submenu: [{ role: 'undo', label: L('Undo') }, { role: 'redo', label: L('Redo') }, { type: 'separator' }, { role: 'cut', label: L('Cut') }, { role: 'copy', label: L('Copy') }, { role: 'paste', label: L('Paste') }, { role: 'selectAll', label: L('Select All') }] },
    { label: L('View'), submenu: [{ role: 'reload', label: L('Reload') }, { type: 'separator' }, { role: 'resetZoom', label: L('Actual Size') }, { role: 'zoomIn', label: L('Zoom In') }, { role: 'zoomOut', label: L('Zoom Out') }, { type: 'separator' }, { role: 'togglefullscreen', label: L('Full Screen') }, { role: 'toggleDevTools', label: L('Developer Tools') }] },
    { label: L('Help'), submenu: [{ label: L('About M TECH Lyrics'), click: showAbout }] }
  ]);
}
