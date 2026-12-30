const http = require('node:http');
const https = require('node:https');
const { ServerResponse } = require('node:http');
const { ADMIN_ROLES } = require('@/domains/auth/middleware/requireAdmin');
const { configuration } = require('./warehouseBrowserClient');
const { account, positiveId } = require('./warehouseBrowserService');
function viewerTarget(raw) {
  const url = new URL(raw, 'http://internal');
  const warehouseMatch = url.pathname.match(/^\/api\/warehouse\/browser-viewer\/(\d+)\/(.+)$/);
  const sepayMatch = url.pathname.match(/^\/api\/sepay-browser-viewer\/(.+)$/);
  if (!warehouseMatch && !sepayMatch) throw Object.assign(new Error('Invalid viewer path'), { status: 404 });
  const isSepay = Boolean(sepayMatch);
  const id = isSepay ? null : positiveId(warehouseMatch[1]);
  const file = decodeURIComponent(isSepay ? sepayMatch[1] : warehouseMatch[2]);
  if (!/^(vnc\.html|websockify|(?:app|core|vendor)\/[A-Za-z0-9_./-]+)$/.test(file) || file.split('/').includes('..')) throw Object.assign(new Error('Invalid viewer asset'),{status:404});
  const { url:base,token } = configuration();
  const upstreamPrefix = isSepay ? '/viewer/sepay/' : `/viewer/${id}/`;
  return { id, isSepay, file, token, url:new URL(`${upstreamPrefix}${file}${url.search}`,base) };
}
async function proxyViewer(req,res,next) {
  try {
    if(req.method !== 'GET') return res.sendStatus(405);
    const target=viewerTarget(req.originalUrl);
    if (!target.isSepay) await account(target.id);
    const transport=target.url.protocol==='https:' ? https : http;
    const upstream=transport.get(target.url,{headers:{Authorization:`Bearer ${target.token}`}},incoming=>{
      res.status(incoming.statusCode);
      res.set({'Content-Type':incoming.headers['content-type'] || 'application/octet-stream','Cache-Control':'no-store',
        'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'"});
      incoming.on('error',()=>res.destroy()); incoming.pipe(res);
    });
    upstream.setTimeout(15000,()=>upstream.destroy());
    upstream.on('error',()=>{if(!res.headersSent) res.status(502).json({error:'Không kết nối được màn hình trình duyệt.'}); else res.destroy();});
    res.on('close',()=>upstream.destroy());
  } catch(e) { next(e); }
}
function attachViewerUpgrade(server, sessionMiddleware, trustedOrigins) {
  server.on('upgrade',async (req,socket,head)=>{
    const reject=code=>{if(!socket.destroyed) socket.end(`HTTP/1.1 ${code} Forbidden\r\nConnection: close\r\n\r\n`);};
    let authTimer;
    try {
      if(!req.url.startsWith('/api/warehouse/browser-viewer/') && !req.url.startsWith('/api/sepay-browser-viewer/')) return reject(404);
      if(!req.headers.origin || !trustedOrigins.has(req.headers.origin)) return reject(403);
      const target=viewerTarget(req.url);
      if(target.file!=='websockify') return reject(404);
      const response=new ServerResponse(req);
      await new Promise((resolve,rejectSession)=>sessionMiddleware(req,response,error=>error ? rejectSession(error) : resolve()));
      if(!req.session?.user || !ADMIN_ROLES.has(String(req.session.user.role || '').trim().toLowerCase())) return reject(403);
      if(!target.isSepay) await account(target.id);
      const transport=target.url.protocol==='https:' ? https : http;
      const headers={Authorization:`Bearer ${target.token}`,Connection:'Upgrade',Upgrade:'websocket',
        'Sec-WebSocket-Key':req.headers['sec-websocket-key'],'Sec-WebSocket-Version':'13'};
      if(req.headers['sec-websocket-protocol']) headers['Sec-WebSocket-Protocol']=req.headers['sec-websocket-protocol'];
      const upstream=transport.request(target.url,{headers});
      upstream.setTimeout(10000,()=>upstream.destroy());
      upstream.on('upgrade',(incoming,remote,remoteHead)=>{
        upstream.setTimeout(0);
        let handshake='HTTP/1.1 101 Switching Protocols\r\n';
        for(const key of ['upgrade','connection','sec-websocket-accept','sec-websocket-protocol']) if(incoming.headers[key]) handshake+=`${key}: ${incoming.headers[key]}\r\n`;
        socket.write(handshake+'\r\n');
        if(remoteHead.length) socket.write(remoteHead); if(head.length) remote.write(head);
        socket.pipe(remote); remote.pipe(socket);
        const close=()=>{clearInterval(authTimer); socket.destroy(); remote.destroy();};
        socket.on('error',close); remote.on('error',close); socket.on('close',close); remote.on('close',close);
        authTimer=setInterval(()=>req.session.reload(error=>{
          if(error || !ADMIN_ROLES.has(String(req.session?.user?.role || '').trim().toLowerCase())) close();
        }),30000); authTimer.unref();
      });
      upstream.on('response',()=>{upstream.destroy(); reject(403);}); upstream.on('error',()=>reject(502));
      socket.on('error',()=>upstream.destroy()); socket.on('close',()=>{clearInterval(authTimer); upstream.destroy();});
      upstream.end();
    } catch { reject(403); }
  });
}
module.exports={viewerTarget,proxyViewer,attachViewerUpgrade};
