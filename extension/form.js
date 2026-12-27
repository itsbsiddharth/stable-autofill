// Runs only in Chrome's isolated world after a toolbar gesture.
(() => {
  if (globalThis.SAForm) return;
  const {normalize:n,match,option,restricted} = SARules;
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const id=crypto.randomUUID();
  const choiceMenus=new WeakMap(),groupedChoices=new WeakMap();
  const selectingNotice=new WeakSet(), touched=new WeakSet(), contacts=new WeakMap();
  // Chromium emits trusted input during a scripted checkbox click. Keep the
  // reminder visible while still honoring later manual changes and Undo.
  function clickNotice(e){
    selectingNotice.add(e);
    try{e.click();}finally{selectingNotice.delete(e);}
  }
  function contactVersion(e){
    const last=contacts.get(e);
    if(last?.value!==e.value)contacts.set(e,{value:e.value,token:crypto.randomUUID()});
    return contacts.get(e).token;
  }
  const ids=new WeakMap(), edits=new Map(), remote=new Set();
  let seq=0, fields=new Map(), uploadBoxes=[], lastPage='', lastRestriction='', busy=false;
  const attr=(e,name)=>e?.getAttribute(name)||'';
  const short=t=>String(t||'').replace(/\s+/g,' ').trim().slice(0,600);
  const visible=e=>!!(e?.isConnected && !e.closest('[hidden],[inert],[aria-hidden=true]') &&
    e.getClientRects().length && e.checkVisibility?.({checkOpacity:true,checkVisibilityCSS:true})!==false &&
    e.getBoundingClientRect().right>0 && e.getBoundingClientRect().bottom+e.ownerDocument.defaultView.scrollY>=0);
  const text=e=>short(e?.innerText||e?.textContent);
  const byIds=(e,property)=>short(attr(e,property).split(/\s+/).map(x=>text(e.getRootNode().getElementById(x))).join(' '));
  // Keep validation feedback out of writing guidance. Only associate errors
  // explicitly linked to this control, never a nearby field's alert.
  const errorHint=node=>node?.matches('[role=alert],.invalid-feedback,.field-error,.error-message,[data-automation-id=errorMessage]')||
    /(?:^|[-_])errors?(?:$|[-_])/i.test(node?.id||'');
  function linkedError(e){
    const flag=attr(e,'aria-invalid').trim().toLowerCase();
    if(flag==='true')return true;
    const shown=node=>visible(node)&&!!text(node);
    const root=e.getRootNode();
    if(flag!=='false'&&attr(e,'aria-errormessage').split(/\s+/).some(id=>id&&shown(root.getElementById(id))))return true;
    return attr(e,'aria-describedby').split(/\s+/).some(id=>{
      const node=id&&root.getElementById(id);
      return !!node&&errorHint(node)&&shown(node);
    });
  }
  const isFeedback=(e,node)=>errorHint(node)||!!node.id&&attr(e,'aria-errormessage').split(/\s+/).includes(node.id);
  function description(e){
    return short(attr(e,'aria-describedby').split(/\s+/).map(id=>{
      const node=id&&e.getRootNode().getElementById(id);
      return node&&!isFeedback(e,node)?text(node):'';
    }).join(' '));
  }
  const holder='[class*="_fieldEntry_"],[data-automation-id^="formField-"],.ashby-application-form-field-entry,.application-question,.field,.application-field,[role=listitem],.form-group,.form-field,.q,[class*="field-entry"],[class*="formField"],[class*="input-wrapper"],[class*="question-wrapper"]';
  const groupSelector='fieldset,[role=radiogroup],[role=group],[data-automation-id^="formField-"],[role=listitem],.ashby-application-form-field-entry,.q,.field';
  const selectControl='.file-upload__progressbar,.file-upload__filename,input,textarea,select,[role=combobox],button[aria-haspopup=listbox],button[data-automation-id=selectWidget],[data-uxi-widget-type=selectinput],[role=listbox]:not(ul),[role=radiogroup],[role=checkbox],[contenteditable=true][role=textbox],[class*="input-yesno"]';
  const wd=globalThis.SAWorkday?.({visible,text,attr,set,sleep,option});
  const legacy=e=>e.closest('.Select');
  const comboBox=e=>e.closest('.Select-control,.select__value-container,[class*="-ValueContainer"]');
  const usable=e=>visible(e)||e.matches('input[type=radio],input[type=checkbox]')&&(visible(e.closest('label'))||visible(e.labels?.[0]))||e.matches('input[role=combobox]')&&visible(comboBox(e));
  // Only Greenhouse replaces its file input with a progress or filename node.
  const upload=e=>e.closest('.file-upload:not(.js-file-upload)');
  function plain(el){
    if(!el)return '';
    if(!el.querySelector('input,button,textarea,select,[role=combobox],[role=listbox]'))return text(el);
    const c=el.cloneNode(true);
    c.querySelectorAll('input,button,textarea,select,[role=combobox],[role=listbox],script,style').forEach(x=>x.remove());
    return short(c.textContent);
  }
  function heading(e){
    const wdGroup=wd?.record(e);
    if(wdGroup)return wdGroup;
    let section='',group=null;
    const education=e.closest('[data-education-entry],.education-entry,[id=college-wrapper],[role=group][aria-label^="Educational Background Record"]');
    if(education)return {section:'Education',group:education};
    // Shaw nests employer and dates in a wrapper, with the current-job radio as a sibling.
    const history=e.closest('[role=group][aria-label^="Employment History "]')||
      e.closest('[data-employment-entry],.work-experience-entry,.employment-history-wrapper');
    if(history)return {section:'Work Experience',group:history};
    if(/^(school|degree|discipline|(?:start|end)-(?:month|year))--\d+$/.test(e.id)&&(e.closest('.select__container')||location.hostname.endsWith('greenhouse.io')))return {section:'Education',group:null};
    const card=e.closest('fieldset,[role=group],section');
    const named=e.closest('fieldset,[role=group]');
    const topic=short(attr(named,'aria-label')||text(named?.querySelector('legend')));
    if(/^(?:education|academic history|educational background)(?: record| entry)?\s*#?\d+$/i.test(topic))return {section:'Education',group:named};
    if(/^(?:employment history|work history|work experience)(?: record| entry)?\s*#?\d+$/i.test(topic))return {section:'Work Experience',group:named};
    const groupName=short(attr(card,'aria-label')||text(card?.querySelector('legend,h2,h3,h4')));
    if(/references?|emergency contact|referee|supervisor|spouse|dependent/i.test(groupName))return {section:'References',group:card};
    for(let a=e.parentElement;a&&a.tagName!=='BODY';a=a.parentElement){
      if(a.matches('div,section,fieldset,form')){
        let prev=a.previousElementSibling;
        for(let k=0;prev&&k<18;k++,prev=prev.previousElementSibling){
          if(!prev.matches('h2,h3,h4,[role=heading]'))continue;
          if(/references?|emergency contact|referee|spouse|dependents?/i.test(text(prev)))return {section:'References',group:a};
          break;
        }
      }
      const token=attr(a,'data-automation-id')+' '+a.className+' '+a.id;
      const h=a.matches('form,main')?'':text(a.querySelector(':scope > legend,:scope > h2,:scope > h3,:scope > h4,:scope > [role=heading]'));
      if(/\b(reference[s]?|emergency contact|referee|manager information|supervisor|spouse|dependents?)\b/i.test(h))return {section:h,group:a};
      if(/education[-_ ]?\d+|workExperience[-_ ]?\d+|employment[-_ ]?\d+|education-entry|experience-entry/i.test(token)) group??=a;
      if(/education|academic history|work (history|experience)|employment history|professional experience/i.test(h)) {section=h;group??=a;break;}
      if(/educationSection|education-\d|education-entry/i.test(token)) {section='Education';group??=a;break;}
      if(/workExperienceSection|workExperience-\d|experience-entry/i.test(token)) {section='Work Experience';group??=a;break;}
      if(a.tagName==='FORM')break;
    }
    return {section,group};
  }
  // Prefer the actual question over a generic accessible label. Never
  // concatenate a whole section, sibling answers or editable content.
  function promptHeading(e,box,label){
    if(!/^(?:(?:enter |type |write )?(?:your )?(?:answer|response|comments?|explanation)(?: here)?|question \d+)?$/i.test(SARules.fieldLabel(label)))return '';
    let heading;
    for(let group=e.parentElement,depth=0;group&&depth<6&&!group.matches('form,main,body');group=group.parentElement,depth++){
      if(group.querySelectorAll('textarea,input:not([type=hidden]),select,[contenteditable=true]').length!==1)break;
      heading=group.querySelector(':scope > legend,:scope > h2,:scope > h3,:scope > h4,:scope > [role=heading]');
      if(heading||group.matches('fieldset,[role=group],section'))break;
    }
    if(!heading||!visible(heading)||heading.querySelector('input,textarea,select,[contenteditable]')||
       !(heading.compareDocumentPosition(e)&Node.DOCUMENT_POSITION_FOLLOWING))return '';
    const title=plain(heading);
    return title.length>=12&&title.length<=320&&!/@|https?:|\d{7,}/i.test(title)?title:'';
  }
  function labelFor(e,type,box){
    if(type==='file'&&upload(e))return byIds(upload(e),'aria-labelledby')||text(upload(e).querySelector('.upload-label'));
    if(e.matches('input[type=file]')&&e.id==='Resume'&&location.hostname==='apply.deshaw.com')return 'Resume';
    if(e.matches('input[type=number][aria-label]')&&/gpa|salary|bonus/i.test(e.getAttribute('aria-label')))return short(e.getAttribute('aria-label'));
    const linked=byIds(e,'aria-labelledby');
    const own=short([...e.labels||[]].map(plain).join(' '));
    const nearby=plain(box?.querySelector('legend,.ashby-application-form-question-title,[role=heading],label,.label,.application-label,[class*="upload-label"]'));
    if(type==='radio'&&box?.matches('[class*="_fieldEntry_"]'))return short(box.innerText.split('\n').filter(Boolean)[0]);
    if(type==='radio')return plain(box?.querySelector('legend,.ashby-application-form-question-title,[role=heading]'))||byIds(box,'aria-labelledby')||attr(box,'aria-label')||nearby;
    if(e.getAttribute('role')==='spinbutton' && nearby) {
      const unit=attr(e,'aria-label');
      if(/year|month/i.test(unit))return (/^to\b/i.test(nearby)?'To':/^from\b/i.test(nearby)?'From':nearby)+' '+unit;
    }
    const wdLabel=wd&&type==='combobox'&&plain(e.closest('[data-automation-id^="formField-"]')?.querySelector('label,legend'));
    const single=!box||box.querySelectorAll('input:not([type=hidden]),textarea,select').length<=1;
    let label=wdLabel||own||linked||attr(e,'aria-label')||(single?nearby:'');
    if(!label && e.previousElementSibling?.matches('label,span,.label,legend')) label=plain(e.previousElementSibling);
    if(!label && e.parentElement?.childElementCount===1)label=plain(e.parentElement);
    if(!label&&e.placeholder&&/^(?:first name|last name|full name|email|e-mail|phone|mobile|linkedin|github|city|country|postal code|street address)\b/.test(SARules.fieldLabel(e.placeholder)))label=e.placeholder;
    if(!label && e.placeholder && !/^(?:type|enter|select|choose|search|https?)/i.test(e.placeholder))label=e.placeholder;
    if(!label&&box?.matches('[class*="_fieldEntry_"]'))label=plain(box.querySelector('label,legend,h3,h4,p'))||short(box.innerText.split('\n')[0]);
    if(['text','textarea'].includes(type))label=promptHeading(e,box,label)||label;
    if(!label&&/^(?:given-name|family-name|additional-name|name|email|tel|address-level[12]|country-name)$/.test(e.autocomplete||''))return '';
    if(!label)label=(attr(e,'data-automation-id')||e.name||e.id||'').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]/g,' ').replace(/^(?:job application|applicant|candidate|urls?)\s+/i,'');
    return short(label).replace(/^(?:upload|attach|please upload)(?: (?:your|a))? (?=(?:resum|résum|cv|cover letter))/i,'').replace(/\s*\((?:pdf|docx?|max\s?\d+ mb)[^)]*\)\s*\*?$/i,'').replace(/^(?:please enter |your )(?=(?:first name|last name|full name|phone|email|linkedin|github))/i,'');
  }
  const checked=c=>!!c.checked||attr(c,'aria-checked')==='true';
  function value(f){
    const {e,type,choices}=f;
    if(f.wdDate)return wd.dateValue(e);
    if(type==='radio')return choices.findIndex(x=>x.checked||attr(x,'aria-checked')==='true'||attr(x,'aria-pressed')==='true')+'';
    if(f.wdFile&&(f.wdFile.done||f.wdFile.pending))return 'Workday upload';
    if(type==='file'&&f.mpiKey&&e.closest('.js-file-upload')?.querySelector('a[href]'))return 'Existing upload';
    if(type==='file')return upload(e)?text(upload(e).querySelector('.file-upload__filename')):e.files?.[0]?.name||'';
    if(type==='multiselect')return [...e.options].flatMap((o,i)=>o.selected?[i]:[]).join(',');
    if(type==='checkbox'&&choices.length)return choices.map((c,i)=>checked(c)?String(i):'').filter(Boolean).join(',');
    if(type==='checkbox')return e.checked||attr(e,'aria-checked')==='true'?'yes':'';
    if(type==='combobox'){
      if(legacy(e))return text(legacy(e).querySelector('.Select-value-label,.Select-value'));
      if(wd&&e.matches('input')&&e.closest(wd.multi))return wd.chip(e);
      const chip=e.closest('[data-automation-id=multiSelectContainer]')?.querySelector('[data-automation-id=selectedItem]');
      const container=comboBox(e);
      const chosen=(container||e.parentElement?.parentElement)?.querySelector('[class*="singleValue"],[class*="single-value"],.select__multi-value__label');
      const display=chip||chosen||e.querySelector('[role=option][aria-selected=true]');
      return display?text(display):container?'':e.tagName==='INPUT'?e.value:text(e);
    }
    return e.isContentEditable?e.innerText:e.value||'';
  }
  const empty=f=>f.type==='radio'?value(f)==='-1':!value(f).trim()||(['select','combobox'].includes(f.type)&&/^(?:please )?(?:select( an? option| one| value)?|choose( an? option| one)?|search|type here|none selected|month|year|--)[ .…-]*$/i.test(f.type==='select'?text(f.e.selectedOptions[0]):value(f)));
  const postingText=html=>{
    // Inert fragment. Never mount external markup on the application page.
    const t=document.createElement('template');
    t.innerHTML=String(html||'').slice(0,120000).replace(/<\/(?:li|p|div|h[1-6])>|<br\s*\/?>/gi,'\n');
    t.content.querySelectorAll('script,style,form').forEach(e=>e.remove());
    return t.content.textContent.replace(/[ \t]+/g,' ').replace(/\s*\n\s*/g,'\n').trim().slice(0,10000);
  };
  function postingData(doc){
    for(const node of doc.querySelectorAll('script[type="application/ld+json"]')){
      try{
        const items=[JSON.parse(node.textContent)].flat().flatMap(x=>x?.['@graph']||[x]);
        const jobs=items.filter(x=>[x?.['@type']].flat().includes('JobPosting'));
        if(jobs.length===1)return jobs[0];
      }catch{}
    }
  }
  let overview;
  async function loadOverview(){
    if(!/\/(?:application|apply)\/?$/i.test(location.pathname)||location.protocol!=='https:'||
       !/^(jobs\.ashbyhq\.com|jobs\.(?:eu\.)?lever\.co)$/.test(location.hostname)||
       !/^\/[\w.-]+\/[a-f0-9-]{32,36}\/(?:application|apply)\/?$/i.test(location.pathname))return;
    const path=location.pathname;
    if(overview?.path===path||postingData(document)?.description||document.querySelector('meta[property="og:description"]')?.content.length>450)return;
    overview={path};
    try{
      const res=await fetch(location.origin+path.replace(/\/(?:application|apply)\/?$/i,''),{
        credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(2300)});
      if(!res.ok||!res.headers.get('content-type')?.includes('text/html'))return;
      const template=document.createElement('template');
      template.innerHTML=(await res.text()).slice(0,800000);
      const candidate=postingData(template.content);
      if(path!==location.pathname||!candidate?.description||n(candidate.title)!==n(text(document.querySelector('h1,.posting-headline h2'))))return;
      overview={path,candidate};
    }catch{}
  }
  function jobInfo(){
    const first=sel=>short(document.querySelector(sel)?.innerText);
    if(location.hostname==='apply.cis.mpg.de'&&/^\/applications\/\d+\/edit\/?$/.test(location.pathname)&&
       /Internship Application/i.test(document.title)&&document.querySelector('#id_ugrad-degree_type')){
      return {title:'Research Internship',company:'Max Planck Society',description:'Computer and Information Science',mpi:true,application:location.pathname.replace(/\/$/,'')};
    }
    if(location.hostname==='apply.deshaw.com'){
      const roles=[...document.querySelectorAll('.applied-jobs-wrapper li a')].map(text).filter(x=>x&&!/find additional jobs/i.test(x));
      const title=roles.join(' / ')||'Candidate profile';
      const specific=roles.length===1&&/systems developer.*london/i.test(title)&&new URL(location.href).searchParams.get('jobs')==='5295';
      // Short role context from the public vacancy. Do not use application instructions as a job description.
      const description=first('.job-description,[data-job-description]')||(specific?'London Quant Systems developer. Research and trading infrastructure, scheduling, performance and developer tooling. Python, Go or Rust. Linux systems and networking are useful.':'');
      return {title,company:'D. E. Shaw',description,roles,multi:roles.length>1};
    }
    const title=first('[data-automation-id=jobPostingHeader],.posting-headline h2,.job__title h1,.job-title,h1')||document.title;
    const step=wd&&/^(?:autofill with resume|my information|my experience|application questions.*|voluntary disclosures|review)$/i.test(title);
    const bits=(step||/^(?:apply|application|submit|my information|job application|apply for this job)$/i.test(title)?document.title:title).replace(/^Job Application for /i,'').split(/ (?:at|@|\||–|-) /);
    const tab=document.title.split(/ (?:at|@|\||–|-) /);
    const lever=!!document.querySelector('.posting-headline h2')&&tab.length>1&&n(tab[1])===n(bits[0]);
    let company=first('[data-testid=company-name],.company-name,[data-automation-id=companyName],.posting-company')||bits[1]||(lever?tab[0]:tab[1])||'';
    if(/^(?:workday|greenhouse|ashby|lever|apply|careers|jobs)$/i.test(company))company='';
    const source=document.querySelector(wd?'[data-automation-id=jobPostingDescription],.job-description':'[data-automation-id=jobPostingDescription],.job__description,.posting-description,.job-description,[class*="jobDescription"],article,#content');
    const main=source||document.querySelector('main')||document.body;
    let desc=(main?.innerText||'').split(/\n(?:apply for (?:this|the) (?:job|role)|submit your application|first name|full name|given name|my information)\s*\*?\s*\n/i)[0];
    if(!source && main.querySelector('form') && desc===(main.innerText||'')) {
      const nodes=[...main.querySelectorAll('p,li')].filter(p=>!p.closest('form,[role=listitem],.field,[contenteditable]'));
      desc=nodes.slice(0,100).map(text).join('\n');
    }
    const schema=wd?.posting()||postingData(document)||(overview?.path===location.pathname?overview.candidate:null);
    const ashby=location.hostname==='jobs.ashbyhq.com';
    const meta=key=>document.querySelector('meta[property="og:'+key+'"]')?.content?.trim()||'';
    const slug=location.pathname.split('/')[1]||'';
    let role=schema?.title||(ashby?meta('title')||title:bits[0]);
    company=schema?.hiringOrganization?.name||(ashby?
      document.title.split(' @ ')[1]||first('.ashby-job-posting-company-name')||slug:company);
    const rich=schema?.description?postingText(schema.description):'';
    const advertised=meta('description')||document.querySelector('meta[name=description]')?.content?.trim()||'';
    if(rich||ashby||(!source&&advertised.length>350&&/\/(?:application|apply)\/?$/.test(location.pathname)))
      desc=rich||advertised||(ashby?first('.ashby-job-posting-description'):desc);
    const office=ashby&&[...document.querySelectorAll('.ashby-job-posting-left-pane h2')].find(h=>/^locations?$/i.test(text(h)));
    const locations=[schema?.jobLocation].flat().filter(Boolean).map(p=>[p.address?.addressLocality,p.address?.addressCountry?.name||p.address?.addressCountry].filter(x=>typeof x==='string').join(', ')).filter(Boolean);
    const pathPlace=wd?.locationLabel();
    const clearPlace=pathPlace&&locations.length===1&&locations[0].includes('-')&&
      pathPlace.split(/\s+/).every(x=>n(locations[0]).includes(n(x)))?pathPlace.replace(/ (India|Germany|Poland|Canada|France|Japan)$/i,', $1'):'';
    const jobLocation=clearPlace||short(locations.join(' / '))||text(office?.nextElementSibling)||first('.job__location,.posting-categories .location,[data-testid="job-location"],[itemprop=jobLocation],.job-location')||
      (/ (?:-|–|\|) (?:Bangalore|Bengaluru)(?:, (?:Karnataka|India))*$/i.test(title)?title.split(/ (?:-|–|\|) /).at(-1):'')||wd?.locationLabel()||'';
    if(jobLocation&&n(company)===n(jobLocation))company=first('[data-testid=company-name],.company-name,[data-automation-id=companyName],.posting-company')||tab.find((s,i)=>i>0&&n(s)!==n(jobLocation)&&n(s)!==n(bits[0]))||'';
    if(wd&&/^intel\./i.test(location.hostname))company='Intel';
    if(wd&&/^gresearch\./i.test(location.hostname))company='G-Research';
    const route=wd?.route();
    if(route){
      const tenant=route.tenant,brand=({kla:'KLA',intel:'Intel',gresearch:'G-Research',nvidia:'NVIDIA',amd:'AMD',hp:'HP',hpe:'HPE'})[tenant]||tenant[0].toUpperCase()+tenant.slice(1);
      if(!schema?.title&&!source&&(/^(careers?|jobs?|workday|sign in|create account|application|review|my information|my experience|application questions.*|voluntary disclosures)$/i.test(role)||!role))
        role=route.slug.replace(/-+/g,' ');
      if(!company||/^(workday|careers|jobs|application|my information|my experience|sign in)$/i.test(company)||tenant==='kla')company=brand;
    }
    const generic=/^(?:my |candidate |applicant |edit |create your )?profile$|^personal (?:information|details)$|^online application$/i.test(title);
    if((generic||wd)&&!source&&!rich)desc='';
    if(wd&&schema?.description&&!desc)desc=String(schema.description).replace(/<[^>]+>/g,' ');
    const posting=!!wd&&!!(schema?.description||source)&&!source?.querySelector('form,input,textarea,select,[contenteditable=true]')&&!source?.closest('form');
    return {posting,req:route?.id,legalEntity:route&&schema?.hiringOrganization?.name!==company?short(schema?.hiringOrganization?.name):'',closed:!!schema?.closed,location:jobLocation,multi:locations.length>1,source:rich?'Job posting':advertised&&desc===advertised?'Page description':'Page',title:short(role).slice(0,150),company:short(company).slice(0,100),description:desc.trim().slice(0,10000)};
  }
  function roots(){
    const list=[document]; remote.clear();
    for (const root of list){
      if(list.length>45) break;
      for(const el of root.querySelectorAll('iframe')) {
        if(el.tagName!=='IFRAME'||el.hasAttribute('data-sa-ignore')||!visible(el))continue;
        try {
          if(el.contentDocument?.body)list.push(el.contentDocument);
          else if(/greenhouse|lever\.co|ashby|workable|workday|smartrecruiters|icims|recruitee|application|jobs?\.|apply/i.test(el.src)){
            const u=new URL(el.src);
            if(u.protocol==='https:'&&!u.username&&!u.password)remote.add(u.href);
          }
        }catch{}
      }
      const tree=(root.ownerDocument||root).createTreeWalker(root,NodeFilter.SHOW_ELEMENT);
      for(let el=tree.nextNode();el;el=tree.nextNode()) if(el.shadowRoot&&!el.closest('[data-sa-ignore]')&&visible(el))list.push(el.shadowRoot);
    }
    return list;
  }
  // Let Chrome offer its own Gmail suggestion. Never inspect, copy, split or persist a code.
  const verificationLabel=/\b(?:otp|verification (?:code|pin)|one time (?:pass ?code|password|code|pin)|passcode|email (?:confirmation |security |authentication )?code|authentication code|mfa code|two factor code)\b/i;
  function codeField(e){
    if(!e.matches('input,textarea'))return false;
    if(e.matches('[autocomplete~="one-time-code" i]'))return true;
    const hint=[e.name,e.id,attr(e,'aria-label'),byIds(e,'aria-labelledby'),e.placeholder,plain(e.labels?.[0])].join(' ')
      .replace(/([a-z])([A-Z])/g,'$1 $2').replace(/([A-Z])([A-Z][a-z])/g,'$1 $2').replace(/[_-]|\d+/g,' ').replace(/\s+/g,' ');
    return verificationLabel.test(hint);
  }
  const supportedPortal=()=>location.protocol==='https:'&&(
    (location.hostname==='careers.oracle.com'&&/\/job\/\d+\/apply(?:\/|$)/i.test(location.pathname))||
    /(^|\.)(?:myworkdayjobs\.com|greenhouse\.io|ashbyhq\.com|lever\.co|smartrecruiters\.com|workable\.com|icims\.com|recruitee\.com)$/.test(location.hostname));
  function verificationFields(){
    const inputs=[...document.querySelectorAll('input:not(:disabled):not([readonly])')].filter(e=>
      ['number','text','tel'].includes(e.type)&&!e.closest('[data-sa-ignore],nav,[role=search]'));
    const named=inputs.filter(e=>codeField(e)&&visible(e));
    // Our autocomplete hint can make just the first of six anonymous boxes look named.
    const hinted=named.length===1&&named[0].autocomplete==='one-time-code'&&named[0].maxLength===1;
    if(named.length&&!hinted)return named;
    // Some portals only label the enclosing group. Require an explicit prompt for anonymous digits.
    const digits=inputs.filter(e=>e.maxLength===1&&visible(e));
    return digits.length>=4&&digits.length<=8&&digits.every(e=>e.form===digits[0].form)&&
      verificationLabel.test(short(digits[0].closest('fieldset,[role=group],form')?.innerText||document.body.innerText))?digits:named;
  }
  const prepared=new WeakSet();
  // Use only completion metadata. Never read the code or send it to the panel.
  let oracleAttempt,oracleRestart;
  // Oracle may reuse the six boxes or replace them after Send New Code.
  // Never request a resend here. Only react to an actual click on the site.
  function watchOracleRestart(url){
    if(oracleRestart===url)return;
    oracleRestart=url;
    document.addEventListener('click',ev=>{
      const button=ev.target.closest?.('button,[role=button]');
      if(!ev.isTrusted||location.href!==url||!verificationVisible||!button||
         !/^send new code$/i.test(button.textContent.trim())||!visible(button))return;
      oracleAttempt?.stop();
      const until=Date.now()+4000;
      function retry(){
        if(location.href!==url||document.hidden||!verificationVisible||busy)return;
        const boxes=verificationFields();
        if(boxes.length===6&&boxes.every(e=>!completeOracleBox(e))){
          prepareVerification(true);
        }else if(Date.now()<until)setTimeout(retry,250);
      }
      setTimeout(retry,180);
    },true);
  }
  function completeOracleBox(e){
    if(e.required)return e.validity.valid;
    try{e.required=true;return e.validity.valid;}
    finally{e.required=false;}
  }
  function armOracleVerify(inputs){
    const first=inputs[0],url=location.href;
    if(location.origin!=='https://careers.oracle.com'||!/^\/en\/sites\/jobsearch\/job\/\d+\/apply\/email\/?$/.test(location.pathname)||
       inputs.length!==6||oracleAttempt?.first===first)return;
    watchOracleRestart(url);
    oracleAttempt?.stop();
    const controller=new AbortController(),opts={capture:true,signal:controller.signal};
    let timer,expiry;
    const stop=()=>{
      clearTimeout(timer);clearTimeout(expiry);controller.abort();
      if(oracleAttempt?.stop===stop)oracleAttempt=null;
    };
    oracleAttempt={first,stop};
    const buttons=()=>[...document.querySelectorAll('button,[role=button]')].filter(b=>
      visible(b)&&/^verify$/i.test(b.textContent.trim())&&!b.closest('[data-sa-ignore]'));
    document.addEventListener('click',ev=>{
      if(buttons().some(b=>b.contains(ev.target)))stop();
    },opts);
    document.addEventListener('input',ev=>{
      if(!ev.isTrusted||!inputs.includes(ev.target)||ev.isComposing)return;
      clearTimeout(timer);
      timer=setTimeout(()=>{
        if(location.href!==url||!verificationVisible||!document.hasFocus()||document.hidden||
           !inputs.every(e=>e.isConnected&&visible(e)&&completeOracleBox(e)&&
             !e.disabled&&!e.readOnly&&e.getAttribute('aria-invalid')!=='true'))return;
        const matches=buttons(),b=matches[0];
        if(matches.length!==1||b.matches(':disabled,[aria-disabled=true]')||
           b.form&&first.form&&b.form!==first.form)return;
        stop();
        b.click();
      },300);
    },opts);
    expiry=setTimeout(stop,600000);
  }
  function prepareVerification(manual=false){
    if(!supportedPortal()||document.visibilityState!=='visible'||window!==window.top)return false;
    const inputs=verificationFields(),first=inputs[0];
    if(!first||inputs.length>8||inputs.some(e=>e.form!==first.form)||
       inputs.length>1&&!inputs.every(e=>e.maxLength===1||/\bdigit\b/i.test(attr(e,'aria-label'))))return false;
    if(first.autocomplete&&!/^(off|on|one-time-code)$/i.test(first.autocomplete))return false;
    if(!manual&&(prepared.has(first)||document.activeElement!==first&&document.activeElement?.matches('input,textarea,[contenteditable=true]')))return false;
    armOracleVerify(inputs);
    prepared.add(first);
    if(!first.autocomplete||first.autocomplete==='on')first.autocomplete='one-time-code';
    first.focus();
    return document.activeElement===first;
  }
  let verificationVisible=false,observeRoots;
  function scan(){
    const job=jobInfo(),flow=wd?.stage(), groups=new Map(), seen=new Set(), formRoots=roots();
    observeRoots?.(formRoots);
    const pageText=formRoots.map(x=>(x.body||x.host)?.innerText||x.textContent||'').join('\n');
    const codeInputs=new Set(verificationFields());
    const verification=codeInputs.size>0||flow?.kind==='verification'||
      /\b(?:enter|sent|check your (?:email|inbox) for)\b.{0,60}\b(?:verification code|one.time (?:password|code)|otp)\b/i.test(pageText);
    verificationVisible=codeInputs.size>0;
    if(oracleAttempt&&!codeInputs.has(oracleAttempt.first))oracleAttempt.stop();
    const policy=SARules.writingPolicy(pageText),restriction=policy.reason;
    const websites=wd?.websites();
    const list=new Map(),contactForms=new Map(),excludedForms=new Map();
    for(const root of formRoots){
      if(['verification','challenge','create','signin','closed','review','posting','manual'].includes(flow?.kind))break;
      for(const e of root.querySelectorAll(selectControl)){
        if(seen.has(e)||e.disabled||e.matches(':disabled,[aria-disabled=true]')||e.closest('nav,header,footer,[role=search],[role=navigation],[data-sa-ignore]'))continue;
        const owner=e.closest('form');
        if(e.closest('[class*="input-yesno"]')&&e.matches('input[type=checkbox]'))continue;
        if(codeInputs.has(e)||codeField(e))continue;
        // The owner, its heading and its login/payment controls are shared by
        // all of its rows. Recheck once each scan, including after a SPA step.
        if(owner&&!excludedForms.has(owner)){
          const excluded=owner.querySelector('input[type=password]')&&!owner.querySelector('input[type=file]')||
            owner.querySelector('[autocomplete^="cc-"],[autocomplete*=" cc-"]')||
            /^(?:billing|shipping|payment|checkout|credit card|order summary)\b/i.test(text(owner.querySelector('h1,h2,h3'))||document.title)||
            /newsletter|job[-_ ]?alerts?|talent[-_ ]?community|subscribe|mailing[-_ ]?list|search[-_ ]?jobs|log[-_ ]?in|sign[-_ ]?in/i.test([owner.id,owner.className,attr(owner,'aria-label'),text(owner.querySelector('h1,h2,h3,button[type=submit]'))].join(' '));
          excludedForms.set(owner,!!excluded);
        }
        if(excludedForms.get(owner))continue;
        if(e.matches('input[type=search]:not([role=combobox])')&&!(wd&&e.closest(wd.multi)))continue;
        if(e.matches('input[type=hidden],input[type=password],input[type=submit],input[type=reset],input[type=image],input[type=button],input[type=range],input[type=color]')||/one-time-code|password|cc-|username/i.test(e.autocomplete||''))continue;
        if(e.type==='file'&&location.hostname==='jobs.ashbyhq.com'&&!e.id&&!e.labels?.length&&/autofill from resume/i.test(e.parentElement?.parentElement?.innerText||''))continue;
        if(e.closest('.iti__dropdown-content,.select__menu,.Select-menu-outer,[data-sa-ignore]')||e.matches('.select__required-input,.iti__selected-country'))continue;
        if(e.closest('.file-upload')?.querySelector('.file-upload__filename')&&e.type==='file')continue;
        if(e.matches('[role=combobox]:not(input),[data-uxi-widget-type=selectinput]:not(input)')&&e.querySelector('input:not([type=hidden]),button[aria-haspopup=listbox]'))continue;
        if(e.matches('[role=listbox]')&&!e.hasAttribute('tabindex')&&!e.hasAttribute('aria-labelledby'))continue;
        if(wd&&e.closest('[role=listbox]:not(button),[data-automation-id=activeListContainer],[data-automation-widget=wd-popup],[data-automation-id=promptOption]'))continue;
        let type=wd&&e.matches('input:not([type=hidden])')&&e.closest(wd.multi)?'combobox':e.matches('.file-upload__filename,.file-upload__progressbar')?'file':e.matches('[role=radiogroup],[class*="input-yesno"]')?'radio':
          e.matches('select')?'select':e.matches('[role=checkbox]')?'checkbox':
          e.matches('textarea,[contenteditable=true]')?'textarea':
          e.matches('[role=combobox],[role=listbox],button[data-automation-id=selectWidget],button[aria-haspopup=listbox],[data-uxi-widget-type=selectinput]')?'combobox':e.type;
        if(e.readOnly&&type!=='combobox')continue;
        if(e.multiple&&type==='select')type='multiselect';
        const wdFile=type==='file'?wd?.uploadInfo(e):undefined;
        let box=wdFile?.box||(type==='file'?upload(e)||e.closest(holder):e.closest(holder));
        if(type==='file'&&e.closest('.file-picker-label-wrapper'))box=e.closest('.file-picker-label-wrapper');
        if(type==='file'&&!box)box=e.closest('label,[class*="file-upload"],[class*="file_upload"],[class*="attachment"],[class*="upload-container"]')||e.parentElement;
        if(!usable(e) && !(type==='file'&&visible(box)&&box!==e.ownerDocument.body&&(wdFile||box.matches('.file-picker-label-wrapper')||box.querySelector('button,label,[role=button]')||box.matches('label'))))continue;
        if(!box&&e.parentElement?.querySelectorAll('input,select,textarea').length===1)box=e.parentElement;
        let choices=[];
        if(type==='checkbox'){
          const parent=e.closest('fieldset,[role=group]');
          const ashbyGroup=parent?.querySelector('.ashby-application-form-question-title');
          if(parent&&(ashbyGroup||parent.querySelector('legend')||attr(parent,'aria-labelledby')||attr(parent,'aria-label'))){
            const peers=[...parent.querySelectorAll('input[type=checkbox],[role=checkbox]')]
              .filter(c=>c.closest('fieldset,[role=group]')===parent&&!c.disabled&&usable(c)&&!c.querySelector('input[type=checkbox]'));
            if(peers.length>1&&(ashbyGroup||peers.every(c=>c.name===e.name)||SARules.skillQuestion(text(parent.querySelector('legend'))||byIds(parent,'aria-labelledby')||attr(parent,'aria-label'))||/which kinds of projects/i.test(text(parent.querySelector('legend'))))){
              choices=peers;box=parent;choices.forEach(c=>seen.add(c));
            }
          }
        }
        if(type==='radio'){
          if(e.matches('input')&&e.closest('[role=radiogroup]'))continue;
          box=e.closest('[class*="_fieldEntry_"],.ashby-application-form-field-entry')||e.closest(groupSelector)||box;
          if(e.matches('input'))choices=e.name?[...(e.form||root).querySelectorAll('input[type=radio]')].filter(x=>x.name===e.name):[...box?.querySelectorAll('input[type=radio]')||[]];
          else choices=[...e.querySelectorAll('[role=radio],input[type=radio],button[type=button][aria-pressed]')];
          choices.forEach(c=>seen.add(c));
          if(!choices.length)continue;
        }
        const wdWebsite=websites?.inputs.includes(e)||false;
        const titleNode=box?.querySelector('.ashby-application-form-question-title');
        const question=plain(titleNode);
        const wdBox=wd&&e.closest('[data-automation-id^=formField-]');
        const wdLabel=wdBox&&plain(wdBox.querySelector('[data-automation-id=formLabel],legend,:scope > label:not(:has(input[type=radio]))'));
        const wdRequired=!!(wdBox&&
          (attr(wdBox,'aria-required')==='true'||wdBox.querySelector('[data-automation-id=requiredIndicator],[data-automation-id=requiredAsterisk],[aria-label="Required" i],abbr[title="Required" i],label.required')||
           /\*/.test(plain(wdBox.querySelector('legend,label,[data-automation-id=formLabel]')))));
        const locationInput=box?.dataset.fieldPath==='_systemfield_location';
        const label=wdLabel&&type==='radio'?wdLabel:question&&(type!=='checkbox'||choices.length)?question:wdFile?'Resume/CV':wdWebsite?'Website URL':type==='checkbox'&&choices.length?(plain(box.querySelector('legend'))||byIds(box,'aria-labelledby')||attr(box,'aria-label')):labelFor(e,type,box);
        const {section,group}=heading(e);
        const helper=box?.querySelector('p.h,[class*="description"],[class*="help-text"],small');
        const guidance=short(description(e)||(helper&&!isFeedback(e,helper)?text(helper):'')).slice(0,260);
        const options=type==='select'||type==='multiselect'?[...e.options].map(o=>o.label):choices.map(c=>short(attr(c,'aria-label')||byIds(c,'aria-labelledby')||text(c.labels?.[0])||text(c)||c.value));
        const hint=short([e.id,e.name,attr(e,'data-automation-id'),attr(wdBox||box,'data-automation-id'),attr(e,'placeholder')].filter(Boolean).join(' '));
        const required=!!(wdRequired||titleNode?.matches('[class*="_required_"],.required,[aria-required=true]')||/\*/.test(question)||box?.matches('[aria-required=true]')||e.closest('.form-field.required')||type==='file'&&attr(box,'aria-required')==='true'||box?.querySelector('[aria-label="Required question"]')||e.required||attr(e,'aria-required')==='true'||/\*/.test(label)||choices.some(c=>c.required||attr(c,'aria-required')==='true'));
        const identity=type==='file'&&upload(e)||e;
        if(!ids.has(identity))ids.set(identity,'f'+(++seq));
        const key=ids.get(identity);
        if(section&&!groups.has(section.replace(/\d+/g,'')))groups.set(section.replace(/\d+/g,''),new Set());
        const gs=groups.get(section.replace(/\d+/g,''));
        if(group)gs?.add(group);
        const index=group?[...gs].indexOf(group):section==='Education'?Number(e.id.split('--')[1])||0:0;
        const mpiKey=job.mpi&&root===document&&e.id==='id_'+e.name?e.name:'';
        const wdDate=wd?.dateKey(e)||'',wdLanguage=wd?.language(e),wdSkills=wd?.skillInput(e)?wd.chips(e):undefined;
        const wdEmployer=wd&&section==='Work Experience'?group?.querySelector('input[id$="--companyName"]')?.value?.trim():'';
        // A toolbar click on an ordinary contact form may fill basic contact
        // fields. Do not combine unrelated forms or include checkout flows.
        let contactGroup=0;
        if(owner&&!section&&!wd&&!job.mpi){
          if(!contactForms.has(owner)){
            const excluded=owner.querySelector('input[type=password],input[autocomplete*="cc-"],input[autocomplete*="one-time-code"],input[autocomplete*="billing"],input[autocomplete*="shipping"]')||
              /\b(?:payment|billing|checkout|shipping|sign up|register account|invite|someone else|friend|emergency|referr?al|recipient|references?|referees?|subscribe|sign in|log in|verification code)\b/i.test(
                [document.title,owner.id,owner.className,attr(owner,'aria-label'),owner.textContent.slice(0,1800)].join(' '));
            contactForms.set(owner,excluded?0:contactForms.size+1);
          }
          contactGroup=contactForms.get(owner);
        }
        const socialError=!!wd&&/\b(?:twitter|x) handle\b/i.test(label)&&
          /invalid (?:url|twitter username)\b/i.test(e.closest('[data-automation-id^=formField-]')?.innerText||'');
        const wdSocialUrl=!!wd&&['text','url'].includes(type)&&/\b(?:twitter|x) handle\b/i.test(label)&&
          (/social[-_ ]?(?:network|media).*url/i.test(e.id+' '+attr(e.closest('[role=group]')||e,'aria-labelledby'))||
           /^social (?:network|media) urls?$/i.test(text(e.closest('[role=group]')?.querySelector('h2,h3,h4,legend,[role=heading]')))||
           socialError);
        const f={e,choices,socialError,wdSocialUrl,workday:!!wd,question,locationInput,id:key,contactGroup,wdEmployer,wdDate,wdLanguage,wdSkills,wdFile,wdWebsite,mpiKey,label,hint,section,index,type,guidance,touched:touched.has(e)||choices.some(c=>touched.has(c)),auto:e.closest('.phone-input')&&e.id==='country'?'tel-country-code':e.closest('.phone-input')&&e.id==='phone'?'tel-national':e.autocomplete||'',options,required,min:e.minLength>0?e.minLength:0,max:e.maxLength>0?e.maxLength:0};
        list.set(key,f);
      }
    }
    fields=list;lastRestriction=restriction;lastPage=location.href;
    // Workday fires many DOM mutations per keystroke. Only examine actual
    // upload containers, never all non-file fields in the mutation callback.
    uploadBoxes=wd?[...list.values()].map(f=>f.wdFile?.box).filter(Boolean):[];
    const rows=[...list.values()].map(({e,choices,wdFile,...f})=>{
      const orig=list.get(f.id);
      const changed=edits.get(f.id);
      const phoneError=wd&&/^phone number\b/i.test(f.label)&&/enter a phone number in the valid format|number isn't recognized|invalid phone number/i.test(e.closest('[data-automation-id^=formField-]')?.innerText||'');
      const invalid=wdFile?.done?false:!!wdFile?.failed||!!phoneError||!!f.socialError||linkedError(e)||
        choices.some(c=>c!==e&&usable(c)&&linkedError(c))||
        (f.type==='checkbox'&&choices.length?f.required&&empty(orig):e.validity?.valid===false);
      const schoolLabel=f.type==='combobox'&&(legacy(e)||wd&&e.closest(wd.multi))&&/university|school|college/i.test(f.label)?value(orig):'';
      const currency=f.type==='select'&&/currency/i.test(f.label)?e.selectedOptions[0]?.label||'':'';
      const contactToken=['tel','text','email','url'].includes(f.type)&&!f.section&&!empty(orig)&&/name|e-?mail|telephone|phone|linkedin/i.test(f.label)?contactVersion(e):'';
      const phoneFormat=['tel','text'].includes(f.type)&&(f.mpiKey==='phone_number'||/^\s*\+\s*\d/.test(e.placeholder||'')||/use (?:the )?international format/i.test(f.guidance))?'international':'';
      const phoneCheck=phoneFormat&&contactToken&&(!/^\+\d{7,15}$/.test(e.value.replace(/[\s().-]/g,'')));
      const academicValue=/^(ugrad|masters)-(degree_type|university)$/.test(f.mpiKey)?value(orig):'';
      const refereeValue=/^ref_\d+-(name|email)$/.test(f.mpiKey)?value(orig).trim():'';
      const wdCountry=wd&&!f.section&&/^(?:country(?:\s*\/\s*region| or region)?|country of residence)[*: ]*$/i.test(f.label)?(f.type==='select'?e.selectedOptions[0]?.label:value(orig)):'';
      const dialLabel=wd&&/^country phone code\b/i.test(f.label)?(f.type==='select'?e.selectedOptions[0]?.label:value(orig)):'';
      const wdNumber=wd&&/^phone number\b/i.test(f.label)&&['text','tel'].includes(f.type)?e.value.replace(/[\s().-]/g,''):'';
      return {...f,selectedGroup:wd&&f.type==='combobox'&&/\((?:bachelor|master|doctorate)s?\)$/i.test(value(orig))?value(orig):'',choiceMenu:choiceMenus.get(e),aiCategory:groupedChoices.has(e)&&groupedChoices.get(e)===value(orig)?(f.type==='radio'||f.type==='select'?f.options[f.type==='radio'?Number(value(orig)):e.selectedIndex]:value(orig)):undefined,workday:!!wd,wdNumber,wdCountry,dialLabel,websiteValue:f.wdWebsite?e.value:'',wdUploaded:!!wdFile?.done,refereeValue,academicValue,schoolLabel,currency,phoneFormat,contactToken,phoneCheck,uploading:!!wdFile?.pending||e.matches('.file-upload__progressbar'),empty:empty(orig),ours:!!changed&&value(orig)===changed.after,invalid,signature:signature(f)};
    });
    const safeURL=location.origin+location.pathname;
    const blocked=/\b(?:grafyn|independence\s*os|amoh|juice\s*labs\s*(?:ai)?|blueberry\s*capital|safl|the\s*interviews|dhebe\s*digitals|oohpoint)\b/i.test([job.title,job.company,safeURL.replace(/[._/-]/g,' ')].join(' '));
    const login=!flow&&/sign in|log in|create (?:an? )?account|reset password/i.test(job.title)&&!rows.some(r=>r.type==='file');
    const explicit=/job application|apply for (?:this|the)|submit (?:your )?application|apply now|my experience|my information|candidate information/i.test(pageText+' '+document.title);
    const formHeading=[document.title,job.title,...[...document.querySelectorAll('h1,h2,form legend,[role=heading]')].filter(visible).slice(0,6).map(text)].join(' ');
    const personal=rows.some(r=>/e-?mail|full name|first name|given name/i.test(r.label))&&
      rows.some(r=>/github|linkedin|portfolio|university|college|school|degree|skills|technical background|bio\b|graduation/i.test(r.label));
    const eventHeading=/\b(?:hackathon|hackfest|datathon|makeathon|coding marathon|developer summit|career fair|developer conference|research workshop)\b/i.test(formHeading);
    const event=personal&&eventHeading&&
      /\b(?:register|registration|apply|application|sign up|participate|participant|attendee)\b/i.test(formHeading+' '+pageText.slice(0,600));
    const careerProfile=personal&&/\b(?:developer|professional|job seeker|jobseeker|candidate|talent|participant|hacker|applicant|engineering|career) profile\b|\b(?:build|complete|edit|update) your (?:public )?profile\b/i.test(formHeading);
    if(eventHeading||careerProfile){
      for(const row of rows){
        const e=list.get(row.id).e,groups=[];
        for(let group=e.parentElement;group&&group.tagName!=='FORM';group=group.parentElement){
          if(group.matches('fieldset,[role=group],section')){
            groups.push(text(group.querySelector(':scope > legend,:scope > h2,:scope > h3,:scope > h4,:scope > [role=heading]')),attr(group,'aria-label'),byIds(group,'aria-labelledby'));
          }
        }
        const context=[...groups,row.label,row.hint,row.section].join(' ');
        if(/\b(?:team ?mates?|team members?|member \d+|co[- ]?applicant|other participants?|emergency|guardian|parent|reference|mentor details|participant [2-9]|team (?:lead|captain|name|details))\b/i.test(context))
          row.otherPerson=true;
      }
    }
    const profile=event||careerProfile||/\b(?:my profile|(?:create|update|complete|build|manage) (?:your |my |a )?(?:job |candidate |career |professional |talent )?profile|talent (?:community|network)|job seeker profile|candidate profile|applicant profile|career profile|professional profile|edit profile|profile details|educational background|personal details|online application)\b/i.test(job.title+' '+document.title+' '+pageText.slice(0,1000))&&rows.filter(r=>/name|e-?mail|phone|university|education|degree|employer|linkedin|resume/i.test(r.label)).length>=2;
    const likely=!!job.mpi||profile||explicit||rows.some(r=>r.type==='file'&&/resume|cv|résumé/i.test(r.label))||/(greenhouse\.io|lever\.co|ashbyhq\.com|myworkdayjobs\.com|workable\.com|smartrecruiters\.com)$/i.test(location.hostname);
    const assessment=/\b(?:assessment|exam|quiz|take[- ]home|coding challenge|coding test|aptitude test)\b/i.test(job.title) || /(^|\.)(hackerrank|codesignal|testgorilla)\.com$/i.test(location.hostname);
    const expansion=['education','jobs'].filter((key,i)=>[...document.querySelectorAll('button[type=button],input[type=button]')].some(b=>visible(b)&&!b.disabled&&
      (i?/^add (?:another )?(?:employer|work experience|employment record)$/:/^add (?:another )?(?:education|education entry|degree)$/).test(n(text(b)||b.value))));
    if(websites?.add)expansion.push('websites');
    if(wd?.extraSection('Education')?.button)expansion.push('wdEducation');
    if(wd?.extraSection('Languages')?.button)expansion.push('languages');
    if(wd?.extraSection('Work-Experience')?.button)expansion.push('workdayJobs');
    const shaw=location.hostname==='apply.deshaw.com';
    const sponsorNo=shaw&&[...document.querySelectorAll('input[name=sponsorship-required]:checked')].some(e=>n(text(e.closest('label')))==='no');
    const ref=new URL(location.href).searchParams.get('source');
    const originHost=document.referrer?new URL(document.referrer).hostname:'';
    const fromSite=['linkedin.com','indeed.com','glassdoor.com','naukri.com','x.com','twitter.com'].find(h=>originHost===h||originHost.endsWith('.'+h));
    const wdSource=wd&&(['LinkedIn','Indeed','Glassdoor','Naukri','X.com','Employee Referral','Company Website'].find(name=>n(name)===n(ref))||
      (/^(x|twitter|twitter\.com)$/i.test(ref)?'X.com':!ref&&fromSite?({'linkedin.com':'LinkedIn','indeed.com':'Indeed','glassdoor.com':'Glassdoor','naukri.com':'Naukri'}[fromSite]||'X.com'):''));
    const websiteSource=shaw&&new URL(location.href).searchParams.get('source')==='Website';
    const nativeCode=codeInputs.size>0&&supportedPortal()&&!assessment&&!blocked&&!job.closed&&flow?.kind!=='challenge';
    const contest=eventHeading&&/\b(?:submit your (?:solution|project|entry)|project submission|judging rubric|timed (?:test|challenge)|coding assessment|exam questions)\b/i.test(formHeading+' '+pageText.slice(0,1500));
    return {id,job,flow,event,careerProfile,verification,nativeCode,restriction,policy,rows,likely,profile,expansion,sponsorNo,websiteSource,wdSource,blocked:job.closed||flow?.kind==='closed'?'This posting is unavailable or already submitted.':contest?'Complete contest entries yourself.':assessment?'Complete assessments yourself.':blocked?'This employer is on the exclusion list.':login?'Finish signing in, then open the application.':'',host:location.hostname,remote:[...remote]};
  }
  const signature=f=>[n(f.label),f.type,n(f.section),f.index,n(f.hint),f.contactGroup,n(f.guidance),n(f.question),f.min,f.max,f.required,['checkbox','multiselect','radio','select'].includes(f.type)?JSON.stringify(f.options):''].join('|');
  function emit(e){
    const w=e.ownerDocument.defaultView;
    for(const name of ['input','change'])e.dispatchEvent(new w.Event(name,{bubbles:true,composed:true}));
  }
  function set(e,v){
    if(e.isContentEditable)e.textContent=v;
    else {
      const w=e.ownerDocument.defaultView;
      const proto=e.matches('textarea')?w.HTMLTextAreaElement.prototype:e.matches('select')?w.HTMLSelectElement.prototype:w.HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto,'value').set.call(e,v);
    }
    emit(e);
  }
  function file(e,doc){
    const w=e.ownerDocument.defaultView;
    const bytes=Uint8Array.from(atob(doc.data),c=>c.charCodeAt(0));
    if(String.fromCharCode(...bytes.subarray(0,5))!=='%PDF-'||!/\.pdf$/i.test(doc.name)||e.accept&&!/pdf|\*\/\*/i.test(e.accept))return false;
    const dt=new w.DataTransfer();
    dt.items.add(new w.File([bytes],doc.name,{type:'application/pdf'}));
    e.files=dt.files;
    if(e.files?.[0]?.name!==doc.name)return false;
    // Some uploaders synchronously reset the input. The verification pass
    // below checks the visible upload result before reporting completion.
    emit(e);
    return true;
  }
  // Greenhouse uses React Select, including async education catalogs.
  // Open its real menu, use only options owned by this input and verify the
  // committed chip. A filter string is never a successful selection.
  async function reactCombo(f,v,key,allowOther){
    const e=f.e,w=e.ownerDocument.defaultView,root=e.getRootNode();
    if(e.value||e.readOnly)return false;
    let expected=v, search=key==='degree'&&/^(bachelor|master)/i.test(v)?v.split(' ')[0]:v;
    const press=key=>e.dispatchEvent(new w.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
    const asyncList=/^(school|degree|discipline)--/.test(e.id);
    const list=()=>root.getElementById(attr(e,'aria-controls'))||e.closest('.select-shell')?.querySelector('[role=listbox]');
    const pointer=target=>{
      for(const type of ['pointerdown','mousedown','pointerup','mouseup','click']){
        const C=type.startsWith('pointer')?w.PointerEvent:w.MouseEvent;
        target.dispatchEvent(new C(type,{view:w,bubbles:true,composed:true,button:0,buttons:type.endsWith('down')?1:0,cancelable:true,pointerType:'mouse'}));
      }
    };
    if(attr(e,'aria-expanded')!=='true')pointer(e);
    // React may commit a synchronous menu at the event microtask checkpoint.
    await Promise.resolve();
    if(!list()?.querySelector('[role=option]'))await sleep(16);
    let typed=false, previous=null,reopens=0;
    const start=performance.now();
    let until=start+(asyncList?2500:key==='dial'?1600:650);
    try{
      while(e.isConnected&&performance.now()<until){
        const menu=list();
        const options=menu?.querySelectorAll('[role=option]')||[];
        if(options.length&&previous!==options[0]){
          previous=options[0];
          const labels=Array.from(options,o=>short(o.textContent));
          const idx=option(labels,expected,key);
          const chosen=options[idx];
          if(chosen&&visible(chosen)&&!chosen.closest('[aria-disabled=true],a,button')){
            pointer(chosen);
            for(let j=0;j<7;j++){
              if(j===0)await Promise.resolve();
              else await sleep(j>1?30:12);
              if(option([value(f)],expected,key)===0)return expected!==v?'other':true;
            }
            return false;
          }
        }
        if(typed&&allowOther&&key==='school'&&expected===v&&/^school--/.test(e.id)&&e.value===search&&
            performance.now()-start>540&&!options.length&&/^no options$/i.test(text(e.closest('.select-shell')?.querySelector('.select__menu')))){
          expected=search='Other';previous=null;set(e,search);until=performance.now()+1650;
        }
        // Some dial pickers render before their click handlers attach. Retry only
        // while closed, with no committed value or user-entered text.
        if(key==='dial'&&!menu&&attr(e,'aria-expanded')!=='true'&&!value(f)&&
           reopens<2&&performance.now()-start>180+reopens*500&&(!e.value||e.value===search)){
          if(touched.has(e))return false;
          if(e.value===search)set(e,'');
          pointer(e);reopens++;typed=false;previous=null;
          await sleep(24);continue;
        }
        if(!typed){
          typed=true;set(e,search);
        }else if(e.value&&e.value!==search)return false;
        await sleep(asyncList?55:32);
      }
      return false;
    }finally{
      if(e.isConnected&&e.value===search)set(e,'');
      if(attr(e,'aria-expanded')==='true')press('Escape');
      if(e.ownerDocument.activeElement===e)e.blur();
    }
  }
  async function virtualCombo(f,v,key){
    const e=f.e,box=legacy(e),w=e.ownerDocument.defaultView;
    if(!box||e.readOnly||e.value)return false;
    const wanted=s=>option([s],v,key)===0;
    const mouse=(target,type)=>target.dispatchEvent(new w.MouseEvent(type,{bubbles:true,cancelable:true,view:w,button:0}));
    let search='';
    const queries=globalThis.SAEducation?.queries(v,key)||[v];
    try{
      e.focus({preventScroll:true});
      if(!box.querySelector('.Select-menu'))mouse(box.querySelector('.Select-control')||e,'mousedown');
      for(const q of queries.slice(0,4)){
        if(!e.isConnected||e.value&&e.value!==search)return false;
        search=q;set(e,q);
        const until=performance.now()+(key==='school'?750:430);
        while(e.isConnected&&performance.now()<until){
          await sleep(32);
          if(e.value&&e.value!==q)return false;
          const options=[...box.querySelectorAll('.VirtualizedSelectOption,.Select-option,[role=option]')]
            .filter(o=>visible(o)&&!o.matches('.is-disabled,.VirtualizedSelectDisabledOption,[aria-disabled=true]')&&!o.closest('a,button'));
          const choice=options[option(options.map(text),v,key)];
          if(!choice)continue;
          mouse(choice,'mouseover');
          // A virtualized row can be recycled by the menu while the pointer is moving.
          if(!choice.isConnected||!wanted(text(choice)))continue;
          mouse(choice,'mousedown');
          if(choice.isConnected&&wanted(text(choice))){mouse(choice,'mouseup');if(choice.isConnected&&wanted(text(choice)))mouse(choice,'click');}
          for(let i=0;i<10;i++){
            if(wanted(value(f)))return true;
            await sleep(22);
          }
          return false;
        }
      }
      return false;
    }finally{
      if(e.isConnected&&search&&e.value===search)set(e,'');
      if(box.querySelector('.Select-menu'))e.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',keyCode:27,bubbles:true}));
      if(e.ownerDocument.activeElement===e)e.blur();
    }
  }
  async function combo(f,v,key,allowOther,fallback){
    if(f.locationInput&&key==='location'&&f.e.matches('input[role=combobox]')){
      const e=f.e, w=e.ownerDocument.defaultView, city=v.split(',')[0].trim();
      e.focus({preventScroll:true});set(e,city);
      for(let i=0;i<40;i++){
        await sleep(i<3?40:85);
        if(!e.isConnected||e.value!==city||location.href!==lastPage)return false;
        const menu=e.getRootNode().getElementById(attr(e,'aria-controls'));
        const hits=[...menu?.querySelectorAll('[role=option]')||[]].filter(o=>visible(o)&&
          !o.closest('a,button,[aria-disabled=true]')&&n(text(o))===n(v));
        if(hits.length!==1)continue;
        const o=hits[0];
        for(const event of ['pointerdown','mousedown','pointerup','mouseup']){
          if(!o.isConnected)break;
          const C=event.startsWith('pointer')?w.PointerEvent:w.MouseEvent;
          o.dispatchEvent(new C(event,{bubbles:true,cancelable:true,button:0,pointerType:'mouse'}));
        }
        if(o.isConnected)o.click();
        await sleep(50);
        if(n(e.value)===n(v)&&attr(e,'aria-expanded')==='false')return true;
        break;
      }
      if(e.value===city)set(e,'');
      e.blur();return false;
    }
    if(wd&&f.e.matches('input')&&f.e.closest(wd.multi)&&['school','major','dial','country','state','degree','source'].includes(key))return wd.prompt(f.e,v,key);
    if(legacy(f.e)&&f.e.matches('input[role=combobox]'))return virtualCombo(f,v,key);
    if(comboBox(f.e)&&f.e.matches('input[role=combobox]'))return reactCombo(f,v,key,allowOther);
    const e=f.e, doc=e.ownerDocument,w=doc.defaultView;
    if(e.matches('button')&&e.type!=='button'&&!(wd&&!e.form&&!e.hasAttribute('type')&&e.matches('[aria-haspopup=listbox],[data-uxi-widget-type=selectinput]')))return false;
    const old=new Set([...doc.querySelectorAll('[role=option],[data-automation-id=promptOption]')].filter(visible));
    e.focus({preventScroll:true});
    e.dispatchEvent(new w.MouseEvent('mousedown',{bubbles:true,button:0}));
    if(!e.matches('input')&&attr(e,'aria-expanded')!=='true')e.click();
    if(e.matches('input')&&!e.readOnly) {
      set(e,v);
      if(e.closest('[data-automation-id=multiSelectContainer]'))e.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
    }
    for(let i=0;i<(wd?20:10);i++){
      if(!e.isConnected)break;
      const controlled=e.getRootNode().getElementById(attr(e,'aria-controls'));
      const scope=controlled&&(!wd||controlled.querySelector('[role=option],[data-automation-id=promptOption]'))?controlled:(e.matches('[role=listbox]')?e:doc);
      const choices=[...scope.querySelectorAll('[role=option],[data-automation-id=promptOption]')]
        .filter(o=>visible(o)&&!o.closest('a[href],button:not([type=button]),[aria-disabled=true]')&&(!old.has(o)||scope===controlled||scope===e));
      if(wd){
        for(let i=choices.length-1;i>=0;i--)if(choices[i].querySelector('[role=option],[data-automation-id=promptOption]'))choices.splice(i,1);
      }
      const names=choices.map(o=>text(o)||attr(o,'aria-label'));
      if(wd&&['degree','major','degreeStatus','wdLevel','inspectDegree'].includes(key)&&names.length&&names.length<=60)choiceMenus.set(e,names);
      if(key==='choiceGroup'&&names.length&&(touched.has(e)||JSON.stringify(names)!==JSON.stringify(choiceMenus.get(e))))break;
      if(key==='inspectDegree'){
        if(i>=4&&names.length)break;
        await sleep(65);continue;
      }
      let idx=option(names,v,key);
      if(idx<0&&i>=4&&key==='identity'&&fallback){
        idx=option(names,fallback,key);
        if(idx>=0)v=fallback;
      }
      if(idx>=0){
        const item=choices[idx];
        item.dispatchEvent(new w.MouseEvent('mousedown',{bubbles:true,cancelable:true}));
        if(item.isConnected)item.click();
        await sleep(20);
        for(let j=0;wd&&j<10&&option([value(f)],v,key)!==0;j++)await sleep(22);
        return option([value(f)],v,key)===0;
      }
      if(wd&&i>=2&&choices.length){
        const list=choices[0].closest('[role=listbox],[data-automation-id=activeListContainer]');
        if(list&&list.clientHeight&&list.scrollHeight>list.clientHeight)list.scrollTop+=Math.floor(list.clientHeight*0.85);
      }
      await sleep(i<2?25:75);
    }
    if(e.matches('input')&&e.value===v)set(e,'');
    e.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));e.blur();
    return false;
  }
  async function fill(f,item){
    const {e,type,choices}=f, {key,value:v,doc}=item;
    if(key==='inspectDegree'&&wd&&type==='combobox'&&e.matches('button')&&f.required&&!touched.has(e)&&
       /\((?:bachelor|master|doctorate)s?\)$/i.test(value(f))&&usable(e)){
      await combo(f,'',key);
      return 'Existing category kept';
    }
    if(key==='choiceGroup'&&(touched.has(e)||choices.some(c=>touched.has(c))))return 'Changed on page';
    const addMajor=f.mpiKey==='ugrad-degree_type'&&key==='degree'&&type==='text'&&item.degreeBefore&&
      value(f)===item.degreeBefore&&v.startsWith(item.degreeBefore+' in ');
    const correction=item.correctSchool&&key==='school'&&type==='combobox'&&legacy(e)&&value(f)===item.before&&/school|university|college/i.test(f.label);
    const handle=wd&&f.wdSocialUrl&&item.repairHandle&&key==='x'&&v.match(/^https?:\/\/(?:www\.)?(?:x|twitter)\.com\/([a-z0-9_]{1,15})\/?$/i)?.[1];
    const commitAgain=wd&&item.commitAgain&&['text','textarea'].includes(type)&&['notice','expectedCTC','description'].includes(key)&&
      !touched.has(e)&&value(f)===v&&(attr(e,'aria-invalid')==='true'||e.validity?.valid===false);
    const sameAccount=handle&&!touched.has(e)&&value(f)!==v&&
      ['@'+handle,handle,'https://x.com/'+handle,'https://x.com/'+handle+'/'].includes(value(f))&&
      (attr(e,'aria-invalid')==='true'||f.socialError);
    const national=wd&&item.localPhone&&key==='phone'&&['tel','text'].includes(type)&&
      /^\+\d{1,3}$/.test(item.dial)&&/^\d{6,14}$/.test(v)&&
      value(f).replace(/[\s().-]/g,'')===item.dial+v&&
      [...fields.values()].some(r=>/^country phone code\b/i.test(r.label)&&option([r.type==='select'?r.e.selectedOptions[0]?.label||'':value(r)],item.dial,'dial')===0);
    const repair=item.repair&&key==='phone'&&['tel','text'].includes(type)&&
      /^\+\d{7,15}$/.test(v)&&/^\+\d{1,3}$/.test(item.dial)&&v.startsWith(item.dial)&&
      SARules.repairablePhone(value(f),v,item.dial);
    const restore=item.restoreContact&&['first','middle','last','email','phone','linkedin'].includes(key)&&
      ['tel','text','url','email'].includes(type)&&!f.section&&contactVersion(e)===item.restoreContact;
    if(key==='wdSkills'&&wd&&wd.skillInput(e)&&Array.isArray(v)&&usable(e)&&!e.disabled){
      const count=await wd.addSkills(e,v);
      return count===v.length?'Selection made':'Check skill matches';
    }
    if(item.generated&&(touched.has(e)||f.max&&v.length>f.max||f.min&&v.length<f.min))return 'Recheck answer';
    if(item.retryLost&&(touched.has(e)||edits.get(f.id)?.e!==e||edits.get(f.id)?.after!==v))return 'Check on page';
    if(!e.isConnected||(!usable(e)&&type!=='file')||(!empty(f)&&!correction&&!repair&&!restore&&!addMajor&&!national&&!sameAccount&&!commitAgain)||e.disabled||e.matches(':disabled,[aria-disabled=true]'))return 'Changed or already answered';
    if(f.wdDate&&f.wdDate===key){
      if(!await wd.enterDate(e,v))return 'Check date on page';
      edits.set(f.id,{before:'',after:value(f),e});
      return 'Filled';
    }
    if(key==='wdFluent'||key==='wdLevel'||key==='wdEnglish'){
      const lang=wd?.language(e);
      if(!lang||key==='wdEnglish'&&(lang.kind!=='language'||lang.current||v!=='English'))return 'Check language';
      if(key!=='wdEnglish'&&lang.current!=='english')return 'Choose English first';
      if(key==='wdFluent'){
        if(lang.kind!=='fluent'||type!=='checkbox'||checked(e)||choices.length)return 'Check fluency';
        e.click();await sleep(24);
        if(!checked(e))return 'Check fluency';
        edits.set(f.id,{before:'',after:'yes',e,single:true});
        return 'Selection made';
      }
      if(key==='wdLevel'&&lang.kind!=='level')return 'Check rating';
    }
    if(key==='shawNotice'&&location.hostname==='apply.deshaw.com'&&e.matches('input[type=checkbox][name=Confirm]')&&n(f.label).startsWith('click the checkbox to indicate your acknowledgment and acceptance of the foregoing')){
      clickNotice(e);return checked(e)?'Selection made':'Check the notice';
    }
    if(key==='wdNotice'){
      if(!wd||!SARules.workdayNotice(f)||v!=='yes'||!e.matches('input[type=checkbox]')||
         e.closest('a,button,[role=button]')||e.indeterminate||touched.has(e))return 'Review on the page';
      clickNotice(e);
      if(!checked(e))await sleep(30);
      if(!checked(e))return 'Check the agreement';
      edits.set(f.id,{before:'',after:'yes',e,single:true});
      return 'Selection made';
    }
    if(key==='screenNotice'){
      if(!SARules.requiredNotice(f,location.hostname,jobInfo().company)||v!=='yes'||!e.matches('input[type=checkbox]')||
         e.closest('a,button,[role=button]')||e.indeterminate||touched.has(e))return 'Review on the page';
      clickNotice(e);
      if(!checked(e))await sleep(25);
      if(!checked(e))return 'Check the notice';
      edits.set(f.id,{before:'',after:'yes',e,single:true});
      return 'Selection made';
    }
    if(key==='privacyPreference'){
      if(SARules.plainPrivacy(f)!==v||!e.closest('form')||e.closest('a,button,[role=button]')||e.indeterminate)return 'Confirm on the page';
      if(type==='checkbox'){
        if(!e.matches('input[type=checkbox]'))return 'Confirm on the page';
        clickNotice(e);
        if(!checked(e))return 'Confirm on the page';
        edits.set(f.id,{before:'',after:'yes',e,single:true});
        return 'Selection made';
      }
    }
    const skills=key==='workdaySkills'&&!f.section&&SARules.skillQuestion(f.label,f.guidance)||key==='usedSkills'&&SARules.skillSetQuestion(f);
    if(type==='multiselect'){
      if(!skills||!Array.isArray(v)||!v.length||!e.multiple)return 'Check choices on the page';
      const options=[...e.options],picks=v.map(x=>option(options.map(o=>o.label),x,'wdSkills'));
      if(picks.some(i=>i<0||options[i].matches(':disabled,[hidden]')||!options[i].value))return 'Check skill options';
      for(const i of picks)options[i].selected=true;
      emit(e);
      const after=picks.sort((a,b)=>a-b).join(',');
      if(value(f)!==after)return 'Check skill options';
      edits.set(f.id,{before:'',after,e,multiple:picks.map(i=>options[i])});
      return 'Selection made';
    }
    if(type==='checkbox'&&choices.length>1&&Array.isArray(v)&&v.length&&(skills||
        key==='interests'&&n(f.label).replace(/[?* ]+$/,'')==='which kinds of projects are you most excited about working on')){
      const picks=[...new Set(v.map(x=>option(f.options,x,skills?'wdSkills':'interests')))];
      const safe=c=>c&&c.isConnected&&usable(c)&&!c.disabled&&!c.closest('[aria-disabled=true],a,button:not([type=button])')&&
        c.matches('input[type=checkbox],[role=checkbox]')&&!c.matches('input:not([type=checkbox])');
      if(picks.some(i=>i<0||!safe(choices[i])))return 'Check available choices';
      for(const i of picks){
        const c=choices[i];
        if(!safe(c)||checked(c))return 'Check choices on the page';
        c.click();
        if(!checked(c))await sleep(25);
        if(!checked(c))return 'Check choices on the page';
      }
      if(value(f)!==[...picks].sort((a,b)=>a-b).join(','))return 'Check choices on the page';
      edits.set(f.id,{before:'',after:value(f),e,checks:picks});
      return 'Selection made';
    }
    if(type==='checkbox'||e.type==='password'||/one-time-code|password|cc-|username/i.test(e.autocomplete||''))return 'Protected';
    if(type==='file'){
      if(!visible(e)){
        const holderNow=f.wdFile?.box||upload(e)||e.closest('.file-picker-label-wrapper')||e.closest(holder)||e.closest('label')||e.parentElement;
        if(!visible(holderNow))return 'Check attachment';
      }
      if(f.wdFile){
        const now=wd.uploadInfo(e);
        if(!now||now.done||now.pending||now.failed)return 'Check Workday upload';
      }
      if(!e.matches('input[type=file]')||e.files?.length)return 'Check attachment';
      if(!doc||!['resume','letter'].includes(key)||match(f).kind!==key)return 'Check document';
      return file(e,doc)?'Selected locally':'Check attachment';
    }
    if(typeof v!=='string'||!v.trim()||f.max&&v.length>f.max)return 'Check length';
    const before=value(f);
    if(e.type==='number'){
      const probe=e.cloneNode();probe.value=v;
      if(!probe.validity.valid&&!(location.hostname==='apply.deshaw.com'&&key==='gpa'&&!e.hasAttribute('step')&&probe.validity.stepMismatch))return 'Check accepted numeric format';
    }
    if(type==='combobox'){
      if(key==='choiceGroup'&&(!wd||!f.required||touched.has(e)||!choiceMenus.get(e)?.includes(v)))return 'Check selection';
      const selected=await combo(f,v,key,item.schoolFallback,item.fallback);
      if(selected&&key==='choiceGroup')groupedChoices.set(e,v);
      return selected==='other'?'Other selected':selected?'Selection made':'Check selection';
    }
    if(type==='radio'||type==='select'){
      const options=type==='select'?[...e.options].map(o=>o.label):f.options;
      const idx=option(options,v,key);
      const chosen=type==='select'?e.options[idx]:choices[idx];
      if(!chosen||chosen.disabled||attr(chosen,'aria-disabled')==='true')return 'No exact option';
      if(type==='radio'){
        if(!chosen.matches('input[type=radio],button[type=button],[role=radio]')||chosen.closest('a[href],button:not([type=button])'))return 'Check selection';
        chosen.click();
        if(key==='choiceGroup'&&value(f)===String(idx))groupedChoices.set(e,value(f));
        if(value(f)!==String(idx))await sleep(20);
        return value(f)===String(idx)?'Selection made':'Check selection';
      }
      set(e,chosen.value);
      if(key==='choiceGroup'&&e.selectedIndex===idx)groupedChoices.set(e,value(f));
      if(e.selectedIndex!==idx)return 'Check selection';
    } else {
      if(type==='date'&&['completionDate','mpiBirthday'].includes(key)||type==='month'&&['startMonth','gradMonth'].includes(key)){
        const probe=e.cloneNode();probe.value=v;
        if(!probe.validity.valid||probe.value!==v)return 'Check accepted date format';
      }else if(!['text','textarea','tel','email','url','number'].includes(type))return 'Complete manually';
      // Workday saves role descriptions on blur, even when the textarea
      // already displays the new value. Commit each record before moving on.
      const commit=wd&&(type==='textarea'||type==='text'&&/questionnaire/i.test(e.id));
      if(commit){
        e.focus({preventScroll:true});
        if(!e.isConnected||(!empty(f)&&!(commitAgain&&value(f)===v))||e.ownerDocument.activeElement!==e)return 'Check text on page';
      }
      if(commitAgain&&commit){
        // Re-emit the same saved text through the native edit path for React.
        e.select();
        if(!e.ownerDocument.execCommand('insertText',false,v))set(e,v);
      }else set(e,v);
      if(commit){
        await sleep(65);
        if(e.ownerDocument.activeElement===e)e.blur();
        await sleep(90);
        if(!e.isConnected)return 'Verify on page';
      }
      if(value(f)!==v && !(key==='phone'&&value(f).replace(/\D/g,'')===v.replace(/\D/g,'')))return 'Page changed the answer';
    }
    edits.set(f.id,{before,after:value(f),e});
    return 'Filled';
  }
  // A short-lived review binds the exact DOM controls and values in this
  // isolated world. Neither the snapshot nor field values leave the page.
  let pendingAction;
  function stepControl(state,send){
    if(!supportedPortal()||wd||state.blocked||state.verification||state.remote.length||state.restriction||
       !state.likely||!state.rows.length||document.hidden||busy||
       state.rows.some(r=>r.uploading||r.invalid||r.required&&r.empty)||
       [...document.querySelectorAll('input[type=password],[autocomplete=one-time-code],[role=alert],iframe[src*="captcha"],[aria-invalid=true],[aria-busy=true]')].some(e=>visible(e)&&(e.getAttribute('role')!=='alert'||text(e))))return;
    const forms=new Set([...fields.values()].map(f=>f.e.form||f.e.closest('form')));
    const [form]=forms;
    if(forms.size!==1||!form||!form.isConnected||new URL(form.action,location.href).origin!==location.origin||
       form.querySelector(':invalid')||/\b(?:already applied|already submitted|complete assessment|payment|application fee|submit and pay)\b/i.test(form.innerText))return;
    const label=b=>short(b.innerText||b.value||'').toLowerCase();
    const buttons=[...form.elements].filter(b=>visible(b)&&b.matches('button,input[type=button],input[type=submit]'));
    const final=/^submit (?:my |your )?application$/;
    const next=/^(?:next|next step|continue|save and continue)$/;
    if(!send&&buttons.some(b=>/submit|finish|apply now/.test(label(b))))return;
    if(send&&(!/^(?:jobs\.(?:eu\.)?lever\.co|(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io)$/.test(location.hostname)||
       !state.rows.some(r=>r.type==='email'&&!r.empty)||!state.rows.some(r=>r.type==='file'&&!r.empty&&/resume|r.sum.|cv/i.test(r.label))))return;
    const matches=buttons.filter(b=>(send?final:next).test(label(b)));
    const b=matches[0];
    if(matches.length!==1||b.disabled||b.closest('a,[aria-disabled=true]')||b.hasAttribute('formaction')||b.hasAttribute('formtarget')||
       (!send&&b.type!=='button')||[b.title,attr(b,'aria-label')].some(x=>x&&n(x)!==n(label(b))))return;
    if(!send&&/submit|finish|payment|confirm/i.test([b.name,b.id,attr(b,'data-automation-id')].join(' ')))return;
    return b;
  }
  function guardedAction(req){
    const prior=pendingAction;pendingAction=null;
    const state=scan(),send=req.send===true,b=stepControl(state,send);
    if(!b||state.job.title!==req.context.title||state.job.company!==req.context.company||
       state.job.req!==req.context.req||state.job.location!==req.context.location)return false;
    const shape=JSON.stringify(state.rows.map(r=>[r.id,r.signature]));
    if(shape!==req.shape)return false;
    const nodes=[...fields.values()].map(f=>f.e);
    const values=JSON.stringify([...fields.values()].map(f=>value(f)));
    const files=nodes.flatMap(e=>Array.from(e.files||[]));
    if(req.op==='prepareStep'){
      const token=crypto.randomUUID();
      pendingAction={b,nodes,values,files,token,send,until:Date.now()+(send?60000:3000)};
      setTimeout(()=>{if(pendingAction?.token===token)pendingAction=null;},send?60000:3000);
      return token;
    }
    if(!prior||prior.token!==req.token||prior.until<Date.now()||prior.b!==b||prior.send!==send||
       prior.values!==values||prior.nodes.length!==nodes.length||nodes.some((e,i)=>prior.nodes[i]!==e)||
       files.length!==prior.files.length||files.some((f,i)=>f!==prior.files[i]))return false;
    b.click();return true;
  }
  async function action(req){
    if(req.op==='scan'){
      // Greenhouse can show server-rendered controls before React is ready.
      // Only an early first scan waits, and slow external assets cannot stall it.
      if(!fields.size&&/(^|\.)greenhouse\.io$/i.test(location.hostname)&&document.readyState!=='complete'){
        await new Promise(resolve=>{
          const finish=()=>{clearTimeout(timeout);window.removeEventListener('load',finish);resolve();};
          const timeout=setTimeout(finish,2500);
          window.addEventListener('load',finish,{once:true});
        });
      }
      if(wd&&!['challenge','verification'].includes(wd.stage()?.kind))await wd.loadJob(postingData(document));
      else await loadOverview();
      if(req.watch)globalThis.SAWatch?.();
      return scan();
    }
    if(req.document!==id||location.href!==lastPage)throw Error('Page changed. Scan again.');
    if(wd&&['fill','expand','journey'].includes(req.op)&&req.context?.req&&
       (wd.route()?.id!==req.context.req||document.visibilityState!=='visible'))throw Error('Return to the same Workday job to continue.');
    if(req.op==='prepareStep'||req.op==='takeStep')return guardedAction(req);
    function compareContacts(state){
      for(const expected of req.contacts||[]){
        const row=state.rows.find(r=>r.id===expected.id&&r.signature===expected.signature);
        if(!row||row.section||row.empty||!['email','text','url','tel'].includes(row.type))continue;
        const normalize=v=>String(v).trim().replace(/\s+/g,' ').toLowerCase();
        const actual=fields.get(row.id).e.value;
        const clean=v=>expected.key==='phone'?String(v).replace(/[^0-9]/g,''):
          expected.key==='linkedin'?normalize(v).replace(/\/$/,''):normalize(v);
        row.profileMismatch=clean(actual)!==clean(expected.value);
      }
    }
    if(req.op==='audit'){
      const state=scan();
      if(!state.blocked&&!state.verification&&state.likely&&state.id===req.document)compareContacts(state);
      return state;
    }
    if(req.op==='prepareVerification'){
      if(!verificationVisible||busy)return false;
      return prepareVerification(req.manual===true);
    }
    if(req.op==='journey'){
      if(!wd||busy)return 'pause';
      const state=scan();
      if(state.blocked||!state.flow||state.job.req!==req.expect?.req||state.job.title!==req.context.title||
         state.job.company!==req.context.company||state.job.location!==req.context.location)return 'changed';
      if(req.action==='next'){
        compareContacts(state);
        if(state.rows.some(r=>r.profileMismatch))return 'mismatch';
        if(!state.rows.length||state.rows.some(f=>f.invalid||f.uploading||f.empty&&f.required)||
           JSON.stringify(state.rows.map(f=>[f.id,f.signature,f.empty]))!==req.snapshot)return 'invalid';
      }
      return wd.act(req.action,req.email,req.expect);
    }
    if(req.op==='removeBlankEducation'){
      if(busy||location.hostname!=='apply.deshaw.com')throw Error('Review the education record.');
      const state=scan(),entry=fields.get(req.id),row=entry?.e.closest('[id=college-wrapper]');
      const button=row?.querySelector('button[id^="remove-education-"]');
      if(!entry||entry.index<1||entry.section!=='Education'||signature(entry)!==req.signature||state.blocked||!state.likely||
         state.job.title!==req.context.title||!row||!visible(button)||button.disabled||button.type==='submit'&&button.form||
         n(text(button))!=='remove education'||[...row.querySelectorAll('input:not([type=hidden]),textarea,select')].some(e=>
           e.matches('select')?!/^(?:select|month|year|choose)?$/i.test(text(e.selectedOptions[0])):e.matches('[type=radio],[type=checkbox]')?e.checked:!!e.value.trim())||
         row.querySelector('[aria-checked=true]')||[...row.querySelectorAll('.Select-value-label,.Select-value,.select__single-value')].some(el=>text(el).trim()))throw Error('This record may contain data. Check it on the form.');
      button.click();await sleep(75);
      return scan();
    }
    if(req.op==='expand'){
      if(busy)return scan();
      const initial=scan(),url=location.href;
      if(initial.blocked||!initial.likely||initial.job.title!==req.context.title||initial.job.company!==req.context.company)return initial;
      if(wd&&initial.expansion.length){
        busy=true;
        try{
          await wd.expandRecords(req,url);
          if(initial.expansion.includes('websites')&&req.websites)await wd.expand(req.websites,url);
        }finally{busy=false;}
      }
      if(location.hostname!=='apply.deshaw.com'){
        for(const key of initial.expansion){
          if(!['education','jobs'].includes(key))continue;
          const edu=key==='education',section=edu?'Education':'Work Experience';
          const selector=edu?'[data-education-entry],.education-entry':'[data-employment-entry],.work-experience-entry';
          const label=edu?/^add (?:another )?(?:education|education entry|degree)$/:/^add (?:another )?(?:employer|work experience|employment record)$/;
          const count=()=>[...document.querySelectorAll(selector)].filter(visible).length;
          const target=Math.min(6,req[key]||0);
          // Only add to an identifiable, existing repeatable group. Never press Save or Next.
          for(let attempt=0;attempt<target&&count()>0&&count()<target;attempt++){
            const controls=[...document.querySelectorAll('button[type=button],input[type=button]')].filter(b=>visible(b)&&!b.disabled&&!b.closest('a,[role=dialog],[data-sa-ignore]')&&label.test(n(text(b)||b.value)));
            if(controls.length!==1||location.href!==url||!initial.rows.some(r=>r.section===section))break;
            const prev=count();controls[0].click();
            for(let i=0;i<15&&count()===prev;i++)await sleep(35);
            if(count()!==prev+1)break;
          }
        }
        return scan();
      }
      for(const [name,selector,button,label] of [
        ['education','[id=college-wrapper]','#add-education-background-btn','add education'],
        ['jobs','.employment-history-wrapper','#add-another-employee-btn','add another employer']
      ]){
        const target=Math.min(req[name]||0,6);
        for(let i=0;i<target;i++){
          const rows=document.querySelectorAll(selector).length,b=document.querySelector(button);
          if(rows>=target||!visible(b)||b.disabled||!b.matches('button[type=button],input[type=button],[role=button]:not(button),button:not([type])')||
             b.type==='submit'&&b.form||b.closest('a')||n(text(b)||b.value)!==label||location.href!==lastPage)break;
          b.click();
          for(let j=0;j<15&&document.querySelectorAll(selector).length===rows;j++)await sleep(32);
          if(document.querySelectorAll(selector).length!==rows+1)break;
        }
      }
      return scan();
    }
    if(req.op==='guides'){
      const guides=req.guides.filter(g=>fields.has(g.id)&&signature(fields.get(g.id))===g.signature);
      globalThis.SAInline?.sync(guides,fields,id);return true;
    }
    if(req.op==='readDraft'||req.op==='replaceDraft'){
      const state=scan(),f=fields.get(req.id);
      const row=state.rows.find(r=>r.id===req.id),hit=f&&match(f);
      if(state.blocked||!row||row.otherPerson||!f||busy||!usable(f.e)||!['text','textarea'].includes(f.type)||f.e.readOnly||f.e.disabled||
         req.signature!==signature(f)||!(['essay','letter'].includes(hit.kind)||
           state.likely&&!state.verification&&(SARules.narrative(row,hit)||
             (state.event||state.careerProfile)&&SARules.bioQuestion(row)&&hit.kind==='unknown'))||
         state.policy.mode==='blocked'||state.policy.mode==='grammar'&&req.mode!=='grammar'||
         req.context.title!==state.job.title||req.context.company!==state.job.company)throw Error('Recheck the question and writing rules.');
      const original=value(f);
      if(!original.trim()||original.length>6500)throw Error('Enter your draft on the form first (up to 6,500 characters).');
      if(req.op==='readDraft')return original;
      if(original!==req.before||!req.text?.trim()||f.max&&req.text.length>f.max)throw Error('Your draft changed or the edit is too long. Nothing was replaced.');
      set(f.e,req.text);
      if(value(f)!==req.text)throw Error('Check the edit on the form.');
      edits.set(f.id,{before:original,after:req.text,e:f.e});
      return scan();
    }
    if(req.op==='focus'){
      const e=fields.get(req.id)?.e;
      if(!e?.isConnected)throw Error('Field changed. Rescan the page.');
      const target=upload(e)||comboBox(e)||e;
      target.scrollIntoView({block:'center',behavior:'smooth'});
      (upload(e)?.querySelector('button')||e).focus({preventScroll:true});
      target.animate?.([{outline:'3px solid #09856a',outlineOffset:'4px'},{outline:'3px solid transparent',outlineOffset:'4px'}],{duration:1600});return true;
    }
    if(busy)throw Error('Filling in progress');
    busy=true;
    try{
      if(req.op==='clearDuplicate'){
        const state=scan();
        if(!state.job.mpi||state.blocked||state.id!==req.document)throw Error('Recheck this application.');
        const master=[...fields.values()].filter(f=>/^masters-/.test(f.mpiKey)||f.mpiKey==='transcript');
        const targets=master.filter(f=>!empty(f));
        if(targets.length!==2||!targets.every(f=>f.type==='text'&&
           ['masters-degree_type','masters-university'].includes(f.mpiKey)&&value(f)===req.expected[f.mpiKey]&&
           (value(f)===document.getElementById('id_'+f.mpiKey.replace('masters-','ugrad-'))?.value||
            f.mpiKey==='masters-degree_type'&&document.getElementById('id_ugrad-degree_type')?.value.startsWith(value(f)+' in '))))
          throw Error('The degree records changed. Check them on the form.');
        for(const f of targets){
          if(!f.e.isConnected||value(f)!==req.expected[f.mpiKey])break;
          edits.set(f.id,{before:value(f),after:'',e:f.e});set(f.e,'');
        }
        return scan();
      }
      if(req.op==='undo'){
        for(const [key,c] of edits){
          const f=fields.get(key);
          if(f&&c.e===f.e&&f.e.isConnected&&value(f)===c.after){
            if(c.single){f.e.click();touched.add(f.e);}
            else if(c.multiple){
              if(c.multiple.every(o=>o.isConnected&&o.selected&&o.closest('select')===f.e)){
                for(const o of c.multiple)o.selected=false;
                emit(f.e);
              }
            }
            else if(c.checks){
              for(const i of c.checks)if(f.choices[i]?.isConnected&&checked(f.choices[i]))f.choices[i].click();
            }else set(f.e,c.before);
          }
        }
        edits.clear();return scan();
      }
      if(req.op!=='fill')throw Error('Invalid action');
      globalThis.SAWatch?.();
      const start=performance.now(),results={};
      const state=scan();
      if(req.context&&(req.context.title!==state.job.title||req.context.company!==state.job.company))throw Error('The role changed. Open Stable Autofill again.');
      if(state.blocked)throw Error(state.blocked);
      if(req.context&&req.context.location!==state.job.location&&req.items.some(i=>['workRights','workRightsVisa','workRightsCitizen','sponsorship'].includes(i.key)))throw Error('Job location changed. Scan again to check eligibility.');
      const bound=location.href;
      for(const item of req.items.slice(0,160)){
        const f=fields.get(item.id);
        if(location.href!==bound||wd&&req.context?.req&&document.visibilityState!=='visible'||!f||item.signature!==signature(f)){results[item.id]='Recheck page';continue;}
        if(state.rows.some(r=>r.id===item.id&&r.otherPerson)){results[item.id]='Check the participant';continue;}
        if(lastRestriction&&['essay','letter','memory','skill','usedSkills','recentRole','recentOrganization'].includes(item.key)){results[item.id]='Personal response required';continue;}
        if(req.progress&&globalThis.chrome?.runtime?.id){
          try{chrome.runtime.sendMessage({event:'progress',document:id,field:f.id,total:req.items.length,done:Object.keys(results).length}).catch(()=>{});}catch{}
        }
        try{results[f.id]=await fill(f,item);}catch{results[f.id]='Complete manually';}
      }
      // Give controlled inputs a paint to roll back rejected changes.
      await sleep(35);
      // Overlap attachment processing with the remaining fields. Give a slow
      // upload a short grace period, then rely on the completion observer.
      if(req.items.some(i=>i.doc)){
        for(let i=0;i<9;i++){
          const waiting=wd&&req.items.some(item=>{
            const f=fields.get(item.id);
            if(!item.doc||results[item.id]!=='Selected locally'||!f?.wdFile||!f.e.isConnected)return false;
            const status=wd.uploadInfo(f.e);
            return status&&!status.done&&!status.failed;
          });
          if(!waiting&&!document.querySelector('.file-upload__progressbar'))break;
          await sleep(100);
        }
      }
      const next=scan();
      if(location.href!==bound)throw Error('Page changed during fill. Check the new page.');
      for(const [key,outcome] of Object.entries(results)){
        const row=next.rows.find(r=>r.id===key);
        if(row?.wdSkills){
          const values=req.items.find(i=>i.id===key&&i.key==='wdSkills')?.value;
          if(Array.isArray(values)){
            const missing=values.filter(v=>!row.wdSkills.some(s=>option([s],v,'wdSkills')===0));
            results[key]=missing.length?'Check skills · '+missing.join(', '):'Selection made';
          }
        }
        if(!['Filled','Selection made','Other selected','Selected locally'].includes(outcome))continue;
        const planned=req.items.find(i=>i.id===key);
        if(row?.type==='combobox'&&planned&&(/^(screen|workRights|sponsorship)/.test(planned.key))&&option([value(fields.get(key))],planned.value,planned.key)!==0)results[key]='Check selection';
        else if(['checkbox','multiselect'].includes(row?.type)&&!row.ours)results[key]='Check choices on the page';
        else if(row?.wdDate&&Number(wd.dateValue(fields.get(key).e))!==Number(req.items.find(i=>i.id===key)?.value))results[key]='Check date on page';
        else if(row?.uploading)results[key]='Uploading…';
        else if(!row||row.empty||row.invalid||row.workday&&row.type==='file'&&!row.wdUploaded||outcome==='Filled'&&!row.ours)results[key]='Verify on page';
      }
      return {...next,results,elapsed:Math.round(performance.now()-start)};
    }finally{busy=false;}
  }
  // A panel may request a refresh after a genuine edit. No values leave the page in the notification.
  if(globalThis.chrome?.runtime?.id && location.protocol!=='chrome-extension:'){
    let timer;
    const notify=()=>{
      clearTimeout(timer);
      timer=setTimeout(()=>{
        try{chrome.runtime.sendMessage({event:'edited',document:id}).catch(()=>{});}catch{}
      },380);
    };
    // Watch briefly after activation, a fill or a trusted edit.
    let watchUntil=0,changeTimer;
    const watch=()=>{watchUntil=Date.now()+30000;};
    globalThis.SAWatch=watch;
    // Greenhouse replaces the file input with a progress bar, then a filename.
    // Oracle replaces the email form in place without a page load or a Next event.
    // Only react to actual input transitions, never to the digits being typed.
    let verifyTimer;
    const onMutations=records=>{
      if(!wd&&supportedPortal()&&records.some(r=>[...r.addedNodes,...r.removedNodes].some(el=>
        el.nodeType===1&&!el.closest('[data-sa-ignore]')&&(el.matches('input')||el.querySelector('input'))))){
        clearTimeout(verifyTimer);
        verifyTimer=setTimeout(()=>{
          if(document.visibilityState!=='visible')return;
          const current=verificationFields();
          if(oracleRestart===location.href&&verificationVisible&&current.length===6&&!prepared.has(current[0]))
            prepareVerification();
          if(!!current.length===verificationVisible)return;
          try{chrome.runtime.sendMessage({event:'verification-change',document:id}).catch(()=>{});}catch{}
        },120);
      }
      if(fields.size&&records.some(r=>r.target.closest?.('.file-upload')||wd&&
        (r.target.closest?.('[data-automation-id*=file-upload],[data-automation-id=resumeSection],[data-automation-id=autofillPage]')||
         uploadBoxes.some(box=>box.contains(r.target))&&!r.target.closest?.('[data-sa-ignore]'))))notify();
      if(Date.now()>watchUntil)return;
      const control='input:not([type=hidden]),textarea,select,[role=combobox],[role=checkbox],[contenteditable=true][role=textbox]';
      const hasControl=el=>el.nodeType===1&&!el.closest('[data-sa-ignore],.select__menu,.file-upload')&&(el.matches(control)||el.querySelector(control));
      const revealed=r=>{
        // An empty native dropdown often receives its options only after
        // the site finishes loading the country or institution catalogue.
        const select=r.target.closest?.('select');
        if(select&&usable(select)&&!select.disabled&&!select.closest('[data-sa-ignore]'))return true;
        if(r.type!=='attributes')return [...r.addedNodes].some(el=>hasControl(el)||
          el.shadowRoot&&!el.closest('[data-sa-ignore]')&&visible(el));
        const e=r.target;
        if(e.hidden||e.matches('[aria-hidden=true],[inert],:disabled,[readonly],[aria-disabled=true]')||!hasControl(e))return false;
        // Ignore validation and focus styling on controls already present in the scan.
        if(['class','style'].includes(r.attributeName)){
          const controls=e.matches(control)?[e]:e.querySelectorAll(control);
          return Array.from(controls).some(c=>!fields.has(ids.get(c))&&usable(c));
        }
        return true;
      };
      if(!records.some(revealed))return;
      reveal();
    };
    function reveal(){
      if(Date.now()>watchUntil)return;
      clearTimeout(changeTimer);
      changeTimer=setTimeout(()=>{
        try{chrome.runtime.sendMessage({event:'revealed',document:id}).catch(()=>{});}catch{}
      },160);
    }
    const changed=event=>{
      if(!event.isTrusted)return;
      const target=event.composedPath()[0];
      if(event.type==='change'&&fields.size)watch();
      if((event.type==='input'||!busy&&event.type==='change')&&!selectingNotice.has(target)&&
         (ids.has(target)||!busy&&target.matches?.('input,select,textarea,[contenteditable=true]')))touched.add(target);
      if(!busy&&fields.size&&(ids.has(target)||target.closest?.('.file-upload,fieldset.checkbox,.select__container,[role=option]')))notify();
    };
    const clicked=event=>{
      const target=event.composedPath()[0];
      const toggle=target.closest?.('.ashby-application-form-input-yesno');
      if(toggle&&event.isTrusted&&!busy){touched.add(toggle);notify();}
      if(target.closest?.('[role=option],.select__container button,.file-upload button'))changed(event);
      if(!event.isTrusted||busy||!fields.size)return;
      const control=target.closest?.('button,[role=button],input[type=button]');
      if(!control||!/^(?:save (?:and|&) )?(?:continue|next(?: step)?)(?:\s*[→›>])?$/i.test(short(control.innerText||control.value||attr(control,'aria-label'))))return;
      try{chrome.runtime.sendMessage({event:'next-step',document:id}).catch(()=>{});}catch{}
    };
    // Observe the same accessible roots the scanner can fill. Detach listeners
    // when the site discards a step. Never traverse a cross-origin document.
    const tracked=new Map();
    observeRoots=roots=>{
      for(const [root,stop] of tracked)if(!roots.includes(root)){stop();tracked.delete(root);}
      for(const root of roots){
        if(tracked.has(root))continue;
        const observer=new MutationObserver(onMutations);
        observer.observe(root,{childList:true,subtree:true,attributes:true,
          attributeFilter:['hidden','aria-hidden','disabled','aria-disabled','readonly','inert','class','style','label']});
        const controller=new AbortController(),options={capture:true,signal:controller.signal};
        // Composed input and click events cross the shadow boundary.
        if(!root.host){
          root.addEventListener('input',changed,options);
          root.addEventListener('click',clicked,options);
        }
        root.addEventListener('change',changed,options);
        root.addEventListener('load',event=>{
          const el=event.target;
          if(el.tagName==='IFRAME'&&!el.hasAttribute('data-sa-ignore')&&el.contentDocument?.body&&visible(el))reveal();
        },options);
        tracked.set(root,()=>{observer.disconnect();controller.abort();});
      }
    };
    observeRoots([document]);
  }
  globalThis.SAForm={action};
})();
