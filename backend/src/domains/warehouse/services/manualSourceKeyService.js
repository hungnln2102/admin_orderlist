const { TABLES: T, COLS: C } = require('@/db');
const resources = require('./warehouseResourceService');
const allocations = require('./warehouseAllocationService');
const K = C.ACTIVATION_KEYS, O = C.ORDER_LIST, P = C.PACKAGE_PRODUCT, S = C.ACCOUNT_SLOTS, Q = C.WAREHOUSE_ALLOCATIONS, R = C.WAREHOUSE_PACKAGE_RULES;

async function selectAvailableDirectSlotInTrx(trx, { key, excludeSlotIds = [] }) {
  if (!key[K.PRODUCT_NAME_ID]) return null;
  const { getVietnamDateString } = require('@/utils/time');
  const { hasVariantTag } = require('../utils/variantTags');
  const today = getVietnamDateString();
  const excluded = new Set(excludeSlotIds.map((id) => String(id)));
  const candidates = await trx(T.ACCOUNT_SLOTS)
    .where(S.NAME_ID, key[K.PRODUCT_NAME_ID])
    .where(S.STATUS, 'AVAILABLE')
    .orderByRaw(`${S.EXPIRED_AT} ASC NULLS LAST, ${S.ID} ASC`)
    .forUpdate();
  for (const slot of candidates) {
    if (excluded.has(String(slot[S.ID]))) continue;
    if (slot[S.EXPIRED_AT] && getVietnamDateString(slot[S.EXPIRED_AT]) < today) continue;
    if (key[K.TARGET_VARIANT_TAG] && !hasVariantTag(slot[S.VARIANT_TAG], key[K.TARGET_VARIANT_TAG])) continue;
    const acc = await trx(T.ACCOUNTS).where(C.ACCOUNTS.ID, slot[S.ACCOUNT_ID]).first();
    if (!acc) continue;
    return {
      directSlot: slot,
      accountInfo: acc[C.ACCOUNTS.ACCOUNT_USERNAME],
      [P.ID]: null,
      [P.ACCOUNT_SLOT_ID]: slot[S.ID],
      [P.PRODUCT_NAME_ID]: slot[S.NAME_ID],
    };
  }
  return null;
}

