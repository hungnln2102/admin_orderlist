require('module-alias/register');
const test=require('node:test');
const assert=require('node:assert/strict');
const dbPath=require.resolve('../../src/db');
require.cache[dbPath]={exports:{db:()=>{throw new Error('Unexpected DB call');}}};
const {positiveId,isGoogleOne}=require('../../src/domains/warehouse/services/warehouseBrowserService');
const {viewerTarget}=require('../../src/domains/warehouse/services/warehouseBrowserViewer');
const {snapshotValues}=require('../../src/domains/warehouse/services/googleOneStorageService');
const {COLS}=require('../../src/db/tables');
test('viewer target has fixed upstream and rejects traversal/arbitrary paths',()=>{
  process.env.WAREHOUSE_BROWSER_URL='http://127.0.0.1:6081';
  process.env.WAREHOUSE_BROWSER_TOKEN='test-token-'.repeat(4);
  const result=viewerTarget('/api/warehouse/browser-viewer/12/core/rfb.js');
  assert.equal(result.id,12); assert.equal(result.url.href,'http://127.0.0.1:6081/viewer/12/core/rfb.js');
  const pkg=viewerTarget('/api/warehouse/browser-viewer/sepay/package.json');
  assert.equal(pkg.isSepay,true); assert.equal(pkg.url.href,'http://127.0.0.1:6081/viewer/sepay/package.json');
  for(const path of ['/api/warehouse/browser-viewer/0/vnc.html','/api/warehouse/browser-viewer/1/%2e%2e%2fetc/passwd','/api/warehouse/browser-viewer/1/sessions']) assert.throws(()=>viewerTarget(path));
  assert.throws(()=>positiveId('1.2')); assert.equal(isGoogleOne('Google One'),true);
});
test('failed check contains no success data to overwrite last good snapshot',()=>{
  const C=COLS.GOOGLE_ONE_STORAGE_SNAPSHOTS;
  const failed=snapshotValues(1,{status:'login_required'},new Date());
  assert.equal(Object.hasOwn(failed,C.DATA),false);
  assert.equal(Object.hasOwn(failed,C.LAST_SUCCESS_AT),false);
  const success=snapshotValues(1,{status:'success',checkedAt:new Date().toISOString(),members:[]},new Date());
  assert.equal(success[C.STATUS],'success'); assert.ok(success[C.LAST_SUCCESS_AT]);
});
