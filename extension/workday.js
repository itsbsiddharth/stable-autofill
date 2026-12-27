// Workday reuses generic URL, file and prompt controls across unrelated sections.
(()=>{
  if(!/(^|\.)myworkdayjobs\.com$/i.test(location.hostname))return;
  globalThis.SAWorkday=({visible,text,attr,set,sleep,option})=>{
    const headings='h1,h2,h3,h4,h5,h6,legend,[role=heading],[data-automation-id=sectionHeader]';
    const clean=s=>SARules.normalize(s).replace(/[ *:]+$/,'');
    function fieldName(e){
      const field=e.closest('[data-automation-id^=formField-]');
      const label=text(e.labels?.[0])||text(field?.querySelector('label,[data-automation-id=formLabel],legend'))||attr(e,'aria-label');
      return clean(label.replace(/\s*(?:\*?\s*error\s*:|\(required\)|the field .{1,70} is required).*$/is,''));
    }
    const multi='[data-automation-id=multiSelectContainer]';
    const prompts='[data-automation-id=promptOption],[role=option]';
    function locationLabel(){
      // The /en-US/ locale is unrelated to the place of work.
      const slug=location.pathname.match(/\/job\/([^/]+)\/[^/]+_[^/]+(?:\/|$)/i)?.[1];
      if(!slug)return '';
      try{
        const place=decodeURIComponent(slug).replace(/,?-+/g,' ').trim();
        return /^[\p{L} .(),]{2,80}$/u.test(place)?place:'';
      }catch{return '';}
    }
    // Only a job-specific URL at a Workday tenant can start or resume a guided run.
    function route(){
      const tenant=location.hostname.match(/^([a-z0-9-]+)\.wd\d+\.myworkdayjobs\.com$/i)?.[1];
      const m=location.pathname.match(/^((?:\/[a-z]{2}-[A-Z]{2})?\/([\w.-]+)\/job\/(?:([^/]+)\/)?([^/]+)_([a-z0-9-]*\d[a-z0-9-]*))(\/apply(?:\/[^/]+)*)?\/?$/i);
      if(!tenant||location.protocol!=='https:'||!m)return;
      return {tenant,id:m[5],base:m[1],site:m[2],applying:!!m[6],slug:m[4],location:m[3]};
    }
    let posted;
    async function loadJob(schema){
      const r=route();
      if(!r||schema?.description||posted?.base===r.base&&(posted.job||Date.now()-posted.at<30000)||!r.applying&&document.querySelector('[data-automation-id=jobPostingDescription]'))return;
      posted={base:r.base,at:Date.now()};
      try{
        const endpoint='/wday/cxs/'+r.tenant+'/'+r.site+r.base.slice(r.base.indexOf('/job/'));
        const res=await fetch(location.origin+endpoint,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(3600),headers:{Accept:'application/json'}});
        if(!res.ok||!res.headers.get('content-type')?.includes('json'))return;
        const {jobPostingInfo:j,hiringOrganization}=await res.json();
        if(!j||route()?.base!==r.base||typeof j.title!=='string'||typeof j.jobDescription!=='string')return;
        // A repost can append -1 to the URL while retaining the original requisition.
        // Require the exact advertised path as independent evidence for this case.
        const id=clean(j.jobReqId);
        if(id!==clean(r.id)&&(!id||!/-\d+$/.test(r.id)||id!==clean(r.id.replace(/-\d+$/,''))||
          j.externalPath!==r.base.slice(r.base.indexOf('/job/'))))return;
        const places=[j.location,...(Array.isArray(j.additionalLocations)?j.additionalLocations:[])].filter(x=>typeof x==='string'&&x);
        posted={base:r.base,job:{title:j.title,description:j.jobDescription,hiringOrganization,
          jobLocation:places.map(place=>({address:{addressLocality:place}})),closed:j.canApply===false||j.posted===false}};
      }catch{}
    }
    function posting(){
      return posted?.base===route()?.base?posted?.job:undefined;
    }
    const all=(selector,root=document)=>[...root.querySelectorAll(selector)].filter(visible);
    const unique=nodes=>nodes.length===1?nodes[0]:undefined;
    const progress='[data-automation-id=progressBarActiveStep],[aria-current=step]';
    const labels=/^(?:personal information|personal details|my information|my experience|autofill with (?:resume|cv)|application questions(?: \d+(?: of \d+)?)?|voluntary disclosures|self.identification|review(?: your application)?)$/i;
    const signFields='input[type=email],input[autocomplete=username],input[data-automation-id=email],input[data-automation-id="username" i],input[name=email],input[name="username" i],input[autocomplete=email]';
    function access(){
      const passwords=all('input[type=password]');
      const pw=passwords[0];
      const root=pw?.closest('form,[role=dialog],[data-automation-id=signInForm]')||document;
      const email=unique(all(signFields,root));
      const create=passwords.length>1||pw?.autocomplete==='new-password';
      const consent=all('input[type=checkbox]',root).some(e=>!e.checked&&(e.required||attr(e,'aria-required')==='true'));
      const button=unique(all('button[data-automation-id=signInSubmitButton],button[data-automation-id=signInButton],form button[type=submit]',root).filter(b=>/^sign in$/i.test(text(b))&&attr(b,'data-automation-id')!=='utilityButtonSignIn'&&
        !b.disabled&&!b.closest('a,[aria-disabled=true]')&&(!b.form||b.form===pw?.form)));
      return {pw,create,email,button,consent};
    }
    function googleButton(){
      return unique(all('button,[role=button]').filter(b=>/^sign in with google$/i.test(text(b).trim())&&
        !b.disabled&&!b.closest('a,[aria-disabled=true]')&&!b.hasAttribute('formaction')&&!(b.form&&b.type==='submit')));
    }
    // A verification dialog can cover a live sign-in form or application step.
    // Inspect prompt text and control metadata only, including segmented inputs.
    function verification(page){
      const prompt=s=>/\b(?:check your (?:e-?mail|inbox)|verify your (?:e-?mail|identity|account)|e-?mail (?:address )?verification)\b/i.test(s)||
        /\b(?:enter (?:the |your )?(?:\d[- ]digit )?(?:code|passcode|otp)|(?:re)?send (?:a |the |new )?code|code (?:we )?sent to|(?:sent|emailed) (?:you )?a (?:\d[- ]digit )?code)\b/i.test(s)||
        /\b(?:verification|authentication|one[- ]time|security|email confirmation) (?:code|pass ?code|password|pin)\b/i.test(s);
      if(prompt(page)||all('[role=dialog],[aria-modal=true]').some(e=>prompt(text(e))))return true;
      if(all('input[autocomplete~="one-time-code" i],input[name="otp" i]').length)return true;
      return [...document.querySelectorAll('input:not([type=hidden]),textarea')].some(e=>{
        const hint=['name','id','data-automation-id','aria-label','placeholder'].map(k=>attr(e,k)).concat(text(e.labels?.[0])).join(' ')
          .replace(/([a-z])([A-Z])/g,'$1 $2').replace(/([A-Z])([A-Z][a-z])/g,'$1 $2').replace(/[_\d-]+/g,' ').replace(/\s+/g,' ');
        return /\b(?:otp|passcode|(?:email|verification|security|authentication|confirmation|mfa|two factor) (?:code|pin)|one time (?:code|password|pass ?code|pin))\b/i.test(hint)&&visible(e);
      });
    }
    function stage(){
      const r=route();
      if(!r)return;
      const active=all(progress).map(h=>text(h)||attr(h,'aria-label')).find(Boolean)||'';
      const title=all('main h1,main h2,main h3,h1,h2,h3').map(text).find(t=>labels.test(t))||'';
      const heading=labels.test(active)?active:title||active;
      const step=heading.replace(/^(?:current )?step \d+(?: of \d+)?[.:, -]*/i,'').replace(/\s*\(\d+ of \d+\)$/i,'').trim();
      const page=(document.body?.innerText||'').slice(0,5000);
      const challenge=/security check|verify (?:that )?you are human|please complete the captcha/i.test(page);
      if(challenge||verification(page))return {kind:challenge?'challenge':'verification',step:'',errors:false,paused:true,
        google:false,savedLogin:false,base:r.base,req:r.id,tenant:r.tenant};
      const errors=/^\s*Errors Found\s*$/im.test(page)||all('[aria-invalid=true]').length>0||all('[data-automation-id=errorMessage],[data-automation-id=errorSummary],[data-automation-id=formFieldError],[role=alert]').some(e=>text(e)&&!/successfully|saved successfully/i.test(text(e)));
      const {pw,create,email}=access();
      const savedLogin=!!(email?.value&&pw?.matches(':autofill'));
      const submit=all('button,input[type=submit]').some(b=>/^(?:submit(?: (?:my |your )?application)?|finish and submit|review and submit)$/i.test(text(b)||b.value||'')||/submitApplication/i.test(attr(b,'data-automation-id')));
      const google=!!(!pw&&r.applying&&!submit&&!/^review/i.test(step)&&googleButton()&&
        /sign in with (?:email|apple|linkedin)|create account\s*\/\s*sign in/i.test(page));
      const kind=pw?create?'create':'signin':
        /already applied|you have (?:already )?submitted|application submitted|job is no longer available/i.test(page)?'closed':
        google?'signin':submit||/^review\b/i.test(step)?'review':labels.test(step)&&r.applying?'step':
        all('[data-automation-id=applyManually],button').some(e=>clean(text(e))==='apply manually')?'manual':
        !r.applying&&all('[data-automation-id=jobPostingApplyButton]').length?'posting':'waiting';
      const paused=errors||all('[aria-busy=true],[role=progressbar]:not([aria-valuenow])').some(e=>!e.closest('nav'));
      return {kind,step,errors,paused,google,savedLogin,base:r.base,req:r.id,tenant:r.tenant};
    }
    const sent=new Set();
    function act(action,emailAddress,expected){
      const current=stage();
      if(!current||current.base!==expected.base||current.kind!==expected.kind||current.step!==expected.step||
         document.visibilityState!=='visible')return 'changed';
      if(action==='account'&&['signin','create'].includes(current.kind)){
        const {pw,email,button,create,consent}=access();
        if(current.google&&expected.google&&emailAddress&&!current.paused&&!consent){
          const button=googleButton(),key='google:'+current.base;
          if(!button||sent.has(key)||expected.attempted)return 'pending';
          sent.add(key);button.click();return 'google';
        }
        if(!email||!pw||!emailAddress||email.disabled||email.closest('a'))return 'manual';
        if(email.value&&clean(email.value)!==clean(emailAddress))return 'different';
        // Chrome owns the password. Do not read, set, serialize or send it.
        const switchKey='existing:'+current.base;
        if(create&&!current.errors&&!expected.attempted&&!sent.has(switchKey)&&!pw.matches(':autofill')&&!email.value){
          const link=unique(all('button,[role=button]').filter(b=>clean(text(b))==='sign in'&&
            /already have an account\?/i.test(text(b.parentElement))&&!b.disabled&&!b.closest('header,nav,a')&&
            !b.hasAttribute('formaction')&&!(b.form&&b.type==='submit')));
          if(link){sent.add(switchKey);link.click();return 'existing';}
        }
        const saved=expected.savedLogin&&pw.matches(':autofill')&&clean(email.value)===clean(emailAddress);
        if(!email.value&&!email.readOnly&&!pw.matches(':autofill'))set(email,emailAddress);
        if(create){
          if(!current.errors&&pw.autocomplete==='new-password'&&!pw.matches(':autofill')&&
             document.activeElement===document.body&&pw.focus)pw.focus({preventScroll:true});
          return 'create';
        }
        if(current.errors||consent)return 'manual';
        if(expected.attempted)return 'pending';
        const key='signin:'+current.base;
        if(sent.has(key))return 'pending';
        if(!saved||!button||!button.isConnected||!pw.isConnected||!email.isConnected||!pw.matches(':autofill')||
           clean(email.value)!==clean(emailAddress)||button.formAction&&button.hasAttribute('formaction')||
           pw.form&&new URL(pw.form.action,location.href).origin!==location.origin)return 'manual';
        sent.add(key);button.click();return 'sent';
      }
      if(current.paused||all('[role=dialog],[aria-modal=true]').length&&action!=='manual')return 'pause';
      let choices=[];
      if(action==='posting'&&current.kind==='posting')choices=all('[data-automation-id=jobPostingApplyButton]').filter(b=>/^apply(?: now)?$/i.test(text(b)));
      if(action==='manual'&&current.kind==='manual')choices=all('button,[data-automation-id=applyManually]').filter(b=>clean(text(b))==='apply manually');
      if(action==='next'&&current.kind==='step'){
        if(all('[aria-invalid=true],input:invalid,textarea:invalid,select:invalid').length)return 'invalid';
        choices=all('button[data-automation-id="bottom-navigation-next-button"],button[data-automation-id="saveAndContinueButton"]').filter(b=>
          /^(save and continue|next)$/i.test(text(b))&&!/submit|review and|finish/i.test(attr(b,'aria-label')+' '+attr(b,'title')));
      }
      if(!choices.length&&action==='next'&&current.kind==='step'&&labels.test(current.step))
        choices=all('button').filter(b=>clean(text(b))==='save and continue'&&!/submit|review|finish/i.test(attr(b,'aria-label')+' '+attr(b,'title')));
      const b=unique(choices);
      if(!b)return 'navigation';
      if(!b||b.disabled||b.matches(':disabled')||b.closest('[aria-disabled=true],a,[data-sa-ignore]')||
         b.hasAttribute('formaction')||b.form&&b.type==='submit'||!b.matches('button'))return 'manual';
      b.click();return 'sent';
    }
    const sectionFor=name=>document.querySelector('[role=group][aria-labelledby="'+name+'-section"]');
    const panel=(e,name)=>e.closest('[role=group][aria-labelledby^="'+name+'-"][aria-labelledby$="-panel"]');
    function addButton(section){
      const matches=[...section.querySelectorAll('button')].filter(b=>{
        if(!visible(b)||b.disabled||b.closest('a,[role=dialog],[data-sa-ignore],[aria-disabled=true]'))return false;
        // Workday omits type on its own Add buttons. Browsers report "submit"
        // even outside forms. Never click a submitter with a form owner.
        if(b.type!=='button'&&(b.form||b.hasAttribute('type')||!b.matches('[data-automation-id=add-button]')||
          b.closest('[role=group]')!==section))return false;
        return /^(?:add|add another|add website|add another website|\+ add)$/.test(clean(text(b)||attr(b,'aria-label')));
      });
      return matches.length===1?matches[0]:null;
    }
    function record(e){
      for(const [name,section] of [['Education','Education'],['Work-Experience','Work Experience'],['Language','Languages']]){
        const group=panel(e,name);
        if(group)return {group,section};
      }
    }
    const languageControl=g=>g?.querySelector('button[id$="--language"],select[id$="--language"],[data-automation-id=formField-language] button,[data-automation-id=formField-language] select');
    function language(e){
      const group=panel(e,'Language'),control=languageControl(group);
      if(!control)return;
      const current=clean(control.matches('select')?text(control.selectedOptions[0]):text(control)).replace(/^language[: ]+/,'');
      const name=fieldName(e).replace(/\.$/,'').replace(/ (?:proficiency|level|proficiency level)$/,'');
      const level=/^(comprehension|overall|reading|writing|speaking|listening)$/;
      const idPart=clean(e.id.split('--').at(-1)).replace(/(?:proficiency|level)$/,'');
      const kind=e===control?'language':e.matches('input[type=checkbox]')&&name==='i am fluent in this language'?'fluent':
        (level.test(name)||level.test(idPart))&&e.matches('button,select')?'level':'';
      return {current:/^(select one|please select|choose|select)$/.test(current)?'':current,kind};
    }
    function extraSection(name){
      const section=sectionFor(name);
      if(!section||!visible(section))return;
      const prefix=name==='Languages'?'Language':name;
      const rows=[...section.querySelectorAll('[role=group][aria-labelledby^="'+prefix+'-"][aria-labelledby$="-panel"]')].filter(visible);
      return {rows,button:addButton(section)};
    }
    async function expandRecords(req,url){
      for(const [name,limit] of [['Work-Experience',Math.min(req.workdayJobs?.length||0,5)],['Education',Math.min(req.wdEducation||0,4)],['Languages',req.english?1:0]]){
        for(let i=0;i<limit&&location.href===url;i++){
          const {rows,button}=extraSection(name)||{};
          if(!button)break;
          if(name==='Languages'){
            const values=rows.map(g=>languageControl(g)).map(e=>e&&language(e)?.current);
            if(values.some(v=>!v||v==='english'))break;
          }else if(name==='Education'){
            if(rows.length>=limit||rows.length)break;
          }else{
            if(rows.length>=limit||rows.some((g,i)=>{
              const employer=g.querySelector('input[id$="--companyName"]');
              return !employer||employer.value&&clean(employer.value)!==clean(req.workdayJobs[i]);
            }))break;
          }
          button.click();
          for(let j=0;j<25&&extraSection(name)?.rows.length===rows.length;j++)await sleep(35);
          if(extraSection(name)?.rows.length!==rows.length+1)break;
        }
      }
    }
    function dateKey(e){
      if(!e.matches('input[role=spinbutton]'))return '';
      const parts=e.id.match(/^(workExperience|education)-\d+--(startDate|endDate|firstYearAttended|lastYearAttended)-dateSection(Month|Year)-input$/i);
      if(!parts)return '';
      return (/^(startDate|firstYearAttended)$/i.test(parts[2])?'start':/^education$/i.test(parts[1])?'grad':'end')+parts[3];
    }
    function dateValue(e){
      const a=attr(e,'aria-valuetext');
      if(/^(?:MM|YYYY)$/i.test(a))return '';
      return attr(e,'aria-valuenow')||(/^\d+$/.test(a)?a:e.value);
    }
    async function enterDate(e,target){
      const month=dateKey(e).endsWith('Month');
      if(!dateKey(e)||dateValue(e)||!(month?/^(0[1-9]|1[012])$/:/^(19|20)\d\d$/).test(target))return false;
      const w=e.ownerDocument.defaultView;
      const accepted=()=>Number(dateValue(e))===Number(target);
      e.focus({preventScroll:true});e.select();
      for(const digit of target){
        if(!e.isConnected||accepted())break;
        const init={bubbles:true,cancelable:true,key:digit,code:'Digit'+digit,keyCode:digit.charCodeAt(0),which:digit.charCodeAt(0)};
        if(e.dispatchEvent(new w.KeyboardEvent('keydown',init)))e.dispatchEvent(new w.KeyboardEvent('keypress',{...init,charCode:init.keyCode}));
        e.dispatchEvent(new w.KeyboardEvent('keyup',init));
        await sleep(16);
      }
      if(!accepted()&&e.isConnected)set(e,target);
      e.blur();await sleep(40);
      return accepted();
    }
    // Pick only the smallest section owning this heading, never a page-wide Add button.
    function websites(){
      const heading=[...document.querySelectorAll(headings)].find(h=>visible(h)&&/^websites?$/.test(clean(text(h))));
      let found;
      const container=sectionFor('Websites')||document.querySelector('[data-automation-id="websitesSection"],[data-automation-id="websiteSection"]');
      let section=container&&visible(container)?container:heading?.parentElement;
      for(;section&&!section.matches('form,main,body');section=section.parentElement){
        if(section!==container&&[...section.querySelectorAll(headings)].some(h=>visible(h)&&!/^websites?(?: \d+)?$/.test(clean(text(h)))))break;
        const inputs=[...section.querySelectorAll('input[type=text],input[type=url],input:not([type])')].filter(e=>visible(e)&&
          (/^(?:website )?url$/.test(fieldName(e))||/website.*url|webaddress.*url/i.test(e.id+' '+attr(e,'data-automation-id'))));
        const add=addButton(section);
        if(inputs.length)found={inputs};
        if(add||section===container)return {inputs,add};
      }
      return found||{inputs:[]};
    }
    async function expand(count,url){
      for(let i=0;i<2&&location.href===url;i++){
        const {inputs,add}=websites();
        if(!add||inputs.length>=Math.min(count,10))break;
        add.click();
        for(let j=0;j<20&&websites().inputs.length===inputs.length;j++)await sleep(32);
        if(websites().inputs.length!==inputs.length+1)break;
      }
    }
    function uploadInfo(e){
      const doc=e.ownerDocument;
      const group=e.closest('[data-automation-id^=formField-]');
      const label=clean(text(e.labels?.[0])||attr(e,'aria-label')||text(group?.querySelector('label')));
      const resume=s=>/^(?:(?:upload (?:your )?|autofill with )?(?:resume(?:\s*\/\s*cv)?|cv))(?:\s*\([^)]*(?:mb|kb)[^)]*\))?$/.test(clean(s).replace(/\u00e9/g,'e'));
      if(/cover letter|transcript|portfolio|certificate|other documents|supporting document|statement of purpose/.test(label))return;
      const hasOne=doc.querySelectorAll('input[type=file]').length===1;
      if(!hasOne&&/additional|supporting|attachment|optional/.test(label))return;
      const start=hasOne&&[...doc.querySelectorAll(headings+',[data-automation-id=progressBarActiveStep]')].some(h=>visible(h)&&/^autofill with (?:resume|cv)$/.test(clean(text(h))));
      let box;
      for(let p=e.parentElement;p&&p!==doc.body;p=p.parentElement){
        if(p.querySelectorAll('input[type=file]').length>1)break;
        if(p.matches('[data-automation-id="resumeSection"],[data-automation-id="formField-resume"],[data-automation-id="autofillPage"]')||
           [...p.querySelectorAll(headings)].some(h=>visible(h)&&resume(text(h)))){box=p;break;}
      }
      if(!box&&!start&&!resume(label))return;
      box??=group||e.parentElement;
      const content=box.innerText||'';
      const failed=/upload failed|failed to upload|error uploading/i.test(content);
      const success=/successfully uploaded|uploaded successfully/i.test(content);
      const pending=!failed&&!success&&(/uploading\b/i.test(content)||!!box.querySelector('[role=progressbar]'));
      const done=!failed&&!pending&&(success||!!text(box.querySelector('[data-automation-id=fileName],[data-automation-id=file-upload-item-name]')));
      return {box,done,pending,failed};
    }
    function chips(e){
      const root=e.closest(multi);
      if(!root)return [];
      let all=[...root.querySelectorAll('[data-automation-id=selectedItem]')];
      if(!all.length)all=[...root.querySelectorAll('[data-automation-id=selectedItemLabel],[data-automation-id=selectedItemList] li')];
      return all.map(c=>(text(c.querySelector('[data-automation-id=selectedItemLabel],[data-automation-id=promptOption]'))||text(c)||attr(c,'title')).replace(/^[×✕]\s*/,'')).filter(Boolean);
    }
    const chip=e=>chips(e)[0]||'';
    const skillInput=e=>e.matches('input')&&!!e.closest(multi)&&
      (e.id==='skills--skills'||!!e.closest('[data-automation-id=formField-skills]')||clean(text(e.labels?.[0]))==='type to add skills');
    // Only a committed chip counts. Workday can leave both search text and
    // the popup open after each selection in a multi-select.
    async function prompt(e,v,key){
      const doc=e.ownerDocument,w=doc.defaultView,root=e.closest(multi),skills=key==='wdSkills';
      const picked=()=>chips(e).some(s=>option([s],v,key)===0);
      if(!root||e.value||!skills&&chip(e)||e.readOnly||skills&&!skillInput(e))return false;
      const terms=skills?[v]:key==='dial'?[v,v.replace(/^\+/,'')]:SAEducation.queries(v,key);
      if(key==='source'){
        if(option(['X.com'],v,key)===0)terms.push('X.com','Twitter');
        if(option(['Career Site'],v,key)===0)terms.push('Career','Website');
      }
      if(key==='school'&&terms[0]==='Dhanbad')terms.splice(2,0,'Indian Institute of Technology');
      const press=(type,key,code)=>e.dispatchEvent(new w.KeyboardEvent(type,{key,code:key,keyCode:code,which:code,bubbles:true,cancelable:true}));
      const url=location.href;
      let last='';
      try{
        for(const term of [...new Set(terms)].slice(0,4)){
          if(!e.isConnected||url!==location.href||picked()||!skills&&chip(e)||e.value&&e.value!==last)break;
          const prior=new Map([...doc.querySelectorAll(prompts)].filter(visible).map(o=>[o,text(o)]));
          e.focus({preventScroll:true});set(e,term);last=term;
          await sleep(32);
          if(!e.isConnected||e.value!==term||picked())break;
          press('keydown','Enter',13);press('keyup','Enter',13);
          const start=performance.now();
          let stableSince=0,expanded=false;
          while(performance.now()-start<2100&&e.isConnected&&url===location.href){
            if(picked())return true;
            if(e.value&&e.value!==term||!skills&&chip(e))return false;
            const owner=doc.getElementById(attr(e,'aria-controls'));
            const choices=[...doc.querySelectorAll(prompts)].filter(o=>{
              if(!visible(o)||o.closest('a,button:not([type=button]),[aria-disabled=true],[data-automation-id=selectedItem],[data-automation-id=selectedItemList]')||o.querySelector(prompts))return false;
              const bound=o.closest('[data-associated-widget]');
              if(bound&&root.id&&![root.id,e.id].includes(attr(bound,'data-associated-widget')))return false;
              if(owner&&owner.querySelector(prompts)&&!owner.contains(o))return false;
              return owner?.contains(o)||root.contains(o)||prior.get(o)!==text(o);
            });
            const names=choices.map(o=>text(o).replace(/\s+not checked$/i,''));
            let index=option(names,v,key);
            // Intel exposes identical major rows. Never use this tie-break for schools or similar disciplines.
            if(index<0&&key==='major')index=names.findIndex(s=>clean(s)===clean(v));
            if(index>=0){
              const o=choices[index];
              if(o.closest('[role=option]')?.querySelector('input:checked,[aria-checked=true]'))return picked();
              o.dispatchEvent(new w.MouseEvent('mousedown',{button:0,bubbles:true,cancelable:true}));
              if(o.isConnected&&!picked())o.click();
              for(let j=0;j<25&&!picked();j++)await sleep(28);
              return picked();
            }
            // Only open a folder when Workday marks it expandable. A parent
            // category is never accepted as the final source.
            if(key==='source'&&!expanded){
              const category=option(['X.com','LinkedIn'],v,key)>=0?/^social (?:networks?|media)$/:
                option(['Indeed','Glassdoor','Naukri'],v,key)>=0?/^job (?:boards?|portals?)$/:null;
              const branches=choices.filter(o=>category?.test(clean(text(o)))&&o.closest('[aria-expanded=false]')?.matches(prompts));
              if(branches.length===1){
                expanded=true;
                branches[0].click();
                await sleep(70);
                continue;
              }
            }
            // The scrolling viewport can sit inside a non-scrolling listbox.
            const list=choices[0]?.closest('.ReactVirtualized__Grid,[role=listbox],[data-automation-id=activeListContainer]');
            const viewport=list?.scrollHeight>list?.clientHeight?list:list?.closest('[role=listbox]')||list;
            if(viewport&&viewport.clientHeight&&viewport.scrollHeight>viewport.scrollTop+viewport.clientHeight+2){
              viewport.scrollTop+=Math.floor(viewport.clientHeight*0.75);
              await sleep(65);
              stableSince=0;
            }else if(choices.length&&!doc.querySelector('[aria-busy=true]')){
              stableSince||=performance.now();
              if(performance.now()-stableSince>240)break;
            }
            if(performance.now()-start>410&&/no (items|results|matches)/i.test(text(owner||doc.querySelector('[data-automation-widget=wd-popup]'))))break;
            await sleep(45);
          }
        }
        return picked();
      }finally{
        if(e.isConnected&&(!e.value||e.value===last)){
          if(e.value)set(e,'');
          if(skills||!picked()){
            press('keydown','Escape',27);e.blur();
            const heading=sectionFor('Skills')?.querySelector('h4');
            if(skills&&heading&&!heading.closest('a,button'))heading.click();
          }
        }
      }
    }
    async function addSkills(e,values){
      const url=location.href;
      let count=0,missing=0;
      for(const v of values.slice(0,10)){
        if(url!==location.href||!e.isConnected||e.value||missing>=3)break;
        if(chips(e).some(s=>option([s],v,'wdSkills')===0))continue;
        if(await prompt(e,v,'wdSkills')){count++;missing=0;}else missing++;
        await sleep(36);
      }
      return count;
    }
    return {act,stage,route,loadJob,posting,websites,expand,uploadInfo,chip,chips,prompt,multi,locationLabel,skillInput,addSkills,record,language,extraSection,expandRecords,dateKey,dateValue,enterDate};
  };
})();