async function activateAssignedSourceInTrx(trx, { key, order, rule, recovery, rejectedSlot, resolveStatusProvider, checkKey }) {
  if (key[K.STATUS] === 'REVOKED') throw new Error('Mã kích hoạt đã bị thu hồi.');
  if (key[K.STATUS] !== 'ACTIVATED') throw new Error('Mã kích hoạt này chưa được thanh toán.');
  const { getVietnamDateString } = require('@/utils/time');
  if (order[O.EXPIRED_AT] && getVietnamDateString(order[O.EXPIRED_AT]) < getVietnamDateString()) throw new Error('Đơn hàng đã hết hạn sử dụng.');
  const reserved = await trx(T.WAREHOUSE_ALLOCATIONS).where(Q.ORDER_CODE, String(order[O.ID_ORDER]).trim().toUpperCase())
    .modify(resources.active, trx).first();
  let pack;
  const effectiveRule = rule?.[R.ENABLED] ? rule : { [R.SLOTS]: 1, [R.TAG_ID]: null, [R.RESOURCE_KEY]: null, [R.UNIT]: null, [R.AMOUNT]: null };
  const isReplace = recovery === 'replace' && rejectedSlot?.id != null;
  if (isReplace) {
    pack = await allocations.selectAvailablePackageInTrx(trx, {
      order, key, rule: rule?.[R.ENABLED] ? rule : null, excludeSlotIds: [rejectedSlot.id],
    });
    if (!pack && !rule?.[R.ENABLED]) {
      pack = await selectAvailableDirectSlotInTrx(trx, { key, excludeSlotIds: [rejectedSlot.id] });
    }
    if (!pack) {
      return { replacementRequired: true, outOfStock: true, waitingForSource: true,
        message: 'Kho hiện đã hết tài khoản nguồn khả dụng.' };
    }
    if (reserved) await allocations.releaseOrderInTrx(trx, order[O.ID_ORDER]);
  } else if (reserved?.[Q.PACKAGE_PRODUCT_ID]) pack = await trx(T.PACKAGE_PRODUCT).where(P.ID, reserved[Q.PACKAGE_PRODUCT_ID]).first();
  else if (key[K.ACCOUNT_SLOT_ID] && key[K.ASSIGNED_ACCOUNT]) {
    if (key[K.PACKAGE_PRODUCT_ID]) pack = await trx(T.PACKAGE_PRODUCT).where(P.ID, key[K.PACKAGE_PRODUCT_ID]).first();
    if (!pack) pack = { [P.ID]: null, [P.ACCOUNT_SLOT_ID]: key[K.ACCOUNT_SLOT_ID], [P.PRODUCT_NAME_ID]: key[K.PRODUCT_NAME_ID] };
  }
  else if (allocations.normalizeAccount(order[O.SLOT])) {
    if (!rule?.[R.ENABLED]) throw new Error('Gói sản phẩm chưa bật theo dõi kho.');
    pack = await allocations.resolveOrderSourceInTrx(trx, order, rule);
  } else {
    pack = await allocations.selectAvailablePackageInTrx(trx, { order, key, rule: rule?.[R.ENABLED] ? rule : null });
    if (!pack && !rule?.[R.ENABLED]) {
      pack = await selectAvailableDirectSlotInTrx(trx, { key });
    }
  }
  if (!pack) {
    if (recovery) return { replacementRequired: true, outOfStock: true, waitingForSource: true,
      message: 'Kho hiện đã hết tài khoản nguồn khả dụng.' };
    throw Object.assign(new Error('Kho hiện đã hết tài khoản nguồn khả dụng.'), { status: 409 });
  }
  const slot = await trx(T.ACCOUNT_SLOTS).where(S.ID, pack[P.ACCOUNT_SLOT_ID]).forUpdate().first();
  if (!slot) throw new Error('Dịch vụ nguồn đã chỉ định không còn tồn tại.');
  const product = await trx(T.PRODUCT_NAMES).where(C.PRODUCT_NAMES.ID, pack[P.PRODUCT_NAME_ID]).first();
  const manual = require('./slotProviderSettings').isAdobeManualProfileAvailable(slot, product?.[C.PRODUCT_NAMES.NAME]);
  const invalid = (String(slot[S.STATUS]).toUpperCase() === 'UNAVAILABLE' && !manual)
    || (slot[S.EXPIRED_AT] && getVietnamDateString(slot[S.EXPIRED_AT]) < getVietnamDateString());
  if (invalid || (recovery === 'replace' && String(rejectedSlot?.id) === String(slot[S.ID]))) {
    if (recovery) return { replacementRequired: true, outOfStock: true, waitingForSource: true,
      message: 'Nguồn đã chỉ định cần thay thế. Vui lòng cập nhật tài khoản nguồn trên đơn.' };
    throw new Error('Nguồn đã chỉ định đã hết hạn hoặc ngừng cấp. Vui lòng cập nhật nguồn trên đơn.');
  }
  const { decryptIfEncrypted } = require("@/utils/secretCipher");
  const packageView = pack[P.ID] ? (await require('@/domains/products/services/packageProductService').getPackageProducts({ connection: trx, productNameId: pack[P.PRODUCT_NAME_ID] }))
    .find((row) => String(row.id) === String(pack[P.ID])) : { accountInfo: pack.accountInfo || key[K.ASSIGNED_ACCOUNT], password: decryptIfEncrypted(slot[S.PASSWORD]), backupEmail: slot[S.BACKUP_EMAIL], twoFa: decryptIfEncrypted(slot[S.TWO_FA]) };
  if (!packageView) throw new Error('Không đọc được gói kho đã chỉ định.');
  const alreadyAssigned = !isReplace && String(key[K.ACCOUNT_SLOT_ID]) === String(slot[S.ID]) && Boolean(key[K.ASSIGNED_ACCOUNT]);
  if (!alreadyAssigned) {
    if (pack[P.ID] && (!reserved || isReplace)) await allocations.allocateInTrx(trx, { rule: effectiveRule, packageId: pack[P.ID], orderCode: order[O.ID_ORDER], keyId: key[K.ID], expiresAt: order[O.EXPIRED_AT] });
    else if (reserved && pack[P.ID]) await trx(T.WAREHOUSE_ALLOCATIONS).where(Q.ID, reserved[Q.ID]).update({ [Q.KEY_ID]: key[K.ID] });
    else if (pack.directSlot) await trx(T.ACCOUNT_SLOTS).where(S.ID, slot[S.ID]).update({ [S.STATUS]: 'IN_USE', [S.UPDATED_AT]: trx.fn.now() });
    await trx(T.ACTIVATION_KEYS).where(K.ID, key[K.ID]).update({
      [K.ACCOUNT_SLOT_ID]: slot[S.ID], [K.PACKAGE_PRODUCT_ID]: pack[P.ID], [K.ASSIGNED_ACCOUNT]: packageView.accountInfo,
      [K.ACTIVATED_AT]: key[K.ACTIVATED_AT] || trx.fn.now(), [K.UPDATED_AT]: trx.fn.now(),
    });
    if (!allocations.normalizeAccount(order[O.SLOT]) || isReplace) {
      await trx(T.ORDER_LIST).where(O.ID, order[O.ID]).update({
        [O.SLOT]: packageView.accountInfo,
        [O.UPDATED_AT]: trx.fn.now(),
      });
    }
    await resources.audit(trx, { slotId: slot[S.ID], packageId: pack[P.ID], orderCode: order[O.ID_ORDER] });
  }
  if (recovery) return { account: packageView.accountInfo, password: packageView.password || '', profile_name: slot[S.PROFILE_NAME] || null,
    statusCheckEnabled: slot[S.STATUS_CHECK_ENABLED], statusProviderKey: await resolveStatusProvider(slot, packageView.providerBySlot),
    slotId: slot[S.ID], packageBacked: Boolean(pack[P.ID]), replaced: isReplace, otpKeyAccepted: Boolean(checkKey) };
  return { success: true, already_activated: alreadyAssigned, account: packageView.accountInfo, password: packageView.password || '',
    backup_email: packageView.backupEmail || '', two_fa: packageView.twoFa || '', profile_name: slot[S.PROFILE_NAME] || null,
    status_check_enabled: slot[S.STATUS_CHECK_ENABLED], expired_at: slot[S.EXPIRED_AT], id_order: order[O.ID_ORDER],
    message: 'Đã nhận tài khoản nguồn được chỉ định trên đơn.' };
}
module.exports = { activateAssignedSourceInTrx };
