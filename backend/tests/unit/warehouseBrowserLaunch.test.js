require('module-alias/register');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { TABLES, COLS } = require('../../src/db/tables');
let catalog = { name: 'Mail', login_url: 'https://accounts.google.com/signin?continue=mail' };
let validSlot = true;
const fakeDb = (table) => ({ where() { return this; }, async first() {
  if (table === TABLES.ACCOUNTS) return { id: 19, account_username: 'test@example.test' };
  if (table === TABLES.ACCOUNT_SLOTS) return validSlot ? { [COLS.ACCOUNT_SLOTS.NAME_ID]: 1 } : null;
  if (table === TABLES.PRODUCT_NAMES) return catalog;
  throw new Error(`Unexpected table ${table}`);
} });
require.cache[require.resolve('../../src/db')] = { exports: { db: fakeDb } };
const service = require('../../src/domains/warehouse/services/warehouseBrowserService');
const client = require('../../src/domains/warehouse/services/warehouseBrowserClient');
test('every service launches the saved login URL without GoogleOne override or local fallback', async (t) => {
  const calls = [];
  t.mock.method(client, 'request', async (...args) => { calls.push(args); return { state: 'running', sessionId: 'smoke-session' }; });
  for (const [name, url] of [['Mail', 'https://accounts.google.com/signin?continue=mail'], ['Netflix', 'https://www.netflix.com/login'], ['GoogleOne', 'https://accounts.google.com/custom'], ['New product', 'example.com/login']]) {
    catalog = { name, login_url: url };
    const result = await service.launch(19, 7);
    assert.equal(result.mode, 'server');
    assert.equal(calls.at(-1)[2].url, url.startsWith('https:') ? url : `https://${url}`);
    assert.match(result.viewerUrl, /^\/api\/warehouse\/browser-viewer\/19\/vnc.html\?/);
  }
  const count = calls.length;
  catalog = { name: 'Mail', login_url: '' };
  await assert.rejects(service.launch(19, 7), /link đăng nhập hợp lệ/);
  assert.equal(calls.length, count);
  validSlot = false;
  await assert.rejects(service.launch(19, 7), /Slot không thuộc/);
});
