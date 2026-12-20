require('module-alias/register');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const express = require('express');
const database = require('@/db');
const { db, TABLES: T } = database;
let parent;
database.withTransaction = (work) => parent.transaction(async (trx) => {
  trx.afterCommit = () => {};
  return work(trx);
});
const service = require('@/domains/warehouse/services/warehouseResourceService');
const controller = require('@/domains/warehouse/controllers/warehouseResourceController');

test('package rule HTTP insert/update returns JSON matching persisted data; validation rolls back', { timeout: 15000 }, async (t) => {
  const rollback = new Error('ROLLBACK_FIXTURES');
  const app = express(); app.use(express.json());
  app.put('/api/warehouse/package-rules/:id', controller.saveRule);
  t.mock.method(service, 'listPackageRules', () => parent(T.WAREHOUSE_PACKAGE_RULES).select('*'));
  app.get('/api/warehouse/package-rules', controller.rules);
  app.use((error, req, res, next) => res.status(500).json({ error: error.message }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.listening ? resolve() : server.once('listening', resolve));
  try {
    await assert.rejects(db.transaction(async (trx) => {
      parent = trx;
      const token = randomUUID();
      const [product] = await trx(T.PRODUCT).insert({ package_name: `HTTP ${token}` }).returning('*');
      const [group] = await trx(T.PRODUCT_PACKAGE).insert({ product_id: product.id, name: `HTTP ${token}` }).returning('*');
      const [tag] = await trx(T.WAREHOUSE_TAGS).insert({ product_id: product.id, name: `HTTP ${token}`, kind: 'service' }).returning('*');
      const base = `http://127.0.0.1:${server.address().port}/api/warehouse/package-rules`;
      async function put(input) {
        return fetch(`${base}/${group.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
      }
      const input = { enabled: false, autoCreateKey: false, tagId: tag.id, slots: 1, manageResource: false };
      for (const values of [input, { ...input, enabled: true, autoCreateKey: true }]) {
        const response = await put(values);
        assert.equal(response.status, 200);
        const json = await response.json();
        assert.equal(json.success, true);
        assert.equal(json.data.enabled, values.enabled);
        assert.equal(json.data.auto_create_key, values.autoCreateKey);
        assert.equal(json.data.tag_id, tag.id);
        assert.equal(typeof json.data.updated_at, 'string');
        assert(Number.isFinite(Date.parse(json.data.updated_at)));
        const get = await fetch(base); assert.equal(get.status, 200);
        const listed = (await get.json()).data.find((row) => row.package_id === group.id);
        assert.deepEqual(listed, json.data, 'HTTP response matches GET after save');
        const stored = await trx(T.WAREHOUSE_PACKAGE_RULES).where('package_id', group.id).first();
        assert.deepEqual(JSON.parse(JSON.stringify(stored)), json.data);
      }
      const before = await trx(T.WAREHOUSE_PACKAGE_RULES).where('package_id', group.id).first();
      const invalid = await put({ ...input, autoCreateKey: true });
      assert.equal(invalid.status, 400);
      assert.match((await invalid.json()).error, /Cần bật/);
      assert.deepEqual(await trx(T.WAREHOUSE_PACKAGE_RULES).where('package_id', group.id).first(), before);
      throw rollback;
    }), (error) => error === rollback);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await db.destroy();
  }
});
