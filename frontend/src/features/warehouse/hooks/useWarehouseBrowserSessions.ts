import { useCallback, useEffect, useRef, useState } from 'react';
import { useNotification } from '@/shared/context/NotificationContext';
import type { WarehouseAccountItem, WarehouseServiceSlot } from '../types';

type State = 'starting' | 'running' | 'closing' | 'closed' | 'checking' | 'unavailable';
export function useWarehouseBrowserSessions(accounts: WarehouseAccountItem[], expandedIds: number[]) {
  const notification=useNotification();
  const [states,setStates]=useState<Record<number,State>>({});
  const [openingSlotId,setOpeningSlotId]=useState<number|null>(null);
  const opening=useRef(false);
  const tracked=useRef(new Set<number>());
  const mounted=useRef(true);
  useEffect(()=>{mounted.current=true; return()=>{mounted.current=false;};},[]);
  const ids=accounts.filter(a=>expandedIds.includes(a.id)).map(a=>a.id).join(',');
  useEffect(()=>{
    const controller=new AbortController(); let timer:ReturnType<typeof setTimeout>;
    const poll=async()=>{
      const targets=new Set([...ids.split(',').filter(Boolean).map(Number),...tracked.current]);
      for(const id of targets) {
        if(controller.signal.aborted) return;
        try {
          const response=await fetch(`/api/warehouse/accounts/${id}/browser-session`,{credentials:'include',signal:controller.signal});
          if(response.status===404) { tracked.current.delete(id); continue; }
          if(!response.ok) { if(mounted.current) setStates(p=>({...p,[id]:'unavailable'})); continue; }
          const data=await response.json();
          if(['starting','running','closing','closed','checking'].includes(data.state) && !controller.signal.aborted) setStates(p=>({...p,[id]:data.state}));
        } catch { if(!controller.signal.aborted && mounted.current) setStates(p=>({...p,[id]:'unavailable'})); }
      }
      if(!controller.signal.aborted) timer=setTimeout(poll,5000);
    };
    void poll(); return()=>{controller.abort(); clearTimeout(timer);};
  },[ids]);
  const open=useCallback(async(account:WarehouseAccountItem,slot:WarehouseServiceSlot)=>{
    if(opening.current) return;
    opening.current=true; setOpeningSlotId(slot.id);
    const viewer=window.open('','_blank');
    if(viewer) viewer.opener=null;
    try {
      const response=await fetch(`/api/warehouse/accounts/${account.id}/slots/${slot.id}/browser-session`,{method:'POST',credentials:'include'});
      const data=await response.json();
      if(!response.ok) throw new Error(data.error||'Không thể mở trình duyệt máy chủ.');
      const url=new URL(data.viewerUrl,window.location.origin);
      if(url.origin!==window.location.origin || !url.pathname.startsWith(`/api/warehouse/browser-viewer/${account.id}/`)) throw new Error('Đường dẫn trình duyệt không hợp lệ.');
      tracked.current.add(account.id);
      if(mounted.current) setStates(p=>({...p,[account.id]:data.state}));
      if(viewer && !viewer.closed) viewer.location.replace(url.href);
      else notification.confirm({title:'Mở trình duyệt máy chủ',message:'Bấm mở trình duyệt để kết nối vào phiên đã chuẩn bị.',confirmText:'Mở trình duyệt',onConfirm:()=>{window.open(url.href,'_blank','noopener,noreferrer');}});
    } catch(e) {viewer?.close(); notification.error(e instanceof Error?e.message:'Không thể mở trình duyệt.');}
    finally {opening.current=false; if(mounted.current) setOpeningSlotId(null);}
  },[notification]);
  return {states,open,openingSlotId};
}
