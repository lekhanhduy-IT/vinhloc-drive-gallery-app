/* One verified Google session controls login, gallery access and menus. */
(()=>{
 'use strict';
 const share=new URLSearchParams(location.search).get('shareType')==='folder'&&!!new URLSearchParams(location.search).get('shareId');
 const key='vinhloc_authenticated_email', body=document.body;
 const getEmail=()=>String(localStorage.getItem(key)||'').trim().toLowerCase();
 let state=null, loginTask=null, credential=null, checking=null, bootTarget=false, loggingOut=false;
 const internal=()=>!!state&&['admin','member'].includes(state.role)&&!state.scopeRoot;
 const external=()=>!!state&&state.role==='guest'&&!!state.scopeRoot;
 body.dataset.vlAccess='pending';body.dataset.isAdmin='false';
 const style=document.createElement('style');
 style.textContent=`
 body[data-vl-access="pending"] #contentArea,
 body[data-vl-access="pending"] #sidebar,
 body[data-vl-access="pending"] #headerDropdownContainer,
 body[data-vl-access="pending"] #fabMain,
 body[data-vl-access="pending"] #fabMenu{visibility:hidden!important}
 body[data-vl-access="pending"] .item-action-menu{display:none!important}
 body[data-vl-access="external"] #headerDropdown > :not([data-vl-external-action]),
 body[data-vl-access="external"] .item-action-menu > :not([data-vl-external-action]){display:none!important}
 #vlAccessBoot{position:fixed;inset:0;z-index:2147483500;background:#fff;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:16px;padding:24px;text-align:center;color:#334155;font:600 15px system-ui}
 #vlAccessBoot[hidden]{display:none!important}
 #vlAccessBoot button{padding:10px 20px;border-radius:10px;background:#01adee;color:#fff}
 `;
 document.head.appendChild(style);
 const wait=document.createElement('div');wait.id='vlAccessBoot';wait.hidden=true;
 const msg=document.createElement('span');msg.textContent='Đang xác thực tài khoản Google và quyền Shared Drive…';
 const retry=document.createElement('button');retry.type='button';retry.textContent='Thử lại';retry.hidden=true;
 wait.append(msg,retry);body.appendChild(wait);
 function waiting(message,error=false){msg.textContent=message;retry.hidden=!error;wait.hidden=false;}
 function sync(){const value=internal()?'true':'false';if(body.dataset.isAdmin!==value)body.dataset.isAdmin=value;}
 new MutationObserver(sync).observe(body,{attributes:true,attributeFilter:['data-is-admin']});
 function apply(data){
  if(!data?.success||!data.email||!['admin','member','guest'].includes(data.role))throw Error('Không xác định được quyền tài khoản');
  if(data.role==='guest'&&!data.scopeRoot)throw Error('Tài khoản ngoài chỉ được truy cập qua liên kết chia sẻ');
  if(data.role!=='guest'&&data.scopeRoot)throw Error('Phiên nội bộ chưa được nâng cấp');
  state={...data,email:String(data.email).toLowerCase()};
  if(internal())localStorage.setItem(key,state.email);
  else if(external())localStorage.removeItem(key);
  body.dataset.vlAccess=internal()?'internal':'external';
  body.dataset.vlAccountRole=state.role;window.__IS_GUEST=external();sync();
  window.dispatchEvent(new CustomEvent('vl:verified-access',{detail:state}));
  wait.hidden=true;
  return state;
 }
 function filterMenu(menu,header=false){
  if(!menu)return;
  if(internal()){
   menu.querySelectorAll('.vl-own-actions,#vlOwnedControls').forEach(x=>x.remove());
   if(!header)for(const el of menu.children){if(el.style.getPropertyValue('display')==='none')el.style.removeProperty('display');}
   return;
  }
  if(!external()){menu.classList.add('hidden');return;}
  for(const el of menu.children){
   const action=el.getAttribute('onclick')||'';
   const safe=el.classList.contains('vl-native-sheet-heading')||el.classList.contains('vl-own-actions')||
    el.id==='vlOwnedControls'||el.id==='vinhloc-logout-btn'||el.id==='vinhloc-logout-splitter'||
    /(?:vinhlocForceLogout|shareSelectedItems|shareItem|downloadFile|downloadItem|downloadMedia)\s*\(/i.test(action)||
    (!header&&!!el.querySelector('.fa-download,.fa-share-nodes'))||
    (header&&!!el.querySelector('.fa-share-nodes')&&/chia sẻ|chia sẽ/i.test(el.textContent));
   if(safe){el.dataset.vlExternalAction='1';if(header)el.classList.add('vinhloc-safe-item');if(el.style.getPropertyValue('display')==='none')el.style.removeProperty('display');}
   else delete el.dataset.vlExternalAction;
  }
  if(header&&!Array.from(menu.children).some(x=>x.id==='vinhloc-logout-btn'||/vinhlocForceLogout/.test(x.getAttribute('onclick')||'')||x.dataset.vlLogout)){
   const btn=document.createElement('button');btn.type='button';btn.dataset.vlExternalAction='1';btn.dataset.vlLogout='1';btn.className='vinhloc-safe-item';btn.style.cssText='display:block;width:100%;padding:12px;color:#db1010;text-align:left;font-weight:bold';btn.textContent='Đăng xuất';btn.onclick=()=>void logout();menu.prepend(btn);
  }
 }
 async function logout(){
  if(loggingOut)return;loggingOut=true;
  state=null;body.dataset.vlAccess='pending';sync();
  try{await fetch('/api/media',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'logout'})});}catch(_){}
  localStorage.removeItem(key);location.reload();
 }
 // The legacy whitelist is superseded only for the exact email already
 // cryptographically verified by the server in this same browser session.
 const nativeFetch=window.fetch.bind(window);
 window.fetch=function(resource,options={}){
  const url=typeof resource==='string'?resource:resource?.url||'';
  if(url.startsWith('https://script.google.com/macros/s/')&&internal()){
   try{const data=JSON.parse(options.body||'{}');if(data.action==='verifyUser'&&String(data.email||'').toLowerCase()===state.email)return Promise.resolve(new Response(JSON.stringify({success:true,email:state.email,role:state.role}),{headers:{'Content-Type':'application/json'}}));}catch(_){}
  }
  return nativeFetch(resource,options);
 };
 async function login(response,callback,context){
  if(!response?.credential)return callback?.call(context,response);
  if(share)return callback?.call(context,response);
  if(credential===response.credential&&internal())return callback?.call(context,response);
  if(loginTask)return loginTask;
  credential=response.credential;
  loginTask=(async()=>{
   body.dataset.vlAccess='pending';state=null;sync();
   window.vlAuthWait?.begin();
   let error;
   for(let i=0;i<3;i++){
    try{
     const data=await window.vlMediaAuthorize(credential);apply(data);
     // Preserve the existing startup path after the single verified login.
     const result=await callback?.call(context,response);
     window.vlAuthWait?.finish();return result;
    }catch(e){error=e;if(!(e.status>=500)||i===2)break;await new Promise(r=>setTimeout(r,800*(i+1)));}
   }
   state=null;body.dataset.vlAccess='pending';sync();
   window.vlAuthWait?.fail(error?.message||'Không thể xác thực Google');
  })().finally(()=>{loginTask=null;credential=null;});
  return loginTask;
 }
 function openTarget(){
  if(bootTarget||!internal())return;
  let target;try{target=JSON.parse(sessionStorage.getItem('vlInternalShareTarget')||'null');}catch(_){}
  if(!target||!(/^[A-Za-z0-9_-]{10,180}$/).test(target.id))return;
  bootTarget=true;sessionStorage.removeItem('vlInternalShareTarget');
  const start=()=>{let attempts=0;const timer=setInterval(()=>{
   const list=document.getElementById('folderList');
   if(typeof window.loadFolder!=='function'||(++attempts<30&&(!list?.children.length||list.textContent.includes('Đang tải dữ liệu'))))return;
   clearInterval(timer);void window.loadFolder(target.id,target.name||'Thư mục chia sẻ',true,false);
  },180);};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
 }
 async function recheck(){
  if(share||loginTask)return;
  if(checking)return checking;
  if(!getEmail()&&!state)return;
  waiting('Đang xác thực tài khoản Google và quyền Shared Drive…');
  checking=(async()=>{
   try{
    const response=await fetch('/api/media?status=1',{credentials:'same-origin',cache:'no-store'});
    if(response.status===401||response.status===403){await logout();return;}
    if(!response.ok)throw Error('Tạm thời chưa kiểm tra được quyền Google Drive');
    const data=await response.json();
    if(data.scopeRoot||data.role==='guest'||getEmail()!==String(data.email||'').toLowerCase()){await logout();return;}
    apply(data);openTarget();
   }catch(e){waiting(e.message||'Không kết nối được máy chủ. Vui lòng thử lại.',true);}
  })().finally(()=>{checking=null;});
  return checking;
 }
 window.addEventListener('click',event=>{
  if(!external())return;
  const el=event.target?.closest?.('#headerDropdown > *');
  if(!el||!(el.id==='vinhloc-logout-btn'||el.dataset.vlLogout||/vinhlocForceLogout/.test(el.getAttribute('onclick')||'')))return;
  event.preventDefault();event.stopImmediatePropagation();void logout();
 },true);
 retry.onclick=()=>void recheck();
 window.vlAccessSession={apply,internal,external,filterMenu,login,recheck,logout,state:()=>state};
 // Prevent a previous account's local hint from exposing the menu before
 // the HttpOnly session and the current Drive ACL have been checked.
 if(!share&&getEmail())void recheck();
 window.addEventListener('storage',e=>{if(e.key===key&&!e.newValue&&internal())void logout();});
})();
