const test=require('node:test');const assert=require('node:assert/strict');
require('module-alias/register');
if(!String(process.env.DATABASE_URL).includes('refund_credit_test')) throw new Error('Isolated refund_credit_test database required');
// No external notification is sent by financial fixtures.
require.cache[require.resolve('../../src/domains/notifications/telegram/dispatchers/financeNotifier')]={exports:{scheduleMonthlyFinanceDeltaInTrx(){}}};
const {db,TABLES,COLS,withTransaction}=require('@/db');
const service=require('@/domains/credits/services/creditRefundService');
const {allocateReceipt}=require('@/domains/invoices/services/receiptAllocationService');
const {startReceiptProfit}=require('@/domains/finance/services/receiptProfitService');
const {getCreditApplications,getCreditNotes}=require('@/domains/credits/services/creditService');
const {randomUUID}=require('node:crypto');
const today=new Date(Date.now()+7*3600000).toISOString().slice(0,10);
const key=()=>randomUUID();
let account;
async function credit(amount=350000){const [row]=await db(TABLES.REFUND_CREDIT_NOTES).insert({credit_code:'QA-CR-'+key(),customer_name:'QA refund',refund_amount:amount,available_amount:amount,status:'OPEN'}).returning('*');return row;}
async function receipt(amount=500000,transfer_type='out'){
  const [r]=await db(TABLES.PAYMENT_RECEIPT).insert({amount,unallocated_amount:amount,status:'UNALLOCATED',transfer_type,payment_date:today,financial_account_id:account.id,reference_code:'QA-R-'+key()}).returning('*');
  if(transfer_type==='out')await withTransaction(trx=>startReceiptProfit(trx,r,account));
  return r;
}
const bankPayload=(amount,k=key())=>({mode:'BANK',financialAccountId:account.id,amount,paymentDate:today,idempotencyKey:k,bankReference:'QA-BANK-'+k});
test.before(async()=>{
  if(!(await db.raw('SELECT to_regclass(?) as name',[TABLES.REFUND_CREDIT_PAYOUTS])).rows[0].name)await require('../../src/db/migrations/20261220000002_create_refund_credit_payouts').up(db);
  [account]=await db(TABLES.FINANCIAL_ACCOUNTS).insert({account_type:'bank',account_scope:'SHOP',label:'QA refund bank',account_number:'99'+Date.now()+Math.floor(Math.random()*10000),bank_short_code:'MB',bank_bin:'970422',balance:5000000,is_active:true,is_deleted:false}).returning('*');
});
test.after(()=>db.destroy());
test('manual payout atomically links credit, receipt, bank and one ledger; retry is idempotent',async()=>{
  const c=await credit();const payload=bankPayload(100000);const before=Number((await db(TABLES.FINANCIAL_ACCOUNTS).where('id',account.id).first()).balance);
  const result=await service.refund(c.id,payload,'QA');
  assert.equal(result.available_amount,250000);
  const r=await db(TABLES.PAYMENT_RECEIPT).where('id',result.receipt_id).first();assert.equal(Number(r.financial_account_id),Number(account.id));assert.equal(r.transfer_type,'out');
  const retry=await service.refund(c.id,payload,'QA');assert.equal(retry.alreadyProcessed,true);assert.equal(retry.receipt_id,result.receipt_id);
  assert.equal(Number((await db(TABLES.FINANCIAL_ACCOUNTS).where('id',account.id).first()).balance),before-100000);
  const ledger=await db(TABLES.FINANCIAL_ACCOUNT_LEDGER).where({reference_type:'PAYMENT_RECEIPT',reference_id:String(result.receipt_id)});assert.equal(ledger.length,1);assert.equal(Number(ledger[0].amount),-100000);
  await assert.rejects(service.refund(c.id,{...payload,amount:90000}));
});
test('existing receipt allocates only; covered refund does not add P&L expense',async()=>{
  const c=await credit();const r=await receipt();const before=Number((await db(TABLES.FINANCIAL_ACCOUNTS).where('id',account.id).first()).balance);
  const result=await allocateReceipt(r.id,{allocation_type:'REFUND_CREDIT',target_code:c.credit_code,amount:350000,idempotencyKey:key()});
  assert.equal(result.unallocated_amount,150000);assert.equal(result.available_amount,0);
  assert.equal(Number((await db(TABLES.FINANCIAL_ACCOUNTS).where('id',account.id).first()).balance),before);
  const expense=await db(TABLES.STORE_PROFIT_EXPENSES).where('payment_receipt_id',r.id).sum({total:'amount'}).first();assert.equal(Number(expense.total),150000);
  const history=await getCreditApplications({search:c.credit_code});assert.equal(history.items[0].kind,'REFUND');assert.equal(history.items[0].remaining_amount,0);
  const list=await getCreditNotes({group:'unavailable',search:c.credit_code});assert.equal(list.items[0].refunded_total,350000);
});
test('income, over allocation and excess credit leave all balances unchanged',async()=>{
  const c=await credit(100000),r=await receipt(50000),incoming=await receipt(100000,'in');
  for(const [rid,amount] of [[incoming.id,50000],[r.id,60000],[r.id,100001]]) await assert.rejects(service.refund(c.id,{mode:'RECEIPT',receiptId:rid,amount,idempotencyKey:key()}));
  assert.equal(Number((await db(TABLES.REFUND_CREDIT_NOTES).where('id',c.id).first()).available_amount),100000);
  assert.equal(Number((await db(TABLES.PAYMENT_RECEIPT).where('id',r.id).first()).unallocated_amount),50000);
});
test('concurrent refunds cannot consume the same available credit twice',async()=>{
  const c=await credit(100000);const r1=await receipt(100000),r2=await receipt(100000);
  const results=await Promise.allSettled([r1,r2].map(r=>service.refund(c.id,{mode:'RECEIPT',receiptId:r.id,amount:100000,idempotencyKey:key()})));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(Number((await db(TABLES.REFUND_CREDIT_NOTES).where('id',c.id).first()).available_amount),0);
});
test('VPBank keeps observed bank balance and ledger unchanged while recording payout',async()=>{
  const [vp]=await db(TABLES.FINANCIAL_ACCOUNTS).insert({account_type:'bank',account_scope:'SHOP',label:'VPBank QA',account_number:'88889999',bank_short_code:'VPB',balance:1234567,is_active:true,is_deleted:false}).returning('*');
  const c=await credit(50000);const result=await service.refund(c.id,{...bankPayload(50000),financialAccountId:vp.id});
  assert.equal(result.bankBalanceManaged,true);assert.equal(Number((await db(TABLES.FINANCIAL_ACCOUNTS).where('id',vp.id).first()).balance),1234567);
  const ledger=await db(TABLES.FINANCIAL_ACCOUNT_LEDGER).where('financial_account_id',vp.id);assert.equal(ledger.length,0);
});
test('mixed history subtracts order applications and cash refunds before filtering',async()=>{
  const c=await credit(700005);
  await db(TABLES.REFUND_CREDIT_APPLICATIONS).insert({credit_note_id:c.id,target_order_code:'QA-ORDER',applied_amount:350005});
  await db(TABLES.REFUND_CREDIT_NOTES).where('id',c.id).update({available_amount:350000,status:'PARTIALLY_APPLIED'});
  await service.refund(c.id,bankPayload(350000));
  const h=await getCreditApplications({search:c.credit_code});assert.equal(h.items.length,2);assert.equal(h.items[0].kind,'REFUND');assert.equal(h.items[0].remaining_amount,0);assert.equal(h.items[1].remaining_amount,350000);
  const filtered=await getCreditApplications({search:'QA-ORDER'});const prior=filtered.items.find(x=>x.credit_code===c.credit_code);assert.equal(prior.remaining_amount,350000);
});
test('failed payout insert rolls back new receipt, bank ledger and credit atomically',async()=>{
  const c=await credit(30000),payload=bankPayload(30000);
  const bankBefore=await db(TABLES.FINANCIAL_ACCOUNTS).where('id',account.id).first();
  const receiptBefore=await db(TABLES.PAYMENT_RECEIPT).count({n:'*'}).first();
  await db.raw(`CREATE FUNCTION billing.qa_fail_refund() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.created_by = 'QA_FAIL' THEN RAISE EXCEPTION 'QA rollback'; END IF; RETURN NEW; END $$`);
  await db.raw('CREATE TRIGGER qa_refund_fail BEFORE INSERT ON billing.refund_credit_payouts FOR EACH ROW EXECUTE FUNCTION billing.qa_fail_refund()');
  try {await assert.rejects(service.refund(c.id,payload,'QA_FAIL'));}
  finally {await db.raw('DROP TRIGGER qa_refund_fail ON billing.refund_credit_payouts');await db.raw('DROP FUNCTION billing.qa_fail_refund()');}
  assert.equal(Number((await db(TABLES.FINANCIAL_ACCOUNTS).where('id',account.id).first()).balance),Number(bankBefore.balance));
  assert.equal((await db(TABLES.PAYMENT_RECEIPT).count({n:'*'}).first()).n,receiptBefore.n);
  assert.equal(Number((await db(TABLES.REFUND_CREDIT_NOTES).where('id',c.id).first()).available_amount),30000);
  const retry=await service.refund(c.id,payload,'QA');assert.equal(retry.available_amount,0);
});
test('legacy receipt recovers source only from a unique existing ledger link',async()=>{
  const c=await credit(20000),r=await receipt(20000);
  await db(TABLES.PAYMENT_RECEIPT).where('id',r.id).update({financial_account_id:null});
  await db(TABLES.FINANCIAL_ACCOUNT_LEDGER).insert({financial_account_id:account.id,amount:-20000,balance_after:0,entry_type:'EXPENSE',reference_type:'PAYMENT_RECEIPT',reference_id:String(r.id)});
  const options=await service.options(r.reference_code);assert.equal(Number(options.receipts[0].financial_account_id),Number(account.id));
  await service.refund(c.id,{mode:'RECEIPT',receiptId:r.id,amount:20000,idempotencyKey:key()});
  assert.equal(Number((await db(TABLES.PAYMENT_RECEIPT).where('id',r.id).first()).financial_account_id),Number(account.id));
});
test('bank webhook after manual payout corroborates the same receipt without a second debit or expense',async()=>{
  const c=await credit(23000),payload=bankPayload(23000);
  const result=await service.refund(c.id,payload);
  const before=Number((await db(TABLES.FINANCIAL_ACCOUNTS).where('id',account.id).first()).balance);
  const {processPaymentWebhook}=require('@/domains/payments/services/webhookPaymentService');
  const transaction={id:'QA-WEBHOOK-'+key(),transferType:'out',transferAmount:23000,accountNumber:account.account_number,gateway:'MBBank',referenceCode:payload.bankReference,transactionDate:today+' 10:00:00',content:'QA credit payout confirmation'};
  const confirmed=await processPaymentWebhook(transaction);
  assert.equal(confirmed.reconciled,true,JSON.stringify(confirmed));assert.equal(Number(confirmed.receiptId),result.receipt_id);
  assert.equal(Number((await db(TABLES.FINANCIAL_ACCOUNTS).where('id',account.id).first()).balance),before);
  assert.equal((await db(TABLES.STORE_PROFIT_EXPENSES).where('payment_receipt_id',result.receipt_id)).length,0);
  const replay=await processPaymentWebhook(transaction);assert.equal(replay.duplicate,true);
  assert.equal(Number((await db(TABLES.PAYMENT_RECEIPT).where('reference_code',payload.bankReference).count({n:'*'}).first()).n),1);
});
test('the same bank reference cannot create another payout under a different request key',async()=>{
  const c=await credit(100000),payload=bankPayload(10000);await service.refund(c.id,payload);
  await assert.rejects(service.refund(c.id,{...payload,idempotencyKey:key()}),/biên lai/);
});
test('paying an order and refunding the same credit concurrently never overdraws it',async()=>{
  const c=await credit(50000),r=await receipt(50000);
  const [order]=await db(TABLES.ORDER_LIST).insert({id_order:'QA-MAV-'+key().slice(0,8),customer:'QA refund race',price:50000,cost:0,days:30,status:require('@/constants/orderStatus').ORDER_STATUS.UNPAID,expired_at:'2026-12-31'}).returning('*');
  const {payOrderWithCredit}=require('@/domains/orders/services/orderCreditService');
  const results=await Promise.allSettled([service.refund(c.id,{mode:'RECEIPT',receiptId:r.id,amount:50000,idempotencyKey:key()}),payOrderWithCredit(order.id,c.id)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(Number((await db(TABLES.REFUND_CREDIT_NOTES).where('id',c.id).first()).available_amount),0);
});
