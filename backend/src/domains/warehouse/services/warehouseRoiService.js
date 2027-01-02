const { db, TABLES, COLS } = require("@/db");
const { ORDER_STATUS } = require("@/constants/orderStatus");
const { excludeLegacyPurchases } = require("@/domains/orders/services/orderStorage");
const { getVietnamDateString } = require("@/utils/time");

const toNumber = (val) => {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
};

const normCode = (val) => String(val || "").trim().toUpperCase();
const normText = (val) => String(val || "").trim().toLowerCase();

function toDateStr(val) {
  if (!val) return null;
  try {
    return getVietnamDateString(val);
  } catch {
    return String(val).slice(0, 10);
  }
}

/**
 * Tổng hợp hiệu quả đầu tư & lãi/lỗ lũy kế cho từng tài khoản/gói trong Kho Gói Sản Phẩm:
 * - Nhập từ lúc nào (ngày nhập đầu tiên, số đợt nhập MAVN)
 * - Tổng tiền đã nhập hàng (từ purchase_orders không hủy, fallback package_products.cost)
 * - Tổng doanh thu & số đơn khách đã bán (lũy kế toàn bộ đơn đã thu tiền gắn với tài khoản kho)
 * - Lãi / Lỗ ròng & % ROI
 */
async function getWarehouseRoiSummary() {
  const P = COLS.PACKAGE_PRODUCT;
  const N = COLS.PRODUCT_NAMES;
  const A = COLS.ACCOUNTS;
  const S = COLS.ACCOUNT_SLOTS;
  const PO = COLS.PURCHASE_ORDERS;
  const O = COLS.ORDER_LIST;
  const W = COLS.WAREHOUSE_ALLOCATIONS;
  const K = COLS.ACTIVATION_KEYS;

  // 1. Lấy toàn bộ gói trong Kho Gói Sản Phẩm
  const pkgRows = await db({ pp: TABLES.PACKAGE_PRODUCT })
    .leftJoin({ pn: TABLES.PRODUCT_NAMES }, `pn.${N.ID}`, `pp.${P.PRODUCT_NAME_ID}`)
    .leftJoin({ acc: TABLES.PRODUCT_KEYS }, `acc.${A.ID}`, `pp.${P.ACCOUNT_ID}`)
    .leftJoin({ slot: TABLES.ACCOUNT_SLOTS }, `slot.${S.ID}`, `pp.${P.ACCOUNT_SLOT_ID}`)
    .select(
      `pp.${P.ID} as id`,
      `pp.${P.PRODUCT_NAME_ID} as product_name_id`,
      `pp.${P.ACCOUNT_SLOT_ID} as warehouse_slot_id`,
      `pp.${P.COST} as fallback_cost`,
      `pp.${P.SLOT} as total_slots`,
      `pp.${P.SUPPLIER} as supplier`,
      `pn.${N.NAME} as category`,
      `acc.${A.ACCOUNT_USERNAME} as account_username`,
      `slot.${S.EXPIRED_AT} as expired_at`,
      `slot.${S.CREATED_AT} as slot_created_at`
    )
    .orderBy(`pp.${P.ID}`, "desc");

  if (!pkgRows.length) {
    return {
      summary: {
        totalPackages: 0,
        totalImportOrders: 0,
        totalImportCost: 0,
        totalSoldOrders: 0,
        totalRevenue: 0,
        netProfit: 0,
        roiPct: 0,
        profitableCount: 0,
        lossCount: 0,
      },
      categories: [],
      items: [],
    };
  }

  const pkgIds = pkgRows.map((r) => Number(r.id));
  const accountEmails = Array.from(
    new Set(
      pkgRows
        .map((r) => normText(r.account_username))
        .filter((u) => u && !u.startsWith("tài khoản kho #"))
    )
  );

  // 2. Lấy toàn bộ đơn nhập hàng MAVN (bỏ đơn hủy) khớp theo tài khoản kho
  const purchaseOrders = accountEmails.length
    ? await db(TABLES.PURCHASE_ORDERS)
        .whereIn(db.raw("LOWER(BTRIM(??))", [PO.ORDER_INFO]), accountEmails)
        .whereRaw("LOWER(COALESCE(??, '')) NOT IN ('cancel', 'canceled', 'đã hủy')", [PO.STATUS])
        .select(
          PO.ID,
          PO.ORDER_CODE,
          PO.ORDER_INFO,
          PO.PURCHASE_COST,
          PO.ORDER_DATE,
          PO.EXPIRED_AT,
          PO.CREATED_AT,
          PO.DAYS
        )
        .orderBy(PO.ORDER_DATE, "asc")
        .orderBy(PO.ID, "asc")
    : [];

  const importsByAccount = new Map();
  for (const po of purchaseOrders) {
    const accKey = normText(po[PO.ORDER_INFO]);
    if (!accKey) continue;
    const list = importsByAccount.get(accKey) || [];
    list.push({
      id: Number(po[PO.ID]),
      orderCode: po[PO.ORDER_CODE],
      orderDate: toDateStr(po[PO.ORDER_DATE] || po[PO.CREATED_AT]),
      expiredAt: toDateStr(po[PO.EXPIRED_AT]),
      cost: toNumber(po[PO.PURCHASE_COST]),
      days: Number(po[PO.DAYS] || 0),
    });
    importsByAccount.set(accKey, list);
  }

  // 3. Lấy toàn bộ lịch sử phân bổ (warehouse_allocations + activation_keys) cho các gói này
  const [allocRows, keyRows] = await Promise.all([
    db(TABLES.WAREHOUSE_ALLOCATIONS)
      .whereIn(W.PACKAGE_PRODUCT_ID, pkgIds)
      .whereNotNull(W.ORDER_CODE)
      .select(W.PACKAGE_PRODUCT_ID, W.ORDER_CODE),
    db(TABLES.ACTIVATION_KEYS)
      .whereNotNull(K.ID_ORDER)
      .where((q) => {
        q.whereIn(K.PACKAGE_PRODUCT_ID, pkgIds);
        const slotIds = pkgRows.map((r) => r.warehouse_slot_id).filter(Boolean);
        if (slotIds.length) q.orWhereIn(K.ACCOUNT_SLOT_ID, slotIds);
      })
      .select(K.PACKAGE_PRODUCT_ID, K.ACCOUNT_SLOT_ID, K.PRODUCT_NAME_ID, K.ID_ORDER),
  ]);

  const linkedCodesByPkg = new Map();
  const allLinkedCodes = new Set();
  const addLink = (pkgId, code) => {
    const c = normCode(code);
    if (!c) return;
    allLinkedCodes.add(c);
    const set = linkedCodesByPkg.get(Number(pkgId)) || new Set();
    set.add(c);
    linkedCodesByPkg.set(Number(pkgId), set);
  };

  for (const row of allocRows) {
    addLink(row[W.PACKAGE_PRODUCT_ID], row[W.ORDER_CODE]);
  }
  for (const row of keyRows) {
    if (row[K.PACKAGE_PRODUCT_ID]) {
      addLink(row[K.PACKAGE_PRODUCT_ID], row[K.ID_ORDER]);
    } else if (row[K.ACCOUNT_SLOT_ID]) {
      const matched = pkgRows.find(
        (p) =>
          String(p.warehouse_slot_id) === String(row[K.ACCOUNT_SLOT_ID]) &&
          String(p.product_name_id) === String(row[K.PRODUCT_NAME_ID])
      );
      if (matched) addLink(matched.id, row[K.ID_ORDER]);
    }
  }

  // 4. Lấy tất cả đơn bán đã thu tiền (kể cả đơn cũ đã hết hạn) khớp qua link hoặc account_username
  const soldOrderRows =
    allLinkedCodes.size > 0 || accountEmails.length > 0
      ? await db(TABLES.ORDER_LIST)
          .modify(excludeLegacyPurchases)
          .whereRaw("LOWER(COALESCE(??, '')) != 'mavryk'", [O.CUSTOMER])
          .whereRaw("LOWER(COALESCE(??, '')) NOT IN ('cancel', 'canceled', 'đã hủy', 'refunded', 'đã hoàn')", [O.STATUS])
          .where((q) => {
            q.where(O.WAS_PAID, true).orWhereIn(O.STATUS, [
              ORDER_STATUS.PAID,
              ORDER_STATUS.RENEW_REQUIRED,
              "Đã Thanh Toán",
              "Cần Gia Hạn",
            ]);
          })
          .where((builder) => {
            if (allLinkedCodes.size > 0) {
              builder.orWhereIn(db.raw("UPPER(BTRIM(??))", [O.ID_ORDER]), Array.from(allLinkedCodes));
            }
            for (const email of accountEmails) {
              builder.orWhereILike(O.INFORMATION_ORDER, `%${email}%`);
              builder.orWhereRaw("CAST(?? AS TEXT) ILIKE ?", [O.SLOT, `%${email}%`]);
            }
          })
          .select(
            O.ID,
            O.ID_ORDER,
            O.CUSTOMER,
            O.INFORMATION_ORDER,
            O.SLOT,
            O.PRICE,
            O.GROSS_SELLING_PRICE,
            O.REFUND,
            O.STATUS,
            O.ORDER_DATE,
            O.CREATED_AT
          )
          .orderBy(O.ORDER_DATE, "desc")
          .orderBy(O.ID, "desc")
      : [];

  const orderByCode = new Map();
  for (const ord of soldOrderRows) {
    const code = normCode(ord[O.ID_ORDER]);
    if (code && !orderByCode.has(code)) {
      orderByCode.set(code, ord);
    }
  }

  // 5. Chỉ tính các tài khoản/gói đang có đơn trong bảng Đơn hàng nhập (purchase_orders)
  const claimedOrderCodes = new Set();
  const items = pkgRows
    .filter((pkg) => {
      const accEmail = normText(pkg.account_username);
      return Boolean(accEmail && (importsByAccount.get(accEmail) || []).length > 0);
    })
    .map((pkg) => {
      const pkgId = Number(pkg.id);
      const accEmail = normText(pkg.account_username);
      const importList = importsByAccount.get(accEmail) || [];

      const latestImport = importList[importList.length - 1] || null;
      const totalImportCost = importList.reduce((sum, item) => sum + item.cost, 0);
      const firstImportDate = importList[0]?.orderDate || null;
      const lastImportDate = latestImport?.orderDate || firstImportDate;
      const latestImportCode = latestImport?.orderCode || null;
      const latestImportExpiredAt = latestImport?.expiredAt || toDateStr(pkg.expired_at) || null;
      const todayStr = getVietnamDateString();
      let daysRemaining = null;
      if (latestImportExpiredAt) {
        const ms =
          new Date(`${latestImportExpiredAt}T00:00:00+07:00`).getTime() -
          new Date(`${todayStr}T00:00:00+07:00`).getTime();
        daysRemaining = Math.round(ms / (24 * 60 * 60 * 1000));
      }

    const matchedOrders = [];
    const seenPkgOrder = new Set();

    // Ưu tiên 1: đơn đã link trực tiếp trong warehouse_allocations / activation_keys
    const linkedCodes = linkedCodesByPkg.get(pkgId) || new Set();
    for (const code of linkedCodes) {
      const ord = orderByCode.get(code);
      if (!ord || seenPkgOrder.has(code)) continue;
      seenPkgOrder.add(code);
      claimedOrderCodes.add(code);
      matchedOrders.push(ord);
    }

    // Ưu tiên 2: đơn khớp qua email tài khoản kho trong slot / information_order
    if (accEmail && !accEmail.startsWith("tài khoản kho #")) {
      for (const ord of soldOrderRows) {
        const code = normCode(ord[O.ID_ORDER]);
        if (!code || seenPkgOrder.has(code) || claimedOrderCodes.has(code)) continue;
        const info = normText(ord[O.INFORMATION_ORDER]);
        const slot = normText(ord[O.SLOT]);
        if (info.includes(accEmail) || slot.includes(accEmail)) {
          seenPkgOrder.add(code);
          claimedOrderCodes.add(code);
          matchedOrders.push(ord);
        }
      }
    }

    const soldOrders = matchedOrders.map((ord) => {
      const gross = toNumber(ord[O.GROSS_SELLING_PRICE] || ord[O.PRICE]);
      const refund = toNumber(ord[O.REFUND]);
      const revenue = Math.max(0, gross - refund);
      return {
        id: Number(ord[O.ID]),
        orderCode: ord[O.ID_ORDER],
        customer: ord[O.CUSTOMER] || "Khách hàng",
        orderDate: toDateStr(ord[O.ORDER_DATE] || ord[O.CREATED_AT]),
        revenue,
        status: ord[O.STATUS],
      };
    });

    const totalRevenue = soldOrders.reduce((sum, o) => sum + o.revenue, 0);
    const netProfit = totalRevenue - totalImportCost;
    const roiPct =
      totalImportCost > 0
        ? Math.round((netProfit / totalImportCost) * 1000) / 10
        : totalRevenue > 0
          ? 100
          : 0;

    return {
      id: pkgId,
      category: pkg.category || "Khác",
      accountUsername: pkg.account_username || `Tài khoản kho #${pkgId}`,
      supplier: pkg.supplier || "Mavryk",
      totalSlots: Number(pkg.total_slots || 0),
      expiredAt: latestImportExpiredAt,
      daysRemaining,
      latestImportCode,
      firstImportDate,
      lastImportDate,
      importCount: importList.length,
      totalImportCost,
      soldOrdersCount: soldOrders.length,
      totalRevenue,
      netProfit,
      roiPct,
      isProfitable: netProfit >= 0 && (totalRevenue > 0 || totalImportCost === 0),
      importOrders: importList,
      soldOrders: soldOrders.slice(0, 50),
    };
  });

  // Sắp xếp: ưu tiên gói đang lỗ nhiều / có doanh thu cao lên dễ theo dõi
  items.sort((a, b) => b.totalImportCost - a.totalImportCost || b.totalRevenue - a.totalRevenue);

  const summary = {
    totalPackages: items.length,
    totalImportOrders: items.reduce((s, i) => s + i.importCount, 0),
    totalImportCost: items.reduce((s, i) => s + i.totalImportCost, 0),
    totalSoldOrders: items.reduce((s, i) => s + i.soldOrdersCount, 0),
    totalRevenue: items.reduce((s, i) => s + i.totalRevenue, 0),
    netProfit: 0,
    roiPct: 0,
    profitableCount: items.filter((i) => i.netProfit >= 0 && i.totalImportCost > 0).length,
    lossCount: items.filter((i) => i.netProfit < 0).length,
  };
  summary.netProfit = summary.totalRevenue - summary.totalImportCost;
  summary.roiPct =
    summary.totalImportCost > 0
      ? Math.round((summary.netProfit / summary.totalImportCost) * 1000) / 10
      : 0;

  const categories = Array.from(new Set(items.map((i) => i.category))).sort((a, b) =>
    a.localeCompare(b, "vi")
  );
  const suppliers = Array.from(new Set(items.map((i) => i.supplier).filter(Boolean))).sort((a, b) =>
    a.localeCompare(b, "vi")
  );

  return { summary, categories, suppliers, items };
}

module.exports = { getWarehouseRoiSummary };
