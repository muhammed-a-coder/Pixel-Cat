// Minimal Chrome DevTools Protocol driver: a static file server plus a headless
// Chrome session, with no external dependencies. Used by scripts/shoot.mjs to
// capture the app's own frames and by scripts/preview.mjs for art iteration.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

export async function serve(root, port = 0) {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      let p = decodeURIComponent(url.pathname);
      if (p.endsWith('/')) p += 'index.html';
      const file = join(root, normalize(p).replace(/^(\.\.[/\\])+/, ''));
      const body = await readFile(file);
      res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404).end('not found');
    }
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  const addr = server.address();
  return { server, port: addr.port, close: () => new Promise((r) => server.close(r)) };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Browser {
  static async launch({ port = 9333, chrome = process.env.CHROME_BIN || 'google-chrome', profile } = {}) {
    // A fresh profile per run: a second Chrome sharing the default profile
    // silently refuses to open a debugging port.
    const userDir = profile || mkdtempSync(join(tmpdir(), 'pixel-cat-chrome-'));
    const args = [
      `--user-data-dir=${userDir}`,
      '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
      '--force-device-scale-factor=1', '--disable-dev-shm-usage',
      '--no-first-run', '--no-default-browser-check',
      '--disable-features=Translate,BackForwardCache', '--remote-allow-origins=*',
      `--remote-debugging-port=${port}`, 'about:blank',
    ];
    const proc = spawn(chrome, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let info = null;
    for (let i = 0; i < 100 && !info; i++) {
      await sleep(100);
      try {
        const r = await fetch(`http://127.0.0.1:${port}/json/list`);
        const list = await r.json();
        info = list.find((t) => t.type === 'page');
      } catch { /* not up yet */ }
    }
    if (!info) { proc.kill('SIGKILL'); throw new Error('chrome did not start'); }
    return new Browser(proc, info.webSocketDebuggerUrl, userDir);
  }

  constructor(proc, wsUrl, userDir) {
    this.proc = proc;
    this.userDir = userDir;
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    this.enabled = null;
    this.ready = new Promise((res, rej) => {
      this.ws.addEventListener('open', () => res());
      this.ws.addEventListener('error', (e) => rej(new Error('ws error')));
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? reject(new Error(`${msg.error.message} (${JSON.stringify(msg.error.data || '')})`)) : resolve(msg.result);
      } else if (msg.method) {
        this.events.push(msg);
      }
    });
  }

  async send(method, params = {}) {
    await this.ready;
    const id = this.nextId++;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }

  async viewport(width, height) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width, height, deviceScaleFactor: 1, mobile: false,
    });
  }

  async enable() {
    if (!this.enabled) {
      this.enabled = Promise.all([this.send('Page.enable'), this.send('Runtime.enable')]);
    }
    return this.enabled;
  }

  async goto(url) {
    await this.enable();
    const loaded = new Promise((resolve) => {
      const onMsg = (ev) => {
        const m = JSON.parse(ev.data);
        if (m.method === 'Page.loadEventFired') {
          this.ws.removeEventListener('message', onMsg);
          resolve();
        }
      };
      this.ws.addEventListener('message', onMsg);
    });
    await this.send('Page.navigate', { url });
    await Promise.race([loaded, sleep(4000)]);
    await this.waitFor("document.readyState === 'complete'", { timeout: 8000 });
  }

  async eval(expression, { awaitPromise = true } = {}) {
    const r = await this.send('Runtime.evaluate', {
      expression, awaitPromise, returnByValue: true, allowUnsafeEvalBlockedByCSP: true,
    });
    if (r.exceptionDetails) {
      const d = r.exceptionDetails;
      throw new Error(`${d.text}: ${d.exception?.description || ''}`);
    }
    return r.result.value;
  }

  async waitFor(expression, { timeout = 8000, interval = 60 } = {}) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      const v = await this.eval(expression).catch(() => false);
      if (v) return v;
      await sleep(interval);
    }
    throw new Error(`timeout waiting for: ${expression}`);
  }

  async screenshot(path) {
    const r = await this.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    const { writeFile } = await import('node:fs/promises');
    await writeFile(path, Buffer.from(r.data, 'base64'));
    return path;
  }

  async close() {
    try { await this.send('Browser.close'); } catch { /* already gone */ }
    try { this.ws.close(); } catch { /* ignore */ }
    this.proc.kill('SIGKILL');
    if (this.userDir) await rm(this.userDir, { recursive: true, force: true }).catch(() => {});
  }
}
