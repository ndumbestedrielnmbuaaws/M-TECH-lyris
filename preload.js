'use strict';
/* Gives the controller window the program's NDI / WINDOWS CAPTURE destinations, its language, the speech models of
   SPEECH TO TEXT, the Bible versions of BIBLE and the BACKGROUND pictures and videos (window.mtechApp). */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mtechApp', {
  capture: (open, room, opts) => ipcRenderer.invoke('mtech:capture', !!open, String(room || ''), Object.assign({}, opts)),
  ndi: (on, room, opts) => ipcRenderer.invoke('mtech:ndi', !!on, String(room || ''), Object.assign({}, opts)),
  monitor: () => ipcRenderer.invoke('mtech:monitor'),
  status: () => ipcRenderer.invoke('mtech:status'),
  setLanguage: (lang, words) => ipcRenderer.invoke('mtech:lang', String(lang || ''), Object.assign({}, words)),
  onStatus: (fn) => { ipcRenderer.on('mtech:status', (e, s) => fn(s)); },
  // SPEECH TO TEXT: the languages (speech models) on this computer, downloaded once each
  speech: {
    models: () => ipcRenderer.invoke('mtech:speech-models'),
    download: (id) => ipcRenderer.invoke('mtech:speech-download', String(id || '')),
    cancel: (id) => ipcRenderer.invoke('mtech:speech-cancel', String(id || '')),
    remove: (id) => ipcRenderer.invoke('mtech:speech-remove', String(id || '')),
    mic: () => ipcRenderer.invoke('mtech:speech-mic'),
    inputs: () => ipcRenderer.invoke('mtech:audio-inputs'),
    soundSettings: () => ipcRenderer.invoke('mtech:sound-settings'),
    onProgress: (fn) => { ipcRenderer.on('mtech:speech-progress', (e, p) => fn(p)); },
    // online: Google Chrome or Microsoft Edge writes the words with its online speech service (online.js)
    online: {
      which: () => ipcRenderer.invoke('mtech:speech-online-which'),
      start: (o) => ipcRenderer.invoke('mtech:speech-online-start', Object.assign({}, o)),
      stop: () => ipcRenderer.invoke('mtech:speech-online-stop'),
      onEvent: (fn) => { ipcRenderer.on('mtech:speech-online', (e, m) => fn(m)); }
    }
  },
  // BIBLE: the Bible versions (getBible), downloaded once each
  bible: {
    catalog: () => ipcRenderer.invoke('mtech:bible-catalog'),
    download: (id) => ipcRenderer.invoke('mtech:bible-download', String(id || '')),
    cancel: (id) => ipcRenderer.invoke('mtech:bible-cancel', String(id || '')),
    remove: (id) => ipcRenderer.invoke('mtech:bible-remove', String(id || '')),
    onProgress: (fn) => { ipcRenderer.on('mtech:bible-progress', (e, p) => fn(p)); }
  },
  // BACKGROUND: pictures and videos from this computer
  media: {
    pick: () => ipcRenderer.invoke('mtech:media-pick'),
    list: () => ipcRenderer.invoke('mtech:media-list'),
    remove: (name) => ipcRenderer.invoke('mtech:media-remove', String(name || ''))
  }
});
