require('module-alias/register');
const test=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const net=require('node:net');
const express=require('express');
const servicePath=require.resolve('../../src/domains/warehouse/services/warehouseBrowserService');
require.cache[servicePath]={exports:{positiveId:Number,account:async id=>{if(id!==7) throw new Error('missing');}}};
const {proxyViewer,attachViewerUpgrade}=require('../../src/domains/warehouse/services/warehouseBrowserViewer');
test('HTTP and websocket proxy keep sidecar credentials private and enforce sessions/origins',async()=>{
  const token='private-test-token-'.repeat(3);
  const upstream=http.createServer((req,res)=>{
    assert.equal(req.headers.authorization,`Bearer ${token}`); assert.equal(req.headers.cookie,undefined);
    res.setHeader('Content-Type','text/html');res.end('viewer fixture');
  });
  upstream.on('upgrade',(req,socket)=>{
    assert.equal(req.headers.authorization,`Bearer ${token}`); assert.equal(req.headers.cookie,undefined);
    socket.end('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: test\r\n\r\n');
  });
  await new Promise(r=>upstream.listen(0,'127.0.0.1',r));
  process.env.WAREHOUSE_BROWSER_TOKEN=token;
  process.env.WAREHOUSE_BROWSER_URL=`http://127.0.0.1:${upstream.address().port}`;
  const app=express();app.get('/api/warehouse/browser-viewer/:id/*',proxyViewer);
  const server=http.createServer(app);await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base=`http://127.0.0.1:${server.address().port}`;
  attachViewerUpgrade(server,(req,res,next)=>{req.session={user:req.headers.cookie==='admin=1'?{role:'admin'}:null,reload:fn=>fn()};next();},new Set([base]));
  const handshake=(cookie,origin)=>new Promise((resolve,reject)=>{
    const socket=net.connect(server.address().port,'127.0.0.1');let response='';
    socket.on('connect',()=>socket.write(`GET /api/warehouse/browser-viewer/7/websockify?session=fixture HTTP/1.1\r\nHost: 127.0.0.1\r\nOrigin: ${origin}\r\nCookie: ${cookie}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n`));
    socket.on('data',d=>{response+=d;socket.destroy();resolve(response);});socket.on('error',reject);
  });
  try {
    const response=await fetch(base+'/api/warehouse/browser-viewer/7/vnc.html');
    assert.equal(await response.text(),'viewer fixture');assert.equal(response.headers.get('cache-control'),'no-store');
    assert.match(await handshake('admin=1',base),/^HTTP\/1.1 101/);
    assert.match(await handshake('',base),/^HTTP\/1.1 403/);
    assert.match(await handshake('admin=1','https://untrusted.invalid'),/^HTTP\/1.1 403/);
  }finally {server.closeAllConnections();upstream.closeAllConnections();await Promise.all([new Promise(r=>server.close(r)),new Promise(r=>upstream.close(r))]);}
});
