const { db, TABLES, COLS } = require("@/db");
const { ORDER_STATUS } = require("@/constants/orderStatus");
const { excludeLegacyPurchases } = require("@/domains/orders/services/orderStorage");

const ORD = COLS.ORDER_LIST;
const PKG = COLS.PACKAGE_PRODUCT;
const PN = COLS.PRODUCT_NAMES;
const VAR = COLS.VARIANT;
const PRD = COLS.PRODUCT;
const ACC = COLS.ACCOUNTS;
const SS = COLS.ACCOUNT_SLOTS;

function normalize(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function getAccountTokens(value) {
  return new Set(normalize(value).split(/[\s,:;|()[\]<>"']+/)
    .filter((token) => /^[^@]+@[^@]+\.[^@.]+$/.test(token)));
}

async function resolveNetflixPortalAccess({ orderCode, account, includePassword = true }) {
  const code = normalize(orderCode);
  const username = normalize(account);
  if (!code || code.startsWith("mavn") || !username) return null;

  const orders = await db(TABLES.ORDER_LIST)
    .modify(excludeLegacyPurchases)
    .select(ORD.ID_PRODUCT, ORD.INFORMATION_ORDER, ORD.SLOT)
    .where(ORD.STATUS, ORDER_STATUS.PAID)
    .whereRaw("LOWER(BTRIM(??)) = ?", [ORD.ID_ORDER, code])
    .whereRaw("(?? IS NULL OR ??::date >= (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date)", [
      ORD.EXPIRED_AT, ORD.EXPIRED_AT,
    ])
    .whereRaw("LOWER(BTRIM(COALESCE(??, ''))) <> ?", [ORD.CUSTOMER, "mavryk"])
    .limit(2);
  if (orders.length !== 1) return null;
  const [order] = orders;
  const infoTokens = getAccountTokens(order[ORD.INFORMATION_ORDER]);
  const slotTokens = getAccountTokens(order[ORD.SLOT]);
  if (!infoTokens.has(username) && !slotTokens.has(username)) return null;

  const variantId = String(order[ORD.ID_PRODUCT] ?? "");
  if (!/^\d+$/.test(variantId)) return null;

  const packages = await db({ v: TABLES.VARIANT })
    .join({ pr: TABLES.PRODUCT }, `pr.${PRD.ID}`, `v.${VAR.PRODUCT_ID}`)
    .crossJoin({ pn: TABLES.PRODUCT_NAMES })
    .join({ pp: TABLES.PACKAGE_PRODUCT }, `pp.${PKG.PRODUCT_NAME_ID}`, `pn.${PN.ID}`)
    .join({ ss: TABLES.ACCOUNT_SLOTS }, `ss.${SS.ID}`, `pp.${PKG.ACCOUNT_SLOT_ID}`)
    .join({ a: TABLES.PRODUCT_KEYS }, `a.${ACC.ID}`, `pp.${PKG.ACCOUNT_ID}`)
    .whereColumn(`ss.${SS.ACCOUNT_ID}`, `a.${ACC.ID}`)
    .whereColumn(`ss.${SS.NAME_ID}`, `pn.${PN.ID}`)
    .where(`v.${VAR.ID}`, variantId)
    .whereRaw("LOWER(BTRIM(??)) = ?", [`pn.${PN.NAME}`, "netflix"])
    .where((productMatch) => {
      productMatch.whereColumn(`pn.${PN.PRODUCT_ID}`, `pr.${PRD.ID}`)
        .orWhere((unlinked) => unlinked.whereNull(`pn.${PN.PRODUCT_ID}`)
          .whereRaw("LOWER(BTRIM(??)) = LOWER(BTRIM(??))", [`pr.${PRD.PACKAGE_NAME}`, `pn.${PN.NAME}`]));
    })
    .whereRaw("LOWER(BTRIM(??)) = ANY(?::text[])", [
      `a.${ACC.ACCOUNT_USERNAME}`, [...new Set([...infoTokens, ...slotTokens])],
    ])
    .whereRaw("(?? IS NULL OR ??::date >= (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date)", [
      `ss.${SS.EXPIRED_AT}`, `ss.${SS.EXPIRED_AT}`,
    ])
    .select(`a.${ACC.ACCOUNT_USERNAME}`, `pp.${PKG.MATCH_RULE}`, `pp.${PKG.PROVIDER_BY_SLOT}`)
    .modify((query) => {
      if (includePassword) {
        query.select(db.raw("COALESCE(??, ??) AS ??", [
          `ss.${SS.PASSWORD}`, `a.${ACC.PASSWORD}`, ACC.PASSWORD,
        ]));
      }
    });

  const matchingPackages = packages.filter((pkg) => {
    const candidate = normalize(pkg[ACC.ACCOUNT_USERNAME]);
    const matchesInfo = infoTokens.has(candidate);
    const matchesSlot = slotTokens.has(candidate);
    switch (normalize(pkg[PKG.MATCH_RULE]) || "information") {
      case "slot": return matchesSlot;
      case "both": return matchesInfo || matchesSlot;
      case "information": return matchesInfo;
      default: return false;
    }
  });
  if (matchingPackages.length !== 1) return null;
  const [pkg] = matchingPackages;
  if (normalize(pkg[ACC.ACCOUNT_USERNAME]) !== username) return null;
  return {
    username: pkg[ACC.ACCOUNT_USERNAME],
    password: pkg[ACC.PASSWORD],
    slot: order[ORD.SLOT],
    providerBySlot: pkg[PKG.PROVIDER_BY_SLOT],
  };
}

module.exports = { resolveNetflixPortalAccess };
