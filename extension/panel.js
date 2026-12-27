(async()=>{
  'use strict';
  const $=id=>document.getElementById(id), demo=location.search==='?demo'&&parent!==window;
  const floating=location.pathname.endsWith('/float.html');
  let frameOwner;
  if(floating){
    if(parent===window){document.documentElement.replaceChildren();return;}
    const message=await new Promise(resolve=>{
      const receive=event=>{
        if(!event.data?.stableTicket)return;
        window.removeEventListener('message',receive);
        resolve(event.data.stableTicket);
      };
      window.addEventListener('message',receive);
    });
    frameOwner=await chrome.runtime.sendMessage({event:'stable-ticket',ticket:message}).catch(()=>null);
    if(!frameOwner){document.documentElement.replaceChildren();return;}
    document.documentElement.classList.add('floating');
  }
  let prevCount='';
  let journey;
  const drawer=(action,value='')=>floating&&chrome.scripting.executeScript({
    target:{tabId:frameOwner.tabId},func:(action,value)=>globalThis.SAFloat?.command(action,value),args:[action,value]
  }).catch(()=>{});
  const el=(tag,t='',cls='')=>{const e=document.createElement(tag);e.textContent=t;e.className=cls;return e;};
  const msg=(s='',kind='notice')=>{$(kind).hidden=!s;$(kind).textContent=s;};
  const error=e=>{msg(e?.message||String(e),'error');$('error').scrollIntoView({block:'nearest'});};
  const run=fn=>async(...args)=>{try{msg('','error');await fn(...args);}catch(e){error(e);}};
  const on=(id,fn)=>$(id).onclick=run(fn);
  const button=(name,fn,cls='')=>{const b=el('button',name,cls);b.type='button';b.onclick=run(fn);return b;};
  
  const store=chrome.storage.local;
  let override='',stepId=0,brief=null,agentBrief=null;
  let tab,win,sessionKey,data,page,job,fields=[],custom=[],fit,selected,view='fill',drafts=new Map(),request,
    running=false,writing=false,epoch=0,next=0,seenTime=0,logged=false,notes={},lastTiming='',pageUrl='',lastDoc='',changedJob=false;
  const aiCache=new Map(),revisions=new Map();
  const followKnown=new Set();
  const fieldId=f=>f.id+'|'+f.signature;
  let guideKey='',guideSeq=0,followBudget=0,followTimer,followDeadline=0;
  const direct=()=>['codex','nano'].includes(method());
  const method=()=>override||data.prefs.provider;
  const codexModel=()=>method()==='codex'?(data.prefs.codexModel||''):'';
  const assistantKey=()=>codexModel()?'codex:'+codexModel():method();
  let savingAssistant=false;
  function renderAssistant(){
    $('assistantBar').hidden=demo||!!job.restricted||!!page.blocked||view==='match';
    const picker=$('assistantModel'),value=assistantKey();
    picker.querySelector('[data-legacy]')?.remove();
    if(![...picker.options].some(o=>o.value===value)){
      const option=new Option(codexModel()||'Manual · Copy answers',value);
      option.dataset.legacy='';option.disabled=true;picker.add(option);
    }
    picker.value=value;
    picker.disabled=running||writing||savingAssistant;
    $('autoAnswer').checked=direct()&&!!data.prefs.aiOnFill;
    $('autoAnswer').disabled=picker.disabled||!direct();
  }
  async function loadAssistants(){
    globalThis.LanguageModel?.availability?.().then(status=>{
      if(status==='available'){
        const option=$('assistantModel').querySelector('[value=nano]');
        option.disabled=false;option.textContent='Chrome AI · On device';
      }
    }).catch(()=>{});
    try{
      const reply=await chrome.runtime.sendNativeMessage('com.stableautofill.writer',{op:'models'});
      if(!reply?.ok)return;
      for(const [id,name] of Object.entries(reply.models||{}))
        $('codexModels').append(new Option(name,'codex:'+id));
      if(page&&data)renderAssistant();
    }catch{/* Default remains available for older helpers. */}
  }
  async function saveAssistant(){
    if(!page||demo||writing||running||savingAssistant||job.restricted||page.blocked)return;
    const [provider,model='']=$('assistantModel').value.split(':');
    const auto=provider==='local'?false:direct()?$('autoAnswer').checked:true;
    savingAssistant=true;
    $('assistantModel').disabled=$('autoAnswer').disabled=true;
    try{
      const {prefs={}}=await store.get('prefs');
      const next={...prefs,provider,autoDraft:false,aiOnFill:auto};
      if(provider==='codex')next.codexModel=model;
      await store.set({prefs:next});
      override='';request=null;
      if(page){
        data.prefs={...SA.defaults,...next};
        msg(provider==='local'?'AI off. Autofill uses saved facts.':auto?
          'Saved. Run autofill to use this model on unanswered questions.':
          'Saved. Use Fill with AI when you want help.');
      }
    }finally{savingAssistant=false;if(page)render();}
  }
  const resume=()=>data.resumes.find(r=>r.id===selected);
  const disabled=key=>data.prefs.disabled.includes(key);
  const unanswered=f=>f.conflict||f.empty||f.invalid||f.uploading||(f.key==='school'&&!!f.schoolLabel&&SARules.option([f.schoolLabel],f.value,'school')!==0);
  const reviewPriority=f=>f.invalid||f.conflict?0:f.uploading?4:unanswered(f)?f.required?1:2:3;
  const writable=()=>fields.filter(f=>f.empty&&!f.touched&&(f.kind==='essay'||f.kind==='letter'&&f.type!=='file')&&!job.restricted&&!disabled(f.key)).concat(custom);
  const sameRole=url=>!!SAProgress.jobKey(pageUrl)&&SAProgress.jobKey(pageUrl)===SAProgress.jobKey(url)||url?.replace(/\/$/,'')===pageUrl.replace(/\/$/,'')||!!pageUrl&&!!SA.workdayKey(pageUrl)&&SA.workdayKey(url)===SA.workdayKey(pageUrl);
  const memKey=f=>[page.host,SARules.normalize(job.company)||pageUrl,SARules.normalize(f.label),f.type,SARules.normalize(f.section),f.index].join('|');
  const canLearn=f=>!!f.label&&['text','textarea','url'].includes(f.type)&&['unknown','essay'].includes(f.kind)&&!job.restricted&&!disabled(f.key)&&!/confidential|private|address|login|secret|token|access code|pin\b|bank|verification|credit|identity|account number|otp|^code$|ctc|income|pay\b|date|identification/i.test(f.label+' '+f.hint);
  const item=(f,v=f.value,key=f.key,doc)=>({id:f.id,key,value:v,signature:f.signature,doc,schoolFallback:key==='school'&&!!data.prefs.schoolFallback});
  let walkRun=null,approval=null;
  function clear(){
    walkRun=null;approval=null;$('sendCheck').hidden=true;$('walkStatus').hidden=true;
    if(!demo&&!floating)$('minimize').hidden=true;
    journey?.cancel();journey=null;
    SAProgress.stop();
    revisions.clear();guideKey='';followBudget=0;clearTimeout(followTimer);++guideSeq;
    ++epoch;++stepId;override='';brief=null;agentBrief=null;$('follow').checked=false;page=null;tab=null;custom=[];fields=[];selected='';drafts.clear();notes={};changedJob=false;lastTiming='';lastDoc='';logged=false;request=null;next=0;
    $('beforeSubmit').hidden=true;$('advancedWriter').open=false;$('content').hidden=true;$('blank').hidden=false;$('json').value='';$('style').value='';$('import').open=false;msg();msg('','error');
  }
  let seedIdentity;
  async function config(){
    if(demo)return parent.practice;
    const r=await store.get(['profile','resumes','stories','prefs','memory','letter','letterJob','letterFile','queue']);
    if(r.prefs?.agentProgress&&r.prefs.context==='selected'&&r.profile?.email){
      seedIdentity??=fetch(chrome.runtime.getURL('seed.json')).then(res=>res.json()).then(s=>s.careerIndex?.length&&s.profile?.email).catch(()=>null);
      if(await seedIdentity===r.profile.email){
        const reply=await chrome.runtime.sendNativeMessage('com.stableautofill.writer',{op:'career'}).catch(()=>null);
        if(reply?.ok&&Array.isArray(reply.stories)){
          const existing=r.stories||[];
          r.stories=[...existing,...reply.stories.filter(s=>!existing.some(old=>old.id===s.id||old.text===s.text))];
        }
      }
    }
    return {...r,prefs:{...SA.defaults,...r.prefs},memory:r.memory||[],queue:r.queue||[]};
  }
  function oracleApplication(raw){
    if(!raw)return '';
    const url=new URL(raw);
    return url.origin==='https://careers.oracle.com'&&!url.username&&!url.password&&
      url.pathname.match(/^\/(?:[\w-]+\/)*job\/\d+\/apply(?:\/|$)/)?.[0].replace(/\/$/,'')||'';
  }
  async function execute(op,args={}){
    const req={op,document:page?.id,context:page?.job&&{title:page.job.title,company:page.job.company,location:page.job.location,req:page.job.req},...args}, current=epoch;
    if(demo){
      if(!parent.SAForm?.action)throw Error('Reopen the practice form to reconnect it.');
      return parent.SAForm.action(req);
    }
    if(!tab)throw Error('Click the toolbar icon on the job page.');
    // A floating drawer has a one-use ticket from the exact tab the user clicked.
    // Bind work to that tab even when a different application becomes active.
    const active=floating?await chrome.tabs.get(frameOwner.tabId):(await chrome.tabs.query({active:true,windowId:win}))[0];
    // Oracle keeps the same document while changing the application step.
    if(op==='scan'&&active?.id===tab.id&&active.active&&oracleApplication(tab.url)&&
       oracleApplication(active.url)===oracleApplication(tab.url))tab.url=active.url;
    // Workday can advance a step by changing the query or fragment in place.
    if(op==='scan'&&active?.id===tab.id&&SA.workdayKey(pageUrl)&&
       active.url&&pageUrl&&new URL(pageUrl).pathname.includes('/job/')&&(SA.cleanUrl(active.url)===pageUrl||SA.workdayKey(active.url)&&SA.workdayKey(active.url)===SA.workdayKey(pageUrl)))tab.url=active.url;
    if(active?.id!==tab.id||tab.url!==active.url)throw Error('The active page changed. Use the toolbar icon again.');
    let z;
    try{
      // A navigation can replace the isolated world without changing the URL.
      // Only a read can bootstrap a document. Never replay an uncertain write.
      const target={tabId:tab.id};
      const loadEngine=()=>chrome.scripting.executeScript({target,files:['rules.js','education.js','workday.js','inline.js','form.js']});
      const invoke=()=>chrome.scripting.executeScript({target,func:async req=>{
        const engine=globalThis.SAForm;
        if(!engine?.action)return {ok:false,missing:true,message:'Page refreshed. Click Run autofill again to reconnect.'};
        try{return {ok:true,value:await engine.action(req)};}catch(e){return {ok:false,message:e.message};}
      },args:[req]});
      if(op==='scan'&&!req.document)await loadEngine();
      [z]=await invoke();
      if(op==='scan'&&z?.result?.missing&&current===epoch){
        await loadEngine();
        [z]=await invoke();
      }
    }catch{throw Error('Chrome cannot access this application. Open it directly and use the toolbar icon.');}
    if(current!==epoch)throw Error('The application changed. Scan the new page.');
    if(!z?.result?.ok)throw Error(z?.result?.message||'Scan again on the application.');
    return z.result.value;
  }
  function identityItem(f){
    if(f.otherPerson||page.event)return;
    if(!f.empty||!['combobox','select','radio'].includes(f.type)||disabled('identity'))return;
    const choice=SAFacts.selection(f,data.prefs);
    if(choice)return {...item(f,choice.value,choice.key),fallback:choice.fallback};
  }
  function missingWebsites(rows){
    const canonical=url=>String(url||'').trim().replace(/\/+$/,'').replace(/^https?:\/\/(?:www\.)?(?:twitter|x)\.com\//i,'https://x.com/').replace(/^https?:\/\/(?:www\.)?/i,'');
    const taken=new Set(rows.filter(f=>f.wdWebsite).map(f=>canonical(f.websiteValue)));
    return ['portfolio','x'].flatMap(key=>{
      const value=data.profile[key];
      if(disabled(key)||!/^https?:\/\/[^\s@]+$/i.test(value)||taken.has(canonical(value)))return [];
      taken.add(canonical(value));
      return [{key,kind:'fact',value}];
    });
  }
  const useEnglish=()=>data.profile.workdayEnglish==='Yes'&&!disabled('wdEnglish')&&!disabled('workdayEnglish');
  function workdayRecords(state){
    const jobs=disabled('employer')||disabled('title')?[]:data.profile.jobs||[];
    const workdayJobs=jobs.every(x=>x.employer&&x.title)?jobs.map(x=>x.employer):[];
    return {wdEducation:disabled('school')?0:data.profile.education?.filter(r=>r.school&&r.degree).length,english:useEnglish(),workdayJobs,websites:websiteTarget(state)};
  }
  function fieldMatch(f,rows){
    if(f.otherPerson)return {kind:'review',key:'otherPerson',reason:'Check who this field belongs to.'};
    if(page.event&&['checkbox','radio'].includes(f.type)&&!SAFacts.skillOptions(f,data.profile))
      return {kind:'review',key:'eventChoice',reason:'Review this event choice.'};
    if(f.type==='multiselect')return page.likely&&!job.restricted&&SAFacts.skillOptions(f,data.profile)||
      {kind:'review',key:'multiselect',reason:'Review the available choices.'};
    if(f.wdEmployer&&SARules.normalize(f.wdEmployer)!==SARules.normalize(data.profile.jobs?.[f.index]?.employer||'')){
      return {kind:'review',key:'job',reason:'Employer differs from the saved position for this row'};
    }
    if(f.workday&&f.section==='Education'&&rows.some(x=>x.index===f.index&&x.section===f.section&&x.schoolLabel&&
       SARules.option([x.schoolLabel],data.profile.education?.[f.index]?.school||'','school')<0)){
      return {kind:'review',key:'education',reason:'Check the school for this education record'};
    }
    if(f.wdDate){
      const education=f.section==='Education';
      const record=education?data.profile.education?.[f.index]:f.section==='Work Experience'?data.profile.jobs?.[f.index]:null;
      let value=String(record?.[f.wdDate]||'').trim();
      if(f.wdDate.endsWith('Month')){
        const i='january february march april may june july august september october november december'.split(' ').findIndex(m=>m===value.toLowerCase()||m.slice(0,3)===value.toLowerCase());
        value=String(i>=0?i+1:value).padStart(2,'0');
      }
      if(record&&(f.wdDate.endsWith('Month')?/^(0[1-9]|1[012])$/:/^(19|20)\d\d$/).test(value))return {kind:'fact',key:f.wdDate,value};
      return {kind:'review',key:f.wdDate,reason:'Check date for this record'};
    }
    if(f.wdLanguage&&disabled('workdayEnglish'))return {kind:'review',key:'workdayEnglish',reason:'Excluded in settings'};
    if(f.wdLanguage){
      const lang=f.wdLanguage,group=rows.filter(x=>x.wdLanguage?.kind==='language');
      const target=group.find(x=>x.wdLanguage.current==='english')||group.find(x=>x.empty&&!x.wdLanguage.current);
      if(useEnglish()&&target&&target.index===f.index){
        const pick={language:['wdEnglish','English'],fluent:['wdFluent','yes'],level:['wdLevel','Fluent']}[lang.kind];
        if(pick)return {kind:'fact',key:pick[0],value:pick[1]};
      }
      return {kind:'review',key:'language',reason:'Check this language'};
    }
    if(f.wdSkills&&disabled('workdaySkills'))return {kind:'review',key:'workdaySkills',reason:'Excluded in settings'};
    if(f.wdSkills){
      const values=SAFacts.workdaySkills(data.profile,job,resume(),f.wdSkills);
      return values.length?{kind:'fact',key:'wdSkills',value:values}:{kind:'review',key:'wdSkills',reason:'Check saved skills in Settings'};
    }
    if(f.wdWebsite){
      const index=rows.filter(r=>r.wdWebsite&&r.empty).findIndex(r=>r.id===f.id);
      return missingWebsites(rows)[index]||{kind:'review',key:'website',reason:'No more saved links'};
    }
    if(page.likely&&!job.restricted){
      const skills=SAFacts.skillOptions(f,data.profile)||SAFacts.skillList(f,data.profile,job,resume());
      if(skills)return skills;
    }
    if(page.likely&&data.prefs.workdayTerms&&SARules.workdayNotice(f))return {kind:'fact',key:'wdNotice',value:'yes'};
    if(page.likely&&data.profile.screenNotice==='Yes'&&SARules.requiredNotice(f,page.host,page.job.company))
      return {kind:'fact',key:'screenNotice',value:'yes'};
    const agreement=data.prefs.preselectPrivacy&&page?.likely&&SARules.plainPrivacy(f);
    if(agreement)return {kind:'fact',key:'privacyPreference',value:agreement};
    const picks=SAFacts.interests(f,data,job);
    if(picks.length&&data.prefs.fillInterests)return {kind:'fact',key:'interests',value:picks};
    if(page.host==='apply.deshaw.com'&&f.section==='Education'&&f.index>=(data.profile.education?.length||1))return {kind:'review',key:'extraEducation',reason:'Extra education row'};
    if(f.required&&f.options?.length&&['radio','select'].includes(f.type)&&direct()&&data.prefs.aiOnFill&&!job.restricted){
      const fact=SAEducation.match({...f,type:'combobox',options:[]},data);
      if(fact&&SAEducation.category(f.options,fact.value,fact.key))return fact;
    }
    const source=page.flow&&(data.prefs.jobSources?.[page.flow.tenant+':'+page.flow.req]||agentBrief?.source);
    const match=SAPortal.match(f,data,source&&!page.wdSource?{...page,wdSource:source}:page)||SAEducation.match(f,data)||SAFacts.grade(f,data)||SAFacts.academic(f,data.prefs)||SARules.match(f,SAFacts.layoutProfile(f,rows,data));
    if(match.kind==='fact'&&match.key==='phone'){
      const separate=rows.some(x=>x.auto==='tel-country-code'||/^country phone code\b/i.test(x.label)||/^(?:phone )?(?:country|dial(?:ing)?) code\b/i.test(x.label)&&x.options?.some(o=>/\+\d/.test(o)));
      const value=SARules.phoneNumber(f,data.profile,separate);
      if(!value)return {kind:'review',key:'phone',reason:'Check the phone number length.'};
      return {...match,value};
    }
    if(page.likely&&!page.blocked&&!page.verification&&!job.restricted&&SARules.narrative(f,match)&&
       !data.memory.some(m=>m.key===memKey(f)&&m.value&&(!f.max||m.value.length<=f.max)))
      return {kind:'essay',key:'essay',contextual:true};
    return SAPortal.roleLocation(f,match,data.profile,page);
  }
  function policyFor(state,description){
    const a=state.policy||SARules.writingPolicy(''),b=SARules.writingPolicy(description);
    return [a,b].find(p=>p.mode==='blocked')||[a,b].find(p=>p.mode==='grammar')||a;
  }
  function referenceStatus(rows){
    const refs=rows.filter(r=>/^ref_\d+-(?:name|email)$/.test(r.mpiKey));
    const groups=[...new Set(refs.map(r=>r.mpiKey.split('-')[0]))].map(id=>refs.filter(r=>r.mpiKey.startsWith(id+'-')));
    const complete=groups.some(g=>g.length===2&&g.every(r=>!unanswered(r)));
    const required=complete?[]:groups.find(g=>g.some(r=>!r.empty))||groups[0]||[];
    return {complete,required};
  }
  function classify(){
    const mpi=page.job.mpi,refs=mpi&&referenceStatus(page.rows);
    const duplicate=mpi&&SAPortal.duplicateMasters(page.rows,data.profile);
    fields=page.rows.map(f=>{
      const hit=fieldMatch(f,page.rows);
      const surface=page.event?'event registration':page.careerProfile?'career profile':page.likely&&!page.verification&&!page.blocked?'job application':'';
      const r={...f,...hit,surface,prose:['essay','letter'].includes(hit.kind)&&['text','textarea'].includes(f.type)};
      if(!f.empty&&((f.wdCountry&&data.profile.country&&SARules.option([f.wdCountry],data.profile.country,'country')!==0)||
        (f.dialLabel&&data.profile.dial&&SARules.option([f.dialLabel],data.profile.dial,'dial')!==0))){
        r.conflict=true;r.reason='Check the selected country or phone code.';
      }
      if(f.profileMismatch){r.conflict=true;r.reason='Different from your saved profile';}
      if(f.wdDate)r.label=(f.section==='Education'?'Education ':'Work ')+(f.index+1)+' · '+f.label;
      if(f.wdSkills)r.label='Skills · '+f.wdSkills.length+' selected';
      if(f.wdWebsite)r.label='Website '+(1+page.rows.filter(x=>x.wdWebsite).indexOf(f))+' · '+(hit.key==='x'?'X / Twitter':hit.key==='portfolio'?'Portfolio':'URL');
      if(mpi){
        if(refs.required.includes(f))r.required=true;
        const prefix=f.mpiKey.startsWith('ugrad-')?'Undergraduate':f.mpiKey.startsWith('masters-')?'Master’s':
          /^ref_\d+-/.test(f.mpiKey)?'Reference '+(Number(f.mpiKey.split('-')[0].slice(4))+1):'';
        if(prefix)r.label=prefix+' · '+r.label;
        if(duplicate&&f.mpiKey==='masters-degree_type')r.duplicate=duplicate;
      }
      if(!mpi&&!page.event&&!f.otherPerson&&!page.blocked&&page.likely&&page.restriction!=='Assessment or verification')r.reference=SAFacts.reference(f,data);
      if(!r.label)r.label=f.hint||'Unlabeled field';
      if(f.selectedGroup&&notes[f.id]==='AI verified category: '+f.selectedGroup)r.aiCategory=f.selectedGroup;
      if(r.uploading)return {...r,kind:'review',reason:'Uploading…'};
      if(disabled(r.key))return {...r,kind:'review',reason:'Excluded in settings'};
      // Do not turn registration decisions into reusable answers.
      if(page.event&&['postalStreet','postalStreet2','postalCode','identity','reference','sponsorship','workRights','salary','currentCTC','expectedCTC'].includes(r.key))
        return {...r,key:'eventChoice',kind:'review',reason:'Review this personal detail on the registration form.'};
      if(canLearn(r)&&!page.event){
        const memory=data.memory.find(m=>m.key===memKey(r));
        if(memory&&memory.value&&(!r.max||memory.value.length<=r.max))r.saved=memory.value;
      }
      if(job.restricted&&['essay','letter'].includes(r.kind))return {...r,kind:'review',reason:job.restricted};
      return r;
    });
  }
  function compare(preserve=false){
    fit=SAStudio.analyze(job,data.resumes,data.stories);
    if(!preserve||!resume())selected=fit.recommended;
    $('resume').replaceChildren(...data.resumes.map(r=>new Option(r.label+(fit.recommended===r.id?' · Suggested':''),r.id)));
    if(!resume())$('resume').append(new Option('Add a PDF in Settings',''));
    else $('resume').value=selected;
    const box=$('scores');box.replaceChildren(el('h2','Résumé comparison'));
    for(const s of fit.scores){
      const card=el('div','','fit'),row=el('div','','row');
      row.append(el('strong',data.resumes.find(x=>x.id===s.id).label),button(s.id===selected?'Selected ✓':'Select',()=>{selected=s.id;compare(true);render();},'link'));
      card.append(row,el('small',fit.keywords.length?s.matched.length+' of '+fit.keywords.length+' terms · '+s.matched.join(', '):'No recognized technical terms yet.'));
      if(s.missing.length)card.append(el('small','Check evidence for '+s.missing.join(', ')));
      box.append(card);
    }
    $('filename').textContent=resume()?.name||'No PDF selected';
    $('preview').disabled=!resume()?.data;
  }
  function change(viewName){
    view=viewName;
    if(page&&data&&job)renderAssistant();
    for(const nav of document.querySelectorAll('[data-view]')){
      $(nav.dataset.view).hidden=nav.dataset.view!==view;
      nav.classList.toggle('active',nav.dataset.view===view);
    }
    if(view==='write')renderAnswers();
  }
  function updateJob(){
    if(running||writing||journey?.active())return msg('Wait until filling finishes to change context.');
    if(job.title===$('role').value.trim()&&job.company===$('employer').value.trim()&&job.description===$('description').value.trim()){
      compare(true);
      const status=el('p','Match refreshed · '+fit.keywords.length+' recognized terms. '+(job.description?'Your drafts were kept.':'Using the role title only. Profile fields work without a job description.'),'notice');
      status.setAttribute('role','status');$('scores').prepend(status);status.scrollIntoView({block:'nearest'});return;
    }
    job={...job,title:$('role').value.trim(),company:$('employer').value.trim(),description:$('description').value.trim()};
    job.policy=policyFor(page,job.description);job.restricted=job.policy.reason;
    changedJob=true;revisions.clear();drafts.clear();custom=[];request=null;classify();compare();render();
    const status=el('p','Match updated · '+(resume()?.label||'Add a résumé')+' · '+fit.keywords.length+' recognized terms. '+(job.description?'':'Using the role title only. '),'notice');
    status.setAttribute('role','status');$('scores').prepend(status);status.scrollIntoView({block:'nearest'});
    msg('Updated the comparison and reset drafts for this role.');
  }
  function adopt(state,first=false){
    if(!first&&page&&(page.id!==state.id||page.job.title!==state.job.title||page.job.company!==state.job.company)){
      drafts.clear();custom=[];request=null;changedJob=false;notes={};first=true;
    }
    if(!first&&page){
      for(const f of state.rows)if(page.rows.find(x=>x.id===f.id)?.signature!==f.signature)drafts.delete(f.id);
      if(request?.fields.some(f=>!f.custom&&state.rows.find(x=>x.id===f.id)?.signature!==f.signature))request=null;
    }
    const handoff=state.nativeCode&&(!page?.nativeCode||page.id!==state.id);
    if(agentBrief&&(agentBrief.key!==SAProgress.contextKey(tab?.url,state)||agentBrief.document!==state.id||
      agentBrief.req!==state.job.req||agentBrief.title!==state.job.title||agentBrief.company!==state.job.company))agentBrief=null;
    page=state;
    if(first||!changedJob){
      const description=state.job.description||(
        brief&&brief.id===state.id&&brief.title===state.job.title&&brief.company===state.job.company?brief.description:'');
      const combined=agentBrief?.detail&&!description.includes(agentBrief.detail)?[description,agentBrief.detail].filter(Boolean).join('\n'):description;
      job={...state.job,description:combined,restricted:state.restriction||SARules.restricted(state.job.description)};
      $('role').value=job.title;$('employer').value=job.company;$('description').value=job.description;
    }
    job.policy=policyFor(state,job.description);job.restricted=job.policy.reason;
    if(job.restricted){custom=[];drafts.clear();request=null;}
    if(job.policy.mode==='blocked'||first)revisions.clear();
    classify();
    if(first)compare();
    const loggedStage=data.queue.find(x=>sameRole(x.url)&&!['Saved','Filled'].includes(x.stage))?.stage;
    if(loggedStage&&!['Saved','Filled'].includes(loggedStage))page.blocked='Already marked '+loggedStage+' in the local log. Verify this application first.';
    if(handoff&&!demo&&!state.blocked&&data.prefs.quick)execute('prepareVerification').catch(()=>{});
    if(state.results)notes={...notes,...state.results};
    for(const f of fields)if((f.empty||!f.ours)&&notes[f.id]==='AI'){
      // A user-cleared answer can be generated again from the session cache.
      if(drafts.get(f.id)?.generated)drafts.delete(f.id);
      delete notes[f.id];
    }
    for(const f of fields)if(!f.uploading&&notes[f.id]==='Uploading…')notes[f.id]=f.empty?'Check upload on the page':'Selected locally';
    if(state.elapsed!=null)lastTiming=state.elapsed+' ms';
    render();
  }
  function reportProgress(){
    const stopped=journey&&!journey.active()&&$('wdControl').textContent==='Resume';
    if(page&&!demo&&data.prefs.agentProgress)SAProgress.publish(tab?.url,SAProgress.summary({...page,stopped},fields,unanswered,running||writing),page);
    else SAProgress.stop();
  }
  function render(){
    reportProgress();
    if(!demo&&!floating)SADock.button(tab,page,running||writing);
    if(floating)$('dismissFloat').disabled=running||writing;
    $('content').hidden=false;$('blank').hidden=true;
    $('company').textContent=job.company||page.host||'Practice page';
    const roles=page.job.roles||[],bundle=roles.length>1;
    $('positions').hidden=!bundle;
    $('title').textContent=bundle?roles.length+' roles · One application':job.title||'Application';
    if(bundle){
      const hasIntern=roles.some(x=>/Software Developer Intern.*Summer 2027/i.test(x))&&data.profile.education?.[0]?.degreeStatus==='Graduated';
      $('positions').querySelector('summary').textContent=hasIntern?'Check internship eligibility · '+roles.length+' roles':'View '+roles.length+' selected roles';
      const list=$('positions').querySelector('div');
      list.replaceChildren(...roles.map(x=>el('p',x)));
      if(hasIntern)list.prepend(el('p','The New York summer internship requires full-time degree enrollment. Check eligibility before submitting.','alert'));
    }
    $('journey').hidden=!page.flow||demo;
    if(page.flow){
      $('wdStep').textContent=page.flow.step||({posting:'Job posting',manual:'Apply manually',signin:'Sign in',create:'Create account',verification:'Verify email',challenge:'Security check',review:'Review',closed:'Unavailable'})[page.flow.kind]||'Workday';
      $('wdRole').textContent=[page.job.location,page.job.req&&'#'+page.job.req].filter(Boolean).join(' · ');
      $('wdControl').hidden=!journey||!!page.blocked||['closed','review'].includes(page.flow.kind);
    }
    $('postingInfo').textContent=[agentBrief&&!changedJob?'Agent context'+(agentBrief.source?' via '+agentBrief.source:''):'',page.job.location,page.job.req,page.job.legalEntity,changedJob?'Edited here':job.description?page.job.source||'Posting details':'No description found. Paste one below.'].filter(Boolean).join(' · ');
    $('verifyEmail').hidden=$('openMail').hidden=demo||!page.verification;
    $('focusCode').hidden=!page.nativeCode||!!page.blocked;
    $('codeHelp').textContent=page.nativeCode?'Select the Gmail code if Chrome suggests it. Otherwise, open the email below and enter it on the application.':'Check your inbox and finish verification on the job site.';
    if(page.verification&&page.host==='careers.oracle.com'&&data.prefs.quick)
      $('codeHelp').textContent='Select the Chrome suggestion or enter the six digits from Gmail. Stable will try Verify once when all boxes are filled.';
    const verifying=page.verification&&!fields.length;
    const notices=fields.filter(f=>!unanswered(f)&&['wdNotice','screenNotice','privacyPreference','screenIntelAccuracy','shawNotice'].includes(f.key));
    const box=$('beforeSubmit');
    box.hidden=!notices.length;
    box.replaceChildren(el('strong','Read before submitting'));
    for(const f of notices){
      const name=f.key==='screenNotice'?SARules.requiredNotice(f,page.host,page.job.company):'';
      box.append(button((name||f.question||f.label).slice(0,82)+' ↗',()=>execute('focus',{id:f.id})));
    }
    $('audit').hidden=demo||!page.likely||page.verification||!!page.blocked||!fields.length;
    const eligibleRun=!demo&&!page.flow&&page.likely&&!page.blocked&&!page.verification&&!job.restricted&&!!SAProgress.jobKey(pageUrl);
    $('walk').hidden=!walkRun&&(!eligibleRun||!page.rows.length);
    $('walk').disabled=!walkRun&&(running||writing);
    $('walk').textContent=walkRun?'Stop after this action':'Fill through review';
    $('reviewSend').hidden=!eligibleRun||!!walkRun||!/(?:greenhouse\.io|lever\.co)$/.test(page.host)||!page.rows.some(r=>r.type==='file');
    $('reviewSend').disabled=running||writing;
    $('audit').disabled=running||writing||!!journey?.active();
    $('contextInfo').hidden=demo||!page.likely||!!page.blocked||page.verification;
    $('contextInfo').textContent=changedJob?'Edited context':agentBrief?'Agent context':job.description?'View context':'Add context';
    $('useContext').hidden=demo||!page.likely||!!page.blocked||page.verification;
    $('useContext').disabled=$('contextInfo').disabled=running||writing||!!journey?.active();
    $('mode').textContent=demo?'PRACTICE':page.event?'EVENT':page.careerProfile?'PROFILE':'ON DEMAND';
    const pending=fields.filter(unanswered),complete=fields.filter(f=>!unanswered(f));
    const needsRef=page.job.mpi&&!referenceStatus(fields).complete;
    const invalid=fields.filter(f=>f.invalid||f.conflict);
    const progress=invalid.length?invalid.length+' invalid':page.flow?.errors?'Workday errors':page.job.mpi?(needsRef?'1 reference needed':'Review requirements'):pending.filter(f=>f.required).length+' required left';
    $('summary').textContent=page.verification||['verification','challenge'].includes(page.flow?.kind)?'Waiting for verification':page.flow&&!fields.length?(page.flow.kind==='review'?'Review your application':'Workday · '+(page.job.location||page.job.req)):complete.length+' of '+fields.length+' answered · '+progress;
    $('time').textContent=lastTiming;
    $('track').firstElementChild.style.width=(100*complete.length/(fields.length||1))+'%';
    const available=fields.filter(f=>f.reference&&unanswered(f));
    $('writeLabel').textContent=job.restricted?'My facts':'Answers';
    $('questions').textContent=(job.restricted?available.length:writable().length)||'';
    $('writerTools').hidden=!!job.restricted;
    $('showFacts').hidden=!job.restricted||!available.length;
    $('showFacts').textContent='See my facts for '+available.length+' question'+(available.length===1?'':'s')+' →';
    renderAssistant();
    $('method').value=method();$('method').disabled=demo||writing||!!page.blocked||!!job.restricted;
    $('follow').disabled=demo||!page.likely||!!page.blocked||!!(page.flow&&data.prefs.workdayRun);
    $('extra').hidden=!!(page.flow&&data.prefs.workdayRun);
    $('providerNote').textContent=job.restricted?'Personal writing only.':method()==='local'?'Drafts reuse your saved work examples. Review relevance before inserting.':
      (data.prefs.context==='all'?'Uses your profile, evidence and selected résumé text.':'Uses relevant work examples.')+' Check the job details and review every answer.';
    const manual=['manual','agy'].includes(method());
    $('batch').textContent=method()==='agy'?'Copy to Gemini ↗':'Copy batch';
    $('batch').hidden=$('import').hidden=!manual;
    const openAI=writable().filter(f=>!f.custom);
    if(!demo&&(direct()||manual)&&!job.restricted&&page.likely)openAI.push(...SASuggest.available(fields,data));
    if(!job.restricted)$('questions').textContent=fields.filter(f=>f.required&&unanswered(f)).length||'';
    $('advancedWriter').open=$('advancedWriter').open||(!direct()&&!!writable().length)||custom.length>0;
    $('fillAI').hidden=!direct()||!!job.restricted||!!page.blocked||!openAI.length;
    $('fillAI').disabled=running||writing;
    $('fillAI').textContent=writing?'Writing answers…':'✦ Fill all with AI · '+openAI.length;
    $('identity').hidden=data.prefs.fillSelfID||!fields.some(identityItem)||!!page.blocked;
    $('identity').disabled=running||writing;
    $('identity').title=[...new Set(fields.map(identityItem).filter(Boolean).map(i=>i.value))].join(' · ');
    $('draft').textContent=writing?'Drafting…':manual?'Draft locally':'Draft all';
    for(const k of ['draft','batch','read','add','insertAll'])$(k).disabled=writing||!!job.restricted||!!page.blocked;
    $('notice').classList.toggle('busy',running||writing);
    $('go').disabled=running||writing||!!page.blocked;$('go').textContent=writing?'Checking answers…':running?'Filling…':lastTiming?'Run autofill again':'Fill this page';
    $('undo').disabled=running||writing||!fields.some(f=>f.ours);
    $('scan').disabled=running||writing;
    const requiredLeft=pending.filter(f=>f.required).length;
    const badge=page.verification||page.blocked||invalid.length||page.flow?.errors||['challenge','verification','closed'].includes(page.flow?.kind)?'!':running||writing||pending.some(f=>f.uploading)?'…':requiredLeft?String(requiredLeft):page.job.mpi||!fields.length&&page.flow?.kind!=='review'?'…':'✓';
    if(floating&&badge!==prevCount){prevCount=badge;drawer('count',badge);}
    $('left').textContent=running?'Autofilling…':lastTiming?'Autofill results':'Application fields';
    $('remain').textContent=page.event?'Event registration':page.careerProfile?'Career profile':page.flow&&page.flow.kind!=='review'?'Workday · '+(page.flow.step||'In progress'):needsRef?'Add a referee’s name and email':requiredLeft?requiredLeft+' required left':'Review and submit yourself';
    $('next').hidden=!pending.some(f=>!f.uploading);
    $('findPeople').disabled=!job.company||demo;
    $('saveJob').textContent=logged?'Saved ✓':'Save job ＋';$('saveJob').disabled=demo||logged||!!page.blocked||!pageUrl;
    const warning=job.policy.mode==='grammar'?'Write your own answer. The employer permits grammar checks only.':
      job.restricted?'Write in your own words. AI drafting and editing are off. Saved facts still fill.':'';
    const mpiNotice=page.job.mpi?[fields.some(f=>f.duplicate)?'Review the duplicate bachelor’s degree in the master’s section.':'',
      needsRef?'Add one reference with a name and email.':'','The portal leaves individual requirements unmarked. Check the PDFs and availability.'].filter(Boolean).join(' '):'';
    msg(page.blocked||warning||mpiNotice||(!page.likely&&!demo?(page.rows.some(f=>f.contactGroup)?'General form. Quick fill uses only contact details and professional links.':'Check this page before filling.'):''),'rules');
    $('rules').title=job.policy.excerpt||'';
    SAPay.render($('payGuide'),{page,fields,busy:running||writing,scan:()=>execute('scan'),
      fill:pairs=>apply(pairs.map(({field,value})=>item(field,value,'salary')))});
    const handling=verifying||page.flow&&['signin','create','verification','challenge','review','closed','posting','manual'].includes(page.flow.kind);
    for(const e of [$('go').parentElement,$('left').parentElement,$('review'),$('resume').closest('.doc')])e.hidden=!!handling;
    const review=$('review');
    const closed=new Set([...review.querySelectorAll('details:not([open])')].map(x=>x.dataset.group));
    review.replaceChildren();
    for(const required of [true,false]){
      const group=fields.filter(f=>f.required===required);
      if(!group.length)continue;
      const name=required?'Required':page.job.mpi?'Other fields':'Optional';
      const section=el('details'),heading=el('summary',name);
      section.dataset.group=name;section.open=!closed.has(name);
      heading.append(el('span',group.filter(f=>!unanswered(f)).length+' of '+group.length+' filled'));
      section.append(heading);review.append(section);
      for(const f of group){
      const settled=!unanswered(f);
      const row=el('div','','field'+(settled?' complete':'')),focus=button(f.label.replace(/\s*\*$/,''),()=>execute('focus',{id:f.id}),'name');
      row.dataset.field=f.id;
      const icon=el('span',settled?'✓':'!','status');icon.setAttribute('aria-hidden','true');
      focus.setAttribute('aria-label',(settled?'Answered · ':'Needs review · ')+f.label);
      const help=f.profileMismatch?f.reason:f.aiCategory?'AI category: '+f.aiCategory+' (saved: '+f.value+')':f.screening?(settled?(notes[f.id]==='Selection made'?'Review · '+f.screening:'Check the selected answer'):'Saved answer · '+(f.key==='screenIntelAccuracy'?'Intel accuracy statement':f.value)+' · '+(notes[f.id]||f.screening)):
        f.wdSkills&&f.kind==='fact'&&notes[f.id]?.startsWith('Check skills')?notes[f.id]:f.wdUploaded?'Workday shows an uploaded file':f.uploading?'Uploading…':f.invalid&&!f.empty?'Check the value on the page':settled?
        (f.type==='file'?'File attached':notes[f.id]==='Profile match via AI'?'AI matched a saved fact':notes[f.id]==='Other selected'?'School absent from catalog · Other':notes[f.id]==='AI'&&drafts.get(f.id)?.inferred?'AI suggestion. Check the fit.':notes[f.id]==='AI'?'AI answer · check wording':''):
        notes[f.id]|| (f.saved?'Saved answer available':f.kind==='fact'?'Profile match':f.kind==='resume'?'Selected PDF':identityItem(f)?'Saved self-identification answer':'');
      focus.title=help||f.reason||'Go to this question';
      const guidance=guideFor(f);
      if(guidance?.warning&&!settled){
        icon.textContent=settled?'!':'✎';icon.style.background='#fff0ca';icon.style.color='#8d5606';
        focus.append(el('small',guidance.title));
      }else if(help)focus.append(el('small',help));
      else if(settled&&f.kind==='fact'&&notes[f.id]==='Selection made'&&['radio','select','combobox'].includes(f.type))focus.append(el('small',String(f.value).slice(0,110)));
      row.append(icon,focus);
      if(f.duplicate&&!running&&!writing&&!page.blocked)row.append(button('Clear duplicate',()=>clearDuplicate(f)));
      if(!page.blocked&&!running&&!writing&&f.contactToken&&f.kind==='fact'&&!f.ours&&['first','middle','last','email','phone','linkedin'].includes(f.key)){
        const restore=button('Restore',()=>apply([{...item(f),restoreContact:f.contactToken}]));
        restore.title='Replace this contact field with your saved value. Undo is available.';
        row.append(restore);
      }
      if(!page.blocked&&f.empty&&!running&&!writing&&!f.uploading){
        if(SAPay.isBase(f)&&SAPay.guide(page,fields))row.append(button('Pay guide',()=>SAPay.open($('payGuide'))));
        if(f.kind==='fact')row.append(button('Fill',()=>apply([item(f)])));
        else if(f.kind==='resume'||f.kind==='letter'&&f.type==='file'){
          const doc=f.kind==='resume'?resume():data.letterFile;
          if(doc?.data)row.append(button('Attach',()=>apply([item(f,null,f.key,doc)])));
          else row.append(button('Add PDF',()=>SADock.settings()));
        }else if(f.kind==='essay'||f.kind==='letter'){
          const has=drafts.get(f.id)?.text?.trim();
          row.append(direct()&&!has?button('✦ Generate with AI',()=>aiFill(f),'ai'):button(has?'Review':'Write',()=>{change('write');$('draft-'+f.id)?.focus();}));
        }else if(identityItem(f))row.append(button('Fill',()=>apply([identityItem(f)])));
        else if(direct()&&!job.restricted&&SASuggest.available([f],data).length)
          row.append(button('Match with AI',()=>aiFill(f),'ai'));
        else if(canLearn(f))row.append(button(f.saved?'Reuse':'Teach',()=>teach(f,row)));
      }
      if(!page.blocked&&f.reference&&!settled&&job.restricted&&!running){
        row.append(button('My facts',()=>openFacts(f),'factsButton'));
      }
      section.append(row);
      }
    }
    if(!pending.length)review.append(el('p',fields.length?'Check all answers and uploaded files on the page before submitting.':'No accessible fields yet. Open the form and rescan, or use Job fit on a posting.'));
    $('embeds').replaceChildren();
    for(const link of page.remote){
      const url=new URL(link);
      if(url.protocol==='https:')$('embeds').append(button('Open embedded form on '+url.hostname+' ↗',()=>chrome.tabs.create({url:link}),'link'));
    }
    if(view==='write')renderAnswers();
    if(!demo&&!running&&!writing)syncGuides();
  }
  async function clearDuplicate(f){
    adopt(await execute('clearDuplicate',{expected:f.duplicate}));
    msg('Check the master’s section. Undo restores the last autofill changes.');
  }
  function guideFor(f){
    if(page.blocked||!page.likely||!job?.policy)return;
    const mode=job.policy.mode,ref=f.reference;
    const g={id:f.id,signature:f.signature,warning:true,actions:[]};
    const l=SARules.normalize(f.label).replace(/[*.?\s]+$/,'');
    if(f.mpiKey==='ugrad-degree_type'&&f.academicValue&&f.kind==='fact'&&f.value.startsWith(f.academicValue+' in '))
      return {...g,title:'Include your subject',note:'The portal’s example includes a major. Check your degree wording.',actions:[['degreeMajor','Use '+f.value]]};
    if(f.duplicate)return {...g,title:'Bachelor’s degree repeated here',note:'Clear only the copied degree and university if you have no master’s degree.',actions:[['clearDuplicate','Clear duplicate'] ]};
    if(f.mpiKey?.startsWith('ref_')&&f.required&&f.empty&&f.mpiKey.endsWith('-name'))
      return {...g,title:'One reference needed',note:'Enter the name and email of someone who has agreed to be your referee.'};
    if(f.mpiKey==='time_periods'&&f.empty)return {...g,title:'Add your availability',note:'Use MM/YY - MM/YY for each period. Separate multiple periods with commas.'};
    if(f.mpiKey==='ugrad-major_gpa'&&f.empty)return {...g,title:'Major GPA is separate',note:'Only use an official GPA for courses in your major. Your overall GPA goes in the previous field.'};
    if(f.workday&&f.key==='phone'&&f.invalid&&!f.empty)
      return {...g,title:'Check the phone format',note:'Match Country Phone Code to your mobile number. Enter only national digits in Phone Number.'};
    if(f.workday&&f.key==='school'&&f.schoolLabel&&SARules.option([f.schoolLabel],f.value,'school')!==0)
      return {...g,title:'Check the selected university',note:'Remove the existing selection and run autofill again to search for '+f.value+'.'};
    if(f.workday&&f.empty&&f.key==='school'&&notes[f.id]==='Check selection')
      return {...g,title:'No confirmed school match',note:'Search for '+SAEducation.queries(f.value,'school').slice(0,2).join(' or ')+' and press Enter. Verify the campus before selecting.'};
    if(f.workday&&f.empty&&/which assessment you would prefer/.test(l))
      return {...g,title:'Choose your assessment',note:'Both cover maths, statistics and programming. Select the machine learning option if you want extra focus on ML.'};
    if(f.key==='school'&&f.schoolLabel&&SARules.option([f.schoolLabel],f.value,'school')!==0)
      return {...g,title:'University differs from your profile',note:'Selected '+f.schoolLabel+'. Your saved school is '+f.value+'.',actions:[['correctSchool','Use saved university']]};
    if(f.key==='extraEducation'&&/university|school/i.test(f.label))return {...g,title:'Extra education record',note:'Keep this row only for a separate qualification.',actions:page.rows.filter(x=>x.section==='Education'&&x.index===f.index).every(x=>x.empty)?[['removeBlankEducation','Remove empty record']]:[]};
    if(f.empty&&f.key==='review'&&/Optional pay range/.test(f.reason)&&/minExpectedSalary/.test(f.hint))return {...g,title:'Optional salary and bonus',note:page.job.multi?'One range covers all roles. Leave it open if locations or pay periods differ.':'Review the currency and posted base salary before filling.',actions:[['payGuide','View pay guide']]};
    if(f.profileMismatch)return {...g,title:f.reason,note:'Check this contact detail. Your current answer was preserved.'};
    if(f.conflict)return {...g,title:'Check country or phone code',note:'The selected value differs from your profile. Confirm it before continuing.'};
    if(f.key==='wdNotice'&&!f.empty)return {...g,title:'Read before submitting',note:SARules.workdayNotice(f)||'Review the agreement on this page.'};
    if(f.key==='screenIntelAccuracy')return {...g,title:'Check before continuing',note:'Verify the information and documents are true, accurate and up to date.'};
    if(f.key==='sponsorship'||f.key==='workRights'||f.key==='workRightsVisa'||f.key==='workRightsCitizen')return {...g,title:'Verify work location',note:page.job.multi?'The same saved answer applies to every selected role. Check the locations before submitting.':'Check your work rights and sponsorship needs for '+(page.job.location||page.job.title)+'.'};
    if(f.key==='shawNotice'&&f.empty)return {...g,title:'Review D. E. Shaw’s notice',note:'Read the privacy notice for the location before acknowledging the terms.',actions:[['shawNotice','I’ve read and accept the applicable notice']]};
    if(notes[f.id]==='Profile match via AI'&&!f.empty)return {...g,title:'Review AI match',note:'Matched to a saved profile detail. Check this answer before submitting.'};
    if(f.key==='llmExperience')return {...g,title:'Experience matched',note:'Based on your saved language model work. Check the exact question.'};
    if(f.key==='shawRecording')return {...g,title:'Review recording consent',note:'This preference is specific to D. E. Shaw interviews. You can change your choice here.'};
    if(f.section==='Education'&&f.empty&&/grade \(major\).*achieved/i.test(f.label))return {...g,title:'Major GPA is separate',note:'Major GPA covers courses in your subject. Your cumulative GPA includes all courses. Leave this blank unless your university reports a separate major GPA.'};
    if(f.section==='Education'&&f.empty&&/^honou?rs/i.test(f.label))return {...g,title:'Academic honors only',note:'Leave this blank unless your degree lists a distinction. Competitions belong under Awards.'};
    if(f.key==='shawNonCompete'||f.key==='shawEmployed'||f.key==='awards')return {...g,title:'Review saved answer',note:'Check this still matches your record.'};
    if(f.key==='privacyPreference'&&!f.empty)return {...g,title:'Review privacy agreement',note:'Check this selection before submitting. Change it on the form if needed.'};
    if(l==="please confirm that you have read and agree to canonical's recruitment privacy notice and privacy policy"&&
      page.host==='job-boards.greenhouse.io'&&/^https:\/\/job-boards\.greenhouse\.io\/canonical\/jobs\/\d+/.test(tab?.url)&&f.type==='combobox'){
      if(!f.empty)return;
      return {...g,title:'Privacy notice · your confirmation',note:'Read both links on this form before confirming.',actions:[['privacy','I’ve read and agree to both']]};
    }
    if(/agree to use only my own words|plagiarism.*disqualif/.test(l)&&f.empty&&page.host==='job-boards.greenhouse.io'&&tab?.url.includes('/canonical/jobs/')&&f.type==='combobox')
      return {...g,title:'Personal declaration',note:'Confirm only if you will use your own words throughout and follow the employer’s AI policy.',actions:[['ownWords','I agree to use only my own words']]};
    if(/agree to use only my own words|plagiarism.*disqualif/.test(l))
      return {...g,title:'Personal declaration',note:'Choose this yourself after checking the employer’s terms.'};
    if(ref?.topic==='interests')return {...g,title:'Review project preferences',note:'Keep only the options that interest you.',facts:ref.facts,heading:'Why these options?',expand:f.empty};
    if(f.type==='combobox'&&ref?.topic==='school'&&f.empty)
      return {...g,title:'Choose your subject ranking',note:'Overall grades and entrance ranks do not establish a subject ranking.'};
    if(f.key==='schoolAnswers'&&f.type==='textarea')return {...g,title:'Exam results only · add your own rationale',note:'For maths and your native language, give your mark out of the maximum and the exam board. If you chose a top percentage, say how you know it. If there was no subject rank, say so. Overall marks and JEE rank give context only.',facts:ref?.facts};
    if(f.key==='schoolAnswers'&&!f.empty)return {...g,title:'Review saved answer',note:'Check that this still fits your circumstances.'};
    if(f.workday&&f.empty&&f.required&&f.kind==='fact'&&!f.conflict&&!f.touched&&
       ['source','degree','wdLevel','screenEmployee','screenOtherWork','portfolio','x','linkedin','github'].includes(f.key))
      return {...g,title:'Saved profile match',note:'Fill this field without rerunning the whole page.',actions:[['fillFact','Fill this field']]};
    if(!f.prose&&!(mode!=='open'&&f.type==='textarea'&&ref&&f.kind!=='fact'))return;
    if(ref){g.facts=ref.facts.slice(0,5);g.heading=ref.title;g.expand=f.empty&&mode!=='open';}
    if(mode==='blocked'){
      g.title='Write this yourself';
      g.note='AI writing is restricted. No permission for AI proofreading was found.';
    }else if(mode==='grammar'){
      g.title='Your words · grammar only';g.note='Write your draft here first. Only proofreading is available.';
      if(direct()&&f.prose&&!disabled('essay'))g.actions.push(['grammar','Check grammar']);
    }else{
      g.title=notes[f.id]==='AI'?'AI draft · verify facts':f.empty?'Draft assistance':'Review your answer';
      g.warning=notes[f.id]==='AI'||!!drafts.get(f.id)?.notes?.length;
      g.note=g.warning?(drafts.get(f.id)?.notes?.join(' ')||'Check the wording before you submit.'):'No writing restriction detected. Check the employer’s instructions.';
      const draft=drafts.get(f.id);
      if(notes[f.id]==='AI'&&draft?.inferred){
        g.title='Suggested answer. Does it sound like you?';
        const names=draft.sources.map(id=>data.stories.find(s=>s.id===id)?.title||id);
        g.note='Based on '+names.join(' and ')+'. Edit anything you would say differently.';
      }
      if(f.empty&&notes[f.id]==='Add your own details'){
        g.warning=true;g.title='Add your own details';
        g.note='No supported answer was available. Write a rough draft here to get help editing it.';
      }
      if(direct()&&!disabled(f.key)){
        if(f.empty)g.actions.push(['generate','Draft with AI']);
        g.actions.push(['grammar','Check grammar'],['refine','Improve my draft']);
      }
    }
    return g;
  }
  async function syncGuides(){
    const guides=data.prefs.inline===false?[]:fields.map(guideFor).filter(Boolean);
    const key=page.id+JSON.stringify(guides);
    if(key===guideKey)return;
    const version=++guideSeq;
    try{await execute('guides',{guides});if(version===guideSeq)guideKey=key;}catch{}
  }
  let handlingField=false;
  async function fieldAction(m){
    for(let i=0;handlingField&&!writing&&i<20;i++)await new Promise(resolve=>setTimeout(resolve,30));
    if(handlingField)return {message:'Finish the previous edit first.'};
    handlingField=true;
    try{
      // A short dependent-field pass may be completing as the user clicks.
      for(let i=0;running&&i<24;i++)await new Promise(resolve=>setTimeout(resolve,50));
      if(m.document!==page?.id)throw Error('The form changed. Reopen Stable Autofill.');
      return await handleFieldAction(m);
    }finally{handlingField=false;}
  }
  async function revisionKey(state){
    const context=[pageUrl,page.flow?.step,page.flow?.req,job.title,job.company,job.description,job.location,
      state.profile,state.prefs,state.stories];
    const bytes=new TextEncoder().encode(JSON.stringify(context));
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).join('.');
  }
  async function handleFieldAction(m){
    if(writing||running||page.blocked)return {message:'Wait for autofill to finish.'};
    const before=page,version=epoch;
    const fresh=await execute('scan');
    if(version!==epoch||m.document!==fresh.id||fresh.job.title!==before.job.title||fresh.job.company!==before.job.company||fresh.blocked)throw Error('This page changed. Reopen Stable Autofill.');
    adopt(fresh);
    const f=fields.find(r=>r.id===m.id&&r.signature===m.signature),guide=f&&guideFor(f);
    if(!guide||data.prefs.inline===false)throw Error('Recheck this field.');
    if(m.action==='apply'){
      const rev=revisions.get(m.id);revisions.delete(m.id);
      if(!rev||rev.document!==m.document||rev.signature!==f.signature||!guide.actions.some(a=>a[0]===rev.mode))throw Error('The suggestion expired. Check again.');
      if(rev.contextKey!==await revisionKey(await config()))throw Error('Profile or job changed. Check again.');
      adopt(await execute('replaceDraft',{...rev,id:f.id}));
      return {message:'Edited. Use Undo in Stable Autofill to restore the original.'};
    }
    if(!guide.actions.some(a=>a[0]===m.action))throw Error('This action is unavailable for this question.');
    if(m.action==='fillFact'){
      await apply([item(f)]);
      return {message:'Check the selected value on the form.'};
    }
    if(m.action==='payGuide'){drawer('expand');change('fill');SAPay.open($('payGuide'));return {message:'Pay guide opened in Stable Autofill.'};}
    if(m.action==='degreeMajor'){
      await apply([{...item(f),degreeBefore:f.academicValue}]);
      return {message:'Check the degree and major on the form.'};
    }
    if(m.action==='clearDuplicate'){await clearDuplicate(f);return {message:'Check the master’s section.'};}
    if(m.action==='removeBlankEducation'){
      const state=await execute('removeBlankEducation',{id:f.id,signature:f.signature});
      adopt(state);return {message:state.rows.some(r=>r.id===f.id)?'Check this record on the page.':'Removed the empty row.'};
    }
    if(m.action==='ownWords'){
      await apply([item(f,'Yes','declaration')]);
      return {message:fields.find(x=>x.id===m.id)?.empty?'Choose your confirmation from the form.':'Confirmed.'};
    }
    if(m.action==='correctSchool'){
      await apply([{...item(f),correctSchool:true,before:f.schoolLabel}]);
      const now=fields.find(x=>x.id===m.id);
      return {message:now?.schoolLabel&&SARules.option([now.schoolLabel],f.value,'school')===0?'University corrected.':'Check the university manually. No verified match was found.'};
    }
    if(m.action==='shawNotice'){
      await apply([item(f,'yes','shawNotice')]);
      return {message:fields.find(x=>x.id===m.id)?.empty?'Check this box on the form.':'Acknowledged.'};
    }
    if(m.action==='privacy'){
      await apply([item(f,'Acknowledge/Confirm','privacy')]);
      return {message:fields.find(r=>r.id===m.id)?.empty?'Select the acknowledgement on the page.':'Confirmed.'};
    }
    const directions=typeof m.directions==='string'?m.directions.trim().slice(0,600):'';
    if(m.action==='generate'){
      await aiFill({...f,directions});
      const saved=drafts.get(f.id);
      if(!fields.find(x=>x.id===f.id)?.empty)return {message:'AI draft inserted. Verify each claim.'};
      return {message:saved?.notes?.join(' ')||'Add your own details first. No supported answer was available.',preview:saved?.text};
    }
    const mode=m.action;
    if(!direct()||!f.prose||!['grammar','refine'].includes(mode))throw Error('Check your writer settings.');
    revisions.delete(m.id);
    const original=await execute('readDraft',{id:f.id,signature:f.signature,mode});
    const bound=await revisionKey(data);
    const req=SAWrite.revise({...f,directions},original,job,data,resume(),mode,$('style').value);
    writing=true;render();
    try{
      const result=(await modelBatch(req,method())).get(f.id);
      const live=await config();
      if(bound!==await revisionKey(live))throw Error('Profile or job changed. Try the edit again.');
      if(!result||result.text.trim()===original.trim())return {message:'No verified changes suggested.'};
      if(version!==epoch||page?.id!==m.document||original!==await execute('readDraft',{id:f.id,signature:f.signature,mode}))throw Error('Your text changed. Check again.');
      const canApply=!result.notes.length;
      if(canApply)revisions.set(f.id,{contextKey:bound,document:m.document,signature:f.signature,mode,before:original,text:result.text});
      return {message:canApply?'Preview · your original is still on the form.':result.notes.join(' '),preview:result.text,canApply};
    }finally{writing=false;if(page)render();}
  }
  // Only new controls from this step can trigger a follow-up model request.
  async function fillNewQuestions(added,before){
    if(demo||!data.prefs.aiOnFill||!direct()||!page?.likely||page.blocked||job.restricted||
       page.verification||page.id!==before.id||page.job.title!==before.job.title||
       page.job.company!==before.job.company||page.flow?.step!==before.flow?.step||
       page.flow?.req!==before.flow?.req)return false;
    const scope=new Set(added.map(fieldId));
    const inside=f=>scope.has(fieldId(f));
    await matchChoiceGroups(scope);
    if(!writable().some(f=>inside(f)&&!f.custom&&!drafts.get(f.id)?.text?.trim())&&
       !SASuggest.available(fields.filter(inside),data).length)return false;
    await aiFill(null,scope);
    return true;
  }
  let deferredReveal;
  function startFollow(state){
    deferredReveal=null;
    followBudget=3;followDeadline=Date.now()+30000;
    followKnown.clear();
    for(const f of state.rows)followKnown.add(fieldId(f));
  }
  async function checkRevealed(documentId){
    if(page?.id!==documentId||page.blocked||!page.likely)return;
    if(writing&&followBudget>0&&Date.now()<followDeadline&&aiPending){deferredReveal=documentId;return;}
    if(running||writing||handlingField){
      if(Date.now()<followDeadline)followTimer=setTimeout(()=>checkRevealed(documentId).catch(()=>{}),240);
      return;
    }
    const old=page,known=followBudget>0&&Date.now()<=followDeadline?followKnown:new Set(old.rows.map(fieldId)),fresh=await execute('scan');
    if(handlingField||writing||running||old!==page){
      if(Date.now()<followDeadline)followTimer=setTimeout(()=>checkRevealed(documentId).catch(()=>{}),240);
      return;
    }
    if(fresh.id!==documentId||fresh.job.title!==old.job.title||fresh.job.company!==old.job.company||fresh.job.req!==old.job.req||fresh.flow?.step!==old.flow?.step||fresh.flow?.req!==old.flow?.req||fresh.verification||fresh.blocked||!fresh.likely)return;
    const added=fresh.rows.filter(f=>!known.has(fieldId(f)));
    if(!added.length)return;
    for(const f of added)followKnown.add(fieldId(f));
    adopt(fresh);
    if(followBudget<=0||Date.now()>followDeadline)return;
    const items=fields.filter(f=>f.empty&&!f.touched&&added.some(a=>a.id===f.id)).map(f=>f.kind==='fact'?item(f):data.prefs.fillSelfID&&identityItem(f)).filter(Boolean);
    // Passive option updates and decorative controls must not spend a follow-up pass.
    const pending=fields.filter(f=>f.empty&&!f.touched&&added.some(a=>a.id===f.id));
    if(!items.length&&!pending.some(f=>f.prose)&&!SASuggest.available(pending,data).length)return;
    --followBudget;
    if(items.length)await apply(items,true);
    await fillNewQuestions(added,old);
  }
  async function remember(f,val){
    if(demo)return msg('Practice answers are not stored.');
    if(!canLearn(f)||!val.trim()||val.length>4000||/\b(?:\d[ -]?){13,19}\b/.test(val))throw Error('This answer cannot be saved.');
    const key=memKey(f),memory=(await store.get('memory')).memory||[];
    data.memory=[{key,label:f.label,value:val.trim(),host:page.host},...memory.filter(x=>x.key!==key)].slice(0,250);
    await store.set({memory:data.memory});msg('Saved for this site, employer and exact question.');classify();
  }
  function teach(f,row){
    const box=el('div','','answer'),v=el('textarea');v.value=f.saved||'';v.rows=3;
    box.append(el('b',f.label),v,el('small','Only save a stable, non-sensitive answer for this employer.'),
      button('Save and fill',async()=>{await remember(f,v.value);await apply([item(f,v.value,'memory')]);}),button('Cancel',render));
    row.replaceWith(box);v.focus();
  }
  async function log(stage,count=0){
    if(demo||!pageUrl||!job.title||page.blocked||stage==='Filled'&&!page.likely)return;
    await navigator.locks.request('stable-autofill-queue',async()=>{
      const q=(await store.get('queue')).queue||[];
      let row=q.find(r=>sameRole(r.url));
      if(!row){row={id:crypto.randomUUID(),title:job.title,company:job.company,url:pageUrl,stage,notes:'',count:0,resume:''};q.unshift(row);}
      if(['Saved','Filled'].includes(row.stage)){
        if(stage==='Filled')row.stage=stage;
        if(page.flow){row.company=job.company;row.title=job.title;}
        else {row.company||=job.company;row.title||=job.title;}
        row.count=Math.max(row.count||0,count);row.updated=Date.now();
        if(lastDoc)row.resume=lastDoc;
        await store.set({queue:q});
      }
      logged=true;$('saveJob').textContent='Saved ✓';$('saveJob').disabled=true;
    });
  }
  async function apply(items,follow=false){
    if(!items.length||running||page.blocked)return;
    if(!follow)startFollow(page);
    else if(followBudget>0)followDeadline=Date.now()+30000;
    const activeRun=epoch;
    const queue=demo?[]:((await store.get('queue')).queue||[]);
    const prior=queue.find(q=>sameRole(q.url)&&!['Saved','Filled'].includes(q.stage));
    if(prior&&!['Saved','Filled'].includes(prior.stage))throw Error('Already marked '+prior.stage+'. Check the application log.');
    if(activeRun!==epoch||running)return;
    running=true;render();msg('Detected '+fields.length+' fields · Filling '+items.length+' matches…');
    try{
      const state=await execute('fill',{items,progress:true});
      const newlyVisible=state.rows.filter(r=>!page.rows.some(p=>p.id===r.id));
      // Leave new controls eligible for the bounded observer pass. A synchronous
      // reveal can already be in this scan before the observer message arrives.
      // A profile fact can reveal a dependent field. Only make one bounded follow-up pass.
      if(newlyVisible.length&&page.likely&&state.likely&&!state.blocked&&items.some(i=>!['essay','letter','memory'].includes(i.key))){
        const extra=[];
        for(const f of newlyVisible.filter(f=>f.empty&&!f.touched)){
          const choice=data.prefs.fillSelfID&&identityItem(f);
          if(choice){extra.push(choice);continue;}
          const match=fieldMatch(f,state.rows);
          if(match.kind==='fact'&&!disabled(match.key)&&!(match.key!=='wdLevel'&&items.some(i=>i.key===match.key&&page.rows.some(r=>r.id===i.id&&r.section===f.section&&r.index===f.index))))extra.push(item({...f,...match}));
        }
        if(extra.length){
          const second=await execute('fill',{items:extra});
          state.rows=second.rows;state.restriction=second.restriction;state.blocked=second.blocked;Object.assign(state.results,second.results);state.elapsed+=second.elapsed;
          items.push(...extra);
        }
      }
      if(activeRun!==epoch)return;
      const count=Object.values(state.results).filter(s=>['Filled','Selected locally','Selection made','Other selected'].includes(s)).length;
      if(items.some(i=>i.key==='resume'&&state.results[i.id]==='Selected locally'))lastDoc=resume()?.label;
      adopt(state);
      for(const entry of items)if(entry.matched&&['Filled','Selection made'].includes(state.results[entry.id]))notes[entry.id]='Profile match via AI';
      for(const entry of items)if(entry.generated&&state.results[entry.id]==='Filled')notes[entry.id]='AI';
      const screen=items.some(i=>i.key?.startsWith('screen')||i.key==='workRightsVisa');
      msg(count+' filled'+(items.length>count?' · '+(items.length-count)+' to verify':'')+'. '+(items.some(i=>i.doc)?'Check uploaded files on the page.':screen?'Review the saved answers before continuing.':'Existing answers kept.'));
      if(count&&data.prefs.log&&!page.event&&!page.careerProfile)await log('Filled',fields.filter(f=>!unanswered(f)).length);
    }finally{running=false;if(page)render();}
  }
  function websiteTarget(state){
    return state.rows.filter(f=>f.wdWebsite&&!f.empty).length+missingWebsites(state.rows).length;
  }
  async function matchChoiceGroups(scope){
    if(demo||!page.likely||!direct()||!data.prefs.aiOnFill||job.restricted||page.blocked)return;
    const version=epoch,provider=method(),model=codexModel(),snapshot=page;
    for(const f of fields.filter(f=>(!scope||scope.has(fieldId(f)))&&['degree','major','degreeStatus','wdLevel'].includes(f.key)&&f.kind==='fact'&&f.required&&(f.empty||f.selectedGroup)&&!f.touched&&(f.choiceMenu||f.options?.length)&&!f.aiCategory)){
      const group=SAEducation.category(f.choiceMenu||f.options,f.value,f.key);
      if(!group)continue;
      writing=true;render();msg('Checking '+f.label+' choices with AI…');
      let reply;
      try{reply=await SAWrite.generate(group.request,provider,model);}
      catch{msg('AI could not check this menu. Review the choices on the form.');return;}
      finally{writing=false;render();}
      if(reply.get(group.level)?.text!==group.choice||version!==epoch||provider!==method()||model!==codexModel()||
         snapshot.id!==page.id||!data.prefs.aiOnFill||journey&&data.prefs.workdayRun&&!journey.active())return;
      const current=await execute('scan'),live=await config();
      if(version!==epoch||current.id!==snapshot.id||current.flow?.step!==snapshot.flow?.step||current.flow?.req!==snapshot.flow?.req||
         current.job.title!==snapshot.job.title||current.job.company!==snapshot.job.company||current.job.req!==snapshot.job.req||current.verification||
         JSON.stringify([live.profile,live.prefs])!==JSON.stringify([data.profile,data.prefs]))return;
      adopt(current);
      const target=fields.find(x=>x.id===f.id&&x.signature===f.signature&&x.key===f.key&&x.empty===f.empty&&!x.touched&&x.value===f.value&&
        JSON.stringify(x.choiceMenu||x.options)===JSON.stringify(f.choiceMenu||f.options));
      if(!target||job.restricted||page.blocked)return;
      if(target.empty)await apply([item(target,group.choice,'choiceGroup')],!!scope);
      else if(target.selectedGroup===group.choice){
        notes[target.id]='AI verified category: '+group.choice;
        target.aiCategory=group.choice;render();
      }
    }
  }
  let auditTimer;
  const contact=f=>f.kind==='fact'&&!f.section&&['first','middle','last','email','linkedin','phone','postalStreet','postalStreet2','postalCode'].includes(f.key)&&
    ['text','email','url','tel'].includes(f.type)&&typeof f.value==='string'&&f.value.trim()&&!disabled(f.key);
  async function auditPage(retry=false,written=new Set(),rescan=true){
    if(!page||running||writing||page.blocked||page.verification||!page.likely||journey?.active())return;
    const before=page,profile=data,contacts=fields.filter(contact).map(f=>item(f));

    const state=await execute('audit',{contacts});
    if(rescan&&before!==page&&before.id===page?.id&&profile===data&&before.job.title===page.job.title&&before.job.company===page.job.company&&before.job.req===page.job.req&&before.flow?.step===page.flow?.step)
      return auditPage(retry,written,false);
    if(before!==page||running||writing||profile!==data||state.id!==before.id||state.job.title!==before.job.title||
       state.job.company!==before.job.company||state.job.req!==before.job.req||state.flow?.step!==before.flow?.step)return;
    adopt(state);
    if(page.blocked||page.verification||!page.likely)return;
    if(retry&&!page.flow&&!job.restricted){
      const lost=fields.filter(f=>contact(f)&&written.has(fieldId(f))&&f.empty&&!f.touched&&
        contacts.some(c=>c.id===f.id&&c.key===f.key&&c.value===f.value));
      if(lost.length){
        await apply(lost.map(f=>({...item(f),retryLost:true})),true);
        return auditPage(false);
      }
    }
    const issues=fields.filter(f=>f.invalid||f.conflict||f.uploading||f.required&&unanswered(f));
    if(issues.length)msg('Check '+issues.length+' field'+(issues.length===1?'':'s')+' - '+issues[0].label);
    else if(!retry)msg(fields.length?'Visible fields checked. Review the answers and attachments.':'No editable fields detected. Review the page.');
  }
  async function quickFill(automatic){
    if(page.verification&&!page.rows.length)return;
    if(page.likely){
      await bulk(automatic);
      if(!demo&&page?.likely&&!page.flow&&!page.blocked&&!page.verification){
        clearTimeout(auditTimer);
        const version=epoch,documentId=page.id,source=page.job;
        const written=new Set(fields.filter(f=>contact(f)&&!f.touched&&(f.ours||f.empty)).map(fieldId));
        auditTimer=setTimeout(()=>{
          if(version===epoch&&page?.id===documentId&&page.job.title===source.title&&page.job.company===source.company&&page.job.req===source.req)auditPage(true,written).catch(()=>{});
        },1500);
      }
      return;
    }
    if(job.restricted||page.blocked)return;
    const contacts=SAFacts.contactFields(fields);
    if(contacts.length)await apply(contacts.map(f=>item(f)));
  }
  async function bulk(automatic=false){
    if(!page||page.blocked||running||writing)return;
    if((page.host==='apply.deshaw.com'||page.expansion?.length)&&page.likely&&!page.blocked){
      const education=data.profile.education?.filter(x=>x.school&&x.degree).length||0;
      const jobs=data.profile.jobs?.filter(x=>x.employer&&x.title).length||0;
      const expanded=await execute('expand',{...workdayRecords(page),education:disabled('school')?0:education,jobs:disabled('employer')?0:jobs});
      if(expanded.id!==page.id||expanded.blocked||expanded.job.title!==page.job.title)return msg('Application changed. Check this page.');
      adopt(expanded);
    }
    if(page.likely&&!page.verification)startFollow(page);
    const plan=[];
    // Correct only the known catalog collision, never an unrelated university.
    for(const f of fields.filter(f=>!f.empty&&f.kind==='fact')){
      if(f.key==='degree'&&f.required&&f.selectedGroup&&!f.choiceMenu&&!f.touched&&direct()&&data.prefs.aiOnFill&&!job.restricted)
        plan.push(item(f,'','inspectDegree'));
      if(f.workday&&f.invalid&&!f.touched&&['text','textarea'].includes(f.type)&&['notice','expectedCTC','description'].includes(f.key))
        plan.push({...item(f),commitAgain:true});
      if(f.wdSocialUrl&&f.key==='x'&&!f.touched)plan.push({...item(f),repairHandle:true});
      if(f.key==='wdSkills'&&(!automatic||!f.touched))plan.push(item(f));
      if(page.host==='apply.deshaw.com'&&f.key==='school'&&f.index===0&&
         /^Indian Institute of Science (?:&|and) Management Ranchi\b/i.test(f.schoolLabel||'')&&
         SAEducation.option(['IIT (ISM) Dhanbad'],f.value,'school')===0)
        plan.push({...item(f),correctSchool:true,before:f.schoolLabel});
      if(f.key==='phone'&&f.wdNumber&&data.profile.dial&&f.wdNumber===data.profile.dial+f.value&&
        fields.some(r=>/^country phone code\b/i.test(r.label)&&(r.empty&&r.kind==='fact'||SARules.option([r.dialLabel||''],data.profile.dial,'dial')===0)))
        plan.push({...item(f),localPhone:true,dial:data.profile.dial});
      if(f.key==='phone'&&f.phoneCheck&&f.value.startsWith('+')&&data.profile.dial)
        plan.push({...item(f),repair:true,dial:data.profile.dial});
    }
    const attachments=fields.filter(f=>f.kind==='resume'&&f.empty);
    for(const f of fields.filter(f=>f.empty)){
      const retry=!automatic&&!['privacyPreference','interests','shawRecording'].includes(f.key)&&f.type!=='checkbox';
      if(f.kind==='fact'&&(!f.touched||retry))plan.push(item(f));
      else if(!f.touched&&data.prefs.fillSelfID&&identityItem(f))plan.push(identityItem(f));
      else if((!f.touched||retry)&&f.saved&&f.kind==='unknown')plan.push(item(f,f.saved,'memory'));
      else if(f.kind==='resume'&&data.prefs.attach&&resume()?.data&&attachments.length===1&&
        (!automatic||page.profile||page.flow?.kind==='step'||/software|engineer|research|quant|trading|developer|machine learning|scientist|fellow|analyst|intern/i.test(job.title)))plan.push(item(f,null,'resume',resume()));
    }

    // Manual chat users can reuse earlier matches without opening another chat.
    if(!demo&&page.likely&&!job.restricted&&['manual','agy'].includes(method())){
      const snapshot=page,settings=data;
      const candidates=SASuggest.available(fields,data);
      const {hits}=await SASuggest.lookup(candidates,store);
      if(page!==snapshot||data!==settings)return;
      for(const f of candidates){
        const hit=hits.get(f.id);
        if(hit&&!plan.some(i=>i.id===f.id))plan.push({...item(f,hit.text,hit.record),matched:true});
      }
    }
    const order=i=>i.key==='wdSkills'?3:i.localPhone?2:i.key==='wdEnglish'?-1:0;
    if(plan.length)await apply(plan.sort((a,b)=>order(a)-order(b)));
    else {
      const invalid=fields.find(f=>f.invalid&&!f.empty);
      const needed=fields.filter(f=>f.required&&unanswered(f));
      msg(invalid?'Check '+invalid.label+'. The form flagged this answer.':
        fields.some(f=>f.uploading)?'Upload in progress. Check the file on the page.':
        needed.length?'Review '+needed.length+' required field'+(needed.length===1?'':'s')+' below. Start with '+needed[0].label+'.':
        fields.some(f=>f.wdUploaded)?'Workday already shows an uploaded file. Check the filename before continuing.':
        fields.some(unanswered)?'Existing answers kept. Check the remaining fields below.':'All detected fields have answers. Review them on the page.');
    }
    await matchChoiceGroups();
    if(!demo&&page?.likely&&!page.blocked&&direct()&&!job.restricted&&(writable().some(f=>!f.custom&&!drafts.get(f.id)?.text?.trim())||data.prefs.aiOnFill&&SASuggest.available(fields,data).length)){
      if(data.prefs.aiOnFill)await aiFill();
      else if(automatic&&data.prefs.autoDraft)await makeDrafts();
    }
  }
  function openFacts(f){
    change('write');
    const card=document.getElementById('facts-'+f.id);
    if(card){
      card.open=true;card.scrollIntoView({block:'start'});
      card.querySelector('button')?.focus({preventScroll:true});
    }
    return execute('focus',{id:f.id});
  }
  function showReferences(){
    const box=$('references'),list=fields.filter(f=>f.reference&&!page.blocked);
    const expanded=new Set([...box.querySelectorAll('details[open]')].map(d=>d.id));
    const known=new Set([...box.querySelectorAll('details')].map(d=>d.id));
    box.replaceChildren();box.hidden=!job.restricted&&(!list.length||direct());
    if(box.hidden)return;
    box.append(el('h2','My facts'),el('p',list.length?'From your saved records. Choose a question to jump to the form and write in your own words.':'No matching notes here. You can add factual records in Settings.'));
    const first=list.find(unanswered);
    for(const f of list){
      const ref=f.reference,card=el('details','','refCard'),summary=el('summary'),ul=el('ul');
      card.id='facts-'+f.id;
      card.open=expanded.has(card.id)||(!known.has(card.id)&&f===first&&!!job.restricted);
      const heading=ref.topic==='school'&&/mathematics/i.test(f.label)?'High school mathematics':ref.topic==='school'&&/native language/i.test(f.label)?'Native language at school':ref.title;
      summary.append(el('span',heading),el('small',unanswered(f)?f.required?'Required':'Optional':'Answered'));
      for(const line of ref.facts)ul.append(el('li',line));
      const label=f.label.replace(/\s*\*$/,'');
      const question=el('div',label,'refQuestion');
      card.append(summary,question,ul,button('Go to field ↗',()=>execute('focus',{id:f.id}),'goField'));
      if(ref.topic==='school'&&f.type==='combobox')card.append(el('small','Use a subject ranking only if you know it. Overall marks and test ranks are separate.'));
      if(ref.topic==='work')card.append(el('small','Check which roles count under the employer’s instructions.'));
      box.append(card);
    }
  }
  function renderAnswers(){
    const box=$('answers');box.replaceChildren();
    showReferences();
    if(job.restricted)return;
    const list=writable();
    $('insertAll').hidden=!list.some(f=>!f.custom&&(!direct()||drafts.get(f.id)?.text));
    const remaining=fields.filter(unanswered);
    const count=remaining.filter(f=>f.required).length;
    const generated=fields.filter(f=>!unanswered(f)&&notes[f.id]==='AI').length;
    $('answerStatus').textContent=(count?count+' required left. ':'All detected required fields have answers. ')+
      (generated?generated+' written with AI. ':'')+'Select a question to check it on the form.';
    $('answerRun').disabled=writing||running||!!page.blocked;
    $('answerRun').textContent=writing?'Checking answers…':running?'Filling…':remaining.length?(direct()&&!data.prefs.aiOnFill&&!$('fillAI').hidden?'Fill with AI':'Fill remaining answers'):'Check form again';
    const links=$('answerList');
    links.replaceChildren();
    for(const f of [...fields].sort((a,b)=>reviewPriority(a)-reviewPriority(b))){
      const row=button(f.question||f.label,()=>execute('focus',{id:f.id}));
      const info=unanswered(f)?(f.required?'Required':'Optional')+' · '+(notes[f.id]||f.reason||(f.type==='file'?'Choose file':'Check on form')):
        notes[f.id]==='AI'&&drafts.get(f.id)?.inferred?'AI suggestion. Check the fit.':notes[f.id]==='AI'?'AI · Review wording':notes[f.id]==='Profile match via AI'?'AI · Saved detail':f.key==='screenNotice'?'Checked · Read terms':
        f.kind==='fact'&&notes[f.id]==='Selection made'?'Selected · '+String(f.value).slice(0,100):'Answered';
      row.append(el('small',info));links.append(row);
    }
    for(const f of list){
      if(direct()&&!f.custom&&!drafts.get(f.id)?.text)continue;
      const saved=drafts.get(f.id)||{text:f.saved||(f.kind==='letter'&&(!data.letterJob||data.letterJob.title===job.title&&data.letterJob.company===job.company)?data.letter:'')||'',sources:[],notes:[]};
      drafts.set(f.id,saved);
      const a=el('div','','answer'),label=el('label'),ok=el('input'),area=el('textarea'),sub=el('small'),warning=el('div','','alert');
      ok.type='checkbox';ok.checked=!!saved.reviewed;ok.hidden=!!f.custom;
      ok.onchange=()=>saved.reviewed=ok.checked;
      label.append(ok,el('span',f.label));label.title='Check after reviewing to include in the batch';
      area.rows=6;area.id='draft-'+f.id;area.value=saved.text;area.setAttribute('aria-label',f.label);
      area.placeholder='Draft from your experience or type your own answer.';
      const count=()=>{
        const {count:words,bounds,characters}=SAWrite.wordCheck(f,area.value);
        const range=b=>b?.min&&b.max!=null?' ('+b.min+'–'+b.max+')':b?.max!=null?' / '+b.max:b?.min?' (min '+b.min+')':'';
        sub.textContent=words+range(bounds)+' words | '+area.value.length+range(characters)+' characters'+(saved.sources?.length?' · '+saved.sources.join(', '):'');};
      area.oninput=()=>{
        saved.text=area.value;saved.edited=true;saved.reviewed=ok.checked=false;count();
        saved.notes=[...SAStudio.check(area.value,data.stories),SAWrite.wordCheck(f,area.value.trim()).warning].filter(Boolean);
        warning.textContent=saved.notes.join(' ');
      };
      count();warning.textContent=saved.notes?.join(' ')||'';
      const bar=el('div','','actions');
      if(!f.custom)bar.append(button('Insert',()=>apply([answerItem(f)]),'primary'));
      bar.append(button('Tidy text',()=>{
        if(job.restricted||page.blocked)return;
        const original=area.value,tidied=SAFacts.tidy(original);
        if(!original.trim()||original===tidied)return msg('No simple spacing, repetition or capitalization fixes found.');
        area.value=tidied;area.oninput();msg('Applied local copy edits to your draft. Check the wording before inserting.');
        const undo=button('Undo edits',()=>{if(area.value===tidied){area.value=original;area.oninput();}undo.remove();});
        bar.append(undo);area.addEventListener('input',()=>undo.remove(),{once:true});
      }));
      bar.append(button('Copy',()=>copy(area.value)));
      if(canLearn(f)&&!f.custom)bar.append(button('Remember',()=>remember(f,area.value)));
      if(f.custom)bar.append(button('Remove',()=>{custom=custom.filter(x=>x.id!==f.id);drafts.delete(f.id);request=null;render();}));
      a.append(label,area,sub,warning,bar);
      if(saved.sources?.length){
        const details=el('details');details.append(el('summary','See evidence'));
        for(const story of data.stories.filter(s=>saved.sources.includes(s.id))) details.append(el('p',story.title+' · '+story.text));
        a.append(details);
      }
      box.append(a);
    }
  }
  function answerItem(f){
    const v=drafts.get(f.id)?.text?.trim();
    const warning=SAWrite.wordCheck(f,v||'').warning;
    if(!v||warning)throw Error((warning||'Enter an answer.')+' Check '+f.label);
    if(job.restricted||page.blocked)throw Error('Manual writing required.');
    return item(f,v,f.kind==='letter'?'letter':'essay');
  }
  const prepareRequest=()=>{
    const list=writable().filter(f=>!drafts.get(f.id)?.text?.trim());
    const candidates=page.likely?SASuggest.available(fields,data):[];
    let base;
    try{base=SAWrite.batch(list,job,data,resume(),$('style').value);}
    catch(error){if(error.code!=='NO_EXAMPLES'||!candidates.length)throw error;}
    const batch=SASuggest.attach(base,candidates);
    if(!batch)throw Error('No unanswered questions to match.');
    return {...batch,application:[page.id,pageUrl,job.title,job.company,job.location,job.description]};
  };
  async function modelBatch(req,provider){
    const hasMatches=req.fields.some(f=>f.records);
    // A fully local hit need not queue behind a long draft in another tab.
    // A miss is checked again under the lock in case another tab just learned it.
    if(hasMatches&&!req.baseRequest){
      const {hits,missing}=await SASuggest.lookup(req.fields,store);
      if(!missing.length)return hits;
    }
    const bound=page?.id,at=pageUrl,model=codexModel();
    return navigator.locks.request('stable-autofill-model',async()=>{
      if(page?.id!==bound||pageUrl!==at||page.blocked||job.restricted&&req.grammarOriginal===undefined||provider!==method())throw Error('Application changed. Start again.');
      if(!demo&&tab&&(await chrome.tabs.get(tab.id)).url!==tab.url)throw Error('The job changed while waiting. Rescan this application.');
      if(model!==codexModel())throw Error('Model changed. Run autofill again.');
      const answers=await SASuggest.withDraftCache(req,[provider,model,at],aiCache,
        remaining=>SASuggest.resolve(remaining,store,partial=>SAWrite.generate(partial,provider,model)));
      if(model!==codexModel()||provider!==method())throw Error('Assistant changed. Run autofill again.');
      return answers;
    });
  }
  let aiPending=false;
  async function aiFill(only,scope){
    if(running||writing||!direct()||job.restricted||page.blocked)return;
    const snapshot=page,version=epoch,provider=method(),model=codexModel();
    // Storage listeners can replace data while a batch is queued or generating.
    const inputs=state=>JSON.stringify([state.profile,state.prefs,state.stories]);
    const originalInputs=inputs(data),originalContext=JSON.stringify([job.title,job.company,job.description]);
    aiPending=true;
    writing=true;render();msg('Checking unanswered questions…');
    try{
      const fresh=await execute('scan');
      adopt(fresh);
      if(version!==epoch||fresh.id!==snapshot.id||fresh.verification||fresh.flow?.step!==snapshot.flow?.step||fresh.flow?.req!==snapshot.flow?.req||fresh.job.title!==snapshot.job.title||fresh.job.company!==snapshot.job.company||job.restricted||page.blocked)
        return msg('The application changed. Review the current form.');
      const eligible=f=>(!scope||scope.has(fieldId(f)))&&(!only||fieldId(f)===fieldId(only));
      // An explicit inline retry may replace a flagged model draft, never a
      // manually edited or reviewed one. Keep the prior draft on failure.
      const prior=only&&drafts.get(only.id);
      const retry=f=>only&&f.id===only.id&&prior&&prior===drafts.get(f.id)&&prior.notes?.length&&!prior.edited&&!prior.reviewed;
      const list=writable().filter(f=>!f.custom&&eligible(f)&&(!drafts.get(f.id)?.text?.trim()||retry(f)))
        .map(f=>only?.directions?{...f,directions:only.directions}:f);
      const candidates=fields.filter(eligible);
      const suggestions=page.likely?SASuggest.available(candidates,data):[];
      if(!list.length&&!suggestions.length)return msg('No new questions to fill. Review the form.');
      for(const f of [...list,...suggestions])followKnown.add(fieldId(f));
      // Batch by provider limits, retaining the successful parts if another batch fails.
      const result=new Map(),req={fields:[]};
      let pending=[...list,...suggestions].sort((a,b)=>Number(b.required)-Number(a.required));
      while(pending.length){
        let size=Math.min(15,pending.length),batch;
        for(;;){
          const chunk=pending.slice(0,size);
          let base;
          try{base=SAWrite.batch(chunk.filter(f=>!f.records),job,data,resume(),$('style').value);}
          catch(error){
            if(size>1&&/Too much context/.test(error.message)){size=Math.ceil(size/2);continue;}
            if(error.code!=='NO_EXAMPLES')throw error;
          }
          batch=SASuggest.attach(base,chunk.filter(f=>f.records));
          // Retry classifications that didn't fit beside the writing prompt.
          const deferred=chunk.filter(f=>f.records&&!batch?.fields.some(x=>x.id===f.id));
          pending=[...(base?deferred:[]),...pending.slice(size)];
          break;
        }
        if(!batch)continue;
        msg('Checking '+batch.fields.length+' answers'+(pending.length?' · '+pending.length+' more to check':'')+'…');
        req.fields.push(...batch.fields);
        try{
          if(inputs(data)!==originalInputs)return msg('Profile changed. Rescan before filling new answers.');
          const replies=await modelBatch(batch,provider);
          for(const [key,d] of replies)result.set(key,d);
          result.partial||=replies.partial;
          result.unsaved||=replies.unsaved;
        }catch(error){
          if(!result.size)throw error;
          result.partial=true;break;
        }
        if(version!==epoch||page?.id!==snapshot.id)return;
      }
      if(!req.fields.length){
        for(const f of list)notes[f.id]='Add your own details';
        return msg('No relevant saved examples. Add your own details to these questions.');
      }
      const stillOpen=f=>fields.some(x=>!x.otherPerson&&x.surface===f.surface&&x.id===f.id&&
        x.signature===f.signature&&x.empty&&!x.touched&&x.kind===f.kind)&&(!drafts.get(f.id)?.text?.trim()||retry(f));
      async function recheck(){
        const [current,live]=await Promise.all([execute('scan'),config()]);
        if(version!==epoch||page?.id!==snapshot.id)return false;
        adopt(current);
        if(current.id!==snapshot.id||current.verification||current.flow?.step!==snapshot.flow?.step||
           current.flow?.req!==snapshot.flow?.req||job.restricted||page.blocked||current.job.req!==fresh.job.req||
           current.job.title!==fresh.job.title||current.job.company!==fresh.job.company||current.job.description!==fresh.job.description||
           current.job.location!==fresh.job.location||provider!==method()||model!==codexModel()||
           JSON.stringify([job.title,job.company,job.description])!==originalContext){
          msg('Application changed. No AI answers inserted.');return false;
        }
        if(inputs(live)!==originalInputs||inputs(data)!==originalInputs){
          msg('Profile changed. Rescan before filling new answers.');return false;
        }
        return true;
      }
      if(!await recheck())return;
      // At most one additional call per fill. Exclude facts, questionable
      // claims and completed answers. Never feed a rejected draft back as evidence.
      const resize=req.fields.filter(f=>!f.records&&result.get(f.id)?.resize&&stillOpen(f)).slice(0,15);
      if(resize.length&&!result.partial){
        msg('Adjusting '+resize.length+' answers to fit the form…');
        try{
          const correction=SAWrite.batch(resize,job,data,resume(),$('style').value,{correctLength:true});
          const fixed=await modelBatch(correction,provider);
          for(const [key,d] of fixed)if(d.sources.length&&!d.notes.length)result.set(key,d);
        }catch{/* Keep the original flagged drafts available for manual editing. */}
        if(!await recheck())return;
      }
      const items=[];
      for(const f of list)if(!result.get(f.id)?.text)notes[f.id]='Add your own details';
      for(const f of req.fields){
        const d=result.get(f.id);
        if(!d||!stillOpen(f))continue;
        if(f.records){
          const latest=fields.find(r=>r.id===f.id);
          const verified=SASuggest.available([latest],data)[0]?.records?.find(r=>r.key===d.record&&SASuggest.sameValue(r.value,d.text));
          if(verified&&latest.surface===f.surface&&!latest.otherPerson)items.push({...item(latest,verified.value,verified.key),matched:true});
          continue;
        }
        drafts.set(f.id,d);
        if(!d.notes.length&&d.sources.length){d.generated=true;items.push({...answerItem(f),generated:true});}
      }
      if(items.length)await apply(items,!!scope||!!deferredReveal);
      const inserted=items.filter(x=>['AI','Profile match via AI'].includes(notes[x.id])).length;
      const reused=items.filter(x=>result.get(x.id)?.reused&&notes[x.id]==='Profile match via AI').length;
      msg((inserted-reused?String(inserted-reused)+' filled with AI. ':'')+(reused?reused+' saved matches reused. ':'')+'Review answers on the form.'+
        (result.size>inserted?' Flagged drafts are under Answers.':'')+
        (result.partial?' AI unavailable for new questions. Retry to check the rest.':result.size<req.fields.length?' Unmatched questions need review.':'')+
        (result.unsaved?' New matches could not be saved.':''));
    }finally{
      writing=false;aiPending=false;
      const pending=deferredReveal;deferredReveal=null;
      if(page)render();
      if(pending&&version===epoch&&pending===page?.id&&followBudget>0&&inputs(data)===originalInputs&&
         page.job.title===snapshot.job.title&&page.job.company===snapshot.job.company&&page.job.req===snapshot.job.req&&
         page.flow?.step===snapshot.flow?.step&&!page.verification&&!page.blocked&&!journey?.active()){
        followDeadline=Date.now()+30000;
        clearTimeout(followTimer);
        followTimer=setTimeout(()=>checkRevealed(pending).catch(()=>{}),80);
      }
    }
  }
  async function makeDrafts(){
    if(writing||job.restricted||page.blocked)return;
    const list=writable().filter(f=>!drafts.get(f.id)?.text?.trim());
    if(!list.length)return msg('Clear a draft before generating a replacement.');
    change('write');
    const provider=method(), current=epoch,originalJob=job;
    if(['local','manual','agy'].includes(provider)){
      for(const f of list)drafts.set(f.id,SAStudio.draft(f.label,job,data.stories,f.kind==='letter'?'letter':f.mode||'answer',f.max));
      msg('Local examples only. Edit each response to address the question.');renderAnswers();return;
    }
    writing=true;render();msg('Drafting one batch. You can continue reviewing the form.');
    try{
      const req=SAWrite.batch(list,job,data,resume(),$('style').value);
      const result=await modelBatch(req,provider);
      if(current!==epoch||page?.restriction||job.restricted||originalJob.title!==job.title||originalJob.company!==job.company||originalJob.description!==job.description)return;
      for(const [k,d] of result)if(!drafts.get(k)?.text?.trim())drafts.set(k,d);
      msg(result.size+' drafts returned. Check sources and wording before inserting.');
    }finally{writing=false;if(page)render();}
  }
  async function copy(t){
    if(!t)throw Error('Nothing to copy.');
    await navigator.clipboard.writeText(t);msg('Copied to clipboard.');
  }
  function profileCopy(){
    $('copy').replaceChildren();
    for(const [k,v] of Object.entries(data.profile)){
      if(k.startsWith('mpi')||k.startsWith('postal')||k.startsWith('screen')||typeof v!=='string'||!v)continue;
      const row=el('div','','field'),name=el('div',k.replace(/([A-Z])/g,' $1'),'name');name.append(el('small',v));
      row.append(name,button('Copy',()=>copy(v)));$('copy').append(row);
    }
  }
  async function launch(trigger){
    if(!demo){
      if(!trigger||trigger.time<=seenTime||Date.now()-trigger.time>15000)return;
      seenTime=trigger.time;
      if(!floating)await chrome.storage.session.remove(sessionKey);
      if(running||writing){msg('A fill or draft is still running. Wait for it to finish.');return;}
      if(!trigger.restore&&tab?.id===trigger.tabId&&page){
        const t=await chrome.tabs.get(tab.id);
        if(t.url===tab.url){
          try{
            const fresh=await execute('scan');
            if(fresh.id===page.id&&fresh.job.title===page.job.title&&fresh.job.company===page.job.company){
              data=await config();adopt(fresh);compare(true);change('fill');
              if(data.prefs.quick&&!page.blocked)await (journey&&data.prefs.workdayRun?journey.start():quickFill(false));
              return;
            }
          }catch(e){if(!/cannot access|undefined|changed/i.test(e.message))throw e;}
        }
      }
    }
    clear();
    const version=epoch;
    const conf=config();
    if(!demo){
      tab=floating?await chrome.tabs.get(frameOwner.tabId):(await chrome.tabs.query({active:true,windowId:win}))[0];
      if(tab?.id!==trigger.tabId||floating&&frameOwner.url!==tab.url&&!(SA.workdayKey(tab.url)&&SA.workdayKey(tab.url)===SA.workdayKey(frameOwner.url)))return;
      if(!/^https:\/\//i.test(tab.url||'')&&!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(tab.url||''))throw Error('Open a secure job application first.');
      pageUrl=SA.cleanUrl(tab.url);

    }
    const [d,initial]=await Promise.all([conf,execute('scan',{watch:!trigger.restore})]);
    if(epoch!==version)return;
    let state=initial;
    // Wait only for empty application shells. An already rendered form pays no delay.
    if(!demo&&!trigger.restore&&d.prefs.quick&&!state.blocked&&!state.verification&&!state.rows.length&&(!state.flow||state.flow.kind==='waiting')&&
      (state.likely||/\b(?:job[s]?|application|apply|careers?)\b/i.test(tab.url))){
      $('blank').querySelector('h1').textContent='Waiting for the form…';
      try{
        for(const delay of [120,280,550,1000,1600]){
          await new Promise(resolve=>setTimeout(resolve,delay));
          if(epoch!==version)return;
          state=await execute('scan',{document:initial.id,watch:true});
          if(state.id!==initial.id||state.blocked||state.verification||state.flow&&state.flow.kind!=='waiting'||state.rows.length||state.remote.length||state.expansion?.includes('websites'))break;
        }
      }finally{$('blank').querySelector('h1').textContent='Ready when you are';}
      if(epoch!==version||state.id!==initial.id)return;
    }
    if(!demo&&/\.myworkdayjobs\.com$/.test(state.host)){
      const description=await SA.roleBrief(pageUrl,state).catch(()=>'');
      if(epoch!==version)return;
      if(description)brief={id:state.id,title:state.job.title,company:state.job.company,description};
    }
    if(!demo&&d.prefs.agentProgress&&!state.blocked&&SAProgress.contextKey(tab.url,state)){
      const context=await SAProgress.context(tab.url,state).catch(()=>null);
      if(epoch!==version)return;
      if(context)agentBrief={...context,document:state.id,req:state.job.req,title:state.job.title,company:state.job.company};
    }
    data=d;
    const prior=data.queue?.find(r=>sameRole(r.url));
    logged=!!prior;
    if(prior&&!['Saved','Filled'].includes(prior.stage))state.blocked='Already marked '+prior.stage+' in the local log. Check the application before proceeding.';
    profileCopy();change('fill');adopt(state,true);
    if(!demo&&state.flow&&!state.blocked){
      const bound=tab.id;
      const role=SA.workdayKey(tab.url);
      journey=SAJourney({$,role,bound,initial:state,email:data.profile.email,enabled:data.prefs.workdayRun,reportProgress,
        valid:()=>epoch===version&&tab?.id===bound&&!page?.blocked,scan:()=>execute('scan'),adopt,
        active:async()=>{const t=await chrome.tabs.get(bound);return !!role&&t.active&&SA.workdayKey(t.url)===role;},
        busy:()=>running||writing,fill:()=>quickFill(true),fields:()=>fields,unanswered,
        act:(action,state,attempted)=>execute('journey',{action,
          contacts:action==='next'?fields.filter(contact).map(f=>item(f)):[],expect:{...state.flow,attempted},email:action==='account'?data.profile.email:undefined,
          snapshot:JSON.stringify(state.rows.map(f=>[f.id,f.signature,f.empty]))})});
      render();
    }

    if(!demo){
      const saved=floating?null:await SADock.take(tab,state);
      if(epoch!==version)return;
      if(saved){
        selected=saved.selected;override=saved.override;lastTiming=saved.lastTiming;lastDoc=saved.lastDoc;notes=saved.notes;
        if(saved.changedJob){changedJob=true;job=saved.job;}
        custom=saved.custom;drafts=new Map(saved.drafts);request=saved.request;
        adopt(state);compare(true);change(saved.view);render();
        if(!job.restricted)for(const [key,val] of saved.revisions)revisions.set(key,val);
        SADock.inputs(saved);msg('Restored your panel. Existing answers kept.');return;
      }
      if(trigger.restore){msg('Form changed. Review before filling.');return;}
    }
    if(!demo&&!data.profile.email){msg('Set up your profile in Settings before filling.');return;}
    if(journey&&data.prefs.quick&&data.prefs.workdayRun){await journey.start();return;}
    if(data.prefs.quick&&!demo&&!state.blocked){
      $('follow').checked=!!state.likely&&!state.flow&&!state.verification;
      await quickFill(true);
    }
  }
  document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>change(b.dataset.view));
  if(!demo)on('minimize',()=>{if(!running&&!writing&&!handlingField&&tab&&page)return SADock.minimize(tab,page,{selected,view,override,notes,lastTiming,lastDoc,changedJob,job,custom,drafts:[...drafts],revisions:[...revisions],request});});
  on('settings',()=>SADock.settings());on('provider',()=>SADock.settings('#behavior'));
  on('queue',()=>SA.open('queue.html'));on('try',()=>SA.open('demo.html'));
  on('findPeople',()=>chrome.tabs.create({url:'https://www.linkedin.com/search/results/people/?keywords='+encodeURIComponent(job.company+' '+($('people').value.trim()||'engineering'))}));
  on('contextInfo',()=>{change('match');$('description').focus();});
  on('useContext',async()=>{
    if(running||writing||journey?.active()||page.blocked||page.verification)return;
    updateJob();change('fill');
    if(page.likely)await quickFill(true);
  });
  on('saveJob',()=>log('Saved'));on('analyze',updateJob);
  const shape=s=>JSON.stringify(s.rows.map(r=>[r.id,r.signature]));
  const stepKey=s=>JSON.stringify(s.rows.map(r=>r.signature));
  const delayStep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const sameStepJob=(a,b)=>a&&b&&a.id===b.id&&['title','company','req','location'].every(k=>a.job[k]===b.job[k]);
  const readyStep=()=>page&&!running&&!writing&&!handlingField&&!page.blocked&&!page.verification&&!page.flow&&
    !job.restricted&&!changedJob&&page.likely&&view==='fill'&&!!SAProgress.jobKey(pageUrl);
  async function prepareStep(send){
    const start=page,profile=data;
    if(!readyStep())return;
    await auditPage(false);
    if(!readyStep()||!sameStepJob(start,page)||profile!==data||shape(start)!==shape(page)||
       fields.some(f=>f.conflict||f.invalid||f.uploading||f.required&&unanswered(f)))return;
    if(send&&!fields.some(f=>contact(f)&&f.key==='email'&&!unanswered(f)))return;
    const args={shape:shape(page),send};
    const token=await execute('prepareStep',args);
    return token?{...args,token}:null;
  }
  on('walk',async()=>{
    if(walkRun){walkRun=null;render();return msg('Stopped. Check the current step.','walkStatus');}
    if(!readyStep())return;
    const ref=page,runId=walkRun={},visited=new Set(),version=epoch;
    const live=()=>walkRun===runId&&epoch===version&&sameStepJob(ref,page)&&readyStep();
    approval=null;$('sendCheck').hidden=true;render();
    try{
      for(let i=0;i<8&&live();i++){
        const key=stepKey(page);
        if(visited.has(key))break;
        visited.add(key);
        msg('Checking step '+(i+1)+'?','walkStatus');
        await quickFill(true);
        await delayStep(700);
        if(!live())break;
        const step=await prepareStep(false);
        if(!step||!live()||key!==stepKey(page))break;
        await delayStep(400);
        const q=(await store.get('queue')).queue||[];
        if(!live()||q.some(r=>sameRole(r.url)&&!['Saved','Filled'].includes(r.stage))||!await execute('takeStep',step))break;
        let moved=false;
        for(const ms of [350,600,1100,2000,3000,4000]){
          await delayStep(ms);
          if(!live())break;
          const fresh=await execute('scan',{watch:true});
          if(!live()||!sameStepJob(ref,fresh)||fresh.blocked||fresh.verification||fresh.restriction||!fresh.likely)break;
          if(fresh.rows.length&&stepKey(fresh)!==key){adopt(fresh);moved=true;break;}
        }
        if(!moved)break;
      }
    }finally{
      if(walkRun===runId){walkRun=null;if(page)render();msg('Stopped for review. Check this page before continuing.','walkStatus');}
    }
  });
  on('reviewSend',async()=>{
    approval=null;$('sendCheck').hidden=true;
    const args=await prepareStep(true);
    if(!args||!readyStep())return msg('Check required fields, email, r?sum? and submission button on the site.','walkStatus');
    approval={args,start:page,profile:data,url:pageUrl,until:Date.now()+60000};
    $('verifiedSend').checked=false;$('sendOnce').disabled=true;
    $('sendRole').textContent=[page.job.company,page.job.title,page.host].filter(Boolean).join(' ? ')+' ? review valid for one minute.';
    $('sendCheck').hidden=false;
  });
  $('verifiedSend').onchange=()=>{$('sendOnce').disabled=!$('verifiedSend').checked;};
  on('sendOnce',async ev=>{
    const a=approval;approval=null;$('sendCheck').hidden=true;
    const valid=()=>a&&a.until>Date.now()&&readyStep()&&a.profile===data&&sameStepJob(a.start,page)&&pageUrl===a.url&&shape(page)===a.args.shape;
    if(!ev.isTrusted||!$('verifiedSend').checked||!valid())return msg('Check the form again before submitting.','walkStatus');
    const reserved=await navigator.locks.request('stable-autofill-queue',async()=>{
      const q=(await store.get('queue')).queue||[];
      if(!valid()||q.some(r=>sameRole(r.url)&&!['Saved','Filled'].includes(r.stage)))return false;
      let row=q.find(r=>sameRole(r.url));
      if(!row){row={id:crypto.randomUUID(),title:job.title,company:job.company,url:pageUrl,notes:''};q.unshift(row);}
      row.stage='Verify receipt';row.updated=Date.now();
      await store.set({queue:q});return true;
    });
    if(!reserved)return msg('Check the application log before proceeding.','walkStatus');
    msg('Submission uncertain. Check the portal and inbox before any retry.','walkStatus');
    if(!valid()||!await execute('takeStep',a.args))msg('Form changed. No click made. Reconcile the local log before continuing.','walkStatus');
  });
  on('wdControl',async()=>journey?.toggle());
  on('focusCode',async()=>{
    if(!page?.nativeCode||page.blocked||demo)return;
    if(!await execute('prepareVerification',{manual:true}))msg('Select the verification field on the application.');
  });
  on('openMail',async()=>{
    if(!page?.verification||demo)return;
    const query=page.host==='careers.oracle.com'?'newer_than:1d from:noreply@oracle.com subject:"Your Oracle identity verification"':'newer_than:1d {"verification code" "one-time" "verify your email" OTP}';
    await chrome.tabs.create({url:'https://mail.google.com/mail/?authuser='+encodeURIComponent(data.profile.email||'')+'#search/'+encodeURIComponent(query)});
  });
  on('answerRun',()=>direct()&&!data.prefs.aiOnFill&&!$('fillAI').hidden?aiFill():$('go').click());
  on('go',async()=>{
    if(running||writing)return;
    if(journey&&data.prefs.workdayRun)return journey.start();
    msg('Detecting questions and fields…');
    const before=page,chosen=selected;
    const state=await execute('scan',{watch:true});
    if(!page||!before)return;
    const same=before.job.title===state.job.title&&before.job.company===state.job.company;
    adopt(state);
    if(!same)return msg('The role changed. Review the new application before filling.');
    if(before.id!==page.id){selected=chosen;compare(true);}
    await bulk();
  });
  on('showFacts',()=>{const f=fields.find(f=>f.reference&&unanswered(f));if(f)return openFacts(f);});
  on('identity',()=>apply(fields.map(identityItem).filter(Boolean)));
  on('fillAI',()=>aiFill());
  on('audit',()=>auditPage(false));
  on('scan',async()=>{data=await config();adopt(await execute('scan'));compare(true);profileCopy();msg('Checked all visible fields.');});
  on('undo',async()=>{notes={};adopt(await execute('undo'));msg('Undid unchanged text and standard selects. Check files, widgets and any autosaved data on the site.');});
  on('next',()=>{const remaining=fields.filter(f=>!f.uploading&&unanswered(f)).sort((a,b)=>reviewPriority(a)-reviewPriority(b));if(remaining.length)return execute('focus',{id:remaining[next++%remaining.length].id});});
  $('resume').onchange=()=>{selected=$('resume').value;compare(true);msg('Next fills use this file. Remove any earlier upload on the form first.');};
  on('preview',()=>{const r=resume();if(!r?.data)return;const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(r.data),c=>c.charCodeAt(0))],{type:'application/pdf'}));chrome.tabs.create({url});setTimeout(()=>URL.revokeObjectURL(url),60000);});
  for(const [id,mode] of [['editResume','resume'],['editLetter','letter']])on(id,async()=>{
    if(demo)return msg('Practice files stay separate from your documents.');
    await store.set({editorJob:job});await SA.open('editor.html?id='+encodeURIComponent(selected||'')+'&mode='+mode);
  });
  on('add',()=>{
    const mode=$('customMode').value,label=$('custom').value.trim()||(mode==='letter'?'Draft a short cover letter for this role.':mode==='outreach'?'Draft a short message to a new contact about this role.':'');
    if(!label||SARules.restricted(label)||(mode==='answer'&&SARules.match({label,type:'textarea'},{}).kind==='review'))throw Error('Enter a non-sensitive writing question.');
    custom.push({id:'c'+crypto.randomUUID(),label,mode,kind:'essay',custom:true,type:'textarea'});$('custom').value='';request=null;render();
  });
  $('assistantModel').onchange=$('autoAnswer').onchange=run(saveAssistant);
  $('method').onchange=()=>{override=$('method').value;request=null;render();msg('Writer changed for this application. Saved preferences are unchanged.');};
  on('draft',makeDrafts);
  on('batch',async()=>{
    request=prepareRequest();await copy(request.prompt);$('import').open=true;
    msg('Paste the batch into your chat, then paste its JSON reply below.');
    if(method()==='agy')await chrome.tabs.create({url:'https://gemini.google.com/app'});
  });
  on('read',async()=>{
    if(!request)throw Error('Copy the current batch first.');
    const batch=request,result=SAWrite.parse($('json').value,batch);
    adopt(await execute('scan'));
    if(!request||page.blocked||job.restricted||JSON.stringify(batch.application)!==JSON.stringify([page.id,pageUrl,job.title,job.company,job.location,job.description]))throw Error('Application changed. Copy a fresh batch.');
    const matches=[];
    for(const [k,d] of result){
      const current=fields.find(f=>f.id===k),original=batch.fields.find(f=>f.id===k);
      if(!original.custom&&(!current?.empty||current.touched||current.signature!==original.signature))continue;
      if(d.record){
        const record=SASuggest.available([current],data)[0]?.records?.find(r=>r.key===d.record&&SASuggest.sameValue(r.value,d.text));
        if(record)matches.push({...item(current,record.value,record.key),matched:true});
      }else if(!drafts.get(k)?.text?.trim())drafts.set(k,d);
    }
    $('json').value='';$('import').open=false;request=null;
    let saved=true;
    if(matches.length){
      await apply(matches);
      const verified=matches.filter(i=>notes[i.id]==='Profile match via AI');
      if(verified.length)try{
        await navigator.locks.request('stable-autofill-model',()=>SASuggest.rememberImported(batch.fields,verified,store));
      }catch{saved=false;}
    }
    renderAnswers();msg('Read '+result.size+' replies. Check profile matches on the form and drafts under Answers.'+(saved?'':' Matches could not be saved.'));
  });
  on('insertAll',()=>{const items=writable().filter(f=>!f.custom&&drafts.get(f.id)?.reviewed).map(answerItem);if(!items.length)return msg('Tick the checkboxes after reviewing the drafts.');return apply(items);});
  try{
    await SA.ready();
    if(demo){await launch();return;}
    void loadAssistants();
    win=floating?frameOwner.windowId:(await chrome.windows.getCurrent()).id;sessionKey='launch'+win;
    if(floating){
      for(const id of ['swapSide','minimize','dismissFloat'])$(id).hidden=false;
      $('minimize').title='Collapse drawer';
      on('minimize',()=>drawer('fold'));
      on('swapSide',()=>drawer('side'));
      on('dismissFloat',async()=>{await journey?.cancel();return drawer('close');});
      document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!e.defaultPrevented&&!e.target.matches('select,input,textarea'))drawer('fold');});
      await drawer('ready');
    }
    chrome.storage.onChanged.addListener((changes,area)=>{
      if(!floating&&area==='session'&&changes[sessionKey])run(launch)(changes[sessionKey].newValue);
      if(area==='local'&&page&&['profile','stories','prefs','memory','resumes','letter','letterFile'].some(k=>k in changes)){
        run(async()=>{data=await config();if(!page)return;classify();compare(true);profileCopy();render();})();
      }
    });
    // Only an actual Next click can start this short, same-document check.
    async function followStep(){
      const version=++stepId,before=page,known=new Set(before.rows.map(r=>r.id+'|'+r.signature));
      for(const delay of [250,500,1000,1750,3000,5500]){
        await new Promise(resolve=>setTimeout(resolve,delay));
        if(version!==stepId||!$('follow').checked||page?.id!==before.id||running||writing||view!=='fill')return;
        const fresh=await execute('scan',{watch:true});
        if(version!==stepId||!$('follow').checked||running||writing||fresh.id!==before.id||fresh.job.title!==before.job.title||fresh.job.company!==before.job.company||fresh.job.req!==before.job.req||fresh.verification||fresh.blocked||!fresh.likely)return;
        let next=fresh;
        if(fresh.expansion?.some(name=>['websites','languages','workdayJobs'].includes(name))){
          next=await execute('expand',workdayRecords(fresh));
          if(version!==stepId||!$('follow').checked||next.id!==before.id||next.blocked||next.job.title!==before.job.title||next.job.company!==before.job.company)return;
        }
        const added=next.rows.filter(r=>!known.has(r.id+'|'+r.signature));
        if(!added.length)continue;
        adopt(next);startFollow(next);
        // Skip files and learned answers. Only run scoped AI when Auto is enabled.
        const ids=new Set(added.map(r=>r.id));
        const items=fields.filter(f=>ids.has(f.id)&&f.empty&&!f.touched).map(f=>f.kind==='fact'?item(f):data.prefs.fillSelfID&&identityItem(f)).filter(Boolean);
        if(items.length)await apply(items);
        if(!await fillNewQuestions(added,next)&&!items.length)msg('New step detected. Review the remaining questions.');
        return;
      }
    }
    chrome.runtime.onMessage.addListener((m,sender,respond)=>{
      if(!page||!tab||sender.tab?.id!==tab.id||m?.document!==page.id)return;
      if(m.event==='verification-change'&&!journey&&!running&&!writing){
        const before=page;
        execute('scan').then(fresh=>{
          if(before!==page||fresh.id!==before.id||running||writing||fresh.verification===before.verification&&fresh.nativeCode===before.nativeCode)return;
          adopt(fresh);
          if(!fresh.verification&&!fresh.blocked&&fresh.likely&&data.prefs.quick&&fresh.job.title===before.job.title&&fresh.job.company===before.job.company)
            return quickFill(true);
        }).catch(()=>msg('Page changed. Open Stable again on the application.'));
        return;
      }
      if(m.event==='refresh-guides'){guideKey='';syncGuides();return;}
      if(m.event==='field-action'){
        fieldAction(m).then(respond).catch(e=>respond({message:e.message||'Check this question.'}));
        return true;
      }
      if(m.event==='revealed'){
        if(walkRun)return;
        if(journey?.active())return;
        clearTimeout(followTimer);followTimer=setTimeout(()=>checkRevealed(m.document).catch(()=>{}),80);return;
      }
      if(m?.event==='progress'&&m.document===page?.id&&sender.tab?.id===tab?.id&&running){
        const f=fields.find(f=>f.id===m.field);
        if(f){
          msg((m.done+1)+' of '+m.total+' · '+f.label.slice(0,75));
          for(const row of $('review').querySelectorAll('.field'))row.classList.toggle('active',row.dataset.field===m.field);
        }
        return;
      }
      if(m.event==='next-step'&&walkRun){walkRun=null;render();}
      if(m.event==='next-step'&&journey&&data.prefs.workdayRun){
        journey.follow();return;
      }
      if(m?.event==='next-step'&&m.document===page?.id&&sender.tab?.id===tab?.id&&$('follow').checked&&!page.blocked){
        followStep().catch(()=>msg('The page changed. Use the toolbar icon on the new step.')); return;
      }
      if(m?.event!=='edited'||m.document!==page?.id||sender.tab?.id!==tab?.id||running||writing||!(view==='fill'||view==='write'&&job.restricted)||$('review').querySelector('textarea'))return;
      execute('scan').then(state=>{if(state.id===page?.id&&!running&&!writing&&(view==='fill'||view==='write'&&job.restricted))adopt(state);}).catch(()=>{});
    });
    chrome.tabs.onActivated.addListener(info=>{
      if(info.windowId===win&&tab)$('go').disabled=info.tabId!==tab.id||!!page?.blocked;
    });
    chrome.tabs.onRemoved.addListener(id=>{if(id===tab?.id)clear();});
    await launch(floating?{tabId:frameOwner.tabId,time:Date.now()}:(await chrome.storage.session.get(sessionKey))[sessionKey]);
  }catch(e){error(e);}
})();
