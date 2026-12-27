// Deterministic profile lookup. No prompts, clipboard, or model calls.
(() => {
  const {normalize:n}=SARules;
  const clean=s=>n(s).replace(/[\s?*:.]+$/,'').replace(/\s*\/\s*/g,'/').replace(/\s+\((optional|required)\)$/,'');
  const pickList=f=>['combobox','select','radio'].includes(f.type);
  function layoutProfile(field,rows,data){
    const profile=data.profile||{};
    const first=profile.first?.trim(),middle=profile.middle?.trim();
    if(!data.prefs?.joinMiddle||!first||!middle||!['text','textarea'].includes(field.type))return profile;
    const matchName=f=>{
      const context=n([f.label,f.section,f.hint].join(' ').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]+/g,' '));
      if(/\b(?:references?|referees?|emergency contact|recruiter|manager|supervisor|spouse|depend[ae]nts?|parents?|next of kin)\b/.test(context))return '';
      return SARules.match(f,profile).key;
    };
    if(matchName(field)!=='first')return profile;
    const peers=rows.filter(r=>(r.index||0)===(field.index||0)&&n(r.section)===n(field.section));
    const keys=peers.map(matchName);
    const hasMiddle=peers.some(r=>/\bmiddle[\s_-]*(?:name|initial)s?\b/.test(n(r.label+' '+r.hint))||n(r.auto).split(' ').at(-1)==='additional-name');
    if(hasMiddle||keys.includes('middle')||keys.filter(k=>k==='first').length!==1||keys.filter(k=>k==='last').length!==1)return profile;
    const fullFirst=n(first),normalizedMiddle=n(middle);
    if(fullFirst===normalizedMiddle||fullFirst.endsWith(' '+normalizedMiddle))return profile;
    return {...profile,first:first+' '+middle};
  }
  const identityNames={
    gender:/^(?:what is your gender identity|gender|gender identity|what is your gender|which gender do you identify as|please (?:select|indicate) your gender)$/,
    hispanic:/^(?:are you (?:of )?hispanic(?:\/| or )latino(?: origin)?|hispanic\/latino)$/,
    nationality:/^(?:(?:please (?:indicate|select)|what is) your )?(?:primary )?(?:nationality(?:\/citizenship)?|citizenship\/nationality)$/,
    veteran:/^(?:veteran status|protected veteran status|please indicate your veteran status)$/,
    disability:/^(?:disability status|voluntary self-identification of disability|please indicate your disability status)$/,
    race:/^(?:what is your ethnicity|ethnicity|race|race\/ethnicity|race or ethnicity|race and ethnicity|please (?:identify|indicate|select) your race(?: or ethnicity)?)$/
  };
  function identityKey(f){
    if(!pickList(f)||/\b(?:references?|spouse|emergency|dependent|parent|manager|referee)\b/.test(n(f.section)))return '';
    return Object.keys(identityNames).find(k=>identityNames[k].test(clean(f.label)))||'';
  }
  function selection(f,prefs){
    const name=identityKey(f);
    const value=name&&prefs.selfID?.[name]?.trim();
    const uk=prefs.selfID?.ukEthnicity?.trim();
    if(name==='race'&&uk&&(f.options?.some(o=>n(o)===n(uk))||f.workday&&!f.options?.length&&clean(f.label).includes('ethnicity')))
      return {key:'identity',value:uk,fallback:value||''};
    if(name==='gender'&&value&&f.options?.length){
      const alt={male:'Man',female:'Woman'}[n(value)];
      if(alt&&!f.options.some(o=>n(o)===n(value))&&f.options.filter(o=>n(o)===n(alt)).length===1)return {key:'identity',value:alt};
    }
    if(value)return {key:'identity',value};
    return null;
  }
  const academicNames={
    mathematics:'how did you perform in mathematics at high school',
    nativeLanguage:'how did you perform in your native language at high school',
    employers:'in the past ten years, looking only at the time since you graduated your first undergraduate degree, how many companies have you worked for',
    travel:'we require all colleagues to meet in person 2-4 times a year, at internal company events lasting between 1-2 weeks. we try to pick new and interesting locations that will likely require international travel and entry requirement visas and vaccinations. are you willing and able to commit to this'
  };
  function academic(f,prefs){
    const record=prefs.schoolAnswers?.schoolEvidence?.trim();
    if(record&&f.type==='textarea'&&!f.section&&!f.index&&(!f.max||record.length<=f.max)&&
       clean(f.label).startsWith('please share your rationale or evidence for the high school performance selections above. make reference to provincial, state or nation-wide scoring systems')&&
       clean(f.label).endsWith('we recognise every system is different but we will ask you to justify your selections above')&&
       record.split('\n').every(row=>/^(class (xii|x) · [A-Z]+ · [\d.()%/ ]+|JEE Advanced \d{4} · All India Rank [\d,]+)$/i.test(row)))
      return {kind:'fact',key:'schoolAnswers',value:record};
    if(!pickList(f)||f.index>0||f.section)return null;
    const key=Object.keys(academicNames).find(k=>academicNames[k]===clean(f.label));
    const value=key&&prefs.schoolAnswers?.[key]?.trim();
    return value?{kind:'fact',key:'schoolAnswers',value}:null;
  }
  function grade(f,data){
    if(!data.prefs.fillGrades||!['text','number','textarea'].includes(f.type)||f.section&&!/^(education|academic history|educational history)$/i.test(f.section))return;
    const label=clean(f.label),index=f.index||0;
    if(SARules.restricted(label)||/\b(?:essay|explain|justify|write|describe|rationale|evidence|convert|certify|agree)\b/.test(label))return;
    const records=data.profile.education;
    const edu=records?.length?records[index]:index===0?data.profile:null;
    if(!edu||/\b(?:references?|manager|supervisor|primary school|high school|minimum|converted|convert|percentile)\b/.test(n(f.hint+' '+f.guidance)))return;
    const {gpa,scale,degree}=edu;
    if(!/^\d{1,3}(?:\.\d+)?$/.test(gpa)||!/^\d{1,3}(?:\.\d+)?$/.test(scale)||+scale<=0||+gpa>+scale)return;
    const outOf=n(f.guidance).match(/(?:out of |on a |on an )(\d+(?:\.\d+)?)(?:[- ]point|[- ]scale|$)/);
    if(outOf&&Number(outOf[1])!==Number(scale))return;
    const bachelor=/^(bachelor|b[. ]?(tech|s|e|a)\b)/i.test(degree||'');
    const number=label.match(/^(?:(?:what is )?(?:your )?(?:final |overall |cumulative )?(?:bachelor'?s? |undergraduate )?)?(?:c?gpa|grade point average)(?:\s*\(?(?:out of |on a |\/)(\d+(?:\.\d+)?)(?:[- ]point scale| scale)?\)?)?$/);
    const result=label.startsWith("what was your bachelor's university degree result, or expected result if you have not yet graduated? please include the grading system to help us understand your result")&&label.endsWith("enter 'no degree'")&&bachelor&&f.type!=='number';
    let value,key='gpa';
    if(result)value=gpa+'/'+scale;
    else if(number&&(!number[1]||+number[1]===+scale)&&(!/bachelor|undergraduate/.test(label)||bachelor))value=gpa;
    else if(/^(?:c?gpa scale|grade point average scale)$/.test(label)){value=scale;key='scale';}
    if(!value||f.max&&value.length>f.max)return;
    return {kind:'fact',key,value};
  }
  // Each category points to applicant-maintained records. Show only verbatim
  // notes, dates, tags and titles here. Never turn them into answer prose.
  const topics={
    languages:['Programming languages',/\b(?:programming languages?|languages? (?:do you (?:use|know)|are you (?:most )?familiar)|coding languages?|programming experience)\b/],
    linux:['Linux and open source',/\b(?:linux|ubuntu|unix|wsl|open[- ]source)\b/],
    school:['School and entrance exams',/\b(?:high school|secondary school|entrance exam|school performance|school grades|class (?:xii|x|10|12))\b/],
    degree:['University result',/\b(?:degree result|c?gpa|university grade|grading system|grade point average)\b/],
    projects:['Project history',/\b(?:project|projects|built|challenge|engineering problem|technical problem|proudest|technical skills)\b/],
    work:['Work history',/\b(?:work history|professional experience|work experience|companies have you worked|previous roles|work background|employment history)\b/]
  };
  const lines=s=>typeof s==='string'?s.split('\n').map(x=>x.trim()).filter(Boolean):[];
  const projectInterests=f=>f.type==='checkbox'&&clean(f.label)==='which kinds of projects are you most excited about working on';
  function interests(f,data){
    const choices=data.prefs?.interests;
    if(!projectInterests(f)||!Array.isArray(f.options)||f.options.length<2||!Array.isArray(choices))return [];
    const selected=new Set(choices.filter(c=>typeof c==='string').map(n).filter(Boolean));
    const options=f.options.map(n);
    return f.options.filter((c,i)=>selected.has(options[i])&&options.indexOf(options[i])===options.lastIndexOf(options[i]));
  }
  function reference(f,data){
    const label=clean(f.label);
    if(projectInterests(f)){
      const reasons=new Map(Object.entries(data.prefs?.interestReasons||{}).map(([choice,reason])=>[n(choice),reason]));
      const facts=interests(f,data).map(choice=>{
        const reason=reasons.get(n(choice));
        return typeof reason==='string'&&reason.trim()?choice+' · '+reason.trim():choice;
      });
      return facts.length?{topic:'interests',title:'Project interests',facts}:undefined;
    }
    if(!['text','textarea','combobox','select','radio','checkbox','number'].includes(f.type)||
       identityKey(f)||/\b(?:agree|declaration|consent|attest|acknowledge|privacy|authorization|visa|sponsorship|certify|signature|plagiarism|assessment|exam question|vaccinations?)\b/.test(label))return;
    const topic=Object.keys(topics).find(k=>topics[k][1].test(label));
    if(!topic)return;
    const profile=data.profile||{}, edu=profile.education?.[0]||profile, bullets=[];
    const join=parts=>parts.filter(Boolean).join(' · ');
    if(topic==='degree'){
      bullets.push(join([edu.school,edu.degree,edu.major]),join([edu.gradYear,edu.gpa&&edu.scale?edu.gpa+'/'+edu.scale:edu.gpa]));
    }
    bullets.push(...lines(data.prefs.factNotes?.[topic]));
    if(topic==='work'){
      for(const j of profile.jobs||[]){
        const date=(month,year)=>[month,year].filter(Boolean).join(' ');
        const dates=[date(j.startMonth,j.startYear),date(j.endMonth,j.endYear)].filter(Boolean).join(' – ');
        bullets.push(join([j.employer,j.title,dates]));
      }
    }
    if(topic==='projects'||topic==='languages'&&!bullets.length){
      for(const s of (data.stories||[]).filter(s=>/^P\d+$/i.test(s.id)||s.tags?.includes('project')).slice(0,4))
        bullets.push(join([s.title,...(s.tags||[]).slice(0,4)]));
    }
    const facts=[...new Set(bullets.filter(Boolean))].slice(0,8);
    if(!facts.length)return;
    return {topic,title:topics[topic][0],facts};
  }
  // Conservative local copy edits for the draft editor on permissive pages.
  function tidy(text){
    return text.split(/(https?:\/\/\S+|\S+@\S+\.\S+|\x60[^\x60]*\x60)/gi).map((part,i)=>i%2?part:part
      .replace(/([^\s])[ \t]{2,}(?=\S)/g,'$1 ')
      .replace(/(\w)[ \t]+([,.!?])(?=\s|$)/g,'$1$2')
      .replace(/(^|[\s(])i(?=\s|['’](?:ve|m|d|ll)\b|[,.!?]|$)/g,'$1I')
      .replace(/\bI (dont|didnt|cant|wouldnt|couldnt|havent|wasnt)\b/g,(_,v)=>"I "+v.slice(0,-1)+"'t")
      .replace(/\b(the|a|an|my|our|to|for|with|and|in|of) +\1\b/gi,'$1')).join('');
  }
  // Only the saved, editable list supplies skills. A job title or keyword
  // changes their order, never what the applicant knows.
  function workdaySkills(profile,job,resume,existing=[]){
    const canon=SARules.skillName;
    const pool=[...new Set(String(profile.workdaySkills||'').split(/[,\n;]+/).map(x=>x.trim()).filter(x=>x&&x.length<=60))];
    const chosen=new Set(existing.map(canon));
    const role=n(job?.title),description=n(job?.description),cv=n(resume?.text);
    const focus=/\b(ai|ml|machine learning|deep learning|artificial intelligence|llm)\b/.test(role)?
      ['python','c++','pytorch','machine learning','deep learning','algorithms','git','linux','unit testing','debugging','large language models','numpy']:
      /\b(data engineer|analytics|database)\b/.test(role)?['python','sql','git','linux','pandas','numpy','algorithms','unit testing']:
      /\b(quant|trading|low latency|systems)\b/.test(role)?['c++','python','algorithms','linux','data structures','git','unit testing','debugging']:
      ['c++','python','git','algorithms','data structures','linux','unit testing','debugging','sql'];
    const ranked=pool.map((value,index)=>{
      const key=canon(value),pos=focus.indexOf(key);
      const term=new RegExp('(?:^|[^a-z0-9+#])'+key.replace(/[.*+?^$()|[\]\\{}]/g,'\\$&')+'(?![a-z0-9+#])','i');
      return {key,value,index,score:(term.test(role)?150:0)+(term.test(description)?60:0)+(pos<0?0:40-pos)+(term.test(cv)?8:0)};
    }).sort((a,b)=>b.score-a.score||a.index-b.index);
    // Cap the whole shortlist, so rerunning cannot add another ten every time.
    const picks=[],seen=new Set();
    for(const {key,value,score} of ranked){
      if(seen.has(key)||!score)continue;
      seen.add(key);
      if(!chosen.has(key))picks.push(value);
      if(seen.size>=10)break;
    }
    return picks;
  }
  function contactFields(fields){
    const groups=new Map();
    for(const f of fields){
      if(!f.contactGroup||f.section||f.kind!=='fact'||!['text','email','tel','url'].includes(f.type))continue;
      if(!['first','middle','last','full','email','phone','linkedin','portfolio','github'].includes(f.key))continue;
      if(!groups.has(f.contactGroup))groups.set(f.contactGroup,[]);
      groups.get(f.contactGroup).push(f);
    }
    const candidates=[...groups.values()].filter(group=>{
      const keys=group.map(f=>f.key);
      return keys.some(k=>['first','full'].includes(k))&&keys.some(k=>['email','phone'].includes(k))&&
        !keys.some((k,i)=>keys.indexOf(k)!==i&&k!=='email');
    });
    return candidates.length===1?candidates[0].filter(f=>f.empty&&!f.touched):[];
  }
  function skillOptions(f,profile){
    if(!['checkbox','multiselect'].includes(f.type)||f.section||f.index||!(f.options?.length>1)||
       !SARules.skillQuestion(f.label,f.guidance))return;
    const saved=new Set(String(profile.workdaySkills||'').split(/[,\n;]+/).map(SARules.skillName).filter(Boolean));
    const keys=f.options.map(SARules.skillName);
    const value=f.options.filter((option,i)=>saved.has(keys[i])&&keys.indexOf(keys[i])===keys.lastIndexOf(keys[i]));
    if(value.length)return {kind:'fact',key:'workdaySkills',value};
  }
  function skillList(f,profile,job,resume){
    if(!['text','textarea'].includes(f.type)||f.index||f.section||f.options?.length||
       /\b(?:years?|describe|rate|level|explain|minimum|maximum|only|experience|references?|manager|other|employer)\b/i.test(f.guidance||''))return;
    const label=clean(f.label).replace(/^(?:please )?(?:list|enter|provide|share) (?:your )?/,'')
      .replace(/(?:\s*[,(-]?\s*(?:comma[- ]separated(?: list)?|separated by commas)\)?)$/,'');
    const match=label.match(/^(?:your )?(?:top ([1-9]|10) )?(?:(?:key|core|relevant|technical|professional|primary) ){0,2}skills(?: and technologies)?$/);
    if(!match)return;
    const limit=Number(match[1]||10);
    let value='';
    for(const skill of workdaySkills(profile,job,resume).slice(0,limit)){
      const next=value?value+', '+skill:skill;
      if(f.max>0&&next.length>f.max)break;
      value=next;
    }
    if(value)return {kind:'fact',key:'workdaySkills',value};
  }
  globalThis.SAFacts={skillOptions,contactFields,skillList,workdaySkills,tidy,identityKey,selection,academic,grade,reference,layoutProfile,interests,topics};
})();
