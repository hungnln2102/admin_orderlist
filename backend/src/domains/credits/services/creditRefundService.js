const { db, TABLES, COLS, withTransaction } = require('@/db');
const { publishEventInTrx, EVENTS } = require('@/events');
const { ALLOCATION_TYPE, TRANSFER_TYPE } = require('@/constants/receiptStatus');
const { usesVpbankNotificationBalance } = require('@/domains/finance/services/vpbankBalanceSource');
const { syncReceiptProfit } = require('@/domains/finance/services/receiptProfitService');
const { getVietnamDateString } = require('@/utils/time');
const C=COLS.REFUND_CREDIT_NOTES, P=COLS.REFUND_CREDIT_PAYOUTS, R=COLS.PAYMENT_RECEIPT, A=COLS.FINANCIAL_ACCOUNTS, L=COLS.PAYMENT_RECEIPT_ALLOCATIONS;
async function receiptAccountId(connection,receipt) {
  if(receipt[R.FINANCIAL_ACCOUNT_ID])return Number(receipt[R.FINANCIAL_ACCOUNT_ID]);
  const ledger=COLS.FINANCIAL_ACCOUNT_LEDGER;
  const rows=await connection(TABLES.FINANCIAL_ACCOUNT_LEDGER).where(q=>q.where(ledger.RECEIPT_ID,receipt[R.ID])
    .orWhere(b=>b.where(ledger.REFERENCE_TYPE,'PAYMENT_RECEIPT').where(ledger.REFERENCE_ID,String(receipt[R.ID]))))
    .distinct(ledger.FINANCIAL_ACCOUNT_ID);
  return rows.length===1?Number(rows[0][ledger.FINANCIAL_ACCOUNT_ID]):null;
}
function positiveId(value,label) {
  const id=Number(value);if(!/^\d+$/.test(String(value))||!Number.isSafeInteger(id)||id<=0) throw new Error(`${label} không hợp lệ.`);return id;
}
function normalize(payload) {
  const mode=payload?.mode;
  if(!['BANK','RECEIPT'].includes(mode)) throw new Error('Cần chọn STK nguồn hoặc biên lai tiền ra.');
  const amount=Number(payload.amount);
  if(!Number.isSafeInteger(amount)||amount<=0) throw new Error('Số tiền hoàn phải là số nguyên đồng lớn hơn 0.');
  const key=String(payload.idempotencyKey||'').trim();
  if(!/^[A-Za-z0-9:_-]{16,128}$/.test(key)) throw new Error('Cần mã yêu cầu hoàn tiền hợp lệ.');
  const paymentDate=mode==='BANK' ? String(payload.paymentDate||'') : null;
  if(mode==='BANK' && (!/^\d{4}-\d{2}-\d{2}$/.test(paymentDate)||!Number.isFinite(Date.parse(paymentDate))||new Date(paymentDate).toISOString().slice(0,10)!==paymentDate||paymentDate>getVietnamDateString(new Date()))) throw new Error('Ngày chuyển tiền không hợp lệ hoặc ở tương lai.');
  const note=String(payload.note||'').trim();if(note.length>2000)throw new Error('Ghi chú tối đa 2000 ký tự.');
  const bankReference=mode==='BANK'?String(payload.bankReference||'').trim():null;
  if(mode==='BANK'&&(!bankReference||bankReference.length>128))throw new Error('Cần mã giao dịch ngân hàng thực tế, tối đa 128 ký tự, để tránh ghi chi trùng.');
  return {mode,amount,key,paymentDate,note,bankReference,receiptId:mode==='RECEIPT'?positiveId(payload.receiptId,'Biên lai'):null,financialAccountId:mode==='BANK'?positiveId(payload.financialAccountId,'STK nguồn'):null};
}
async function refundInTrx(trx,creditId,payload,actor='ADMIN') {
  const input=normalize(payload);
  await trx.raw('SELECT pg_advisory_xact_lock(hashtextextended(?,0))',[`credit-refund:${input.key}`]);
  const creditQuery=trx(TABLES.REFUND_CREDIT_NOTES);
  const credit=await (typeof creditId==='object' ? creditQuery.whereRaw('UPPER(??) = ?',[C.CREDIT_CODE,String(creditId.code).trim().toUpperCase()]) : creditQuery.where(C.ID,positiveId(creditId,'Credit'))).first();
  if(!credit)throw new Error('Không tìm thấy credit hoàn tiền.');
  const requestData={creditId:Number(credit[C.ID]),mode:input.mode,amount:input.amount,receiptId:input.receiptId,financialAccountId:input.financialAccountId,paymentDate:input.paymentDate,note:input.note,bankReference:input.bankReference};
  const prior=await trx(TABLES.REFUND_CREDIT_PAYOUTS).where(P.REQUEST_KEY,input.key).first();
  if(prior) {
    const saved=prior[P.REQUEST_DATA];
    if(Object.keys(requestData).some(k=>saved[k]!==requestData[k]))throw new Error('Mã yêu cầu đã dùng cho khoản hoàn khác.');
    return {alreadyProcessed:true,payoutId:Number(prior[P.ID]),receipt_id:Number(prior[P.RECEIPT_ID]),allocation_id:Number(prior[P.ALLOCATION_ID]),allocated_amount:Number(prior[P.AMOUNT]),creditId:Number(credit[C.ID])};
  }
  let receipt;
  if(input.mode==='RECEIPT') {
    receipt=await trx(TABLES.PAYMENT_RECEIPT).where(R.ID,input.receiptId).forUpdate().first();
    if(!receipt||receipt[R.TRANSFER_TYPE]!==TRANSFER_TYPE.OUT)throw new Error('Chỉ được gán biên lai tiền ra.');
    if(!receipt[R.FINANCIAL_ACCOUNT_ID]) {
      const accountId=await receiptAccountId(trx,receipt);
      if(!accountId)throw new Error('Biên lai cần được xác định STK nguồn trước khi hoàn credit.');
      await trx(TABLES.PAYMENT_RECEIPT).where(R.ID,receipt[R.ID]).update({[R.FINANCIAL_ACCOUNT_ID]:accountId});
      receipt[R.FINANCIAL_ACCOUNT_ID]=accountId;
    }
  }
  let bank;
  if(input.mode==='BANK') {
    bank=await trx(TABLES.FINANCIAL_ACCOUNTS).where(A.ID,input.financialAccountId).where(A.IS_ACTIVE,true).where(A.IS_DELETED,false).where(A.ACCOUNT_TYPE,'bank').where(A.ACCOUNT_SCOPE,'SHOP').forUpdate().first();
    if(!bank)throw new Error('STK nguồn phải là tài khoản Shop đang hoạt động.');
    const existing=await trx(TABLES.PAYMENT_RECEIPT).where(R.FINANCIAL_ACCOUNT_ID,input.financialAccountId).where(R.REFERENCE_CODE,input.bankReference).where(R.TRANSFER_TYPE,TRANSFER_TYPE.OUT).first(R.ID);
    if(existing)throw new Error(`Giao dịch đã có biên lai #${existing[R.ID]}. Hãy chọn biên lai có sẵn để tránh ghi chi trùng.`);
  }
  const locked=await trx(TABLES.REFUND_CREDIT_NOTES).where(C.ID,credit[C.ID]).forUpdate().first();
  if(!['OPEN','PARTIALLY_APPLIED'].includes(locked[C.STATUS])||input.amount>Number(locked[C.AVAILABLE_AMOUNT]))throw new Error('Credit không còn đủ số dư khả dụng để hoàn.');
  let bankBalanceManaged=false;
  if(input.mode==='BANK') {
    bankBalanceManaged=await usesVpbankNotificationBalance(trx,bank);
    const {createInvoiceInTrx}=require('@/domains/invoices/services/invoiceService');
    ({receipt}=await createInvoiceInTrx(trx,{amount:input.amount,transfer_type:TRANSFER_TYPE.OUT,payment_date:input.paymentDate,
      financial_account_id:input.financialAccountId,reference_code:input.bankReference,gateway:'MANUAL_CREDIT_REFUND',
      receiver:locked[C.CUSTOMER_NAME]||locked[C.CUSTOMER_CONTACT]||'',note:input.note||`Hoàn credit ${locked[C.CREDIT_CODE]}`}));
  }
  const {allocateReceiptInTrx}=require('@/domains/invoices/services/receiptAllocationService');
  const allocation=await allocateReceiptInTrx(trx,receipt[R.ID],input.amount,ALLOCATION_TYPE.REFUND_CREDIT,locked[C.CREDIT_CODE],input.note||`Hoàn credit ${locked[C.CREDIT_CODE]}`,null,String(actor),{isNewReceipt:input.mode==='BANK'});
  // Cancellation already reversed the original revenue; cash settlement is not another expense.
  await trx(TABLES.PAYMENT_RECEIPT_ALLOCATIONS).where(L.ID,allocation.allocationId).update({[L.PROFIT_COVERED_AMOUNT]:input.amount});
  await syncReceiptProfit(trx,receipt[R.ID]);
  const remaining=Number(locked[C.AVAILABLE_AMOUNT])-input.amount;
  await trx(TABLES.REFUND_CREDIT_NOTES).where(C.ID,locked[C.ID]).update({[C.AVAILABLE_AMOUNT]:remaining,[C.STATUS]:remaining===0?'FULLY_APPLIED':'PARTIALLY_APPLIED',[C.UPDATED_AT]:trx.fn.now()});
  const [payout]=await trx(TABLES.REFUND_CREDIT_PAYOUTS).insert({[P.CREDIT_NOTE_ID]:locked[C.ID],[P.RECEIPT_ID]:receipt[R.ID],[P.ALLOCATION_ID]:allocation.allocationId,[P.AMOUNT]:input.amount,[P.REQUEST_KEY]:input.key,[P.REQUEST_DATA]:requestData,[P.CREATED_BY]:String(actor)}).returning(P.ID);
  await publishEventInTrx(trx,{eventName:EVENTS.PAYMENT_RECEIPT_MUTATED,aggregateType:'PAYMENT_RECEIPT',aggregateId:receipt[R.ID],action:'CREDIT_REFUND',source:'API',actorId:String(actor),
    payload:{receiptId:receipt[R.ID],allocationId:allocation.allocationId,creditId:locked[C.ID],creditCode:locked[C.CREDIT_CODE],amount:input.amount,availableAmount:remaining,bankBalanceManaged}});
  return {payoutId:Number(payout[P.ID]),receipt_id:Number(receipt[R.ID]),allocation_id:allocation.allocationId,allocated_amount:input.amount,unallocated_amount:allocation.unallocatedAmount,status:allocation.status,creditId:Number(locked[C.ID]),available_amount:remaining,bankBalanceManaged};
}
const refund=(id,payload,actor)=>withTransaction(trx=>refundInTrx(trx,id,payload,actor));
async function options(search='') {
  const term=String(search).trim().slice(0,150),pattern=`%${term}%`;
  const accounts=await db(TABLES.FINANCIAL_ACCOUNTS).where(A.IS_ACTIVE,true).where(A.IS_DELETED,false).where(A.ACCOUNT_TYPE,'bank').where(A.ACCOUNT_SCOPE,'SHOP').orderBy(A.ID).select(A.ID,A.LABEL,A.ACCOUNT_NUMBER,A.BANK_DISPLAY_NAME,A.BANK_SHORT_CODE,A.BANK_BIN,A.ACCOUNT_TYPE,A.BALANCE);
  const receipts=await db(TABLES.PAYMENT_RECEIPT).where(R.TRANSFER_TYPE,TRANSFER_TYPE.OUT).where(R.UNALLOCATED_AMOUNT,'>',0)
    .modify(q=>{if(term)q.where(b=>b.whereILike(R.REFERENCE_CODE,pattern).orWhereILike(R.NOTE,pattern).orWhereRaw('??::text = ?',[R.ID,term]));}).orderBy(R.ID,'desc').limit(50)
    .select(R.ID,R.REFERENCE_CODE,R.AMOUNT,R.UNALLOCATED_AMOUNT,R.PAYMENT_DATE,R.GATEWAY,R.FINANCIAL_ACCOUNT_ID);
  const credits=await db(TABLES.REFUND_CREDIT_NOTES).whereIn(C.STATUS,['OPEN','PARTIALLY_APPLIED']).where(C.AVAILABLE_AMOUNT,'>',0)
    .modify(q=>{if(term)q.where(b=>b.whereILike(C.CREDIT_CODE,pattern).orWhereILike(C.CUSTOMER_NAME,pattern).orWhereILike(C.CUSTOMER_CONTACT,pattern));}).orderBy(C.ID,'desc').limit(100).select(C.ID,C.CREDIT_CODE,C.CUSTOMER_NAME,C.AVAILABLE_AMOUNT);
  const resolvedReceipts=await Promise.all(receipts.map(async r=>({...r,[R.FINANCIAL_ACCOUNT_ID]:await receiptAccountId(db,r)})));
  return {accounts:await Promise.all(accounts.map(async a=>({id:Number(a[A.ID]),name:a[A.LABEL],account_number:a[A.ACCOUNT_NUMBER],bank_name:a[A.BANK_DISPLAY_NAME],balance:Number(a[A.BALANCE]),bankBalanceManaged:await usesVpbankNotificationBalance(db,a)}))),receipts:resolvedReceipts.filter(r=>r[R.FINANCIAL_ACCOUNT_ID]),credits};
}
module.exports={normalize,refundInTrx,refund,options};
