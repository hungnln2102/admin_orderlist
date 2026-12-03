const { randomBytes } = require("node:crypto");
const { db } = require("@/db");
const { TABLES, COLS } = require("@/db/tables");
const { normalizeWarehouseLoginUrl } = require("./warehouseLoginUrl");

const { ACCOUNT_SLOTS: SLOT, PRODUCT_NAMES: CATALOG } = COLS;
const TICKET_LIFETIME_MS = 60_000;
const MAX_PENDING_TICKETS = 1024;
const pendingTickets = new Map();

class LocalBrowserLaunchError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function positiveId(value) {
  const id = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

async function issueLaunchTicket(account, slot) {
  const accountId = positiveId(account);
  const slotId = positiveId(slot);
  if (!accountId || !slotId) {
    throw new LocalBrowserLaunchError(400, "ID tài khoản hoặc slot không hợp lệ.");
  }

  const slotRow = await db(TABLES.ACCOUNT_SLOTS)
    .where({ [SLOT.ID]: slotId, [SLOT.ACCOUNT_ID]: accountId })
    .first(SLOT.NAME_ID);
  if (!slotRow) throw new LocalBrowserLaunchError(404, "Không tìm thấy slot thuộc tài khoản kho.");

  const catalogId = slotRow[SLOT.NAME_ID];
  const catalog = catalogId && await db(TABLES.PRODUCT_NAMES).where(CATALOG.ID, catalogId).first(CATALOG.LOGIN_URL);
  if (!catalog) throw new LocalBrowserLaunchError(404, "Không tìm thấy dịch vụ trong danh mục kho.");

  const loginUrl = catalog[CATALOG.LOGIN_URL]?.trim();
  if (!loginUrl) {
    throw new LocalBrowserLaunchError(422, "Dịch vụ chưa có đường dẫn đăng nhập trong danh mục kho.");
  }
  const url = normalizeWarehouseLoginUrl(loginUrl);
  if (!url) {
    throw new LocalBrowserLaunchError(422, "Đường dẫn đăng nhập phải là URL HTTP hoặc HTTPS hợp lệ.");
  }

  if (pendingTickets.size >= MAX_PENDING_TICKETS) {
    throw new LocalBrowserLaunchError(429, "Quá nhiều yêu cầu mở trình duyệt. Vui lòng thử lại sau.");
  }

  const ticket = randomBytes(32).toString("base64url");
  const expiration = setTimeout(() => pendingTickets.delete(ticket), TICKET_LIFETIME_MS);
  expiration.unref();
  pendingTickets.set(ticket, { accountId, url, expiration, expiresAt: Date.now() + TICKET_LIFETIME_MS });
  return { ticket };
}

function redeemLaunchTicket(ticket) {
  if (typeof ticket !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(ticket)) {
    throw new LocalBrowserLaunchError(400, "Mã mở trình duyệt không hợp lệ.");
  }

  const launch = pendingTickets.get(ticket);
  pendingTickets.delete(ticket);
  clearTimeout(launch?.expiration);
  if (!launch || launch.expiresAt <= Date.now()) {
    throw new LocalBrowserLaunchError(404, "Mã mở trình duyệt đã hết hạn hoặc đã được sử dụng.");
  }
  return { accountId: launch.accountId, url: launch.url };
}

module.exports = { issueLaunchTicket, redeemLaunchTicket, LocalBrowserLaunchError };
