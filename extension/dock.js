// The minimized panel lives only in the current document's isolated world.
// No saved drafts in the site DOM, page storage or extension storage.
(()=>{
  const $=id=>document.getElementById(id);
  const values=['style','custom','customMode','json','people','role','employer','description'];
  let folding=false;
  function button(tab,page,busy){
    const el=$('minimize');
    el.hidden=!tab||!page||typeof chrome.sidePanel?.close!=='function';
    el.disabled=busy||folding;
    el.title=busy?'Wait for autofill or writing to finish':'Minimize to a tab on the form';
  }
  async function settings(hash=''){
    return navigator.locks.request('stable-autofill-settings',async()=>{
      const base=chrome.runtime.getURL('options.html');
      const owned=await chrome.runtime.getContexts({contextTypes:['TAB']});
      const prior=owned.find(t=>t.documentUrl?.split('#')[0]===base);
      if(!prior){
        if(!hash)return chrome.runtime.openOptionsPage();
        return chrome.tabs.create({url:base+hash});
      }
      const opts={active:true};
      if(hash&&prior.documentUrl!==base+hash)opts.url=base+hash;
      await chrome.tabs.update(prior.tabId,opts);
      await chrome.windows.update(prior.windowId,{focused:true});
    });
  }
  // Serialized by chrome.scripting. Keep this function independent of panel globals.
  function mount(url,documentId,snapshot,side){
    if(location.href!==url||!globalThis.SAForm||!document.body)return false;
    globalThis.SADockHost?.remove(false);
    const host=document.createElement('div');
    host.setAttribute('data-sa-ignore','');
    host.setAttribute('data-stable-dock','');
    const root=host.attachShadow({mode:'closed'});
    const style=document.createElement('style');
    style.textContent=[
      ':host{all:initial!important;position:fixed!important;z-index:2147483646!important;top:36vh!important;'+side+':0!important;display:block!important}',
      'button{display:flex;justify-content:center;align-items:center;gap:8px;font:600 13px/1.2 system-ui,sans-serif;color:#fff;border:1px solid #458574;background:#103c33;cursor:pointer;padding:10px;min-height:46px;box-shadow:0 2px 12px #08251f33;border-radius:'+(side==='left'?'0 13px 13px 0':'13px 0 0 13px')+'}',
      'button:hover,button:focus-visible{background:#085645}button:focus-visible{outline:3px solid #a6d548;outline-offset:1px}button:disabled{cursor:progress}',
      'span{display:none}button:is(:hover,:focus-visible,:disabled,[data-error]) span{display:block}svg{flex:none}',
      '@media print{:host{display:none!important}}'
    ].join('');
    const b=document.createElement('button'),label=document.createElement('span');
    b.type='button';b.title='Restore Stable Autofill';b.setAttribute('aria-label',b.title);
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
    svg.setAttribute('width','23');svg.setAttribute('height','23');svg.setAttribute('viewBox','0 0 24 24');
    path.setAttribute('fill','#d6fa93');
    path.setAttribute('d','M7 3H23L20 8H4ZM4 10H20L13 21H1L4 16H11L12 15H1Z');
    svg.append(path);label.textContent='Stable Autofill';b.append(svg,label);root.append(style,b);
    document.body.append(host);
    let waiting,finish;
    function remove(success){
      host.remove();
      if(globalThis.SADockHost?.remove===remove)delete globalThis.SADockHost;
      finish?.(success);
    }
    function open(){
      if(waiting)return waiting;
      if(location.href!==url){remove(false);return Promise.reject(Error('Page changed'));}
      b.disabled=true;label.textContent='Opening…';
      // Send during the trusted click. Wait for the restored panel to read its
      // snapshot before a pending inline action checks its field again.
      waiting=new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>finish(false),10000);
        finish=ok=>{
          clearTimeout(timeout);
          ok?resolve():reject(Error('Could not restore the panel'));
        };
        chrome.runtime.sendMessage({event:'stable-restore'}).then(ok=>{if(!ok)finish(false);},()=>finish(false));
      }).catch(error=>{
        waiting=undefined;b.disabled=false;b.setAttribute('data-error','');label.textContent='Use toolbar icon';
        throw error;
      });
      return waiting;
    }
    b.addEventListener('click',e=>{
      e.stopPropagation();e.preventDefault();
      if(e.isTrusted)open().catch(()=>{});
    });
    globalThis.SADockHost={remove,open,take:(id,title,company)=>{
      const ok=id===documentId&&location.href===url&&snapshot.from[0]===title&&snapshot.from[1]===company;
      if(!ok)remove(false);
      return ok?snapshot:null;
    }};
    return true;
  }
  async function minimize(tab,page,stash){
    if(folding)return;
    folding=true;button(tab,page,false);
    try{
      const [active]=await chrome.tabs.query({windowId:tab.windowId,active:true});
      if(active?.id!==tab.id||active.url!==tab.url)throw Error('Switch back to your application first.');
      const snapshot=JSON.parse(JSON.stringify({...stash,
        identities:Object.fromEntries(page.rows.map(f=>[f.id,f.signature])),
        from:[page.job.title,page.job.company],scroll:window.scrollY,
        inputs:Object.fromEntries(values.map(id=>[id,$(id)?.value]))
      }));
      const layout=await chrome.sidePanel.getLayout?.().catch(()=>null);
      const target={tabId:tab.id};
      const [mounted]=await chrome.scripting.executeScript({target,func:mount,args:[tab.url,page.id,snapshot,layout?.side==='left'?'left':'right']});
      if(!mounted?.result)throw Error('The application changed. Reopen Stable Autofill.');
      try{await chrome.sidePanel.close({windowId:tab.windowId});}
      catch{
        await chrome.scripting.executeScript({target,func:()=>globalThis.SADockHost?.remove(false)}).catch(()=>{});
        throw Error('Could not minimize the panel. Keep it open and try again.');
      }
    }finally{folding=false;button(tab,page,false);}
  }
  async function take(tab,page){
    const [result]=await chrome.scripting.executeScript({
      target:{tabId:tab.id},func:(...args)=>globalThis.SADockHost?.take(...args)??null,
      args:[page.id,page.job.title,page.job.company]
    });
    const saved=result?.result;
    if(!saved||saved.from[0]!==page.job.title||saved.from[1]!==page.job.company)return null;
    const current=new Map(page.rows.map(f=>[f.id,f.signature]));
    const same=id=>current.has(id)&&current.get(id)===saved.identities[id];
    const keep=id=>same(id)||saved.custom.some(c=>c.id===id);
    saved.drafts=saved.drafts.filter(([id])=>keep(id));
    saved.revisions=saved.revisions.filter(([id])=>same(id));
    saved.notes=Object.fromEntries(Object.entries(saved.notes).filter(([id])=>same(id)));
    if(saved.request?.fields.some(f=>!keep(f.id)))saved.request=null;
    saved.tabId=tab.id;
    return saved;
  }
  function inputs(saved){
    for(const id of values)if($(id)&&Object.hasOwn(saved.inputs,id))$(id).value=saved.inputs[id];
    if(saved.inputs.json)$('import').open=true;
    chrome.scripting.executeScript({target:{tabId:saved.tabId},func:()=>globalThis.SADockHost?.remove(true)}).catch(()=>{});
    requestAnimationFrame(()=>window.scrollTo(0,saved.scroll));
  }
  globalThis.SADock={button,minimize,take,inputs,settings};
})();
