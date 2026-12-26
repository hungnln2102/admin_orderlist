const { db } = require('@/db');
const { TABLES, COLS } = require('@/db/tables');
const client = require('./warehouseBrowserClient');
const { account, positiveId, isGoogleOne } = require('./warehouseBrowserService');
const C = COLS.GOOGLE_ONE_STORAGE_SNAPSHOTS;
const S = COLS.ACCOUNT_SLOTS, P = COLS.PRODUCT_NAMES;
function snapshotValues(id, result, attemptedAt) {
  const values = { [C.ACCOUNT_ID]:id,[C.LAST_ATTEMPT_AT]:attemptedAt,[C.STATUS]:result.status,[C.LAST_ERROR]:result.status==='success' ? null : result.status };
  if(result.status==='success') { values[C.DATA]=result; values[C.LAST_SUCCESS_AT]=new Date(result.checkedAt); }
  return values;
}
async function assertGoogleOneAuthenticated(id) {
  const slots = await db(`${TABLES.ACCOUNT_SLOTS} as s`)
    .join(`${TABLES.PRODUCT_NAMES} as p`, `s.${S.NAME_ID}`, `p.${P.ID}`)
    .where(`s.${S.ACCOUNT_ID}`, id)
    .select(`p.${P.NAME} as name`, `s.${S.SESSION_IS_AUTHENTICATED} as authenticated`, `s.${S.SESSION_AUTH_STATE} as auth_state`);
  const isReady = slots.some((slot) => Boolean(slot.authenticated) || String(slot.auth_state || '').toUpperCase() === 'AUTHENTICATED');
  if (!isReady) {
    throw Object.assign(
      new Error('Tài khoản chưa được đánh dấu Đã đăng nhập trong Kho Hàng. Vui lòng đăng nhập và bật trạng thái Đã đăng nhập trước khi kiểm tra.'),
      { status: 400 }
    );
  }
}

async function checkAccountStorage(id, { requireAuthenticated = false } = {}) {
  id=positiveId(id); const row=await account(id);
  if (requireAuthenticated) await assertGoogleOneAuthenticated(id);
  const attemptedAt=new Date();
  let result;
  try { result=await client.request('/checks/google-one','POST',{accountId:id,expectedEmail:row[COLS.ACCOUNTS.ACCOUNT_USERNAME]}); }
  catch(e) { result={status:['profile_busy','login_required','capacity_reached'].includes(e.code) ? e.code : 'check_failed'}; }
  const values=snapshotValues(id,result,attemptedAt);
  const table=TABLES.GOOGLE_ONE_STORAGE_SNAPSHOTS;
  const changes={};
  for(const key of [C.LAST_ATTEMPT_AT,C.STATUS,C.LAST_ERROR]) {
    changes[key]=db.raw('CASE WHEN ? >= ?? THEN ? ELSE ?? END',[attemptedAt,`${table}.${C.LAST_ATTEMPT_AT}`,values[key],`${table}.${key}`]);
  }
  if(result.status==='success') {
    const successAt=values[C.LAST_SUCCESS_AT];
    for(const key of [C.LAST_SUCCESS_AT,C.DATA]) {
      changes[key]=db.raw(`CASE WHEN ?? IS NULL OR ? >= ?? THEN ${key===C.DATA?'?::jsonb':'?'} ELSE ?? END`,
        [`${table}.${C.LAST_SUCCESS_AT}`,successAt,`${table}.${C.LAST_SUCCESS_AT}`,key===C.DATA?JSON.stringify(result):successAt,`${table}.${key}`]);
    }
  }
  await db(table).insert(values).onConflict(C.ACCOUNT_ID).merge(changes);
  const snapshot = await getSnapshot(id);
  return { accountId: id, status: result.status, snapshot };
}
async function getSnapshot(id) { await account(id); return db(TABLES.GOOGLE_ONE_STORAGE_SNAPSHOTS).where(C.ACCOUNT_ID,positiveId(id)).first(); }
module.exports={snapshotValues,checkAccountStorage,getSnapshot};
