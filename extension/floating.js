// Inject only after a toolbar gesture. The host page never receives profile or draft data.
function mountFloating(automatic=false){
  if(!document.body)return false;
  const existing=globalThis.SAFloat;
  // A delayed automatic start may land after a toolbar click. Only explicit clicks toggle.
  if(automatic&&(existing||globalThis.SADockHost))return true;
  if(existing?.toggle())return true;
  if(globalThis.SADockHost){globalThis.SADockHost.open().catch(()=>{});return true;}
  // Clean up an inert overlay left by a previous version after a developer reload.
  document.querySelectorAll('body > div[data-stable-drawer][data-sa-ignore]').forEach(el=>el.remove());
  const initial=location.href,host=document.createElement('div');
  host.setAttribute('data-sa-ignore','');host.setAttribute('data-stable-drawer','');
  const shadow=host.attachShadow({mode:'closed'});
  const css=document.createElement('style');
  css.textContent=[
    ':host{all:initial!important;position:fixed!important;inset:0!important;pointer-events:none!important;overflow:clip!important;z-index:2147483646!important;display:block!important;color-scheme:light!important}',
    '.box{--w:min(390px,calc(100vw - 46px));position:absolute;top:12px;right:10px;width:var(--w);height:min(830px,calc(100dvh - 24px));font:600 13px/1.4 system-ui,sans-serif;}',
    'iframe{border:1px solid #c3dbd2;box-sizing:border-box;border-radius:17px;background:#fafbf8;box-shadow:0 8px 36px #0d382a30,0 2px 7px #0d382a14;width:100%;height:100%;pointer-events:auto}',
    '.edge{position:absolute;top:31%;right:100%;display:flex;align-items:center;border:none;gap:6px;padding:0 7px;height:54px;min-width:29px;justify-content:center;cursor:pointer;color:white;border-radius:14px 0 0 14px;background:#103e34;pointer-events:auto;box-shadow:0 3px 12px #001e1630;font:inherit}',
    '.edge:hover,.edge:focus-visible{background:#086a54;outline:2px solid #ade596;outline-offset:1px}.edge img{display:none;width:25px;height:25px}.edge span{font-size:20px}',
    '.fold{transform:translateX(calc(100% + 10px))}.fold iframe{visibility:hidden;pointer-events:none}.fold .edge{padding:0 10px}.fold img{display:block}.fold span{font-size:12px;color:#dbf8ac}',
    '.left{left:10px;right:auto}.left .edge{right:auto;left:100%;border-radius:0 14px 14px 0}.left.fold{transform:translateX(calc(-100% - 10px))}',
    '.fallback{position:fixed;top:24%;right:0;padding:12px;border:0;color:white;border-radius:12px 0 0 12px;background:#103e34;pointer-events:auto;cursor:pointer;font:600 13px system-ui}',
    '@media(prefers-reduced-motion:no-preference){.box:not(.fold) iframe{animation:arrive .13s ease-out}@keyframes arrive{from{opacity:.75}to{opacity:1}}}@media print{:host{display:none!important}}'
  ].join('');
  const frame=document.createElement('iframe'),edge=document.createElement('button'),wrap=document.createElement('div');
  const mark=document.createElement('img'),chevron=document.createElement('span');
  mark.alt='';mark.src=chrome.runtime.getURL('icons/48.png');
  wrap.className='box';edge.className='edge';edge.type='button';edge.append(mark,chevron);
  frame.title='Stable Autofill';frame.setAttribute('data-sa-ignore','');frame.referrerPolicy='no-referrer';
  frame.src=chrome.runtime.getURL('float.html');
  let token=crypto.randomUUID(),ready=false,timer,summary='',failed=false;
  function remove(){
    clearTimeout(timer);host.remove();
    if(globalThis.SAFloat?.remove===remove)delete globalThis.SAFloat;
  }
  function fallback(){
    if(ready||failed||!host.isConnected)return;
    clearTimeout(timer);failed=true;token='';
    const b=document.createElement('button');b.className='fallback';b.type='button';b.textContent='Open Stable Autofill in Chrome ›';
    b.onclick=e=>{
      if(!e.isTrusted)return;
      e.preventDefault();e.stopPropagation();
      chrome.runtime.sendMessage({event:'stable-native'}).then(ok=>{if(ok)remove();else b.textContent='Click the toolbar icon';}).catch(()=>remove());
    };
    shadow.replaceChildren(css,b);
  }
  function fold(minimized){
    wrap.classList.toggle('fold',minimized);
    const label=minimized?'Show Stable Autofill':'Collapse Stable Autofill';
    edge.title=label;edge.setAttribute('aria-label',label);edge.setAttribute('aria-expanded',String(!minimized));
    chevron.textContent=minimized?summary:wrap.classList.contains('left')?'‹':'›';
  }
  // Workday advances some steps in the same document with a query/fragment change.
  // A new requisition or path still requires a fresh toolbar gesture.
  function samePage(){
    if(initial===location.href)return true;
    const start=new URL(initial);
    if(ready&&start.origin==='https://careers.oracle.com'&&start.origin===location.origin){
      const root=start.pathname.match(/^\/(?:[\w-]+\/)*job\/\d+\/apply(?:\/|$)/)?.[0].replace(/\/$/,'');
      return !!root&&(location.pathname===root||location.pathname.startsWith(root+'/'));
    }
    return ready&&/\.myworkdayjobs\.com$/.test(location.hostname)&&/\/job\//.test(start.pathname)&&
      start.origin===location.origin&&(start.pathname===location.pathname||
      start.pathname.split('/apply')[0]===location.pathname.split('/apply')[0]&&/\/job\/(?:[^/]+\/)?[^/]+_\w/.test(start.pathname));
  }
  function toggle(){
    if(!host.isConnected||!samePage()||failed){remove();return false;}
    fold(!wrap.classList.contains('fold'));return true;
  }
  edge.addEventListener('click',e=>{e.stopPropagation();e.preventDefault();if(e.isTrusted)toggle();});
  frame.addEventListener('error',fallback,{once:true});
  frame.addEventListener('load',()=>{
    if(!token||!frame.contentWindow)return;
    frame.contentWindow.postMessage({stableTicket:token},'chrome-extension://'+chrome.runtime.id);
  });
  function claim(ticket){
    if(!token||initial!==location.href||!host.isConnected||ticket!==token)return false;
    token='';return true;
  }
  function command(action,value){
    if(!host.isConnected||!samePage()){remove();return false;}
    if(action==='ready'){ready=true;clearTimeout(timer);}
    if(action==='fold')fold(true);
    if(action==='expand')fold(false);
    if(action==='side'){wrap.classList.toggle('left');fold(false);}
    if(action==='close'){globalThis.SAInline?.sync([],new Map(),'');remove();}
    if(action==='failed')fallback();
    if(action==='count'){summary=value;if(wrap.classList.contains('fold'))fold(true);}
    return true;
  }
  globalThis.SAFloat={toggle,command,claim,remove};
  fold(false);wrap.append(frame,edge);shadow.append(css,wrap);document.body.append(host);
  timer=setTimeout(fallback,4000);
  return true;
}
async function openFloat(tab){
  if(!tab?.id||!/^https:\/\//i.test(tab.url||''))return false;
  const [r]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:mountFloating});
  return !!r?.result;
}
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  if(sender.id!==chrome.runtime.id||msg?.event!=='stable-ticket'||!sender.tab?.id||!sender.frameId||
    sender.url!==chrome.runtime.getURL('float.html')||typeof msg.ticket!=='string')return;
  const {id,windowId}=sender.tab;
  chrome.scripting.executeScript({target:{tabId:id},func:t=>globalThis.SAFloat?.claim(t)===true,args:[msg.ticket]})
    .then(([r])=>reply(r?.result?{tabId:id,windowId,url:sender.tab.url}:null),()=>reply(null));
  return true;
});
