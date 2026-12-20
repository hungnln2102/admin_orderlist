require('module-alias/register');
const test=require('node:test');const assert=require('node:assert/strict');
require.cache[require.resolve('../../src/db')]={exports:{TABLES:require('../../src/db/tables').TABLES,COLS:require('../../src/db/tables').COLS}};
require.cache[require.resolve('../../src/events')]={exports:{}};
const {normalize}=require('../../src/domains/credits/services/creditRefundService');
const valid={mode:'BANK',financialAccountId:1,amount:1000,paymentDate:'2026-01-01',idempotencyKey:'request-1234567890',bankReference:'BANK-REF-1'};
test('cash payout requires exact whole VND, real date, account ID and stable request',()=>{
  assert.equal(normalize(valid).amount,1000);
  for(const patch of [{amount:0},{amount:-1},{amount:1.5},{paymentDate:'2026-02-30'},{financialAccountId:'1.5'},{bankReference:''},{idempotencyKey:''},{mode:'OTHER'}])assert.throws(()=>normalize({...valid,...patch}));
  assert.equal(normalize({mode:'RECEIPT',receiptId:2,amount:1000,idempotencyKey:'request-1234567890'}).paymentDate,null);
});
