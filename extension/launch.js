// A toolbar click authorizes one navigation in this tab. Worker restart cancels it.
const launches=new Map();
function applicationURL(raw){
  let url;
  try{url=new URL(raw);}catch{return null;}
  if(url.username||url.password)return null;
  const suffix=url.origin==='https://jobs.ashbyhq.com'?'application':
    ['https://jobs.lever.co','https://jobs.eu.lever.co'].includes(url.origin)?'apply':null;
  if(!suffix||!/^\/[\w.-]+\/[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}\/?$/i.test(url.pathname))return null;
  url.pathname=url.pathname.replace(/\/$/,'')+'/'+suffix;
  url.hash='';
  return url.href;
}
async function launchApplication(tab){
  launches.delete(tab.id);
  const destination=applicationURL(tab.url);
  if(!destination)return openFloat(tab);
  const plan={destination,until:Date.now()+20000};
  launches.set(tab.id,plan);
  try{
    const [navigation]=await chrome.scripting.executeScript({target:{tabId:tab.id},args:[tab.url,destination],
      func:(source,target)=>{
        if(location.href!==source||document.visibilityState!=='visible')return false;
        location.assign(target);
        return true;
      }});
    if(navigation?.result===false&&launches.get(tab.id)===plan)launches.delete(tab.id);
  }catch(error){
    if(launches.get(tab.id)===plan)launches.delete(tab.id);
    throw error;
  }
  return true;
}
async function continueApplication(id,change,tab){
  const plan=launches.get(id);
  if(!plan||(!change.url&&change.status!=='complete'))return;
  const matches=raw=>{
    if(!raw)return false;
    const url=new URL(raw);
    url.hash='';
    url.pathname=url.pathname.replace(/\/$/,'');
    return url.href===plan.destination;
  };
  if(Date.now()>plan.until||!tab.active||!matches(tab.url)||(change.url&&!matches(change.url))){
    launches.delete(id);
    return;
  }
  if(change.status!=='complete'||plan.starting)return;
  plan.starting=true;
  try{
    const [check]=await chrome.scripting.executeScript({target:{tabId:id},
      func:()=>document.visibilityState==='visible'&&location.href});
    if(check?.documentId&&matches(check.result)&&launches.get(id)===plan&&Date.now()<=plan.until){
      await chrome.scripting.executeScript({target:{tabId:id,documentIds:[check.documentId]},func:mountFloating,args:[true]});
    }
  }finally{
    if(launches.get(id)===plan)launches.delete(id);
  }
}
chrome.tabs.onUpdated.addListener((id,change,tab)=>continueApplication(id,change,tab).catch(()=>{}));
chrome.tabs.onRemoved.addListener(id=>launches.delete(id));
