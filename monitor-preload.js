'use strict';
/* The NDI Video Monitor window receives small copies of the frames M TECH Lyrics sends over NDI. */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ndiMonitor', {
  onFrame: (fn) => { ipcRenderer.on('ndi:frame', (e, url) => fn(url)); },
  onOff: (fn) => { ipcRenderer.on('ndi:off', () => fn()); },
  onTexts: (fn) => { ipcRenderer.on('ndi:texts', (e, t) => fn(t)); }
});
