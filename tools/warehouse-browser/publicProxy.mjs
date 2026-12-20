import http from 'node:http';
import net from 'node:net';
import { browserUrl, publicDestination } from './browserUrl.mjs';

// Chrome uses this loopback-only proxy, including redirects and manually entered URLs.
// Connect to the resolved public IP directly so a second DNS lookup cannot change the destination.
export async function startPublicProxy() {
  const sockets = new Set();
  const track = (socket) => { sockets.add(socket); socket.once('close', () => sockets.delete(socket)); return socket; };
  const server = http.createServer(async (req, res) => {
    try {
      const url = browserUrl(req.url); if (url.protocol !== 'http:') throw new Error('invalid_proxy_protocol');
      const target = await publicDestination(url.hostname);
      const headers = { ...req.headers, host: url.host }; delete headers['proxy-authorization']; delete headers['proxy-connection'];
      const upstream = http.request({ host: target.address, family: target.family, port: Number(url.port || 80),
        path: `${url.pathname}${url.search}`, method: req.method, headers }, (response) => {
        res.writeHead(response.statusCode, response.headers); response.pipe(res);
      });
      upstream.on('socket', track); upstream.setTimeout(30000, () => upstream.destroy());
      upstream.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
      res.on('close', () => upstream.destroy()); req.pipe(upstream);
    } catch { res.writeHead(403); res.end(); }
  });
  server.on('connect', async (req, socket, head) => {
    try {
      const url = browserUrl(`https://${req.url}`);
      const host = url.hostname.replace(/^\[|\]$/g, ''); const target = await publicDestination(host);
      const remote = track(net.connect({ host: target.address, family: target.family, port: Number(url.port || 443) }));
      remote.setTimeout(60000, () => remote.destroy());
      remote.once('connect', () => { socket.write('HTTP/1.1 200 Connection Established\r\n\r\n'); if (head.length) remote.write(head); socket.pipe(remote); remote.pipe(socket); });
      const close = () => { socket.destroy(); remote.destroy(); };
      socket.on('error', close); remote.on('error', close); socket.on('close', () => remote.destroy()); remote.on('close', () => socket.destroy());
    } catch { socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); }
  });
  server.on('connection', track);
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => { for (const socket of sockets) socket.destroy(); server.close(); } };
}
