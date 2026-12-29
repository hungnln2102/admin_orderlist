const { db } = require('@/db');
const { TABLES, COLS } = require('@/db/tables');
const client = require('./warehouseBrowserClient');
const { normalizeWarehouseLoginUrl } = require('./warehouseLoginUrl');
const A = COLS.ACCOUNTS, S = COLS.ACCOUNT_SLOTS, P = COLS.PRODUCT_NAMES, CFG = COLS.SYSTEM_CONFIGS;

const IDLE_TIMEOUT_CONFIG_KEY = 'warehouse_browser_idle_timeout_minutes';
const IDLE_TIMEOUT_GROUP = 'warehouse_browser';
const DEFAULT_IDLE_TIMEOUT_MINUTES = 30;
const MAX_IDLE_TIMEOUT_MINUTES = 1440;

function positiveId(value) {
  const id = Number(value);
  if (!/^\d+$/.test(String(value)) || !Number.isSafeInteger(id) || id < 1) throw Object.assign(new Error('ID tài khoản không hợp lệ.'), {status:400});
  return id;
}
function isGoogleOne(name) { return String(name || '').replace(/[\s_-]/g, '').toLowerCase() === 'googleone'; }
function buildViewerUrl(id, sessionId) {
  if (!sessionId) return null;
  const root = `/api/warehouse/browser-viewer/${id}/`;
  const params = new URLSearchParams({
    autoconnect: 'true',
    resize: 'scale',
    session: sessionId,
    path: `api/warehouse/browser-viewer/${id}/websockify?session=${sessionId}`,
  });
  return `${root}vnc.html?${params}`;
}
async function getConfiguredIdleTimeoutMinutes() {
  try {
    const row = await db(TABLES.SYSTEM_CONFIGS)
      .where(CFG.CONFIG_KEY, IDLE_TIMEOUT_CONFIG_KEY)
      .first(CFG.CONFIG_VALUE);
    if (!row || row[CFG.CONFIG_VALUE] === null || row[CFG.CONFIG_VALUE] === undefined) {
      return DEFAULT_IDLE_TIMEOUT_MINUTES;
    }
    const parsed = Number(row[CFG.CONFIG_VALUE]);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > MAX_IDLE_TIMEOUT_MINUTES) {
      return DEFAULT_IDLE_TIMEOUT_MINUTES;
    }
    return Math.floor(parsed);
  } catch {
    return DEFAULT_IDLE_TIMEOUT_MINUTES;
  }
}
async function syncIdleTimeout(expectedMinutes, currentMinutes) {
  if (expectedMinutes === currentMinutes) return;
  try {
    await client.request('/settings', 'PUT', { idleTimeoutMinutes: expectedMinutes });
  } catch {
    // non-fatal sync warning
  }
}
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
  const configuredIdle = await getConfiguredIdleTimeoutMinutes();
  void syncIdleTimeout(configuredIdle, null);
  const result = await client.request('/sessions','POST',{accountId:id,url:normalized});
  return {...result, mode:'server',viewerUrl:buildViewerUrl(id, result.sessionId)};
}
async function status(id) { await account(id); return client.request(`/sessions/${positiveId(id)}`); }
async function close(id) { await account(id); return client.request(`/sessions/${positiveId(id)}`,'DELETE'); }
async function listSessions() {
  const [raw, configuredIdle] = await Promise.all([
    client.request('/sessions', 'GET'),
    getConfiguredIdleTimeoutMinutes(),
  ]);
  if (typeof raw.idleTimeoutMinutes === 'number' && raw.idleTimeoutMinutes !== configuredIdle) {
    await syncIdleTimeout(configuredIdle, raw.idleTimeoutMinutes);
    raw.idleTimeoutMinutes = configuredIdle;
  }

  const sessionMap = new Map((raw.sessions || []).map((s) => [Number(s.accountId), s]));
  const profileMap = new Map((raw.profiles || []).map((p) => [Number(p.accountId), p]));
  const allIds = [...new Set([...sessionMap.keys(), ...profileMap.keys()])].filter((n) => Number.isInteger(n) && n > 0);

  let accountsById = new Map();
  let servicesByAccount = new Map();
  if (allIds.length > 0) {
    const [accountRows, slotRows] = await Promise.all([
      db(TABLES.ACCOUNTS).whereIn(A.ID, allIds).select(A.ID, A.ACCOUNT_USERNAME),
      db(`${TABLES.ACCOUNT_SLOTS} as s`)
        .join(`${TABLES.PRODUCT_NAMES} as p`, `s.${S.NAME_ID}`, `p.${P.ID}`)
        .whereIn(`s.${S.ACCOUNT_ID}`, allIds)
        .select(`s.${S.ACCOUNT_ID} as accountId`, `p.${P.NAME} as serviceName`),
    ]);
    accountsById = new Map(accountRows.map((r) => [Number(r[A.ID]), r[A.ACCOUNT_USERNAME]]));
    for (const r of slotRows) {
      const aid = Number(r.accountId);
      if (!servicesByAccount.has(aid)) servicesByAccount.set(aid, new Set());
      if (r.serviceName) servicesByAccount.get(aid).add(r.serviceName);
    }
  }

  const items = allIds
    .map((id) => {
      const sess = sessionMap.get(id);
      const prof = profileMap.get(id);
      const state = sess ? sess.state : 'closed';
      const purpose = sess ? sess.purpose : null;
      return {
        accountId: id,
        accountUsername: accountsById.get(id) || `account_${id}`,
        services: [...(servicesByAccount.get(id) || [])],
        state,
        purpose,
        sessionId: sess?.sessionId || null,
        viewerUrl: purpose === 'interactive' && state === 'running' ? buildViewerUrl(id, sess.sessionId) : null,
        startedAt: sess?.startedAt || null,
        lastActivityAt: sess?.lastActivityAt || null,
        vncClients: sess?.vncClients || 0,
        hasProfileData: Boolean(prof?.hasProfileData),
        lastModifiedAt: prof?.lastModifiedAt || null,
      };
    })
    .sort((a, b) => {
      const aActive = a.state !== 'closed' ? 0 : 1;
      const bActive = b.state !== 'closed' ? 0 : 1;
      if (aActive !== bActive) return aActive - bActive;
      const aTime = Date.parse(a.startedAt || a.lastModifiedAt || '') || 0;
      const bTime = Date.parse(b.startedAt || b.lastModifiedAt || '') || 0;
      return bTime - aTime || a.accountId - b.accountId;
    });

  return {
    limit: raw.limit || 1,
    activeCount: raw.activeCount || 0,
    idleTimeoutMinutes: raw.idleTimeoutMinutes ?? configuredIdle,
    items,
  };
}
async function closeAll() {
  await client.request('/sessions', 'DELETE');
  return listSessions();
}
async function updateSettings({ idleTimeoutMinutes } = {}, updatedBy = 'admin') {
  const minutes = Number(idleTimeoutMinutes);
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > MAX_IDLE_TIMEOUT_MINUTES) {
    throw Object.assign(new Error(`Thời gian tự đóng phải là số nguyên từ 0 đến ${MAX_IDLE_TIMEOUT_MINUTES} phút.`), { status: 400 });
  }
  const now = new Date();
  await db(TABLES.SYSTEM_CONFIGS)
    .insert({
      [CFG.CONFIG_KEY]: IDLE_TIMEOUT_CONFIG_KEY,
      [CFG.CONFIG_VALUE]: String(minutes),
      [CFG.DATA_TYPE]: 'number',
      [CFG.DESCRIPTION]: 'Thời gian (phút) tự động đóng phiên Chrome tương tác khi không có kết nối VNC (0 = tắt).',
      [CFG.GROUP_NAME]: IDLE_TIMEOUT_GROUP,
      [CFG.UPDATED_AT]: now,
      [CFG.UPDATED_BY]: String(updatedBy || 'admin'),
    })
    .onConflict(CFG.CONFIG_KEY)
    .merge({
      [CFG.CONFIG_VALUE]: String(minutes),
      [CFG.UPDATED_AT]: now,
      [CFG.UPDATED_BY]: String(updatedBy || 'admin'),
    });

  let synced = true;
  try {
    await client.request('/settings', 'PUT', { idleTimeoutMinutes: minutes });
  } catch {
    synced = false;
  }
  return { idleTimeoutMinutes: minutes, synced };
}
module.exports = {
  positiveId,
  isGoogleOne,
  account,
  googleAccountIds,
  launch,
  status,
  close,
  listSessions,
  closeAll,
  updateSettings,
  getConfiguredIdleTimeoutMinutes,
};
