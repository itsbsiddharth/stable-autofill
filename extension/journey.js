// One explicitly started Workday application. This controller never receives
// credentials or verification codes. It can only request named page actions.
globalThis.SAJourney=({$,role,bound,initial,valid,scan,adopt,active,busy,fill,fields,unanswered,act,enabled,reportProgress})=>{
  const key='wdRun'+bound,session=chrome.storage.session;
  const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  let generation=0,working=false,paused=false,current=initial,trail=[],count=0,attempted=false;
  const say=t=>$('wdStatus').textContent=t;
  const checks=()=>{
    $('wdChecks').hidden=!trail.length;
    $('wdChecks').textContent=trail.length?'Check before submitting · '+trail.join(' · '):'';
  };
  const mark=()=>{
    for(const f of fields().filter(f=>!unanswered(f))){
      const note=f.aiCategory?'AI category for '+f.label+': '+f.aiCategory:({wdNotice:'Application terms and accuracy',screenNotice:'Privacy notice',privacyPreference:'Privacy agreement',
        screenIntelAccuracy:'Accuracy declaration',sponsorship:'Sponsorship',workRights:'Work authorization',workRightsVisa:'Work authorization',workRightsCitizen:'Work authorization',
        resume:'Résumé',essay:'Written answers',letter:'Cover letter',identity:'Self-identification'})[f.key];
      if(note&&!trail.includes(note))trail.push(note);
    }
    checks();
  };
  const clear=()=>session.remove(key).catch(()=>{});
  const stable=s=>s?.flow&&s.flow.req===initial.flow.req&&s.flow.base===initial.flow.base&&!s.blocked;
  // The generic scanner can recognize an input before Workday renders its prompt.
  async function read(){
    const s=await scan();
    if(s?.flow&&s.verification&&!['challenge','closed','verification'].includes(s.flow.kind))
      return {...s,rows:[],flow:{...s.flow,kind:'verification',step:'',paused:true,google:false,savedLogin:false}};
    return s;
  }
  const fingerprint=s=>JSON.stringify([s.flow?.kind,s.flow?.step,s.rows.map(f=>[f.id,f.signature])]);
  const live=g=>generation===g&&valid()&&!paused;
  const show=s=>{current=s;adopt(s);};
  async function waitChange(g,start,timeout,authUntil=0){
    const auth=!!authUntil||['verification','signin','create'].includes(start.flow.kind);
    const first=auth?'':fingerprint(start),until=authUntil||Date.now()+timeout;
    let delay=auth?300:140;
    while(live(g)&&Date.now()<until){
      await sleep(Math.min(delay,until-Date.now()));
      if(!live(g)||Date.now()>=until)return;
      if(!await active()){
        if(auth){delay=1800;continue;}
        return;
      }
      if(!live(g))return;
      const next=await read();
      if(!live(g)||Date.now()>=until||!stable(next))return;
      if(auth){
        // Ignore remounts, progress indicators and transient empty pages. Only
        // refresh the handoff when the actual code input appears or disappears.
        const kind=next.flow.kind;
        if(kind!=='waiting'&&kind!==start.flow.kind)return next;
        if(kind==='signin'&&!attempted&&next.flow.savedLogin&&!start.flow.savedLogin)return next;
        if(kind==='verification'&&!!next.nativeCode!==!!current.nativeCode)show(next);
        delay=Math.min(2500,Math.ceil(delay*1.6));
        continue;
      }
      if(next.flow.kind==='waiting'&&!next.rows.length){delay=450;continue;}
      if(start.flow.kind==='step'&&next.flow.kind==='step'&&next.flow.step===start.flow.step&&!next.flow.errors){
        delay=450;continue;
      }
      if(fingerprint(next)!==first)return next;
      if(next.flow.errors&&next.flow.kind==='step')return next;
      delay=Math.min(1300,Math.ceil(delay*1.45));
    }
  }
  async function start(follow=false){
    if(!role||working||busy()||!valid())return;
    paused=false;working=true;count=0;
    const g=++generation;
    $('wdControl').textContent='Pause';
    try{
      const saved=(await session.get(key))[key];
      const resuming=saved?.until>Date.now()&&saved.role===role;
      if(resuming){trail=saved.trail||[];count=saved.count||0;attempted=!!saved.attempted;}
      // Preserve one deadline through auth rerenders and same-job reloads.
      let authUntil=resuming&&saved.authUntil||0;
      const arm=(previousStep='',google=false)=>session.set({[key]:{role,trail,count,attempted:attempted||google,google,
        previousStep,authUntil,until:authUntil||Date.now()+90000,stamp:crypto.randomUUID()}});
      checks();await clear();
      const visited=new Set(),repairs=new Set();
      let state=follow?await waitChange(g,current,12500):await read();
      if(resuming&&!state?.flow?.errors&&saved.previousStep&&saved.previousStep===state?.flow?.step&&state.flow.kind==='step'){
        show(state);return say('Workday returned to this step. Check any errors, then resume.');
      }
      while(live(g)&&state&&count<16){
        if(!stable(state)||!await active())return say('Application changed. Open Stable on the intended job.');
        if(!live(g))return;
        show(state);
        const {kind,step,errors}=state.flow;
        if(!['signin','create','verification','waiting'].includes(kind))authUntil=0;
        if(kind==='review'){
          await clear();mark();
          return say('Ready for your review. Check each section and submit yourself.');
        }
        if(kind==='challenge')return say('Complete the site security check, then resume.');
        if(kind==='verification'||authUntil&&kind==='waiting'||attempted&&['signin','create'].includes(kind)){
          // Even a run first opened at verification has already reached account
          // handoff. Never invoke account actions again on a sign-in bounce.
          attempted=true;
          authUntil||=Date.now()+75000;
          say(kind==='verification'?'Finish verification in Workday. Stable will continue when the application opens.':
            'Finish signing in on Workday. Stable will continue when the application opens.');
          await arm();
          state=await waitChange(g,state,0,authUntil);
          if(!state&&live(g))return say('Finish verification or sign-in, then resume.');
          continue;
        }
        if(kind==='signin'||kind==='create'){
          authUntil||=Date.now()+75000;
          const previous=attempted;
          if(kind==='signin'&&state.flow.savedLogin)attempted=true;
          const choosing=!!state.flow.google&&!previous;
          await arm('',choosing);
          if(!live(g)||!await active())return;
          const outcome=await act('account',state,previous);
          if(outcome==='google')attempted=true;
          else if(outcome==='sent'){attempted=true;await arm();}
          else if(choosing)await arm();
          if(outcome==='different')return say('A different email is selected. Check your Workday account.');
          if(outcome==='changed')return say('Sign-in changed. Check the account and resume.');
          say(outcome==='existing'?'Checking your existing Workday login...':state.flow.google?'Choose your application account in Google. Stable will continue when you return.':outcome==='sent'?'Signing in with your saved Chrome login…':kind==='create'?
            'Confirm your email and use Chrome’s suggested password. Finish creating the account to continue.':
            'Choose the saved login in Chrome or sign in here. For a new account, choose Create Account.');
          state=await waitChange(g,state,0,authUntil);
          if(!state&&live(g))return say('Finish signing in, then resume.');
          continue;
        }
        if(kind==='waiting'){
          if(state.rows.length){
            if(attempted||resuming||!state.rows.some(f=>f.wdFile||f.wdDate||/given name|family name|phone number|university|first name|last name|resume|work experience/i.test(f.label)))
              return say('Check the active Workday section before continuing.');
            if(fields().some(f=>f.conflict))return say('Check country and phone code before continuing.');
            await fill();mark();return say('Filled this page. Check the step before continuing.');
          }
          say('Waiting for Workday to load…');
          state=await waitChange(g,state,12000);
          if(!state&&live(g))return say('Open the application or finish signing in, then resume.');
          continue;
        }
        if(!['posting','manual','step'].includes(kind))return;
        const id=kind+' '+step+' '+state.rows.map(f=>f.signature).join('/');
        const repair=kind==='step'&&errors;
        if(repair&&repairs.has(step))return say('Workday still reports an error. Check the highlighted fields.');
        if(repair)repairs.add(step);
        if(!repair&&visited.has(id))return say('Workday returned to the same step. Check for errors.');
        visited.add(id);
        if(kind==='step'){
          say((repair?'Repairing missing answers in ':'Filling ')+step+'…');
          for(let i=0;i<8;i++){
            if(!live(g)||!await active())return;
            await sleep(i===0?170:320);
            const fresh=await read();
            if(!stable(fresh)||fresh.flow.kind!=='step'||fresh.flow.step!==step)return say('Workday changed. Check the step and resume.');
            const ready=fresh.rows.length&&fingerprint(fresh)===fingerprint(state)&&(!fresh.flow.paused||fresh.flow.errors);
            state=fresh;
            if(ready)break;
          }
          show(state);
          if(!live(g)||!await active())return;
          if((state.flow.paused&&!state.flow.errors)||fields().some(f=>f.conflict))return say('Check the selected country, phone code and any Workday errors before continuing.');
          const before=fingerprint(state);
          await fill();
          if(!live(g))return;
          await sleep(270);
          let next=await read();
          if(!stable(next)||next.flow.kind!==kind||next.flow.step!==step)return say('Step changed during filling. Review before continuing.');
          show(next);
          if(before!==fingerprint(next)&&fields().some(f=>f.empty&&!f.touched&&['fact','essay','resume'].includes(f.kind))){
            if(!live(g)||!await active())return;
            await fill();await sleep(180);next=await read();
            if(!stable(next)||next.flow.kind!==kind||next.flow.step!==step)return say('Check the new page before continuing.');
            show(next);
          }
          for(let i=0;i<12&&live(g)&&(next.flow.paused||fields().some(f=>f.uploading));i++){
            if(next.flow.errors)break;
            await sleep(350);next=await read();
            if(!stable(next)||next.flow.kind!==kind||next.flow.step!==step)return;
            show(next);
          }
          mark();
          const missing=fields().filter(f=>f.conflict||f.invalid||f.uploading||f.required&&unanswered(f)||f.workday&&f.kind==='resume'&&!f.empty&&!f.wdUploaded);
          if(missing.length){
            const label=missing[0].label;
            const topic=/artificial intelligence/i.test(label)&&/opt out/i.test(label)?'AI matching preference':label.length>86?label.slice(0,83)+'...':label;
            return say('Check '+topic+(missing.length>1?' and '+(missing.length-1)+' more':'')+' before continuing.');
          }
          if(next.flow.errors)return say('Check the errors Workday still shows. Your existing answers were kept.');
          if(!fields().length||next.flow.paused||busy())return say('Check this step on Workday before continuing.');
          state=next;
        }
        if(!live(g)||!await active())return;
        count++;await arm(kind==='step'?step:'');
        if(!live(g)||!await active())return;
        const sent=await act(kind==='step'?'next':kind,state);
        if(sent!=='sent')return say(({mismatch:'Contact details differ from your profile. Use Check answers against profile and review the highlighted fields.',invalid:'Workday reports an invalid field or changed answers. Check this step.',changed:'Application details changed. Rescan this step.',navigation:'No unique next button. Continue on Workday.',pause:'Workday is busy or a dialog is open. Check this step.'})[sent]||'Check this step and continue on Workday. Stable will never click Submit.');
        say(kind==='step'?'Waiting for Workday to save this step…':'Opening the manual application…');
        const after=await waitChange(g,state,12500);
        if(!after){
          if(!live(g)||!await active())return;
          const latest=await read();
          if(stable(latest)){
            show(latest);
            const bad=fields().find(f=>f.invalid||f.required&&unanswered(f));
            if(bad)return say('Check '+bad.label.slice(0,86)+' before continuing.');
            if(latest.flow.errors)return say('Workday still shows an error. Check the highlighted fields.');
          }
          return say('No new step detected. Check the page before continuing.');
        }
        state=after;
      }
      if(live(g))say('Check this application before resuming.');
    }catch(error){
      if(live(g))say(error.message||'Check Workday and resume.');
    }finally{
      if(g===generation){
        working=false;$('wdControl').textContent='Resume';reportProgress?.();
        await clear();
      }
    }
  }
  function cancel(){
    paused=true;generation++;working=false;const reset=clear();
    say('Paused. Review the current step, then resume.');$('wdControl').textContent='Resume';if(valid())reportProgress?.();return reset;
  }
  $('wdControl').textContent='Start';
  say(enabled?'Checking this application…':'Start to continue completed steps automatically. You submit at Review.');
  return {start,cancel,active:()=>working,toggle:()=>working?cancel():start(),follow:()=>{if(!working&&!paused)start(true);}};
};
