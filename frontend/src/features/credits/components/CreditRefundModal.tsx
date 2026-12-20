import { useEffect, useRef, useState } from 'react';
import { BaseModal, CurrencyInputVN, CustomSelect, DateInputVN } from '@/shared/components';
import { useNotification } from '@/shared/context/NotificationContext';
export interface RefundCredit {id:number;credit_code:string;customer_name:string;available_amount:number;}
export interface RefundOptions {
  accounts:{id:number;name:string;account_number:string;bank_name:string;balance:number;bankBalanceManaged:boolean}[];
  receipts:{id:number;reference_code:string;unallocated_amount:number|string;payment_date:string;gateway:string;financial_account_id:number}[];
  credits:RefundCredit[];
}
const money=(n:number)=>new Intl.NumberFormat('vi-VN').format(n)+' ₫';
export function CreditRefundModal({credit,onClose,onSuccess}:{credit:RefundCredit|null;onClose:()=>void;onSuccess:()=>void}) {
  const notify=useNotification();
  const [mode,setMode]=useState('BANK');const [selected,setSelected]=useState('');
  const [options,setOptions]=useState<RefundOptions|null>(null);const [search,setSearch]=useState('');
  const [amount,setAmount]=useState(0);const [date,setDate]=useState('');const [note,setNote]=useState('');
  const [error,setError]=useState('');const [loading,setLoading]=useState(false);const [saving,setSaving]=useState(false);
  const [bankReference,setBankReference]=useState('');
  const keys=useRef(new Map<string,string>());const submitting=useRef(false);
  useEffect(()=>{if(credit){setMode('BANK');setSelected('');setAmount(credit.available_amount);setSearch('');setNote('');setBankReference('');setError('');setDate(new Date(Date.now()+7*3600000).toISOString().slice(0,10));keys.current.clear();}},[credit]);
  useEffect(()=>{
    if(!credit)return;const abort=new AbortController();setLoading(true);
    fetch(`/api/credits/refund-options?search=${encodeURIComponent(search)}`,{credentials:'include',signal:abort.signal}).then(async r=>{if(!r.ok)throw new Error('Không thể tải danh sách.');return r.json();})
      .then(data=>{if(!abort.signal.aborted)setOptions(data);}).catch(e=>{if(!abort.signal.aborted)setError(e.message);}).finally(()=>{if(!abort.signal.aborted)setLoading(false);});
    return()=>abort.abort();
  },[credit,search]);
  const receipt=options?.receipts.find(r=>String(r.id)===selected);
  const bank=options?.accounts.find(a=>String(a.id)===selected);
  const limit=Math.min(credit?.available_amount||0,mode==='RECEIPT'?Number(receipt?.unallocated_amount||0):Infinity);
  async function save(){
    if(!credit||submitting.current)return;
    if(!selected||!Number.isSafeInteger(amount)||amount<=0||amount>limit){setError('Chọn nguồn và nhập số tiền không vượt mức khả dụng.');return;}
    submitting.current=true;setSaving(true);setError('');
    try{
      const payload={mode,amount,note,bankReference:mode==='BANK'?bankReference:undefined,paymentDate:mode==='BANK'?date:undefined,financialAccountId:mode==='BANK'?Number(selected):undefined,receiptId:mode==='RECEIPT'?Number(selected):undefined};
      const signature=JSON.stringify(payload);const key=keys.current.get(signature)||crypto.randomUUID();keys.current.set(signature,key);
      const response=await fetch(`/api/credits/${credit.id}/refund`,{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,idempotencyKey:key})});
      const data=await response.json();if(!response.ok)throw new Error(data.error||'Không thể ghi nhận hoàn tiền.');
      notify.success(`Đã ghi nhận hoàn ${money(amount)} cho credit ${credit.credit_code}.`);onSuccess();onClose();
    }catch(e){setError(e instanceof Error?e.message:'Không thể ghi nhận hoàn tiền.');}
    finally{submitting.current=false;setSaving(false);}
  }
  return <BaseModal isOpen={!!credit} onClose={()=>{if(!saving)onClose();}} title="Xác nhận hoàn credit" subtitle={`${credit?.credit_code||''} · ${credit?.customer_name||''}`} size="lg" closeOnEsc={!saving}
    footer={<div className="flex justify-end gap-3"><button disabled={saving} onClick={onClose} className="px-4 py-2 rounded-xl border border-slate-700">Đóng</button><button disabled={saving||loading||!selected} onClick={()=>void save()} className="px-4 py-2 rounded-xl bg-emerald-600 disabled:opacity-50">{saving?'Đang ghi nhận…':'Xác nhận đã chuyển tiền'}</button></div>}>
    <div className="space-y-4 text-sm text-slate-200">
      <div className="rounded-xl bg-slate-800 p-3">Credit còn khả dụng: <strong className="text-emerald-400">{money(credit?.available_amount||0)}</strong></div>
      <CustomSelect value={mode} onChange={v=>{setMode(v);setSelected('');setSearch('');setError('');}} options={[{value:'BANK',label:'Chọn STK nguồn — tạo biên lai chi'},{value:'RECEIPT',label:'Chọn biên lai tiền ra có sẵn'}]} ariaLabel="Cách ghi nhận hoàn credit" disabled={saving}/>
      {mode==='BANK'?<><CustomSelect value={selected} onChange={setSelected} disabled={saving||loading} searchable ariaLabel="STK nguồn" placeholder="Chọn STK đã chuyển tiền" options={(options?.accounts||[]).map(a=>({value:String(a.id),label:`${a.name||a.bank_name} · ${a.account_number}`}))}/>
        <p className="text-xs text-slate-400">{bank?.bankBalanceManaged?'STK lấy số dư từ ngân hàng: thao tác này ghi chứng từ hoàn, không tự trừ số dư ngân hàng.':'Tạo một biên lai chi và ghi giảm số dư nội bộ STK đúng một lần. Nếu đã có biên lai giao dịch, chọn biên lai có sẵn.'}</p>
        <label className="block">Mã giao dịch ngân hàng<input value={bankReference} onChange={e=>setBankReference(e.target.value)} maxLength={128} disabled={saving} className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-800 p-3" placeholder="Nhập đúng mã giao dịch đã chuyển"/></label>
        <label className="block">Ngày chuyển tiền<DateInputVN value={date} onChange={setDate} disabled={saving}/></label></>:
        <><CustomSelect value={selected} onChange={v=>{setSelected(v);const r=options?.receipts.find(x=>String(x.id)===v);if(r&&credit)setAmount(Math.min(credit.available_amount,Number(r.unallocated_amount)));}} options={(options?.receipts||[]).map(r=>({value:String(r.id),label:`#${r.id} · ${r.reference_code||r.gateway} · còn ${money(Number(r.unallocated_amount))}`}))} searchable onSearchChange={setSearch} ariaLabel="Biên lai tiền ra" placeholder="Tìm mã biên lai hoặc tham chiếu" disabled={saving||loading}/>
        <p className="text-xs text-slate-400">Chỉ phân bổ tiền đã chi trên biên lai, không trừ STK lần nữa.{receipt?` Ngày giao dịch: ${String(receipt.payment_date).slice(0,10)}.`:''}</p></>}
      <label className="block">Số tiền hoàn<CurrencyInputVN value={amount} onChange={setAmount} disabled={saving}/></label>
      <p className="text-xs text-slate-400">Tối đa: {money(Number.isFinite(limit)?limit:credit?.available_amount||0)} · Credit còn lại sau hoàn: {money(Math.max(0,(credit?.available_amount||0)-amount))}</p>
      <label className="block">Ghi chú<textarea value={note} onChange={e=>setNote(e.target.value)} maxLength={2000} disabled={saving} className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-800 p-3"/></label>
      {error&&<p role="alert" className="text-rose-400">{error}</p>}
    </div>
  </BaseModal>;
}
