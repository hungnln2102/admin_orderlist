import http from 'node:http';
import net from 'node:net';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { Sessions, accountId, SEPAY_SESSION_KEY } from './sessions.mjs';
import { startPublicProxy } from './publicProxy.mjs';

const SEPAY_LOGIN_URL = 'https://my.sepay.vn/login';

const token = process.env.WAREHOUSE_BROWSER_TOKEN;
if (!token || token.length < 32) throw new Error('WAREHOUSE_BROWSER_TOKEN must contain at least 32 characters');
const proxy = await startPublicProxy();
const sessions = new Sessions({ proxyUrl: proxy.url });
const allowed = req => {
  const given = Buffer.from(req.headers.authorization || ''); const expected = Buffer.from(`Bearer ${token}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
};
const json = (res, code, data) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control':'no-store' }); res.end(JSON.stringify(data)); };
async function body(req) {
  let value = ''; for await (const chunk of req) { value += chunk; if (value.length > 8192) throw Object.assign(new Error('payload_too_large'), {status:413}); }
  try { return JSON.parse(value); } catch { throw Object.assign(new Error('invalid_json'),{status:400}); }
}
const server = http.createServer(async (req,res) => {
  if (!allowed(req)) return json(res,401,{error:'unauthorized'});
  try {
    const url = new URL(req.url,'http://internal'); const route = url.pathname;
    if (route === '/health') return json(res,200,{ready:true});
    if (route === '/sessions' && req.method === 'GET') return json(res,200,await sessions.list());
    if (route === '/sessions' && req.method === 'DELETE') return json(res,200,await sessions.closeAllInteractive());
    if (route === '/settings' && req.method === 'PUT') {
      const data = await body(req);
      return json(res,200,sessions.setIdleTimeoutMinutes(data.idleTimeoutMinutes));
    }
    if (route === '/sessions' && req.method === 'POST') {
      const data = await body(req); const id = accountId(data.accountId);
      await sessions.open(id, data.url); return json(res,200,sessions.view(id));
    }
    const match = route.match(/^\/sessions\/(\d+)$/);
    if (match && req.method === 'GET') return json(res,200,sessions.view(match[1]));
    if (match && req.method === 'DELETE') return json(res,200,await sessions.close(match[1]));
    if (route === '/sepay/session' && req.method === 'POST') {
      await sessions.open(SEPAY_SESSION_KEY, SEPAY_LOGIN_URL);
      return json(res, 200, sessions.view(SEPAY_SESSION_KEY));
    }
    if (route === '/sepay/session' && req.method === 'GET') {
      return json(res, 200, sessions.view(SEPAY_SESSION_KEY));
    }
    if (route === '/sepay/session' && req.method === 'DELETE') {
      return json(res, 200, await sessions.close(SEPAY_SESSION_KEY));
    }
    if (route === '/sepay/transactions/capture' && req.method === 'POST') {
      const data = await body(req).catch(() => ({}));
      const ids = Array.isArray(data?.transactionIds) ? data.transactionIds : [];
      return json(res, 200, await sessions.captureSepayTransactions(ids));
    }
    if (route === '/checks/google-one' && req.method === 'POST') {
      const data = await body(req);
      if (typeof data.expectedEmail !== 'string' || !/^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(data.expectedEmail)) return json(res,422,{error:'invalid_email'});
      return json(res,200,await sessions.check(data.accountId,data.expectedEmail));
    }
    const viewer = route.match(/^\/viewer\/(\d+|sepay)\/(.+)$/);
    if (viewer && req.method === 'GET') {
      const state = sessions.view(viewer[1]);
      if (state.state !== 'running' || (viewer[2] === 'vnc.html' && state.sessionId !== url.searchParams.get('session'))) return json(res,410,{error:'session_closed'});
      const base='/usr/share/novnc'; const target=path.resolve(base,decodeURIComponent(viewer[2]));
      const info = await stat(target).catch(() => null);
      if (!target.startsWith(base+'/') || !info?.isFile()) return json(res,404,{error:'not_found'});
      const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json'};
      res.writeHead(200,{'Content-Type':types[path.extname(target)] || 'application/octet-stream','Cache-Control':'no-store'}); return createReadStream(target).pipe(res);
    }
    json(res,404,{error:'not_found'});
  } catch(e) {
    console.error('[warehouse-browser] request error:', e?.message || e);
    json(res,e.status || 503,{error:e.status ? e.message : 'browser_operation_failed'});
  }
});
const wss = new WebSocketServer({noServer:true, maxPayload: 1024*1024});
server.on('upgrade',(req,socket,head) => {
  const url=new URL(req.url,'http://internal'); const match=url.pathname.match(/^\/viewer\/(\d+|sepay)\/websockify$/);
  const key = match ? (match[1] === SEPAY_SESSION_KEY ? SEPAY_SESSION_KEY : Number(match[1])) : null;
  const s = key != null ? sessions.active.get(key) : null;
  if (!allowed(req) || !s || s.purpose !== 'interactive' || s.state !== 'running' || s.sessionId !== url.searchParams.get('session')) { socket.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return; }
  wss.handleUpgrade(req,socket,head,ws => {
    sessions.touchVnc(s.id, 1);
    let released = false;
    const release = () => { if (!released) { released = true; sessions.touchVnc(s.id, -1); } };
    const tcp=net.connect(s.vnc,'127.0.0.1');
    tcp.on('data',data=>{ if(ws.readyState===WebSocket.OPEN) ws.send(data); });
    ws.on('message',data=>{ if(!tcp.destroyed) tcp.write(data); });
    const close=()=>{release(); tcp.destroy(); ws.close();};
    tcp.on('error',close); tcp.on('close',()=>{release(); ws.close();}); ws.on('error',close); ws.on('close',()=>{release(); tcp.destroy();});
  });
});
server.listen(6081,'0.0.0.0');
async function stop() { server.close(); for(const ws of wss.clients) ws.terminate(); await sessions.shutdown(); proxy.close(); process.exit(0); }
process.on('SIGTERM',stop); process.on('SIGINT',stop);
