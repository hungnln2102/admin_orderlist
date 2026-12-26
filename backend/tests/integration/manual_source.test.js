require('module-alias/register');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const database = require('@/db');
let parent;
database.withTransaction = (fn) => parent.transaction(async (trx) => { trx.afterCommit = () => {}; return fn(trx); });
const { db, TABLES: T } = database;
const resources = require('@/domains/warehouse/services/warehouseResourceService');
const allocation = require('@/domains/warehouse/services/warehouseAllocationService');
const activation = require('@/domains/products/services/activationKeyService');

test('manual slot source, Pro/Plus validation, shared resources, source changes and keys never auto-select', async () => {
  const rollback = new Error('ROLLBACK_FIXTURES');
  try { await assert.rejects(db.transaction(async (trx) => {
    parent = trx; trx.afterCommit = () => {};
    const token = randomUUID().toUpperCase();
    const [product] = await trx(T.PRODUCT).insert({ package_name: `Manual ${token}` }).returning('*');
    const [group] = await trx(T.PRODUCT_PACKAGE).insert({ product_id: product.id, name: `Pro ${token}` }).returning('*');
    const [term] = await trx(T.PACKAGE_TERM).insert({ package_id: group.id, duration_value: 1, duration_unit: 'month' }).returning('*');
    const [name] = await trx(T.PRODUCT_NAMES).insert({ name: `Manual ${token}`, product_id: product.id, is_package: true }).returning('*');
    const sources = [];
    for (let i = 0; i < 2; i++) {
      const [account] = await trx(T.ACCOUNTS).insert({ account_username: `source-${i}-${token}@example.test` }).returning('*');
      const [slot] = await trx(T.ACCOUNT_SLOTS).insert({ account_id: account.id, name_id: name.id, status: 'AVAILABLE', expired_at: '2099-01-01' }).returning('*');
      const [pack] = await trx(T.PACKAGE_PRODUCT).insert({ account_id: account.id, product_name_id: name.id, account_slot_id: slot.id, slot: 5 }).returning('*');
      sources.push({ account, slot, pack });
    }
    const pro = await resources.saveTag({ name: `Pro ${token}`, kind: 'service', productId: product.id });
    const plus = await resources.saveTag({ name: `Plus ${token}`, kind: 'service', productId: product.id });
    const quota = await resources.saveTag({ name: `Quota ${token}`, kind: 'resource', productId: product.id, resourceKey: 'storage', unit: 'GB', value: 5000 });
    await resources.setSourceTagsInTrx(trx, sources[0].slot.id, [pro.id, quota.id]);
    await resources.setSourceTagsInTrx(trx, sources[1].slot.id, [plus.id, quota.id]);
    const config = { enabled: true, autoCreateKey: true, slots: 1, tagId: pro.id, manageResource: false };
    await resources.savePackageRule(group.id, config);
    const inheritedRule = await resources.savePackageRule(group.id, { enabled: true, autoCreateKey: true, slots: 1, tagId: quota.id });
    assert.equal(inheritedRule.tag_id, quota.id);
    assert.equal(inheritedRule.resource_key, 'storage');
    assert.equal(inheritedRule.unit, 'GB');
    assert.equal(Number(inheritedRule.amount), 5000);
    await resources.savePackageRule(group.id, config);
    const [order] = await trx(T.ORDER_LIST).insert({ id_order: `MANUAL-${token}`, id_product: term.id,
      information_order: sources[0].account.account_username, slot: '', customer: 'Manual fixture', status: 'PAID', expired_at: '2099-01-01' }).returning('*');
    await allocation.syncOrderInTrx(trx, order);
    assert.equal(await trx(T.WAREHOUSE_ALLOCATIONS).where('order_code', order.id_order).first(), undefined, 'information_order never selects source');
    const [key] = await trx(T.ACTIVATION_KEYS).insert({ key_code: `KEY-${token}`, id_order: order.id_order, product_name_id: name.id, status: 'ACTIVATED' }).returning('*');
    const autoAssigned = await activation.activateKeyWithTransaction({ keyCode: key.key_code });
    assert.equal(autoAssigned.account, sources[0].account.account_username);
    assert.equal((await trx(T.ORDER_LIST).where('id', order.id).first()).slot, sources[0].account.account_username);
    assert.equal((await activation.activateKeyWithTransaction({ keyCode: key.key_code })).already_activated, true);
    await allocation.releaseOrderInTrx(trx, order.id_order);
    await trx(T.ORDER_LIST).where('id', order.id).update({ slot: '' });
    await trx(T.ACTIVATION_KEYS).where('id', key.id).update({ account_slot_id: null, package_product_id: null, assigned_account: null });
    const setSource = async (account) => {
      const before = await trx(T.ORDER_LIST).where('id', order.id).first();
      return trx.transaction(async (savepoint) => {
        savepoint.afterCommit = () => {};
        const [updated] = await savepoint(T.ORDER_LIST).where('id', order.id).update({ slot: account }).returning('*');
        await allocation.syncOrderInTrx(savepoint, updated, before);
        return updated;
      });
    };
    await assert.rejects(setSource(sources[1].account.account_username), /không đáp ứng dịch vụ/);
    assert.equal((await trx(T.ORDER_LIST).where('id', order.id).first()).slot, '');
    await assert.rejects(setSource('source-'+sources[0].account.account_username), /chưa có gói kho/);
    await setSource(`  ${sources[0].account.account_username.toUpperCase()}  `);
    const result = await activation.activateKeyWithTransaction({ keyCode: key.key_code });
    assert.equal(result.account, sources[0].account.account_username);
    assert.equal((await activation.activateKeyWithTransaction({ keyCode: key.key_code })).already_activated, true);
    const recovery = await require('@/domains/warehouse/services/manualSourceKeyService').activateAssignedSourceInTrx(trx, {
      key: await trx(T.ACTIVATION_KEYS).where('id', key.id).first(), order: await trx(T.ORDER_LIST).where('id', order.id).first(),
      rule: await resources.getRuleForTerm(trx, term.id), recovery: 'replace', rejectedSlot: { id: sources[0].slot.id }, resolveStatusProvider: async () => null,
    });
    assert.equal(recovery.waitingForSource, true);
    assert.equal(recovery.outOfStock, true);
    await resources.savePackageRule(group.id, { ...config, tagId: '', manageResource: true, resourceKey: 'storage', unit: 'GB', amount: 1000 });
    const replaced = await require('@/domains/warehouse/services/manualSourceKeyService').activateAssignedSourceInTrx(trx, {
      key: await trx(T.ACTIVATION_KEYS).where('id', key.id).first(), order: await trx(T.ORDER_LIST).where('id', order.id).first(),
      rule: await resources.getRuleForTerm(trx, term.id), recovery: 'replace', rejectedSlot: { id: sources[0].slot.id }, resolveStatusProvider: async () => null,
    });
    assert.equal(replaced.replaced, true);
    assert.equal(replaced.account, sources[1].account.account_username);
    await setSource(sources[1].account.account_username);
    let reservation = await trx(T.WAREHOUSE_ALLOCATIONS).where('order_code', order.id_order).first();
    assert.equal(reservation.source_id, sources[1].slot.id); assert.equal(Number(reservation.amount), 1000);
    assert.equal((await trx(T.ACTIVATION_KEYS).where('id', key.id).first()).assigned_account, sources[1].account.account_username);
    await assert.rejects(setSource(sources[0].account.account_username+'x'), /chưa có gói kho/);
    reservation = await trx(T.WAREHOUSE_ALLOCATIONS).where('order_code', order.id_order).first();
    assert.equal(reservation.source_id, sources[1].slot.id, 'Failed source change rolls back allocation');
    const [duplicate] = await trx(T.PACKAGE_PRODUCT).insert({ account_id: sources[0].account.id, product_name_id: name.id, account_slot_id: sources[0].slot.id, slot: 5 }).returning('*');
    await assert.rejects(setSource(sources[0].account.account_username), /khớp nhiều gói kho/);
    await trx(T.PACKAGE_PRODUCT).where('id', duplicate.id).del();
    await setSource('');
    assert((await trx(T.WAREHOUSE_ALLOCATIONS).where('order_code', order.id_order).first()).released_at);
    assert.equal((await trx(T.ACTIVATION_KEYS).where('id', key.id).first()).account_slot_id, null);
    await trx(T.ACCOUNT_SLOTS).whereIn('id', sources.map((s) => s.slot.id)).update({ status: 'UNAVAILABLE' });
    await assert.rejects(activation.activateKeyWithTransaction({ keyCode: key.key_code }), /hết tài khoản nguồn/);
    throw rollback;
  }), (error) => { if (error !== rollback) console.error(error); return error === rollback; }); }
  finally { await db.destroy(); }
});
