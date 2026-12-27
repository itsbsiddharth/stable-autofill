(() => {
  const defaults = {provider:'local',attach:false,quick:true,autoDraft:false,disabled:[],context:'selected',log:true};
  async function ready(){
    await chrome.storage.local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'});
    return navigator.locks.request('stable-autofill-init',async()=>{
      const prior=await chrome.storage.local.get(['initialized','prefs','profile','compactV1','factsV2','inlineV3','portalV4','historyV5','academicV6','workdayV7','experienceV8','screeningV9','postalV10','applicationV11','journeyV12','sourcesV13','workdayV14','employerV15','progressV16','voiceV17','examplesV20']);
      const current=prior.initialized&&prior.inlineV3&&prior.portalV4&&prior.historyV5&&prior.academicV6&&prior.workdayV7&&prior.experienceV8&&prior.screeningV9&&prior.postalV10&&prior.applicationV11&&prior.journeyV12&&prior.sourcesV13&&prior.workdayV14&&prior.employerV15&&prior.progressV16&&prior.voiceV17;
      if(current&&prior.examplesV20)return;
      const seed = await (await fetch(chrome.runtime.getURL('seed.json'))).json();
      // A minor evidence update must not reset preferences or repopulate deleted examples.
      if(prior.initialized&&!prior.examplesV20){
        const update={examplesV20:true};
        if(seed.profile?.email&&prior.profile?.email===seed.profile.email&&seed.prefs?.context==='selected'){
          const {stories=[]}=await chrome.storage.local.get('stories');
          const additions=(seed.stories||[]).filter(s=>['S5','S6','S8','P5'].includes(s.id)&&
            !stories.some(old=>old.id===s.id||old.text===s.text));
          if(additions.length)update.stories=[...stories,...additions];
        }
        await chrome.storage.local.set(update);
        if(current)return;
      }
      // Upgrade only the matching personal seed. Keep saved edits and all PDFs.
      if(prior.initialized){
        const update={compactV1:true,factsV2:true,inlineV3:true,portalV4:true,historyV5:true,academicV6:true,workdayV7:true,experienceV8:true,screeningV9:true,postalV10:true,applicationV11:true,journeyV12:true,sourcesV13:true,workdayV14:true,employerV15:true,progressV16:true,voiceV17:true,examplesV20:true};
        if(seed.profile?.email&&prior.profile?.email===seed.profile.email&&seed.prefs?.context==='selected'){
          const was=prior.prefs||{},next=seed.prefs;
          const old=prior.profile,base=seed.profile;
          const profile={...old};
          if(!prior.academicV6){
            for(const [key,value] of Object.entries(base)){
              if(key.startsWith('mpi')&&old[key]===undefined)profile[key]=value;
            }
            if(old.bangaloreRoles===undefined&&base.bangaloreRoles)profile.bangaloreRoles=base.bangaloreRoles;
          }
          if(!prior.historyV5&&seed.previousAwards&&old.awards===seed.previousAwards&&base.awards)profile.awards=base.awards;
          for(const key of ['awards','foreignAuthorized','foreignSponsor','indiaSponsor','sponsorExplanation','shawEmployed','shawNonCompete','shawRecording','expectedCTC','currentCTC','quantCTC']){
            if(old[key]===undefined&&base[key]!==undefined)profile[key]=base[key];
          }
          if(old.education?.[0]?.school&&old.education[0].school===base.education?.[0]?.school&&old.education[0].degree===base.education[0].degree&&base.education[0].degreeStatus){
            const {degreeStatus,startMonth,gradMonth,completionDate}=base.education[0];
            const first={...old.education[0]};
            for(const [key,value] of Object.entries({degreeStatus,startMonth,gradMonth,completionDate})){
              if(!first[key])first[key]=old[key]||value;
              if(!profile[key])profile[key]=first[key];
            }
            profile.education=[first,...old.education.slice(1)];
          }
          if(!prior.experienceV8)for(const key of ['workdayEnglish','workdaySkills']){
            if(old[key]===undefined&&base[key]!==undefined)profile[key]=base[key];
          }
          if(!prior.screeningV9)for(const key of ["screenEmployee","screenFamily","screenRestrictions","screenIP","screenOutside","screenOfficial","screenGovTies","screenVisa","screenIntelAccuracy"]){
            if(old[key]===undefined&&base[key]!==undefined)profile[key]=base[key];
          }
          if(!prior.postalV10)for(const key of ['postalStreet','postalStreet2','postalCode']){
            if(old[key]===undefined&&base[key]!==undefined)profile[key]=base[key];
          }
          if(!prior.applicationV11){
            for(const key of ['screenOtherWork','screenPwC','screenUSPerson','screenUSOther','screenRelocation','screenNotice']){
              if(old[key]===undefined&&base[key]!==undefined)profile[key]=base[key];
            }
          }
          update.profile=profile;
          if(!prior.workdayV7&&next.selfID?.ukEthnicity&&was.selfID?.race===next.selfID.race&&was.selfID?.ukEthnicity===undefined)
            update.prefs={...was,selfID:{...was.selfID,ukEthnicity:next.selfID.ukEthnicity}};
          if(!prior.applicationV11&&base.screenNotice==='Yes'&&next.provider==='codex'&&next.aiOnFill&&next.quick){
            update.prefs={...(update.prefs||was),provider:'codex',context:'selected',quick:true,aiOnFill:true};
          }
          if(!prior.journeyV12&&next.workdayRun===true){
            update.prefs={...(update.prefs||was),workdayRun:was.workdayRun??true,workdayTerms:was.workdayTerms??!!next.workdayTerms};
          }
          if(!prior.progressV16&&next.agentProgress===true&&was.agentProgress===undefined)
            update.prefs={...(update.prefs||was),agentProgress:true};
          if(!prior.voiceV17&&next.voice&&was.voice===undefined)update.prefs={...(update.prefs||was),voice:next.voice};
          if(next.jobSources)update.prefs={...(update.prefs||was),jobSources:{...next.jobSources,...was.jobSources}};
          if(next.employerFacts)update.prefs={...(update.prefs||was),employerFacts:{...next.employerFacts,...was.employerFacts}};
          if(prior.inlineV3){await chrome.storage.local.set(update);return;}
          update.prefs={...was,workdayRun:was.workdayRun??!!next.workdayRun,workdayTerms:was.workdayTerms??!!next.workdayTerms,context:prior.compactV1?was.context||'selected':'selected',
            schoolFallback:was.schoolFallback??next.schoolFallback??false,
            fillSelfID:next.fillSelfID??was.fillSelfID??false,
            fillGrades:was.fillGrades??next.fillGrades??false,
            joinMiddle:next.joinMiddle??was.joinMiddle??false,
            fillInterests:next.fillInterests??was.fillInterests??false,
            interests:was.interests??next.interests??[],
            interestReasons:was.interestReasons??next.interestReasons??{},
            aiOnFill:next.aiOnFill??was.aiOnFill??false,
            inline:was.inline??true,
            preselectPrivacy:was.preselectPrivacy??next.preselectPrivacy??false,
            selfID:{...next.selfID,...was.selfID},
            schoolAnswers:{...next.schoolAnswers,...was.schoolAnswers},
            factNotes:{...next.factNotes,...was.factNotes}};
          // Populate newly confirmed choices, including blank inputs saved by older settings pages.
          for(const key of ['gender','race','nationality','veteran','hispanic','disability'])if(next.selfID?.[key]&&(!was.selfID?.[key]||['hispanic','disability'].includes(key)))update.prefs.selfID[key]=next.selfID[key];
          for(const key of ['travel','employers','schoolEvidence'])if(next.schoolAnswers?.[key])update.prefs.schoolAnswers[key]=next.schoolAnswers[key];
        }
        await chrome.storage.local.set(update);return;
      }
      delete seed.previousAwards;
      const existing = await chrome.storage.local.get(null);
      await chrome.storage.local.set({profile:{},stories:[],resumes:[],memory:[],...seed,prefs:{...defaults,...seed.prefs},...existing,initialized:true,compactV1:true,factsV2:true,inlineV3:true,portalV4:true,historyV5:true,academicV6:true,workdayV7:true,experienceV8:true,screeningV9:true,postalV10:true,applicationV11:true,journeyV12:true,sourcesV13:true,workdayV14:true,employerV15:true,progressV16:true,voiceV17:true,examplesV20:true});
    });
  }
  function cleanUrl(value) {
    const url=new URL(value);
    if(url.protocol!=='https:' || url.username || url.password) return '';
    for(const [k,v] of [...url.searchParams]) {
      if(url.hostname==='apply.deshaw.com'&&(k==='jobs'&&/^\d+(?:,\d+)*$/.test(v)||k==='entity'&&/^[A-Z]+$/.test(v)))continue;
      if(!/^(gh_jid|jobid|job_id|job|postingid|requisitionid|reqid|career_job_req_id)$/i.test(k)||!/^[\w-]{1,80}$/.test(v)) url.searchParams.delete(k);
    }
    url.hash='';url.searchParams.sort();
    return url.href;
  }
  const open = path => chrome.tabs.create({url:chrome.runtime.getURL(path)});
  // Workday often removes the public posting when the applicant opens the form.
  // Use an exact tenant, career site, location, slug, requisition and title match.
  // Never put answers, the page body, URL queries or user drafts in this store.
  async function roleBrief(url,state,storage=chrome.storage.session,now=Date.now()){
    if(state.blocked||!state.job?.title||state.job.multi)return '';
    const {hostname,pathname,protocol,origin}=new URL(url);
    if(protocol!=='https:'||!/^[-a-z0-9]+\.wd\d+\.myworkdayjobs\.com$/i.test(hostname))return '';
    const match=pathname.match(/^(\/(?:[^/]+\/){1,3}job\/[^/]+\/[^/]+_[a-z0-9-]*\d[a-z0-9-]*)(\/apply(?:\/[^/]+)*)?\/?$/i);
    if(!match)return '';
    const key=origin+match[1],{title,company,description}=state.job;
    const normalized=s=>String(s||'').trim().replace(/\s+/g,' ').toLowerCase();
    const read=async()=>((await storage.get('jobBriefs')).jobBriefs||[]).filter(item=>now>=item.time&&now-item.time<7200000);
    if(!match[2]){
      if(!state.job.posting||!description?.trim())return '';
      await navigator.locks.request('stable-autofill-briefs',async()=>{
        const rest=(await read()).filter(item=>item.key!==key);
        await storage.set({jobBriefs:[{key,title,company,description:description.slice(0,10000),time:now},...rest].slice(0,12)});
      });
      return '';
    }
    if(description)return '';
    return (await read()).find(item=>item.key===key&&normalized(item.title)===normalized(title)&&
      (!company||!item.company||normalized(company)===normalized(item.company)))?.description||'';
  }
  function workdayKey(url){
    try{
      const u=new URL(url);
      if(u.protocol!=='https:'||!/^[-a-z0-9]+\.wd\d+\.myworkdayjobs\.com$/i.test(u.hostname))return '';
      const base=u.pathname.match(/^((?:\/[a-z]{2}-[A-Z]{2})?\/[\w.-]+\/job\/(?:[^/]+\/)?[^/]+_[a-z0-9-]*\d[a-z0-9-]*)(?:\/apply(?:\/[^/]+)*)?\/?$/i)?.[1];
      return base?u.origin+base.replace(/^\/[a-z]{2}-[A-Z]{2}(?=\/[^/]+\/job\/)/i,'').replace(/(\/job\/[^/]+?)(?:%2c|,)-(?=[^/]+\/)/i,'$1-'):'';
    }catch{return '';}
  }
  globalThis.SA={workdayKey,ready,cleanUrl,defaults,open,roleBrief};
})();
