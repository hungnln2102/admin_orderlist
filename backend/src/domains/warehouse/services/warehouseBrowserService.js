const { db } = require('@/db');
const { TABLES, COLS } = require('@/db/tables');
const client = require('./warehouseBrowserClient');
const { normalizeWarehouseLoginUrl } = require('./warehouseLoginUrl');
const A = COLS.ACCOUNTS, S = COLS.ACCOUNT_SLOTS, P = COLS.PRODUCT_NAMES;
function positiveId(value) {
  const id = Number(value);
  if (!/^\d+$/.test(String(value)) || !Number.isSafeInteger(id) || id < 1) throw Object.assign(new Error('ID tài khoản không hợp lệ.'), {status:400});
  return id;
}
function isGoogleOne(name) { return String(name || '').replace(/[\s_-]/g, '').toLowerCase() === 'googleone'; }
async function account(id) {
  id = positiveId(id);
  const row = await db(TABLES.ACCOUNTS).where(A.ID, id).first(A.ID, A.ACCOUNT_USERNAME);
  if (!row) throw Object.assign(new Error('Không tìm thấy tài khoản kho.'), {status:404});
  return row;
}
async function googleAccountIds(connection = db) {
  const rows = await connection(`${TABLES.ACCOUNT_SLOTS} as s`).join(`${TABLES.PRODUCT_NAMES} as p`, `s.${S.NAME_ID}`, `p.${P.ID}`)
    .select(`s.${S.ACCOUNT_ID} as accountId`, `p.${P.NAME} as name`);
  return [...new Set(rows.filter(r => isGoogleOne(r.name)).map(r => Number(r.accountId)))];
}
async function launch(id, slotId) {
  await account(id); id = positiveId(id); slotId = positiveId(slotId);
  const slot = await db(TABLES.ACCOUNT_SLOTS).where({[S.ID]:slotId,[S.ACCOUNT_ID]:id}).first(S.NAME_ID);
  if (!slot) throw Object.assign(new Error('Slot không thuộc tài khoản kho.'),{status:404});
  const catalog = await db(TABLES.PRODUCT_NAMES).where(P.ID,slot[S.NAME_ID]).first(P.NAME,P.LOGIN_URL);
  const normalized = normalizeWarehouseLoginUrl(catalog?.[P.LOGIN_URL] || '');
  if (!normalized) throw Object.assign(new Error('Dịch vụ chưa có link đăng nhập hợp lệ. Vui lòng cấu hình link trong Kho → Cấu hình.'), {status:400});
  const result = await client.request('/sessions','POST',{accountId:id,url:normalized});
  const root = `/api/warehouse/browser-viewer/${id}/`;
  const params = new URLSearchParams({autoconnect:'true',resize:'scale',session:result.sessionId,
    path:`api/warehouse/browser-viewer/${id}/websockify?session=${result.sessionId}`});
  return {...result, mode:'server',viewerUrl:`${root}vnc.html?${params}`};
}
async function status(id) { await account(id); return client.request(`/sessions/${positiveId(id)}`); }
async function close(id) { await account(id); return client.request(`/sessions/${positiveId(id)}`,'DELETE'); }
module.exports = { positiveId, isGoogleOne, account, googleAccountIds, launch, status, close };
