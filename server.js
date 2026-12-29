'use strict';
/* M TECH Lyrics — the small server inside the program.
   It serves the controller (/) and the output page (/live.html?room=…) and runs the MQTT broker
   that carries the lyrics between them (ws://localhost:4747/mqtt). It also serves SPEECH TO TEXT: the speech
   recogniser (/speech/…) and the speech models downloaded to this computer (/speech/model/…), and the Bible versions
   downloaded for BIBLE (/bible/…), and the BACKGROUND pictures and videos chosen on this computer (/media/…). For online
   SPEECH TO TEXT it serves the listening page (/listen.html) that Chrome or Edge opens, and hands that page's words to the
   program (ws://localhost:4747/speech/link, online.js). It answers this computer only
   (not the network), so it works without internet and Windows never asks to open the firewall.
   Run it on its own for testing:  node server.js [port] */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer, createWebSocketStream } = require('ws');
const aedesLib = require('aedes');

const DEFAULT_PORT = 4747;
// The only topics the pages use. Wildcard subscriptions are refused, so nobody can list the rooms.
const TOPIC = /^mtech-inc\/lyrics\/[A-Za-z0-9_-]{1,40}\/(live|style|presence)$/;

/* ── the two pages, adjusted once for running here ── */
function loadPages(root) {
  const pages = {};
  let version = '';
  for (const name of ['index.html', 'live.html']) {
    let html = fs.readFileSync(path.join(root, name), 'utf8');
    // fonts from this computer instead of Google (also inside the controller's copy of the output page)
    html = html.replace(/https:\/\/fonts\.googleapis\.com\/css2\?[^"\\]+/g, '/fonts/fonts.css')
      .replace(/https:\/\/fonts\.(?:googleapis|gstatic)\.com(?=\\?")/g, '/');
    if (/fonts\.(?:googleapis|gstatic)\.com/.test(html)) throw new Error(name + ': a Google Fonts link is left');
    const at = html.indexOf('<head>'); // the page's own head (the controller's script mentions <head> again later)
    if (at < 0 || at > 200) throw new Error(name + ': no <head> at the top of the page');
    pages['/' + name] = { head: html.slice(0, at + 6), rest: html.slice(at + 6) };
    const v = html.match(/<meta name="version" content="([^"]+)"/);
    if (v && !version) version = v[1];
  }
  pages['/'] = pages['/index.html'];
  return { pages, version };
}

// Settings for the pages: lyrics go through this computer, with no internet backup.
const CONFIG = '<script>window.MTECH_CONFIG={app:true,ntfy:"",home:location.origin+"/",brokers:[{name:"This computer",' +
  'url:(location.protocol==="https:"?"wss://":"ws://")+location.host+"/mqtt"}]};</script>';

function createBroker() {
  const broker = typeof aedesLib.createBroker === 'function' ? aedesLib.createBroker()
    : typeof aedesLib === 'function' ? aedesLib() : new aedesLib.Aedes();
  broker.authorizeSubscribe = (client, sub, cb) => cb(null, TOPIC.test(sub.topic) ? sub : null);
  broker.authorizePublish = (client, packet, cb) => cb(TOPIC.test(packet.topic) ? null : new Error('topic not allowed'));
  broker.on('clientError', () => {});
  broker.on('connectionError', () => {});
  return broker;
}

function createServer(opts) {
  opts = opts || {};
  const root = opts.root || path.join(__dirname, 'app');
  const { pages, version } = loadPages(root);
  const fontsDir = path.join(root, 'fonts');
  const broker = createBroker();
  const servers = [];
  let port = 0;

  // Only pages opened on this computer (localhost) are answered: a web site that points its own name at
  // this computer, or opens a connection from another site, is turned away.
  const okHost = (h) => new RegExp('^(localhost|127\\.0\\.0\\.1|\\[::1\\]):' + port + '$', 'i').test(String(h || ''));
  const okOrigin = (o) => !o || new RegExp('^http://(localhost|127\\.0\\.0\\.1|\\[::1\\]):' + port + '$', 'i').test(o);

  function send(req, res, status, type, body, extra) {
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body), 'utf8');
    res.writeHead(status, Object.assign({ 'Content-Type': type, 'Content-Length': buf.length, 'X-Content-Type-Options': 'nosniff' }, extra || {}));
    res.end(req.method === 'HEAD' ? undefined : buf);
  }
  // SPEECH TO TEXT: the recogniser's files and the speech models. Not kept in the browser's cache: they come from
  // this computer, and an update of the program must not meet an old copy.
  const SPEECH_FILES = { '/speech/vosk.js': 'vosk.js', '/speech/vosk-worker.js': 'vosk-worker.js', '/speech/stt-worklet.js': 'stt-worklet.js' };
  function streamFile(req, res, file, type) {
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) return send(req, res, 404, 'text/plain; charset=utf-8', 'Not found');
      res.writeHead(200, { 'Content-Type': type, 'Content-Length': st.size, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
      if (req.method === 'HEAD') return res.end();
      const rs = fs.createReadStream(file);
      rs.on('error', () => res.destroy());
      res.on('close', () => rs.destroy());
      rs.pipe(res);
    });
  }
  // BACKGROUND pictures and videos (media.js): read in pieces (Range), the way a video player asks for them. Their names
  // change when the file does, so the outputs may keep them.
  function streamRange(req, res, file, type) {
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) return send(req, res, 404, 'text/plain; charset=utf-8', 'Not found');
      const size = st.size, head = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=31536000, immutable' };
      let start = 0, end = size - 1, status = 200;
      const r = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || '').trim());
      if (r && (r[1] || r[2])) {
        if (r[1]) { start = +r[1]; if (r[2]) end = Math.min(+r[2], size - 1); } else start = Math.max(0, size - +r[2]);
        if (start > end || start >= size) { res.writeHead(416, { 'Content-Range': 'bytes */' + size }); return res.end(); }
        status = 206; head['Content-Range'] = 'bytes ' + start + '-' + end + '/' + size;
      }
      head['Content-Length'] = end - start + 1;
      res.writeHead(status, head);
      if (req.method === 'HEAD') return res.end();
      const rs = fs.createReadStream(file, { start, end });
      rs.on('error', () => res.destroy());
      res.on('close', () => rs.destroy());
      rs.pipe(res);
    });
  }
  function sendFile(req, res, file, type) {
    fs.readFile(file, (err, buf) => {
      if (err) return send(req, res, 404, 'text/plain; charset=utf-8', 'Not found');
      send(req, res, 200, type, buf, { 'Cache-Control': 'public, max-age=86400', 'Access-Control-Allow-Origin': '*' });
    });
  }

  function onRequest(req, res) {
    if (!okHost(req.headers.host)) return send(req, res, 403, 'text/plain; charset=utf-8', 'M TECH Lyrics answers only this computer: open http://localhost:' + port + '/');
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(req, res, 405, 'text/plain; charset=utf-8', 'Method not allowed', { Allow: 'GET, HEAD' });
    let p;
    try { p = new URL(req.url, 'http://localhost').pathname; } catch (e) { return send(req, res, 400, 'text/plain; charset=utf-8', 'Bad request'); }
    const page = pages[p];
    if (page) return send(req, res, 200, 'text/html; charset=utf-8', page.head + CONFIG + page.rest, { 'Cache-Control': 'no-store' });
    if (p === '/listen.html') { // online SPEECH TO TEXT: the page Chrome or Edge opens (online.js)
      return fs.readFile(path.join(root, 'listen.html'), (err, buf) => (err ? send(req, res, 404, 'text/plain; charset=utf-8', 'Not found')
        : send(req, res, 200, 'text/html; charset=utf-8', buf, { 'Cache-Control': 'no-store' })));
    }
    if (p === '/mtech-ping') return send(req, res, 200, 'application/json', JSON.stringify({ app: 'M TECH Lyrics', version }), { 'Cache-Control': 'no-store' });
    if (p === '/fonts/fonts.css') return sendFile(req, res, path.join(fontsDir, 'fonts.css'), 'text/css; charset=utf-8');
    const m = p.match(/^\/fonts\/files\/([a-z0-9-]+\.woff2)$/);
    if (m) return sendFile(req, res, path.join(fontsDir, 'files', m[1]), 'font/woff2');
    if (p === '/favicon.ico') return sendFile(req, res, path.join(root, 'icon.ico'), 'image/x-icon');
    if (Object.prototype.hasOwnProperty.call(SPEECH_FILES, p)) return streamFile(req, res, path.join(root, 'speech', SPEECH_FILES[p]), 'text/javascript; charset=utf-8');
    const sm = p.match(/^\/speech\/model\/([a-z0-9.-]+\.zip)$/);
    if (sm && opts.speechFile) { const f = opts.speechFile(sm[1]); if (f) return streamFile(req, res, f, 'application/zip'); }
    const bm = p.match(/^\/bible\/([a-z0-9][a-z0-9_-]{1,44})\.json$/); // BIBLE: a version downloaded to this computer (bible.js: kjv, eb-fralsg…)
    if (bm && opts.bibleFile) { const f = opts.bibleFile(bm[1]); if (f) return streamFile(req, res, f, 'application/json; charset=utf-8'); }
    const mm = p.match(/^\/media\/([a-z0-9.-]{1,80})$/); // BACKGROUND: a picture or video chosen on this computer (media.js)
    if (mm && opts.mediaFile) { const f = opts.mediaFile(mm[1]); if (f) return streamRange(req, res, f, opts.mediaType(mm[1])); }
    send(req, res, 404, 'text/plain; charset=utf-8', 'Not found. The controller is at http://localhost:' + port + '/');
  }

  const wss = new WebSocketServer({ noServer: true, maxPayload: 512 * 1024, handleProtocols: (set) => (set.has('mqtt') ? 'mqtt' : false) });
  const linkWss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 }); // online SPEECH TO TEXT: the listening page
  function onUpgrade(req, socket, head) {
    socket.on('error', () => {});
    let u = null;
    try { u = new URL(req.url, 'http://localhost'); } catch (e) {}
    const p = u ? u.pathname : '';
    if (p === '/speech/link' && opts.speechLink && okHost(req.headers.host) && okOrigin(req.headers.origin)) {
      linkWss.handleUpgrade(req, socket, head, (ws) => opts.speechLink(ws, u.searchParams.get('k') || ''));
      return;
    }
    if (p !== '/mqtt' || !okHost(req.headers.host) || !okOrigin(req.headers.origin)) { socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, (ws) => {
      const stream = createWebSocketStream(ws);
      stream.on('error', () => {});
      broker.handle(stream, req);
    });
  }

  function listen(p, host) {
    return new Promise((resolve, reject) => {
      const server = http.createServer(onRequest);
      server.on('clientError', (err, socket) => { try { socket.destroy(); } catch (e) {} });
      server.on('upgrade', onUpgrade);
      server.once('error', reject);
      server.listen(p, host, () => { server.removeListener('error', reject); servers.push(server); resolve(server); });
    });
  }

  return {
    version,
    broker,
    // this computer only: 127.0.0.1, and ::1 too where IPv6 is on (both are "localhost")
    async start(p) {
      p = p == null ? DEFAULT_PORT : p;
      const first = await listen(p, '127.0.0.1');
      port = first.address().port;
      try { await listen(port, '::1'); } catch (e) { /* IPv6 is switched off: 127.0.0.1 is enough */ }
      return { port, url: 'http://localhost:' + port + '/' };
    },
    clientCount() { return broker.connectedClients || 0; },
    close() {
      return new Promise((resolve) => {
        for (const ws of wss.clients) { try { ws.terminate(); } catch (e) {} }
        for (const ws of linkWss.clients) { try { ws.terminate(); } catch (e) {} }
        let left = servers.length;
        const done = () => { if (--left <= 0) resolve(); };
        broker.close(() => {
          if (!servers.length) return resolve();
          for (const s of servers) { s.close(done); if (s.closeAllConnections) s.closeAllConnections(); }
        });
      });
    }
  };
}

module.exports = { createServer, DEFAULT_PORT };

if (require.main === module) {
  const srv = createServer();
  srv.start(process.argv[2] ? +process.argv[2] : DEFAULT_PORT).then((info) => {
    console.log('M TECH Lyrics ' + srv.version + ' — controller ' + info.url + '  output ' + info.url + 'live.html?room=…');
  }, (e) => { console.error('Could not start: ' + e.message); process.exit(1); });
}
