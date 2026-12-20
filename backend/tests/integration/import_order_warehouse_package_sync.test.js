const { createTermFixture, deleteProductTerms } = require("../helpers/catalogTermFixture");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
require("module-alias/register");

const { db, TABLES, COLS } = require("@/db");
const { createOrder, updateOrder } = require("@/domains/orders/services/orderService");

const A = COLS.ACCOUNTS;
const AS = COLS.ACCOUNT_SLOTS;
const PN = COLS.PRODUCT_NAMES;
const PP = COLS.PACKAGE_PRODUCT;
const S = COLS.SUPPLIER;
const PRD = COLS.PRODUCT;
const V = COLS.PACKAGE_TERM;
const P = COLS.PURCHASE_ORDERS;
const LOG = COLS.SUPPLIER_ORDER_COST_LOG;
const EVT = COLS.DOMAIN_EVENT_STORE;

async function runTest() {
  const token = randomBytes(4).toString("hex").toLowerCase();
  const accountEmail = `sync_qa_${token}@example.com`;
  const productName = `Sync QA Product ${token}`;
  const tagName = `TagQA_${token}`;
  const orderCode1 = `MAVN${token.toUpperCase()}1`;
  const orderCode2 = `MAVN${token.toUpperCase()}2`;
  const orderCode3 = `MAVN${token.toUpperCase()}3`;

  let supplier1Id;
  let supplier2Id;
  let supplier3Id;
  let productId;
  let variantId;
  let productNameId;
  let accountId;
  let slotId;
  let packageId;
  const createdOrderIds = [];
  const createdOrderCodes = [orderCode1, orderCode2, orderCode3];

  try {
    const [sup1] = await db(TABLES.SUPPLIER).insert({ [S.SUPPLIER_NAME]: `NCC Mot ${token}`, [S.ACTIVE_SUPPLY]: true }).returning(S.ID);
    const [sup2] = await db(TABLES.SUPPLIER).insert({ [S.SUPPLIER_NAME]: `NCC Hai ${token}`, [S.ACTIVE_SUPPLY]: true }).returning(S.ID);
    const [sup3] = await db(TABLES.SUPPLIER).insert({ [S.SUPPLIER_NAME]: `NCC Ba ${token}`, [S.ACTIVE_SUPPLY]: true }).returning(S.ID);
    supplier1Id = sup1[S.ID] || sup1;
    supplier2Id = sup2[S.ID] || sup2;
    supplier3Id = sup3[S.ID] || sup3;

    const [prod] = await db(TABLES.PRODUCT).insert({
      [PRD.PACKAGE_NAME]: productName,
      [PRD.IS_ACTIVE]: true,
    }).returning(PRD.ID);
    productId = prod[PRD.ID] || prod;

    const variant = await createTermFixture(db, {
      product_id: productId,
      variant_name: productName,
      display_name: productName,
      [V.IS_ACTIVE]: true,
    });
    variantId = variant[V.ID] || variant;

    const [pn] = await db(TABLES.PRODUCT_NAMES).insert({
      [PN.NAME]: productName,
      [PN.CATEGORY]: tagName,
      [PN.PRODUCT_ID]: productId,
      [PN.IS_PACKAGE]: true,
    }).returning(PN.ID);
    productNameId = pn[PN.ID] || pn;

    const [acc] = await db(TABLES.ACCOUNTS).insert({
      [A.ACCOUNT_USERNAME]: accountEmail,
    }).returning(A.ID);
    accountId = acc[A.ID] || acc;

    const [slot] = await db(TABLES.ACCOUNT_SLOTS).insert({
      [AS.ACCOUNT_ID]: accountId,
      [AS.NAME_ID]: productNameId,
      [AS.SLOT_INDEX]: 1,
      [AS.VARIANT_TAG]: null,
      [AS.PASSWORD]: "InitialSecretPass#1",
      [AS.TWO_FA]: "JBSWY3DPEHPK3PXP",
      [AS.BACKUP_EMAIL]: "backup_old@example.com",
      [AS.EXPIRED_AT]: new Date("2026-12-31T00:00:00.000Z"),
      [AS.STATUS]: "AVAILABLE",
    }).returning(AS.ID);
    slotId = slot[AS.ID] || slot;

    const [pkg] = await db(TABLES.PACKAGE_PRODUCT).insert({
      [PP.ACCOUNT_ID]: accountId,
      [PP.PRODUCT_NAME_ID]: productNameId,
      [PP.ACCOUNT_SLOT_ID]: slotId,
      [PP.PACKAGE_NAME]: productName,
      [PP.SUPPLIER]: `NCC Mot ${token}`,
      [PP.COST]: 150000,
      [PP.SLOT]: 5,
      [PP.MATCH_RULE]: "information",
    }).returning(PP.ID);
    packageId = pkg[PP.ID] || pkg;

    // 1. Tạo đơn nhập mới: Bật Lưu kho + Lưu gói (quên tắt), bỏ trống MK & 2FA, đổi thời gian + giá + NCC
    const o1 = await createOrder({
      id_order: orderCode1,
      customer: "Mavryk",
      id_product: variantId,
      information_order: accountEmail,
      supply_id: supplier2Id,
      cost: 280000,
      days: 365,
      order_date: "2026-12-06",
      expired_at: "2027-12-06",
      save_to_warehouse: true,
      save_to_package: true,
      warehouse_variant_tag: tagName,
      warehouse_password: "",
      warehouse_two_fa: "",
    }, true);
    createdOrderIds.push(o1.id);

    const slotsAfter1 = await db(TABLES.ACCOUNT_SLOTS).where({ [AS.ACCOUNT_ID]: accountId, [AS.NAME_ID]: productNameId });
    assert.equal(slotsAfter1.length, 1, "Không được tạo thêm slot trùng khi slot cũ chưa gắn tag");
    assert.equal(slotsAfter1[0][AS.VARIANT_TAG], tagName);
    assert.equal(slotsAfter1[0][AS.PASSWORD], "InitialSecretPass#1", "Phải giữ nguyên mật khẩu kho khi đơn nhập để trống");
    assert.equal(slotsAfter1[0][AS.TWO_FA], "JBSWY3DPEHPK3PXP", "Phải giữ nguyên 2FA kho khi đơn nhập để trống");
    assert.equal(new Date(slotsAfter1[0][AS.EXPIRED_AT]).toISOString().slice(0, 10), "2027-12-06");

    const pkgsAfter1 = await db(TABLES.PACKAGE_PRODUCT).where({ [PP.ACCOUNT_ID]: accountId, [PP.PRODUCT_NAME_ID]: productNameId });
    assert.equal(pkgsAfter1.length, 1, "Phải chống trùng gói khi bật Lưu gói");
    assert.equal(Number(pkgsAfter1[0][PP.COST]), 280000);
    assert.equal(pkgsAfter1[0][PP.SUPPLIER], `NCC Hai ${token}`);
    assert.equal(Number(pkgsAfter1[0][PP.SLOT]), 5, "Không được reset số slot gói hiện có");

    // 2. Tạo đơn nhập mới: Bật Lưu kho, TẮT Lưu gói -> vẫn cập nhật giá + NCC cho gói trùng
    const o2 = await createOrder({
      id_order: orderCode2,
      customer: "Mavryk",
      id_product: variantId,
      information_order: accountEmail,
      supply_id: supplier3Id,
      cost: 350000,
      days: 365,
      order_date: "2026-12-06",
      expired_at: "2028-06-06",
      save_to_warehouse: true,
      save_to_package: false,
      warehouse_variant_tag: tagName,
      warehouse_password: "",
    }, true);
    createdOrderIds.push(o2.id);

    const slotAfter2 = await db(TABLES.ACCOUNT_SLOTS).where(AS.ID, slotId).first();
    assert.equal(slotAfter2[AS.PASSWORD], "InitialSecretPass#1");
    assert.equal(new Date(slotAfter2[AS.EXPIRED_AT]).toISOString().slice(0, 10), "2028-06-06");

    const pkgAfter2 = await db(TABLES.PACKAGE_PRODUCT).where(PP.ID, packageId).first();
    assert.equal(Number(pkgAfter2[PP.COST]), 350000);
    assert.equal(pkgAfter2[PP.SUPPLIER], `NCC Ba ${token}`);

    // 3. Sửa đơn nhập với slot: "" -> không được xóa trắng mật khẩu kho, và đồng bộ giá + NCC + thời hạn
    const updatedO2 = await updateOrder(o2.id, {
      slot: "",
      cost: 410000,
      supply_id: supplier1Id,
      expired_at: "2029-01-01",
      days: 365,
    }, true);

    const slotAfter3 = await db(TABLES.ACCOUNT_SLOTS).where(AS.ID, slotId).first();
    assert.equal(slotAfter3[AS.PASSWORD], "InitialSecretPass#1");
    assert.equal(slotAfter3[AS.TWO_FA], "JBSWY3DPEHPK3PXP");
    assert.equal(new Date(slotAfter3[AS.EXPIRED_AT]).toISOString().slice(0, 10), "2029-01-01");

    const pkgAfter3 = await db(TABLES.PACKAGE_PRODUCT).where(PP.ID, packageId).first();
    assert.equal(Number(pkgAfter3[PP.COST]), Number(updatedO2.cost));
    assert.equal(pkgAfter3[PP.SUPPLIER], `NCC Mot ${token}`);

    console.log("All import order -> warehouse & package sync scenarios passed.");
  } finally {
    try {
      await db.transaction(async (trx) => {
        await trx(TABLES.DOMAIN_EVENT_STORE).whereRaw("??->>'id_order' = ANY(?)", [EVT.PAYLOAD, createdOrderCodes]).del();
        if (createdOrderIds.length > 0) {
          await trx(TABLES.SUPPLIER_ORDER_COST_LOG).whereIn(LOG.PURCHASE_ORDER_ID, createdOrderIds).del();
          await trx(TABLES.PURCHASE_ORDERS).whereIn(P.ID, createdOrderIds).del();
        }
        if (packageId != null) await trx(TABLES.PACKAGE_PRODUCT).where(PP.ID, packageId).del();
        if (slotId != null) await trx(TABLES.ACCOUNT_SLOTS).where(AS.ID, slotId).del();
        if (accountId != null) await trx(TABLES.ACCOUNTS).where(A.ID, accountId).del();
        if (productNameId != null) await trx(TABLES.PRODUCT_NAMES).where(PN.ID, productNameId).del();
        if (variantId != null) await trx(TABLES.PACKAGE_TERM).where(V.ID, variantId).del();
        if (productId != null) await deleteProductTerms(trx, [productId]);
        if (productId != null) await trx(TABLES.PRODUCT).where(PRD.ID, productId).del();
        const supIds = [supplier1Id, supplier2Id, supplier3Id].filter(Boolean);
        if (supIds.length > 0) await trx(TABLES.SUPPLIER).whereIn(S.ID, supIds).del();
      });
    } finally {
      await db.destroy();
    }
  }
}

runTest().catch((error) => {
  console.error(error);
  process.exit(1);
});
