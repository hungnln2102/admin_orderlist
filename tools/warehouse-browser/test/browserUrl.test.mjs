import test from 'node:test';
import assert from 'node:assert/strict';
import { browserUrl, publicAddress, publicDestination } from '../browserUrl.mjs';
import { startPublicProxy } from '../publicProxy.mjs';
test('all public products use configured web links; private destinations are rejected', async () => {
  for (const url of ['https://accounts.google.com/signin', 'https://www.netflix.com/login', 'https://www.canva.com/login', 'https://example.com/a?b=1', 'http://example.com/login']) assert.equal(browserUrl(url).href, url);
  for (const url of ['file:///etc/passwd', 'javascript:alert(1)', 'https://user:pass@example.com/', 'http://localhost/', 'http://127.0.0.1/', 'http://10.0.0.1/', 'http://169.254.169.254/', 'http://[::1]/', 'https://example.com:6081/']) assert.throws(() => browserUrl(url));
  assert.equal(publicAddress('8.8.8.8'), true); assert.equal(publicAddress('172.20.0.1'), false);
  assert.equal(publicAddress('::ffff:127.0.0.1'), false);
  await assert.rejects(publicDestination('example.com', async () => [{ address: '127.0.0.1', family: 4 }]));
  const result = await publicDestination('example.com', async () => [{ address: '8.8.8.8', family: 4 }]); assert.equal(result.address, '8.8.8.8');
});
test('Chrome outbound proxy rejects private HTTP destinations', async () => {
  const proxy = await startPublicProxy();
  try {
    const http = await import('node:http');
    const status = await new Promise((resolve, reject) => http.get(proxy.url, { path: 'http://127.0.0.1:6081/health' }, (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject));
    assert.equal(status, 403);
  } finally { proxy.close(); }
});
