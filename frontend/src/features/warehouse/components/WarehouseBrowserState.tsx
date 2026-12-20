export function WarehouseBrowserState({ state }: {state?:string}) {
  if(!state) return null;
  const labels:Record<string,string>={starting:'Đang mở trình duyệt',running:'Trình duyệt đang mở',closing:'Đang đóng trình duyệt',closed:'Trình duyệt đã đóng',checking:'Profile đang chạy tác vụ nền',unavailable:'Chưa lấy được trạng thái trình duyệt'};
  return <span className={`block mt-1 text-[10px] ${state==='running'?'text-emerald-400':'text-slate-400'}`} role="status">{labels[state]||state}</span>;
}
