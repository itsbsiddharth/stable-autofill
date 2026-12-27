// One Workday-initiated navigation. Never persist a Google URL or inspect credentials.
globalThis.SAChooser=(()=>{
  function destination(url,role){
    try{
      const u=new URL(url),q=u.searchParams;
      const site=new URL(role).hostname.match(/^([a-z0-9-]+)\.(wd\d+)\.myworkdayjobs\.com$/);
      if(!site||u.origin!=='https://accounts.google.com'||!/^\/(?:v3\/)?signin\/accountchooser\/?$/.test(u.pathname))return false;
      if(['redirect_uri','scope','state','client_id'].some(k=>q.getAll(k).length!==1))return false;
      return q.get('redirect_uri')==='https://'+site[2]+'-identity.myworkday.com/wday/authgwy/upc/oidc/rp/callback'&&
        q.get('state').startsWith(site[1]+':')&&q.get('scope').split(/\s+/).sort().join(' ')==='email openid'&&
        /^[\w-]+\.apps\.googleusercontent\.com$/.test(q.get('client_id'));
    }catch{return false;}
  }
  // Runs only in the checked top-level chooser document, in an isolated world.
  async function select(email){
    if(!/^[^\s@]+@[^\s@]+$/.test(email))return false;
    const initial=location.href;
    for(let i=0;i<20;i++){
      if(document.visibilityState!=='visible'||location.href!==initial||
         document.querySelector('input:not([type=hidden]),[role=dialog],form[action*="consent"]'))return false;
      const matches=[...document.querySelectorAll('[data-identifier]')].filter(e=>
        e.getAttribute('data-identifier').trim().toLowerCase()===email&&e.getClientRects().length&&
        !e.closest('[aria-disabled=true],[hidden],[inert],[data-signed-out=true]'));
      if(matches.length>1)return false;
      if(matches.length===1){
        const target=matches[0];
        if(!target.innerText.toLowerCase().split(/\s+/).includes(email)||/signed out|use another account/i.test(target.innerText))return false;
        if(!target.matches('[role=link],[role=button],button')||target.closest('a,form'))return false;
        target.click();
        return true;
      }
      await new Promise(resolve=>setTimeout(resolve,150));
    }
    return false;
  }
  const pending=new Set();
  async function run(id,tab){
    if(pending.has(id))return;
    pending.add(id);
    try{
      const key='wdRun'+id,session=chrome.storage.session;
      const plan=(await session.get(key))[key];
      if(!plan?.google||!(plan.until>Date.now())||!destination(tab.url,plan.role))return;
      const {wdGoogle,profile,prefs}=await chrome.storage.local.get(['wdGoogle','profile','prefs']);
      if(!wdGoogle||!prefs?.workdayRun||!profile?.email||!(await chrome.windows.get(tab.windowId)).focused)return;
      const target={tabId:id};
      const [doc]=await chrome.scripting.executeScript({target,func:()=>document.visibilityState==='visible'});
      const now=await chrome.tabs.get(id);
      if(!doc?.result||!doc.documentId||!now.active||now.url!==tab.url||(await session.get(key))[key]?.stamp!==plan.stamp)return;
      await session.set({[key]:{...plan,google:false}});
      await chrome.scripting.executeScript({target:{...target,documentIds:[doc.documentId]},func:select,args:[profile.email.trim().toLowerCase()]});
    }finally{pending.delete(id);}
  }
  return {destination,select,run};
})();
