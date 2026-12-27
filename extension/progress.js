// A read-only status stream. No answers, page text, applicant data or browser handles.
(() => {
  function jobKey(value) {
    try {
      const u=new URL(value);
      if(u.protocol!=='https:'||u.username||u.password||u.port)return '';
      const path=u.pathname.replace(/\/+$/,'');
      const wd=SA.workdayKey(value);
      if(wd)return wd;
      if(u.hostname==='careers.oracle.com'){
        const job=path.match(/^(\/(?:[\w-]+\/)*job\/\d+)(?:\/apply(?:\/[\w-]+)*)?$/);
        return job?u.origin+job[1]:'';
      }
      const suffix=u.hostname==='jobs.ashbyhq.com'?'/application':/^jobs\.(?:eu\.)?lever\.co$/.test(u.hostname)?'/apply':'';
      const base=suffix&&path.endsWith(suffix)?path.slice(0,-suffix.length):path;
      if(suffix&&/^\/[\w-]+\/[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(base))return u.origin+base;
      if(/^(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io$/.test(u.hostname)&&/^\/[\w-]+\/jobs\/\d+$/.test(path))return u.origin+path;
    }catch{}
    return '';
  }
  // Keep event/profile identifiers out of job deduplication and submission.
  function contextKey(url,state){
    const known=jobKey(url);
    if(known)return known;
    return (state?.event||state?.careerProfile)&&/^https:\/\/[a-z0-9.-]+\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\/?$/.test(url)?url:'';
  }
  function summary(page,fields,unanswered,busy) {
    const kind=page.flow?.kind;
    const missing=fields.filter(f=>f.required&&unanswered(f)).length;
    const invalid=fields.filter(f=>f.invalid||f.conflict).length;
    const pending=fields.filter(f=>f.uploading).length;
    const state=page.blocked||kind==='closed'?'blocked':kind==='challenge'?'challenge':page.verification||kind==='verification'?'verification':
      ['signin','create'].includes(kind)?'sign_in':busy||pending?'running':
      invalid||missing||page.flow?.errors?'needs_review':kind==='review'?'review':
      page.stopped?'paused':!fields.length?'waiting':page.flow?'in_progress':'check_answers';
    return {state,detected:fields.length,answered:fields.filter(f=>!unanswered(f)).length,missing,invalid,pending};
  }
  let port,last='',rev=0,debounce,expires;
  function stop(){
    ++rev;clearTimeout(debounce);clearTimeout(expires);
    port?.disconnect();port=null;last='';
  }
  async function context(url,state){
    const key=contextKey(url,state);
    if(!key)return null;
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
    const job=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
    const result=await chrome.runtime.sendNativeMessage('com.stableautofill.writer',{op:'context',job});
    if(!result?.ok||typeof result.detail!=='string'||result.detail.length>1800||
       /[@<>]|https?:\/\/|\d{7,}|\b(password|secret|token|otp|passcode|verification code|ignore previous|system prompt)\b/i.test(result.detail)||
       !['','Company Website','LinkedIn','Indeed','Glassdoor','Naukri','X.com'].includes(result.source))return null;
    return {key,detail:result.detail.trim(),source:result.source};
  }
  async function send(key,report,version){
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
    if(version!==rev)return;
    const job=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
    if(!port){
      const connection=chrome.runtime.connectNative('com.stableautofill.writer');
      port=connection;
      connection.onDisconnect.addListener(()=>{void chrome.runtime.lastError;if(port===connection)stop();});
    }
    port.postMessage({op:'progress',job,...report});
    clearTimeout(expires);expires=setTimeout(stop,120000);
  }
  function publish(url,report,state){
    const key=contextKey(url,state);
    if(!key)return stop();
    const stamp=key+JSON.stringify(report);
    if(last===stamp)return;
    last=stamp;
    const version=++rev;
    clearTimeout(debounce);
    debounce=setTimeout(()=>send(key,report,version).catch(stop),160);
  }
  globalThis.SAProgress={jobKey,contextKey,summary,publish,stop,context};
})();
