importScripts('common.js','floating.js','chooser.js','launch.js');
chrome.runtime.onInstalled.addListener(()=>SA.ready());

async function openPanel(tab,restore){
  // Keep the original gesture. Only publish a launch after Chrome has accepted it.
  await chrome.sidePanel.open({windowId:tab.windowId});
  await chrome.storage.session.set({['launch'+tab.windowId]:{tabId:tab.id,time:Date.now(),restore}});
}
chrome.action.onClicked.addListener(tab=>{
  launchApplication(tab).catch(()=>false).then(ok=>ok||openPanel(tab,false)).catch(()=>chrome.action.setTitle({tabId:tab.id,title:'Stable Autofill · Open a secure application and try again'}).catch(()=>{}));
});
chrome.runtime.onMessage.addListener((m,sender,respond)=>{
  if(!['stable-restore','stable-native'].includes(m?.event)||sender.id!==chrome.runtime.id||sender.frameId!==0||!sender.tab?.active)return;
  openPanel(sender.tab,m.event==='stable-restore').then(()=>respond(true),()=>respond(false));
  return true;
});

// One short-lived continuation per tab. A changed site or requisition cancels it.
// Automatic starts require explicit Workday link opt-in and a foreground application URL.
chrome.tabs.onUpdated.addListener(async(id,change,tab)=>{
  if(change.status!=='complete'||!tab.url||!tab.active)return;
  if(tab.url.startsWith('https://accounts.google.com/')){
    await SAChooser.run(id,tab).catch(()=>{});
    return;
  }
  if(!SA.workdayKey(tab.url))return;
  const key='wdRun'+id;
  try{
    const plan=(await chrome.storage.session.get(key))[key];
    if(!plan){
      if(!/\/apply(?:\/applyManually|\/autofillWithResume)?\/?$/i.test(new URL(tab.url).pathname))return;
      const {wdLinks,prefs}=await chrome.storage.local.get(['wdLinks','prefs']);
      if(!wdLinks||!prefs?.workdayRun||!prefs.quick||!(await chrome.windows.get(tab.windowId)).focused||
         !await chrome.permissions.contains({origins:['https://*.myworkdayjobs.com/*']}))return;
    }else if(plan.until<Date.now()||SA.workdayKey(tab.url)!==plan.role){
      await chrome.storage.session.remove(key);return;
    }
    const target={tabId:id};
    const [test]=await chrome.scripting.executeScript({target,func:()=>!!globalThis.SAFloat||!!globalThis.SADockHost||document.visibilityState!=='visible'});
    if(test?.result)return;
    const current=await chrome.tabs.get(id);
    if(current.active&&current.url===tab.url&&(await chrome.storage.session.get(key))[key]?.stamp===plan?.stamp)
      await chrome.scripting.executeScript({target:{tabId:id,documentIds:[test.documentId]},func:mountFloating,args:[true]});
  }catch{}
});
chrome.tabs.onRemoved.addListener(id=>chrome.storage.session.remove('wdRun'+id).catch(()=>{}));
