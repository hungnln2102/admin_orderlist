import { spawn } from 'node:child_process';
import { mkdir, rm, stat } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import net from 'node:net';
import { chromium } from 'playwright';
import { readGoogleOne } from './googleOneReader.mjs';
import { SEPAY_SESSION_KEY, SEPAY_TRANSACTIONS_URL, captureSepayTransactionsFromSession } from './sepayFlow.mjs';
import { browserUrl, publicDestination } from './browserUrl.mjs';

export { SEPAY_SESSION_KEY };

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
export function accountId(value) {
  const id = Number(value);
  if (!/^\d+$/.test(String(value)) || !Number.isSafeInteger(id) || id < 1) throw Object.assign(new Error('invalid_account'), { status: 400 });
  return id;
}
export function sessionKey(value) {
  if (value === SEPAY_SESSION_KEY) return SEPAY_SESSION_KEY;
  return accountId(value);
}
export class Sessions {
  constructor({
    root = process.env.PROFILE_ROOT || '/profiles',
    sepayRoot = process.env.SEPAY_PROFILE_ROOT || '/sepay-profile',
    limit = Number(process.env.MAX_BROWSER_SESSIONS || 2),
    proxyUrl,
  } = {}) {
    this.proxyUrl = proxyUrl;
    this.root = root;
    this.sepayRoot = sepayRoot;
    this.limit = Number.isFinite(limit) ? Math.max(1, Math.min(Math.floor(limit), 8)) : 2;
    this.active = new Map();
  }
  profileDir(id) {
    const key = sessionKey(id);
    if (key === SEPAY_SESSION_KEY) return this.sepayRoot;
    return `${this.root}/account_${key}`;
  }
  view(id) {
    const key = sessionKey(id); const s = this.active.get(key);
    const base = { state: s?.purpose === 'check' ? 'checking' : s ? s.state : 'closed', sessionId: s?.purpose === 'interactive' ? s.sessionId : null, authState: 'unknown' };
    return key === SEPAY_SESSION_KEY ? { profileKey: SEPAY_SESSION_KEY, ...base } : { accountId: key, ...base };
  }
  async open(id, url, purpose = 'interactive') {
    id = sessionKey(id);
    const parsed = browserUrl(url);
    await publicDestination(parsed.hostname.replace(/^\[|\]$/g, ''));
    const old = this.active.get(id);
    if (old) {
      if (old.purpose !== purpose || old.state !== 'running') throw Object.assign(new Error('profile_busy'), { status: 409 });
      if (purpose === 'interactive') await this.openPage(old, parsed.href);
      return old;
    }
    if (this.active.size >= this.limit) throw Object.assign(new Error('capacity_reached'), { status: 429 });
    const used = new Set([...this.active.values()].map(s => s.slot)); let slot = 0; while (used.has(slot)) slot++;
    const s = { id, sessionId: randomUUID(), state: 'starting', purpose, slot, children: [], port: 9200 + slot, vnc: 5900 + slot };
    this.active.set(id, s); // reserve synchronously before any await
    const launch = (cmd, args, env = {}) => {
      if (s.cleaning || this.active.get(id) !== s) throw Object.assign(new Error('session_cancelled'), {status:409});
      const p = spawn(cmd, args, { env: { ...process.env, ...env }, stdio: 'ignore' });
      p.on('error', () => { s.failed = true; });
      s.children.push(p); return p;
    };
    try {
      const profile = this.profileDir(id);
      if (purpose === 'check') {
        try { await stat(`${profile}/Default/Preferences`); } catch (e) {
          if (e.code === 'ENOENT') throw Object.assign(new Error('login_required'), { status: 422 });
          throw e;
        }
      }
      await mkdir(profile, { recursive: true, mode: 0o700 });
      await Promise.all(['SingletonLock', 'SingletonCookie', 'SingletonSocket'].map(f => rm(`${profile}/${f}`, { force: true })));
      const display = `:${100 + slot}`;
      s.x = launch('Xvfb', [display, '-screen','0','1440x1000x24','-nolisten','tcp']);
      await this.waitReady(async () => { await stat(`/tmp/.X11-unix/X${100 + slot}`); return true; }, s);
      launch('openbox', [], { DISPLAY: display });
      if (purpose === 'interactive') launch('x11vnc', ['-display',display,'-localhost','-rfbport',String(s.vnc),'-forever','-shared','-nopw']);
      s.chrome = launch('google-chrome-stable', [`--user-data-dir=${profile}`,'--no-sandbox','--disable-dev-shm-usage','--remote-debugging-address=127.0.0.1',`--remote-debugging-port=${s.port}`,
        ...(this.proxyUrl ? [`--proxy-server=${this.proxyUrl}`, '--proxy-bypass-list=<-loopback>', '--disable-quic', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp'] : []),
        '--no-first-run','--start-maximized',parsed.href], { DISPLAY: display });
      s.chrome.once('exit', () => { void this.cleanup(s); });
      await this.waitReady(async () => (await fetch(`http://127.0.0.1:${s.port}/json/version`, { signal: AbortSignal.timeout(800) })).ok, s);
      if (purpose === 'interactive') await this.waitReady(() => new Promise((resolve, reject) => {
        const socket = net.connect(s.vnc, '127.0.0.1'); socket.once('connect', () => { socket.destroy(); resolve(true); }); socket.once('error', reject);
      }), s);
      s.state = 'running'; return s;
    } catch (e) { await this.cleanup(s); throw e; }
  }
  async openPage(session, url) {
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${session.port}`);
    try {
      const page = await browser.contexts()[0].newPage();
      await page.goto(url, { waitUntil: 'commit', timeout: 30000 });
      await page.bringToFront();
    } finally { await browser.close(); }
  }
  async waitReady(probe, s) {
    for (let n = 0; n < 100; n++) {
      if (s.failed || s.cleaning || s.chrome?.exitCode != null) throw new Error('browser_start_failed');
      try { if (await probe()) return; } catch (e) { if (n === 99) throw new Error('browser_start_timeout'); }
      await wait(100);
    }
    throw new Error('browser_start_timeout');
  }
  async cleanup(s) {
    if (s.cleaning) return s.cleaning;
    s.state = 'closing';
    s.cleaning = (async () => {
      for (const p of s.children.reverse()) {
        if (p.exitCode !== null || p.signalCode !== null) continue;
        p.kill('SIGTERM');
        for (let i = 0; i < 50 && p.exitCode === null && p.signalCode === null; i++) await wait(100);
        if (p.exitCode === null && p.signalCode === null) { p.kill('SIGKILL'); await new Promise(r => p.once('exit', r)); }
      }
      // Xvfb normally removes its socket on SIGTERM. A stale lock is never removed for a live process.
      if (this.active.get(s.id) === s) this.active.delete(s.id);
    })();
    return s.cleaning;
  }
  async close(id) {
    const key = sessionKey(id);
    const s = this.active.get(key);
    if (s?.purpose === 'check') throw Object.assign(new Error('profile_busy'),{status:409});
    if (s) await this.cleanup(s); return this.view(key);
  }
  async captureSepayTransactions(transactionIds = []) {
    const existing = this.active.get(SEPAY_SESSION_KEY);
    if (existing) {
      if (existing.purpose !== 'interactive' || existing.state !== 'running') {
        throw Object.assign(new Error('profile_busy'), { status: 409 });
      }
      return captureSepayTransactionsFromSession(existing, transactionIds);
    }

    let s;
    try {
      s = await this.open(SEPAY_SESSION_KEY, SEPAY_TRANSACTIONS_URL, 'check');
      return await captureSepayTransactionsFromSession(s, transactionIds);
    } finally {
      if (s) await this.cleanup(s);
    }
  }
  async check(id, expectedEmail) {
    id = accountId(id);
    if (this.active.has(id)) throw Object.assign(new Error('profile_busy'), { status: 409 });
    let s;
    try {
      s = await this.open(id, 'https://one.google.com/storage', 'check');
      const browser = await chromium.connectOverCDP(`http://127.0.0.1:${s.port}`);
      try { return await readGoogleOne(browser.contexts()[0].pages()[0], expectedEmail); }
      finally { await browser.close(); }
    } finally { if (s) await this.cleanup(s); }
  }
  async shutdown() { await Promise.all([...this.active.values()].map(s => this.cleanup(s))); }
}
