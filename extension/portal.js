// Deterministic applicant preferences. Never use the applicant's home country as a job location.
(()=>{
  const norm=s=>SARules.normalize(s||'').replace(/[?*:.\s]+$/,'');
  const select=f=>['radio','select','combobox'].includes(f.type);
  const fact=(key,value)=>typeof value==='string'&&value.trim()?{kind:'fact',key,value:value.trim()}:null;
  const review=reason=>({kind:'review',reason,key:'review'});
  function region(text){
    const s=norm(String(text||'').replace(/\bus\b/g,''));
    const india=/\b(?:india|bengaluru|bangalore|hyderabad|pune|mumbai|gurugram|gurgaon|chennai|noida|delhi|ind)\b/.test(s);
    const uk=/\b(?:london|uk|united kingdom|england|lon|u\.k)\b/.test(s);
    const us=/\b(?:u\.?s\.?a?|united states|new york|nyc|san francisco|seattle|boston)\b/.test(s);
    const overseas=/\b(?:malaysia|penang|kuala lumpur|poland|gdansk|warsaw|krakow|wroclaw|finland|sweden|taiwan|south korea|israel|denmark|spain|belgium|austria|taipei|canada|toronto|paris|france|singapore|germany|berlin|amsterdam|netherlands|australia|dubai|japan|ireland|switzerland|hong kong)\b/.test(s);
    if([india,uk,us,overseas].filter(Boolean).length!==1||/worldwide|anywhere|global remote|international remote|multiple locations|london,? ontario/.test(s))return '';
    return india?'India':uk?'UK':us?'US':'abroad';
  }
  function workChoice(job,p,spons){
    const locations=job.roles?.length?job.roles.map(region):job.multi?[]:[region([job.title,job.location].filter(Boolean).join(' '))];
    if(!locations.length||locations.some(x=>!x))return;
    const answers=locations.map(place=>spons?(place==='India'?p.indiaSponsor:place==='US'?p.usSponsor:p.foreignSponsor):
      place==='India'?p.indiaAuthorized:place==='US'?p.usAuthorized:p.foreignAuthorized);
    if(!answers[0]||new Set(answers).size!==1)return;
    return {answer:answers[0],locations:[...new Set(locations)]};
  }
  // The internship portal has two fixed degree blocks with identical visible labels.
  // Match the degree level explicitly, even if only one education record is saved.
  function qualification(profile,level){
    const pattern=level==='ugrad'?/^(bachelor|b[. ]?(tech|s|e|a)\b)/i:/^(master|m[. ]?(tech|s|e|a)\b)/i;
    const records=(profile.education||[]).filter(e=>pattern.test(e.degree||''));
    return records.length===1?records[0]:null;
  }
  function duplicateMasters(rows,p){
    const ed=qualification(p,'ugrad');
    if(!ed?.school||p.education.length!==1)return;
    const degree=k=>rows.find(r=>r.mpiKey===k)?.academicValue;
    const expected={'masters-degree_type':ed.degree,'masters-university':ed.school};
    if(degree('ugrad-university')!==ed.school)return;
    const name=degree('ugrad-degree_type');
    if(name!==ed.degree&&(!ed.major||name!==ed.degree+' in '+ed.major))return;
    if(!Object.entries(expected).every(([k,v])=>degree(k)===v))return;
    const other=rows.some(r=>/^(masters-|transcript$)/.test(r.mpiKey)&&!Object.hasOwn(expected,r.mpiKey)&&!r.empty);
    if(!other)return expected;
  }
  function mpi(f,data,page){
    const p=data.profile||{},k=f.mpiKey||'';
    const current=p.mpiApplication&&page.job.application===p.mpiApplication;
    if(/^ref_/.test(k)){
      const ref=review('Enter an approved referee’s details');
      if(data.prefs?.disabled?.some(key=>['mpiRefName','mpiRefEmail'].includes(key))||!current||!/^ref_0-(name|email)$/.test(k)||!p.mpiRefName||!p.mpiRefEmail)return ref;
      const pair={'ref_0-name':p.mpiRefName,'ref_0-email':p.mpiRefEmail};
      if(page.rows.some(r=>r.refereeValue&&(!Object.hasOwn(pair,r.mpiKey)||r.refereeValue!==pair[r.mpiKey])))return ref;
      return fact('mpiReferee',pair[k])||ref;
    }
    if(['field','time_periods','where_hear_option','where_hear'].includes(k)&&!current)return review('Choose for this application');
    const key={birthday:'mpiBirthday',birth_city:'mpiBirthCity',birth_country:'mpiBirthCountry',
      citizenship:'mpiCitizenship',address_street:'mpiStreet',address_street2:'mpiStreet2',
      address_city:'mpiCity',address_state:'mpiState',address_zip_code:'mpiPostal',address_country:'country',
      phone_number:'phone',url:'portfolio',field:'mpiResearch',time_periods:'mpiAvailability',
      where_hear_option:'mpiSource',where_hear:'mpiDetails'}[k];
    if(key){
      if(k==='birthday'&&!/^\d{4}-\d{2}-\d{2}$/.test(p[key]||''))return review('Add a birth date in Settings');
      return fact(key,p[key])||review('Add in Settings or enter on this form');
    }
    const academic=k.match(/^(ugrad|masters)-(.+)$/);
    if(academic){
      const [,level,part]=academic,ed=qualification(p,level);
      if(!ed)return review('No matching degree on file');
      if(part==='degree_type')return fact('degree',[ed.degree,ed.major].filter(Boolean).join(' in '));
      if(part==='university')return fact('school',ed.school)||review('Check university');
      if(part==='year')return fact('gradYear',ed.gradYear)||review('Check graduation year');
      if(part==='overall_gpa'||part==='major_gpa'){
        const major=part==='major_gpa',score=major?ed.majorGpa:ed.gpa,scale=major?ed.majorScale:ed.scale;
        if(data.prefs?.fillGrades&&[score,scale].every(x=>/^\d+(?:\.\d+)?$/.test(x))&&+scale>0&&+score<=+scale)
          return fact(major?'majorGpa':'gpa',score+'/'+scale);
        return review(major?'Only use a separate official major GPA':'Check GPA and grading scale');
      }
      return review('Use official class figures only');
    }
    if(k==='cv'||k==='gender')return SARules.match(f,p);
    if(f.type==='file')return review('Choose the matching PDF');
    return review('Check on this application');
  }
  function roleLocation(f,match,p,page){
    if(p.bangaloreRoles!=='Yes'||!page.likely||page.job?.multi||page.job?.mpi||f.section||
       match.kind!=='fact'||!['city','state','location'].includes(match.key)||
       /postal|address|home|permanent|mailing|billing|birth|residen|university|school/i.test(f.hint+' '+f.label)||
       !/\b(?:current|present) (?:location|city|state|town)\b/i.test(f.label)&&
       page.rows?.some(x=>/street|address (?:line|1)|zip code|postal code/i.test(x.label)))return match;
    const place=page.job?.location||page.job?.title||'';
    if(!/\b(?:Bangalore|Bengaluru)\b/i.test(place)||/[\/;|]|\b(?:Hyderabad|Pune|Chennai|Mumbai|Delhi|Noida|Gurgaon|Gurugram|multiple|remote)\b/i.test(place))return match;
    const city=f.options?.some(x=>/^Bengaluru$/i.test(x))?'Bengaluru':'Bangalore';
    return {...match,value:{city,state:'Karnataka',location:city+', Karnataka, India'}[match.key]};
  }
  // Screen only positive questions that a saved fact fully answers. A fellowship
  // is work experience, but isn't necessarily an employee relationship.
  function screening(label,p,page,disabled){
    if(disabled.includes('screenOfficial')&&label.includes('government official'))return review('Check government status.');
    const answer=(key,reason)=>p[key]==='No'?{...fact(key,'No'),screening:reason}:p[key]===undefined?null:review('Check this answer in Application screening.');
    const employee='No current or former employee roles on file';
    const family='No immediate family employed by a company';
    const agreement='No non-compete or non-solicitation agreement';
    const official='No government role or close government ties';
    const intel=/^intel\.wd\d+\.myworkdayjobs\.com$/.test(page.host);
    if(intel&&label==='i understand and agree that any false information, misrepresentation, or omission of facts in this document or in any document i have completed or supplied regarding my application for employment will be considered as dishonest and deception, as such, justification for refusal to hire, or immediate termination of employment without recourse'){
      if(p.screenIntelAccuracy!=='Yes')return review('Review the Intel accuracy statement.');
      return {...fact('screenIntelAccuracy','I certify and warrant that the information and details supplied by me in this document are true, accurate and correct, as well as up to date'),screening:'Check that the application is accurate and current'};
    }
    const q=label.replace(/\?\s*current employees?:? please apply (?:internally|via the internal (?:career site|portal)).*$/,'');
    const company=s=>s&&s.length<=95&&/^[\p{L}\d][\p{L}\d&'(),. /-]*$/u.test(s)&&
      !/\b(?:or|not|never|without|except|unless|if|only|contractor|consultant|intern|fellow|vendor|supplier|family|relative|spouse|partner|government|public|shareholder|client|officer|director|do|have|are|will|can|accept|agree|able|eligible|willing|need|require)\b/.test(s);
    const employer=q.match(/^(?:are you (?:currently )?(?:a |an )?(?:current or former |current |former |previous )?employee (?:of|at)|have you (?:ever |previously )?been an employee (?:of|at)|(?:are you (?:currently )?|have you (?:ever |previously )?been |were you (?:ever |previously )?)employed (?:by|at)) (.+)$/);
    if(employer&&company(employer[1]))return answer('screenEmployee',employee);
    const relative=q.match(/^(?:are you an? (?:immediate )?family member(?: \(parent, child, sibling, spouse\/partner\))? of (?:a partner at|an employee (?:of|at))|do you have (?:any )?(?:immediate )?family members? (?:currently )?(?:working (?:at|for)|employed (?:by|at))) (.+)$/);
    if(relative&&company(relative[1]))return answer('screenFamily',family);
    if(/^(?:did you sign|have you signed|are you (?:currently )?(?:bound by|subject to)|do you have) (?:any |an? )?non[- ]?(?:compete|competition|solicit(?:ation)?)(?: (?:and|or|and\/or) non[- ]?solicit(?:ation)?)? agreements?(?: with your (?:current|previous|former) employer(?: \(or other company\))?)?(?: that (?:might impact or prevent you to work in any way for intel|(?:would|could|may) (?:prevent|restrict) you from (?:working (?:here|for us)|joining us)))?$/.test(q))return answer('screenRestrictions',agreement);
    if(/^(?:do you own, control or have an economic interest in|do you (?:own|hold|have an economic interest in)) (?:any )?intellectual property(?: rights?)?(?: \(patents, trademarks, or copyrights\))?$/.test(q))return answer('screenIP','No intellectual property ownership or economic interests');
    if(/^(?:if hired, )?do you (?:intend|plan) to (?:maintain|continue|engage in|hold) (?:any )?(?:secondary|outside|other) (?:non-intel )?employment(?: or engage in a non-intel business activity)?(?:\? if yes, please note that such employment or activity may be subject to review and approval)?$/.test(q))
      return answer('screenOutside','No plans for secondary work if hired');
    if(/^(?:are you (?:currently )?a government official|do you (?:currently )?work for (?:the |a )?government)$/.test(q))return answer('screenOfficial','No government role');
    if(/^(?:do you have (?:any |a )?close relationship with a government official|is (?:anyone in your (?:immediate )?family|an immediate family member) a government official)$/.test(q))return answer('screenGovTies','No close government ties');
    const business='who has worked or is working with intel on government related business in the last twelve months or is reasonably likely to work with intel in the next six months';
    if((intel&&q==='are you a government official '+business+'? do you have any close relationship (such as a family member) with a government official '+business+'? if you answer yes to one of the questions or both questions, respond yes')||
       /^are you or (?:any (?:member of your (?:immediate )?family|of your (?:immediate )?family members)|an immediate family member) (?:a )?government officials?$/.test(q)){
      return p.screenOfficial==='No'?answer('screenGovTies',official):review('Check both government questions.');
    }
  }
  function postal(f,data,page){
    if(f.section||f.index||!['text','textarea','number','tel'].includes(f.type))return;
    const label=norm(f.label).replace(/\s*\((?:optional|required)\)$/,'')
      .replace(/^(?:please )?(?:enter |provide )?(?:your )?/,'');
    const hint=norm(String(f.hint||'').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]/g,' '));
    const context=[label,hint,f.guidance,f.auto].join(' ');
    if(/\b(?:contact person|previous|former|alternate|alternative|other|employer|company|university|college|school|job site|workplace|office|billing|shipping|card|payment|delivery|reference|referee|spouse|parent|emergency|recruiter|manager|supervisor|birth|temporary|recipient|confidential|verification|password|security|one.time|otp)\b/i.test(context))return;
    const auto=norm(f.auto).split(' ').at(-1);
    const prefix=label.replace(/^(?:residential|postal|permanent|home|mailing) (?=(?:street|address))/,'');
    let key='';
    if(/^(?:(?:street )?address(?: line)? ?1|street address)$/.test(prefix))key='postalStreet';
    if(/^(?:(?:street )?address(?: line)? ?2|street address 2)$/.test(prefix))key='postalStreet2';
    if(/^(?:zip(?: code)?|postal code|postcode|post code|(?:zip(?: code)?|postal code)\s*\/\s*(?:postal code|zip(?: code)?)|pin ?code)$/.test(label))key='postalCode';
    if(!key&&/^(?:address|line [12]|street|[a-z]?\d+)?$/.test(prefix))key={'address-line1':'postalStreet','address-line2':'postalStreet2','postal-code':'postalCode'}[auto];
    if(!key)return;
    const p=data.profile||{};
    const value=p[key]?.trim();
    if(!value)return review('Add a postal address in Settings.');
    const peers=page.rows||[];
    const hasAddress=peers.some(x=>!x.section&&/\b(?:street address|address(?: line)? ?1|city|town)\b/i.test(x.label));
    if(!hasAddress&&!f.workday&&!['address-line1','address-line2','postal-code'].includes(auto))return review('Confirm the address context.');
    if(key!=='postalCode'&&!['text','textarea'].includes(f.type)||f.max>0&&value.length>f.max||
       f.type==='number'&&!/^[1-9]\d*$/.test(value))return review('Check the address format.');
    if(key==='postalStreet'&&p.postalStreet2&&!peers.some(x=>!x.section&&(/address(?: line)? ?2\b/i.test(x.label)||x.auto==='address-line2'))){
      if(data.prefs?.disabled?.includes('postalStreet2'))return review('Check the full street address.');
      const full=value+', '+p.postalStreet2.trim();
      if(f.max>0&&full.length>f.max)return review('Full street address exceeds this field’s limit.');
      return fact(key,full);
    }
    return fact(key,value);
  }
  function profileContact(f,label,p,page,disabled){
    if(!page.profile&&!/^(?:jobs\.ashbyhq\.com|jobs\.(?:eu\.)?lever\.co)$/.test(page.host))return;
    if(f.workday||f.index||!['text','email','tel','url'].includes(f.type)||
       !/^(?:personal (?:information|details)|contact (?:information|details)|links|social profiles|basic information)?$/.test(norm(f.section)))return;
    const q=label.replace(/\s*\((?:optional|required)\)$/,'').replace(/^(?:please )?(?:enter |provide )?(?:your )?/,'');
    const alias=[
      [/^(?:candidate|applicant) full name$|^full name \(as on resume\)$/,'full name'],
      [/^(?:candidate|applicant|contact) e-?mail(?: address| id)?$/,'email'],
      [/^(?:candidate|applicant|personal|primary) (?:mobile|phone)(?: number)?$/,'phone'],
      [/^(?:where are you currently (?:located|based)|location of residence)$/,'current location'],
      [/^linkedin(?: profile)?(?: url| link)?(?:,? if available| \(if available\)| \(link\))?$/,'linkedin url'],
      [/^github(?: profile)?(?: url| link)?(?:,? if available| \(if available\)| \(link\))?$/,'github url'],
      [/^(?:portfolio(?: site)?|personal (?:website|site))(?: url| link)?$|^website\s*\/\s*portfolio(?: url)?$/,'portfolio url']
    ].find(([pattern])=>pattern.test(q))?.[1];
    if(!alias)return;
    if(page.verification||page.restriction||f.touched||f.empty===false||
       /\b(?:alternate|other|work email|company|emergency|referee|preferred|desired|verification|otp|password|billing|shipping)\b/i.test([f.hint,f.guidance,f.auto].join(' ')))
      return review('Check the contact field.');
    const result=SARules.match({...f,label:alias},p);
    if(result.kind!=='fact')return result;
    if(disabled.includes(result.key)||f.max>0&&result.value.length>f.max)return review('Check the saved contact detail.');
    return result;
  }
  function match(f,data,page){
    if(page?.host==='apply.cis.mpg.de'&&page.job?.mpi)return mpi(f,data,page);
    if(!page?.likely||page.blocked||/reference|dependent|spouse|manager|emergency|parent/i.test(f.section))return null;
    const p=data.profile||{},label=norm(f.label).replace(/^(?:q(?:uestion)?\s*)?\d{1,3}[.):]\s*/,''),hint=f.hint||'',shaw=page.host==='apply.deshaw.com';
    const disabled=data.prefs?.disabled||[];
    if(page.event||page.careerProfile){
      if(f.otherPerson)return review('Check who this field belongs to.');
      if(/\b(?:team name|team size|teammate|project idea|what (?:will|do) you (?:build|plan)|availability|travel|attend|dietary|shirt size|commitment|code of conduct|project submission|proposed solution)\b/i.test(label))
        return review('Your decision or original response is needed.');
      if(!f.index&&['text','email','tel','url','textarea','number'].includes(f.type)&&
         !/\b(?:alternate|emergency|work email|verification|password|otp|billing|shipping|guardian|preferred|referee)\b/i.test([f.hint,f.guidance,f.auto].join(' '))){
        const q=label.replace(/^(?:your |participant |attendee |hacker |applicant )/,'').replace(/ \((?:required|optional)\)$/,'');
        if(SARules.bioQuestion(f))
          return {kind:'essay',key:'essay',bio:true};
        const key=[
          [/^(?:full name|name as on (?:id|resume))$/,'full'],
          [/^(?:contact |personal )?e-?mail(?: address| id)?$/,'email'],
          [/^(?:mobile|contact|phone)(?: number| no)?$/,'phone'],
          [/^(?:github|git hub)(?: profile)?(?: link| url)?$/,'github'],
          [/^linkedin(?: profile)?(?: link| url)?$/,'linkedin'],
          [/^(?:personal website|portfolio)(?: link| url)?$/,'portfolio'],
          [/^(?:college|university|institute|institution)(?: name)?$|^college\s*\/\s*university$/,'school'],
          [/^(?:field of study|academic major|branch of study|discipline)$/,'major'],
          [/^(?:graduation year|year of graduation|passing year|year of passing)$/,'gradYear']
        ].find(([re])=>re.test(q))?.[1];
        if(key){
          const education=['school','major','gradYear'].includes(key);
          const value=(education?(p.education?.length===1?p.education[0][key]:null):p[key])?.toString().trim();
          if(disabled.includes(key)||!value||f.max>0&&value.length>f.max||
             f.type==='url'&&!['linkedin','github','portfolio'].includes(key)||f.type==='tel'&&key!=='phone'||
             f.type==='email'&&key!=='email'||f.type==='number'&&key!=='gradYear')return review('Check this profile detail.');
          return fact(key,value);
        }
      }
    }
    const contact=profileContact(f,label,p,page,disabled);
    if(contact)return contact;
    if(!f.section&&!f.index){
      if((f.locationInput||label==='location'&&/\blocation of residence\b/i.test(f.guidance))&&['text','combobox','select'].includes(f.type))
        return fact('location',p.location);
      if(['text','textarea'].includes(f.type)&&/^(?:where (?:have you |did you )?(?:most recently|last) work(?:ed)?|most recent (?:workplace|organization))$/.test(label)){
        const r=p.jobs?.[0];
        if(!r?.title||!r.employer||disabled.some(k=>['title','employer'].includes(k)))return review('Check your most recent experience.');
        const role=r.title+', '+r.employer;
        const value=/\bfellow\b/i.test(r.title)?role+' (research fellowship)':role;
        return fact('employer',f.max&&f.max<value.length?role:value);
      }
      if(select(f)){
        if(/(?:^|[.]\s+)(?:do you currently reside within commuting distance or )?are you (?:open to relocation|willing to relocate)(?: to (?:the local [\w .&-]+ office\(s\) designated in this post|the job location))?$/.test(label)&&
           !/\b(?:without|expense|immediately|cost|days|weeks|months)\b/.test(label))return fact('screenRelocation',p.screenRelocation);
        const company=norm(page.job?.company);
        const past=label.match(/^have you (?:ever |previously )?worked (?:at|for) (.+?)(?: in the past)?(?: in a full-time, part-time, contractor or intern capacity)?$/);
        if(past&&company&&past[1]===company&&p.screenOtherWork==='No'&&p.screenEmployee==='No'&&!disabled.includes('screenEmployee')&&
           !p.jobs?.some(r=>norm(r.employer).includes(company)||company.includes(norm(r.employer))))
          return fact('screenOtherWork','No');
        if(/\bpreviously worked at, or if currently working at pricewaterhousecoopers \(pwc\), who is our independent auditor$/.test(label)&&p.screenPwC==='No')
          return fact('screenPwC',f.options?.find(o=>/^no\s*[-–]\s*i have never been employed by pwc\.?$/i.test(o))||'No');
        if(/which of the following best describes your [“"]?u\.s\. person[”"]? status$/.test(label)&&p.screenUSPerson==='No'&&p.screenUSOther==='Yes'&&
           !disabled.includes('screenUSOther')&&f.options?.length===3&&f.options.some(o=>/citizen of Cuba, Iran, North Korea, or Syria AND I am NOT a U\.S\. person$/i.test(o)))
          return fact('screenUSPerson',f.options.find(o=>/^none of the above; i am a citizen of a different country$/i.test(o)));
      }
    }
    // Some Workday tenants put instructions for internal candidates inside the question.
    // Workday can repeat a question as its own section legend.
    if(f.workday&&select(f)&&(!f.section||norm(f.section)===label||norm(f.section)==='professional experience')&&
       /^how many years of (?:relevant )?(?:professional experience do you have(?: related to this (?:position|role))?|work experience related to this (?:position|role) do you have)$/.test(label)&&
       !disabled.includes('experience')&&/^\d+$/.test(p.experience))return fact('experience',String(p.experience));
    if(f.workday&&select(f)&&!f.section){
      const tenant=page.flow?.tenant, facts=data.prefs?.employerFacts;
      const issued=label.match(/^have you ever been issued (?:a|an) ([a-z0-9-]+) employee id or \1 email address\? this includes individuals who were interns, co-ops, temporary, and contractors at \1$/);
      if(issued&&issued[1]===tenant&&p.screenEmployee==='No'&&p.screenOtherWork==='No'&&!disabled.includes('screenEmployee')&&
         !disabled.includes('screenOtherWork')&&facts?.[tenant]?.issuedId==='No'&&!p.jobs?.some(r=>norm(r.employer).includes(tenant)))return fact('screenEmployee','No');
      if(label==='do you meet the minimum age requirements for the role in the location to which you are applying'&&
         region(page.job?.location)==='India'&&!page.job?.multi&&facts?.[tenant+':'+page.flow?.req]?.minimumAge==='Yes')return fact('minimumAge','Yes');
      const subsidiary=label.match(/^have you worked or are you currently working for ([a-z0-9-]+) or any of its subsidiaries as either an employee or contractor$/);
      if(subsidiary&&subsidiary[1]===page.flow?.tenant&&norm(page.job?.company).split(' ').includes(subsidiary[1])&&
        p.screenEmployee==='No'&&p.screenOtherWork==='No'&&!disabled.includes('screenEmployee')&&!disabled.includes('screenOtherWork')&&
        !p.jobs?.some(r=>norm(r.employer).includes(subsidiary[1])))return fact('screenEmployee','No');
      const agency=label.match(/^are you currently or have you within the (?:last|past) \d{1,2} months ever worked (?:at|for) (.+?) through a third[- ]party company or agency$/);
      const prior=label.match(/^have you (?:previously been|been previously|ever been) employed (?:by|at) ([^?]+)\?\s*\(?if you are a current (.+?) employee,? (?:please )?do not (?:use|complete|submit) this application(?: process)?[.,; ]+(?:please )?apply (?:through|via) the (?:\2 )?(?:internal (?:website|portal|career site)|intranet(?: website)?)[. ]*\)?$/);
      const company=norm(page.job?.company);
      if(company&&(agency?.[1]===company||prior&&prior[1]===company&&prior[2]===company)&&p.screenEmployee==='No'&&!disabled.includes('screenEmployee')&&
          p.screenOtherWork==='No'&&!disabled.includes('screenOtherWork')&&!p.jobs?.some(r=>norm(r.employer).includes(company)||company.includes(norm(r.employer))))
        return fact('screenEmployee','No');
    }
    if(f.workday&&select(f)&&!f.section&&p.screenEmployee==='No'&&!disabled.includes('screenEmployee')&&
       /^(?:have you (?:ever |previously )?(?:worked (?:for|at)|been employed (?:by|at))|are you (?:a |an )?(?:current or former |former )?employee of) (?:this company|us|our company|our organi[sz]ation)(?: (?:before|in the past))?$/.test(label)&&
       page.job?.company&&!p.jobs?.some(r=>norm(r.employer).includes(norm(page.job.company)))&&p.screenOtherWork==='No'&&!disabled.includes('screenOtherWork'))
      return fact('screenEmployee','No');
    if(f.workday&&f.section==='Work Experience'&&label==='location')return fact('location',p.jobs?.[f.index]?.location);
    if(f.workday&&!f.section&&select(f)&&/^(?:country\/region|country or region|country \/ region)$/.test(label))return fact('country',p.country);
    if(f.workday&&!f.section&&select(f)&&/^(?:state\/province|state or province|state \/ territory)$/.test(label))return fact('state',p.state);
    if(f.workday&&!f.section&&page.wdSource&&/^(?:how did you (?:hear|learn) about (?:us|this (?:job|role|position|opportunity))|source)$/.test(label))
      return fact('source',page.wdSource);
    if(['text','url'].includes(f.type)&&(!f.section||/^(social network urls|social profiles|links)$/i.test(f.section))){
      const social=label.match(/^(?:please )?(?:provide |enter )?(?:your )?(linkedin|facebook|twitter|x|github) (profile(?: url| link)?|url|handle)$/);
      if(social){
        const key=social[1]==='twitter'?'x':social[1];
        if(disabled.includes(key))return review('Excluded in settings');
        if(social[2]==='handle'){
          const handle=key==='x'&&f.type==='text'&&p.x?.match(/^https?:\/\/(?:www\.)?(?:x|twitter)\.com\/([a-z0-9_]{1,15})\/?$/i)?.[1];
          if(key==='x'&&f.workday&&(f.wdSocialUrl||f.type==='url')&&/^https?:\/\/(?:www\.)?(?:x|twitter)\.com\/[a-z0-9_]{1,15}\/?$/i.test(p.x||''))return fact(key,p.x.replace(/^https?:\/\/(?:www\.)?(?:x|twitter)\.com\//i,'https://twitter.com/'));
          return handle?fact(key,'@'+handle):review('Check the requested handle.');
        }
        return fact(key,p[key]);
      }
    }
    if(f.workday&&!f.section&&f.type==='text'&&norm(p.country)==='india'&&
       page.rows?.some(r=>norm(r.wdCountry)==='india')){
      if(label==='local family name'&&!disabled.includes('last'))return fact('last',p.last);
      if(['given name(s)','local given name(s)'].includes(label)&&!disabled.includes('first')&&p.first){
        const local=label.startsWith('local ');
        const same=page.rows.filter(r=>!r.section&&norm(r.label).startsWith('local ')===local);
        const pair=same.filter(r=>norm(r.label)===label).length===1&&
          same.filter(r=>norm(r.label)===(local?'local family name':'family name')).length===1;
        const separate=page.rows.some(r=>!r.section&&/\bmiddle (?:name|initial)/.test(norm(r.label)));
        if(data.prefs?.joinMiddle&&p.middle?.trim()&&pair&&!separate&&!disabled.includes('middle')&&
           !norm(p.first).endsWith(' '+norm(p.middle)))return fact('first',p.first.trim()+' '+p.middle.trim());
        if(local)return fact('first',p.first);
      }
    }
    const address=postal(f,data,page);
    if(address)return address;
    const job=page.job||{},where=job.multi?'':region([job.title,job.location].filter(Boolean).join(' '));
    const text=['text','tel','textarea','email','url'].includes(f.type);
    if(!f.section||f.section==='Education'){
      const ed=p.education?.[f.index||0];
      if(ed&&/^(?:(?:documented|official) )?(?:programme?|course) completion date$/.test(label)&&['date','text'].includes(f.type)&&/^\d{4}-\d{2}-\d{2}$/.test(ed.completionDate||''))return fact('completionDate',ed.completionDate);
      if(ed&&f.type==='month'&&/^(?:graduation|education start|start|end|graduation date|start date|end date)$/.test(label)&&(f.section||label.startsWith('graduation'))){
        const key=label.includes('start')?'start':'grad';
        const m='january february march april may june july august september october november december'.split(' ').indexOf(norm(ed[key+'Month']))+1;
        if(m&&/^\d{4}$/.test(ed[key+'Year']))return fact(key+'Month',ed[key+'Year']+'-'+String(m).padStart(2,'0'));
      }
    }
    if(f.section==='Education'){
      const record=p.education?.[f.index||0];
      if(record&&/^(?:graduation|start|end)(?: date)? (?:month|year)$/.test(label)){
        const key=label.startsWith('start')?label.endsWith('year')?'startYear':'startMonth':label.endsWith('year')?'gradYear':'gradMonth';
        return fact(key,record[key]);
      }
      if(record&&shaw){
        const part=hint.match(/\b(start|graduation)Date(Month|Year)/);
        if(part)return fact((part[1]==='start'?'start':'grad')+part[2],record[(part[1]==='start'?'start':'grad')+part[2]]);
      }
    }
    if(text&&/^links?(?: \(optional\))?$/.test(label)&&f.type==='textarea'&&!f.section)
      return fact('publicLinks',[p.portfolio,p.github,p.linkedin].filter(s=>/^https:\/\//.test(s||'')).join('\n'));
    if(text&&label==='when is your expected graduation date'&&p.education?.[0]?.degreeStatus==='Graduated'&&p.education[0].gradYear)
      return fact('gradYear','Graduated in '+[p.education[0].gradMonth,p.education[0].gradYear].filter(Boolean).join(' '));
    if(f.workday&&select(f)&&label==='phone device type'&&p.phone&&!data.prefs?.disabled?.includes('phone'))return fact('phoneType','Mobile');
    if(!f.section&&(select(f)||['number','text','textarea'].includes(f.type))){
      const q=label.replace(/^(?:please )?(?:enter |provide |specify )?(?:what is )?(?:your )?/,'');
      const answer=(key,value)=>{
        if(f.max>0&&value.length>f.max)return review('Check the field length.');
        if(f.options?.length||['radio','select'].includes(f.type)){
          const i=SARules.option(f.options||[],value,key);
          return i<0?review('No unique matching time range.'):fact(key,f.options[i]);
        }
        return fact(key,value);
      };
      const immediate=/^immediate(?:ly)?$/i.test(p.notice||'');
      if(immediate&&/^(?:(?:current )?notice period(?: (?:in days|in weeks|in months|\((?:in )?(?:days|weeks|months)\)))?|when (?:are you available|can you start|can you join)(?: for employment| to start)?|earliest (?:joining|start) availability)$/.test(q)){
        if(/\b(?:date|calendar|yyyy|mm\/dd|dd\/mm|negotia\w*)\b/i.test(f.guidance||''))return review('Check availability details.');
        const numeric=f.type==='number'||!select(f)&&/\b(?:days|weeks|months)\b/i.test(q+' '+(f.guidance||''));
        return answer('notice',numeric?'0':'Immediately');
      }
      if(immediate&&select(f)&&/^(?:are you (?:an immediate joiner|available (?:to (?:start|join) )?immediately)|can you (?:start|join) immediately)$/.test(label))return answer('notice','Yes');
      if(/^\d+$/.test(p.experience||'')&&/^(?:(?:total )?years of (?:professional |full[- ]time |work |professional work )?experience|(?:total |overall )?(?:work |professional |full[- ]time )?experience (?:in years|\((?:in )?years\))|how many years of (?:professional |full[- ]time |work |professional work )experience do you have)$/.test(q)){
        if(/\b(?:includ\w*|internships?|months?|relevant|specific|part[- ]time|technolog\w*|industry|research|fellowships?)\b/i.test(f.guidance||''))return review('Check which experience counts.');
        return answer('experience',String(p.experience));
      }
    }
    if(select(f)&&/^do you have experience (?:working )?with (?:llms?|large language models?)$/.test(label)&&
      data.stories?.some(s=>s.kind!=='interest'&&/\b(?:qwen|gpt-?\d|llms?|large language models?)/i.test(s.text)))return fact('llmExperience','Yes');
    if(shaw){
      if(f.type==='checkbox'&&/\bConfirm\b/.test(hint)&&label.startsWith('click the checkbox to indicate your acknowledgment and acceptance of the foregoing'))return {kind:'review',key:'shawNotice'};
      if(/\botherAwards\b/.test(hint)&&f.type==='textarea')return fact('awards',p.awards);
      if(/\bfirm-sponsorship-req-explanation\b/.test(hint)&&f.type==='textarea'){
        const decision=workChoice(job,p,true);
        if(page.sponsorNo||decision?.answer!=='Yes')return review('Check the selected location and sponsorship answer.');
        const places=decision.locations;
        if(places.length===1&&places[0]==='UK'&&p.sponsorExplanation)return fact('sponsorExplanation',p.sponsorExplanation);
        const target=places.every(x=>['US','UK'].includes(x))?places.map(x=>x==='US'?'the United States':'the United Kingdom').join(' and '):'the selected location'+(job.multi?'s':'');
        return fact('sponsorExplanation','I would need employer sponsorship to work in '+target+'.');
      }
      if(select(f)){
        if(/previously been employed by the d\.?\s*e\.?\s*shaw group/.test(label))return fact('shawEmployed',p.shawEmployed);
        if(label==='are you bound to any non-compete agreement')return fact('shawNonCompete',p.shawNonCompete);
        if(label==='do you consent to being recorded'&&p.shawRecording)return fact('shawRecording',p.shawRecording==='Yes'?'Yes, I consent to being recorded':'No, I’d prefer not to be recorded');
        if(label==='how did you learn about us'&&page.websiteSource)return fact('source','Website');
      }
      if(f.type==='number'&&/ExpectedSalary|AnnualizedBonus/.test(hint))return review('Optional pay range left blank. No overseas numeric target saved.');
    }
    if(text&&/^(?:middle name\/initial|middle name or initial|middle name \(optional\))$/.test(label))return fact('middle',p.middle);
    if(text&&/^preferred first name$/.test(label))return fact('first',p.first);
    if(text&&/^(?:primary phone|primary phone number|mobile phone number|contact phone)$/.test(label))return fact('phone',p.phone);
    if(text&&/^(?:awards (?:and|&) achievements|awards (?:and|&) accomplishments|significant accomplishments|awards)$/.test(label))return fact('awards',p.awards);
    if(/^(?:current ctc|current annual ctc)(?: \(inr\))?$/.test(label)&&where==='India'&&(text||f.type==='number'))return fact('currentCTC',p.currentCTC);
    if(text&&where==='India'&&(label==='what are your salary expectations'||/^(?:expected|desired) (?:annual )?(?:ctc|compensation|salary)(?: \(inr\))?$/.test(label)))
      return fact('expectedCTC',/quant|trading|hft|d\. e\. shaw/i.test(job.title+' '+job.company)?p.quantCTC:p.expectedCTC);
    if(f.section==='Work Experience'){
      const record=p.jobs?.[f.index];if(!record)return review('No saved position for this row.');
      const key={'employed from month':'startMonth','employed from year':'startYear','employed to month':'endMonth','employed to year':'endYear','employer name':'employer','job title':'title'}[label];
      if(key)return fact(key,record[key]);
      if(select(f)&&label==='is this your current employer'&&record.endYear)return fact('pastEmployer','No');
    }
    if(!select(f)&&!['text','textarea'].includes(f.type))return null;
    if(select(f)&&label==='do you have any formal education experience'&&p.education?.[0]?.school)return fact('formalEducation','Yes');

    if(select(f)){
      const saved=screening(label,p,page,data.prefs?.disabled||[]);
      if(saved)return saved;
    }
    if(f.workday&&select(f)&&/^will you now or in the future require sponsorship for an employment visa for any of the posted locations \(for example, if you are on a temporary visa\)$/.test(label)){
      const choice=workChoice(job,p,true);
      return choice?fact('sponsorship',choice.answer):review('Confirm the job locations.');
    }
    const namedSponsor=label.match(/^will you (?:now,? or in the future,? )?require (.+?) sponsorship to legally work in the job location$/);
    const spons=!!(select(f)&&namedSponsor&&namedSponsor[1]===norm(job.company))||/^(?:will|do|would) you (?:now,? or in the future,? )?(?:need|require) (?:the firm's |employer |work visa |visa |immigration |company |a )?sponsorship\b/.test(label);
    const authLabel=label.replace(/^for [\w .&-]+ to anticipate possible immigration timelines and obligations, could you confirm you are /,'are you ');
    const auth=/^(?:are you |do you have )?(?:currently )?(?:legally )?(?:(?:authorized|authorised|eligible|entitled) to work|(?:the )?(?:legal )?right to work) (?:in|for) /.test(authLabel);
    if(!spons&&!auth)return null;
    if(!select(f)&&/explain|describe|specify|provide|if yes|what|which|details/.test(label))return review('Please check the requested details.');
    if(/\b(?:without|except|unless|not|don't|other than|guarantee|permanent|citizen|clearance)\b/.test(label)||label.includes('?'))return review('Review the eligibility conditions.');
    if(auth&&/\b(?:and|or)\b/.test(authLabel)&&!/^are you legally (?:entitled|authorized|authorised) to work in the country(?:\/countries)? for which you are applying and can (?:you )?provide evidence$/.test(label))return review('Check both parts of the work eligibility question.');
    const explicit=region(f.label);
    if(/\b(?:if|unless|except)\b/.test(label)||/\b(?:or|and) (?:the )?(?:us|uk|india|canada|europe)\b/.test(label))return review('Confirm the work location first.');
    const target=explicit?{location:f.label}:job;
    if(auth&&!explicit&&!/\b(?:country|countries|role|job|position|location|locations|jurisdiction|where|which|place)\b/.test(label))return review('Check the country in the question.');
    const choice=workChoice(target,p,spons);
    if(!choice)return review('Check work rights for each selected location.');
    if(auth&&f.workday&&select(f)&&choice.answer==='Yes'&&choice.locations.length===1&&choice.locations[0]==='India'&&
       norm(p.mpiCitizenship)==='indian'&&!disabled.includes('workRights')&&!disabled.includes('mpiCitizenship'))
      return fact('workRightsCitizen','Yes');
    if(auth&&choice.answer==='No'&&p.screenVisa==='Yes'&&choice.locations.every(x=>x!=='India')&&
       !data.prefs?.disabled?.some(k=>['workRights','screenVisa','sponsorship'].includes(k))&&workChoice(target,p,true)?.answer==='Yes'){
      return fact('workRightsVisa','No');
    }
    return fact(spons?'sponsorship':'workRights',choice.answer);
  }
  globalThis.SAPortal={match,region,duplicateMasters,roleLocation};
})();

