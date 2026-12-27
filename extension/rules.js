(() => {
  "use strict";

  function normalize(value) {
    return String(value ?? "").normalize("NFKC").toLowerCase().replace(/[’‘]/g, "'")
      .replace(/[‐‑–—]/g, "-").replace(/\s+/g, " ").trim();
  }

  const aiTool = "(?:(?:generative )?ai(?:[- ]powered)?(?: (?:tools?|assistants?|assistance|models?))?|artificial intelligence(?: tools?)?|chatgpt|large language models?|llms?)";
  const writingAid = "(?:grammar(?: and spelling)?|spelling(?: and grammar)?|proofread(?:ing)?|spell[- ]?check(?:ing)?|typos?)";
  const permission = "(?:may|can|are (?:allowed|permitted)|is (?:allowed|permitted))";
  const grammarScope = new RegExp(`\\b(?:${writingAid} (?:checks?|correction|only)|(?:check|correct)(?:ing)? (?:your )?(?:${writingAid})|(?:for|to) (?:basic )?${writingAid})\\b`);
  const grammarExceptionScope = new RegExp(`\\bexcept ${grammarScope.source}`);
  const deniedGrammarScope = new RegExp(`\\b(?:not|never) ${grammarScope.source}`);
  const usePermission = new RegExp(`\\b(?:(?:you|candidates|applicants) ${permission}(?: to)? (?:only |solely )?use ${aiTool}\\b|${aiTool}\\b[^.!?;]{0,55}\\b(?:(?:may|can) (?:only |solely )?be used|(?:is|are) (?:allowed|permitted)))`);
  const onlyGrammar = new RegExp(`\\b(?:only|solely|exclusively)\\b[^.!?;]{0,26}${grammarScope.source}|${grammarScope.source}[^.!?;]{0,26}\\b(?:only|solely|exclusively)\\b`);
  const writingAction = "(?:draft(?:ing)?|writ(?:e|ing)|generat(?:e|ing)|compos(?:e|ing)|rewrit(?:e|ing)|produc(?:e|ing)|answer(?:ing)?)";
  const writingObject = "(?:applications?|(?:application )?(?:answers?|responses?|essays?)|cover letters?|submissions?|content|text|materials?)";
  const noAuthorship = new RegExp(`\\b(?:${aiTool}[- ]generated (?:${writingObject}|writing)\\b[^.!?;]{0,55}\\b(?:prohibited|not (?:allowed|permitted|accepted)|disqualif\\w+|reject\\w+|forbidden|unacceptable)|(?:do not|don't|never|must not|may not|cannot|should not|avoid) use ${aiTool}\\b[^.!?;]{0,55}\\b(?:${writingAction}|to (?:complete|fill))\\b|${aiTool}\\b (?:must not|may not|cannot|should not) be used to ${writingAction}\\b|(?:do not|don't|never|must not|may not|cannot|should not) (?:submit|provide|include) (?:any )?${aiTool}[- ]generated (?:${writingObject}|writing)\\b|no ${aiTool}[- ]generated (?:${writingObject}|writing)\\b)`);
  const noUse = new RegExp(`\\b(?:(?:do not|don't|never|must not|may not|cannot|should not|avoid) (?:use|using) (?:any |any form of |tools (?:like|such as) )?${aiTool}\\b|(?:without (?:any )?(?:use of )?|no (?:use of |access to )?)${aiTool}(?:\\s+of any kind)?\\s*(?:[.!?;)]|$)|(?:without (?:any )?|no )${aiTool}\\b (?:tools?|assistance|use)\\b|${aiTool}\\b[^.!?;]{0,55}\\b(?:(?:(?:is|are) )?prohibited|not (?:allowed|permitted)|must not be used)|(?:use of ${aiTool}|ai[- ]generated content)\\b[^.!?;]{0,75}\\b(?:disqualif\\w+|reject\\w+|forbidden|unacceptable|ineligible))`);
  const ownWriting = /\b(?:(?:in|use) (?:only )?(?:my|your) own words|without (?:any )?(?:outside |external )?(?:help|assistance)|unaided|independent work only|(?:must|should) be (?:entirely |solely )?your own work|(?:write|draft|complete|answer|respond)\b[^.!?;]{0,55}\b(?:entirely |solely )?(?:by yourself|on your own))\b/;
  const assessedTask = "(?:assessment|coding (?:challenge|test|exercise)|technical (?:test|exercise)|take[- ]home(?: assignment| test)?|(?:timed|proctored) (?:quiz|test|task)|quiz|exam)";
  const assessment = new RegExp(`(?:^|\\b(?:complete|start|take|submit|begin|finish) (?:the |this |an? |your )?)${assessedTask}\\b\\s*(?:[.!?:;]|$)|\\b(?:complete|start|take|submit|begin|finish) (?:the |this |an? |your )?${assessedTask}\\b|\\b(?:answer|solve) (?:the |this )?${assessedTask}\\b|\\b(?:assessment|quiz|exam) (?:questions?|answers?|instructions)\\b`);
  const aiAcknowledgment = /\b(?:did you use|have you used|disclose (?:any |your )?(?:use of|usage of)|acknowledge (?:that )?you (?:did not|will not) use) (?:generative )?(?:ai|chatgpt)\b/;
  const attestation = /\b(?:certify|attest|confirm|declare|acknowledge|i agree)\b[^.!?;]{0,92}\b(?:own work|own words|used (?:ai|chatgpt)|ai assistance|use (?:only )?my own words)\b/;
  const absoluteBan = /\b(?:under any circumstances|at any stage|of any kind|at all|any form of|for any purpose|no exceptions|zero[- ]tolerance)\b/;

  function writingPolicy(pageText) {
    const clauses = String(pageText ?? "").match(/(?:\ba\.i\.|[^.!?;\r\n])+[.!?;]?/gi) ?? [];
    let grammar = null;
    let authorship = null;
    let candidate = null;
    let generalBan = null;
    const policy = (mode, reason, clause) => {
      const excerpt = clause.replace(/\s+/g, " ").trim();
      return {mode, reason, excerpt: excerpt.length <= 220 ? excerpt : `${excerpt.slice(0, 219).trimEnd()}…`};
    };
    for (const clause of clauses) {
      const text = normalize(clause).replace(/\ba\.i\./g, "ai");
      if (/screen(?:ing|ed)? (?:your )?(?:answers|responses|applications) for (?:the )?(?:use of )?(?:ai|artificial intelligence)/.test(text))return policy("blocked","Employer screens for AI writing",clause);
      if (assessment.test(text)) return policy("blocked", "Assessment or verification", clause);
      if (attestation.test(text) || aiAcknowledgment.test(text)) {
        return policy("blocked", "Candidate-only writing or attestation", clause);
      }
      const bansUse = noUse.test(text);
      const grammarException = bansUse && grammarExceptionScope.test(text);
      const grammarPermission = grammarScope.test(text) && !deniedGrammarScope.test(text) && usePermission.test(text);
      const explicitLimit = grammarException || grammarPermission && (onlyGrammar.test(text)
        || /\b(?:only|solely|exclusively) (?:use|be used)\b/.test(text)
        || /\bbut not (?:for|to) (?:draft|writ|generat|rewrit|produc|compos)/.test(text));
      if (explicitLimit || (grammarPermission && !grammar)) {
        grammar = {clause, limited: explicitLimit};
      }
      if (bansUse && absoluteBan.test(text)) {
        return policy("blocked", "Candidate instructions restrict AI use", clause);
      }
      if (noAuthorship.test(text)) authorship ??= clause;
      else if (bansUse && !grammarException) {
        generalBan ??= clause;
      }
      if (ownWriting.test(text)) candidate ??= clause;
    }
    if (generalBan) return policy("blocked", "Candidate instructions restrict AI use", generalBan);
    if (grammar && (grammar.limited || authorship || candidate)) {
      return policy("grammar", "AI use is limited to grammar or spelling checks", grammar.clause);
    }
    if (authorship) return policy("blocked", "Candidate instructions restrict AI use", authorship);
    if (candidate) return policy("blocked", "Candidate-only writing or attestation", candidate);
    return {mode: "open", reason: "", excerpt: ""};
  }

  function restricted(pageText) {
    return writingPolicy(pageText).reason;
  }

  const degrees = [
    ["btech", "b tech", "bachelor of technology"],
    ["be", "b e", "bachelor of engineering"],
    ["bs", "b s", "bsc", "b sc", "bachelor of science"],
    ["ba", "b a", "bachelor of arts"],
    ["mtech", "m tech", "master of technology"],
    ["me", "m e", "master of engineering"],
    ["ms", "m s", "msc", "m sc", "master of science"],
    ["ma", "m a", "master of arts"],
    ["phd", "ph d", "doctor of philosophy"],
    ["mba", "m b a", "master of business administration"]
  ];

  const degreeLevels = {
    btech: "bachelor", be: "bachelor", bs: "bachelor", ba: "bachelor",
    mtech: "master", me: "master", ms: "master", ma: "master", mba: "master",
    phd: "doctorate"
  };

  function genericDegree(value) {
    const text = normalize(value);
    return text.match(/^(bachelor|master)(?:'?s)?(?: degree)?$/)?.[1]
      ?? (/^doctorate(?: degree)?$/.test(text) ? "doctorate" : "");
  }

  const geography = {
    country: [
      ["india", "in", "ind", "republic of india"],
      ["united states", "united states of america", "us", "usa", "u.s.", "u.s.a."],
      ["united kingdom", "uk", "gb", "great britain", "u.k."]
    ],
    city: [["bengaluru", "bangalore"], ["mumbai", "bombay"], ["chennai", "madras"], ["kolkata", "calcutta"]]
  };
  const months = "january february march april may june july august september october november december".split(" ");

  const skillAliases=[
    ['c++','c++ programming language','c++ (programming language)'],
    ['python','python programming language','python (programming language)'],
    ['machine learning','machine learning (ml)'],
    ['artificial intelligence','artificial intelligence (ai)'],
    ['large language models','large language models (llms)','llms'],
    ['git','git (version control system)'],
    ['sql','structured query language (sql)'],
    ['linux','linux operating system'],
    ['natural language processing','natural language processing (nlp)']
  ];
  function skillQuestion(label,guidance=''){
    let question=normalize(label).replace(/[*.?:\s]+$/,'')
      .replace(/\s*[(,-]?\s*(?:select|choose|check) all that apply\)?$/,'').replace(/[*.?:\s]+$/,'');
    if(guidance&&!/^(?:(?:select|check|choose) all that apply|(?:multiple selections|multiple answers) allowed)[.! ]*$/.test(normalize(guidance)))return false;
    return /^(?:(?:your |select (?:your |all )?|choose (?:your |all )?)?(?:technical skills|skills|programming languages|coding languages|technologies|frameworks|tools and technologies)(?: you (?:know|use|have used|are familiar with))?|(?:which|what) (?:of (?:these|the following) )?(?:technical skills|skills|programming languages|coding languages|technologies|frameworks|tools and technologies) (?:have you used|are you familiar with|do you (?:use|know|have)))$/.test(question);
  }
  function skillSetQuestion(f){
    if(!['checkbox','multiselect','radio','select'].includes(f.type)||f.section||f.index||f.options?.length<2)return false;
    const s=normalize([f.label,f.guidance].join(' '));
    return /\b(?:stack|tools|languages|technologies|libraries|frameworks|platforms|databases|skills|tooling|packages|systems)\b/.test(s)&&
      /\b(?:experience|familiar|used|use|worked with|know|hands.on|tried|built with|skills)\b/.test(s)&&
      !/\d|\b(?:haven't|never|no|not|least|most|more|less|only|except|exclude|without|other|prefer\w*|want|future|required|professional|paid|industry|commercial|production|expert\w*|fluent|primary|proficien\w*|advanced|strong\w*|favorite|certifi\w*|level|years?|months?|up to|maximum|minimum|limit|one|two|three|four|five|top|rank|consent|agree|attest|password|verification|otp|ignore)\b/.test(s);
  }
  function skillName(v){
    const s=normalize(v);
    return skillAliases.find(group=>group.includes(s))?.[0]||s;
  }
  function option(options, value, key) {
    const target = normalize(value);
    if (!target || !options.length) return -1;
    // A negative eligibility answer alone does not establish citizenship or visa needs.
    if(key==='workRightsCitizen'&&target==='yes'){
      const hits=options.flatMap((s,i)=>/^yes\s*[-\u2013\u2014]\s*i hold citizenship$/.test(normalize(s))?[i]:[]);
      if(hits.length)return hits.length===1?hits[0]:-1;
    }
    if(key==='workRightsVisa'&&target==='no'){
      const passes=options.flatMap((s,i)=>/^no[, .-]+i am not a citizen and (?:will )?(?:need|require) an employment (?:pass\s*\/\s*visa|pass|visa)\.?$/.test(normalize(s))?[i]:[]);
      if(passes.length)return passes.length===1?passes[0]:-1;
    }
    const exact = options.map(normalize).flatMap((name, index) => name === target ? [index] : []);
    if (exact.length) return exact.length === 1 ? exact[0] : -1;
    if(key==='state'){
      const fold=s=>normalize(s).normalize('NFD').replace(/\p{M}/gu,'');
      const hits=options.flatMap((s,i)=>fold(s)===fold(target)?[i]:[]);
      if(hits.length)return hits.length===1?hits[0]:-1;
    }
    // Match only time buckets that actually contain the saved value. Never
    // round up to the smallest positive choice or pick overlapping ranges.
    if(key==='notice'&&/^(?:immediate(?:ly)?|0)$/.test(target)||key==='experience'&&/^\d+$/.test(target)){
      const count=Number(target)||0;
      const matches=options.flatMap((raw,i)=>{
        const s=normalize(raw);
        if(key==='notice')return /^(?:immediate(?:ly)?(?: available)?|available immediately|immediate joiner|0 (?:days?|weeks?|months?)|no notice period|no notice required|immediate(?:ly)? \(0 days\))$/.test(s)?[i]:[];
        const label=s.replace(/\s*(?:yrs?|years?)$/,'').trim();
        if(count===0&&/^(?:fresher|no experience|no (?:prior |professional |work )?experience|none)$/.test(label))return [i];
        const range=label.match(/^(\d+)\s*(?:-|to)\s*(\d+)$/);
        const under=label.match(/^(?:less than|under|<)\s*(\d+)$/);
        const plus=label.match(/^(\d+)\s*(?:\+|or more)$/);
        const ok=range?count>=+range[1]&&count<=+range[2]:under?count<+under[1]:plus?count>=+plus[1]:label===target;
        return ok?[i]:[];
      });
      return matches.length===1?matches[0]:-1;
    }
    if(key==='source'){
      const source=s=>normalize(s).replace(/^(?:social network|social media|job boards?|job portals?)\s*[:/>-]\s*/,'')
        .replace(/^(?:x(?:\.com)?|twitter(?:\.com)?|x \(formerly twitter\)|twitter \(x\))$/,'x')
        .replace(/^(linkedin|indeed|glassdoor|naukri)\.com$/,'$1')
        .replace(/^(?:(?:company|corporate|our) careers? (?:page|website|site|portal)|careers? (?:page|website|site|portal)|(?:company|corporate|our) website)$/,'career site');
      const matches=options.flatMap((s,i)=>source(s)===source(target)?[i]:[]);
      return matches.length===1?matches[0]:-1;
    }
    if(key==='wdLevel'&&target==='fluent'){
      // Rank explicit self-assessments only. Leave native-only, certified and CEFR labels unmatched.
      const ratings=options.map(s=>normalize(s)
        .replace(/^(?:level )?\d+(?:\s*[-\u2013\u2014.:)]\s*|\s+)/,'')
        .replace(/\s*\((?:level )?\d+\)$/,''));
      for(const pattern of [
        /^fluent(?: proficiency)?$/,
        /^(?:native\s*(?:\/|or)\s*fluent|fluent\s*(?:\/|or)\s*native)$/,
        /^full professional(?: proficiency)?$/,
        /^excellent$/,
        /^advanced(?: proficiency)?$/,
        /^proficient$/,
        /^high(?: proficiency)?$/,
        /^professional working proficiency$/
      ]){
        const matches=ratings.flatMap((s,i)=>pattern.test(s)?[i]:[]);
        if(matches.length)return matches.length===1?matches[0]:-1;
      }
      return -1;
    }
    if(key==='wdSkills'){
      const matches=options.map(normalize).flatMap((s,i)=>skillName(s)===skillName(target)?[i]:[]);
      return matches.length===1?matches[0]:-1;
    }
    if(key==='identity'&&target==='indian')return option(options,'India','identity');

    if(['startMonth','gradMonth','endMonth'].includes(key)){
      const months='january february march april may june july august september october november december'.split(' ');
      const number=s=>months.findIndex((m,i)=>s===m||s===m.slice(0,3)||String(i+1)===s.replace(/^0/,''));
      const matches=options.map(normalize).flatMap((s,i)=>number(target)>=0&&number(s)===number(target)?[i]:[]);
      if(matches.length===1)return matches[0];
    }
    const academic=globalThis.SAEducation?.option(options,value,key)??-1;
    if(academic>=0)return academic;
    let canonical = normalize;
    if (key === "dial") {
      canonical = entry => {
        const text = normalize(entry);
        const codes = text.match(/(?:^|[\s(])\+\d{1,3}(?![\d-])(?=$|[\s)])/g);
        return codes?.length === 1 ? codes[0].trim().replace(/^\(/, "") : "";
      };
    } else if (key === "degree") {
      canonical = entry => {
        const text = normalize(entry).replace(/\./g, "").trim();
        const parts = text.match(/^(.+?)\s*\(([^)]*)\)$/)?.slice(1) ?? [text];
        const degree = degrees.find(group => parts.every(part => group.includes(part.trim())));
        return degree?.[0] ?? text;
      };
    } else if (key === "school" || key === "major") {
      canonical = entry => normalize(normalize(entry).replace(/[.,()[\]{}-]/g, " "));
    } else if (Object.hasOwn(geography, key)) {
      canonical = entry => {
        const text = normalize(entry);
        return geography[key].find(group => group.includes(text))?.[0] ?? text;
      };
    } else if (key === "startMonth" || key === "endMonth") {
      canonical = entry => {
        const text = normalize(entry).replace(/\.$/, "");
        if (/^(?:0?[1-9]|1[0-2])$/.test(text)) return months[Number(text) - 1];
        return months.find(month => text === month || text === month.slice(0, 3)) ?? text;
      };
    }

    const expected = canonical(value);
    if (!expected) return -1;
    const aliases = options.flatMap((entry, index) => canonical(entry) === expected ? [index] : []);
    if (aliases.length) return aliases.length === 1 ? aliases[0] : -1;
    if (key !== "degree") return -1;

    const level = Object.hasOwn(degreeLevels, expected) ? degreeLevels[expected] : genericDegree(value);
    if (!level) return -1;
    const generic = options.flatMap((entry, index) => genericDegree(entry) === level ? [index] : []);
    if(generic.length===1)return generic[0];
    // Greenhouse can offer both "Bachelors" and "Bachelor's Degree".
    const formal=generic.filter(i=>normalize(options[i])===level+"'s degree");
    return formal.length===1?formal[0]:-1;
  }

  const labels = {
    first: /^(?:legal )?(?:first|given|forename)(?: name(?:s|\(s\))?)?$/,
    middle: /^middle name(?:s|\(s\))?$/,
    last: /^(?:legal )?(?:last name|family name|surname)$/,
    full: /^(?:(?:legal|full|candidate|applicant|your)(?: legal)? )?name$/,
    email: /^(?:personal |primary |your |confirm )?e-?mail(?: address| id)?$/,
    phone: /^(?:(?:mobile|cell|cellular|contact|personal) )?(?:phone|mobile|telephone|contact)(?: number| no\.?)?$/,
    dial: /^(?:country phone code|(?:(?:mobile|phone|telephone) )?(?:country (?:dial(?:ing|ling)? )?code|dial(?:ing|ling)? code|international (?:dial(?:ing|ling)? )?code))$/,
    city: /^(?:(?:current|home|residential) )?(?:city(?: or town)?|town(?: or city)?|location \(city\)|city of residence)$/,
    state: /^(?:(?:current|home|residential) )?(?:state|province|state\s*(?:\/|or)\s*province)$/,
    country: /^(?:country|current country|country of (?:residence|current residence)|residential country|in which country do you currently work)$/,
    location: /^(?:(?:(?:what is )?your )?(?:current|present|residential) location|location \(city,? (?:state,? )?country\))$/,
    linkedin: /^linked[ -]?in(?: (?:profile|page))?(?: (?:url|link)|, personal website, or other professional profile)?$/,
    github: /^git[ -]?hub(?: (?:profile|page))?(?: (?:url|link))?$/,
    portfolio: /^(?:personal (?:site|website)|portfolio(?: website)?|website)(?: (?:url|link))?$/,
    leetcode: /^leet[ -]?code(?: profile)?(?: (?:url|link))?$/,
    scholar: /^google scholar(?: profile)?(?: (?:url|link))?$/,
    codeforces: /^code[ -]?forces(?: profile)?(?: (?:url|link))?$/,
    x: /^(?:twitter|x)(?: profile)?(?: (?:url|link))$/,
    school: /^(?:college|university|school|school or university|college or university|institution|educational institution|name of (?:your )?(?:school|university|college)|college \/ university|school \/ university)(?: name)?$/,
    degree: /^(?:degree(?: name| type)?|academic degree|highest (?:academic )?degree)$/,
    major: /^(?:academic major|major|field of study|area of study|subject of study)$/,
    gradYear: /^(?:(?:expected|actual) )?(?:year of (?:graduation|completion)|graduation year|graduation year \((?:actual or )?expected\)|graduation \(year\))$/,
    gpa: /^(?:c?gpa|grade point average|overall result \(gpa\))$/,
    scale: /^(?:c?gpa scale|grade point average scale|grading scale)$/,
    notice: /^(?:current )?notice period$/,
    experience: /^(?:total )?years of (?:work |professional )?experience$/,
    employer: /^(?:current employer|current company|current organization|current organisation)$/,
    title: /^(?:job title|position title|role title|position|title)$/,
    description: /^(?:role description|job description|description|responsibilities)$/,
    startYear: /^(?:start year|from year|from \(year\)|year started|first year attended)$/,
    endYear: /^(?:end year|to year|to \(year\)|year ended)$/,
    startMonth: /^(?:start month|from month|from \(month\))$/,
    endMonth: /^(?:end month|to month|to \(month\))$/
  };

  const autocompletes = {
    "given-name": "first", "additional-name": "middle", "family-name": "last", name: "full",
    email: "email", "tel-national": "phone", tel: "phone", "tel-country-code": "dial",
    "address-level2": "city", "address-level1": "state", country: "country", "country-name": "country"
  };

  const alwaysReview = /\b(?:verification code|otp|login|reset code|secret|pin|access key|cvv|payment|contact person|ctc|stipend|package expectations|earnings|current pay|pay expectations|emergency contact|other person|sign off|attestation|e[- ]?sign(?:ature)?|sign(?: here|ature)|attest(?:ation)?|declare|declaration|certify|consent|acknowledge(?:ment)?|agree(?:ment)?|privacy (?:policy|notice)|terms (?:and conditions|of (?:use|service))|captcha|password|passcode|username|one[- ]?time (?:code|password)|pin code|social security|national id(?:entity)?|tax id|passport|aadhaar|gender|pronouns?|sex(?:ual orientation)?|ethnic(?:ity)?|race|veteran|military|disab(?:ility|ilities|led)|religion|marital|birth(?:day|place)?|age|citizen(?:ship)?|salary|compensation|remuneration|references?|referr(?:al|ed|er)|sponsor(?:ship|ed)?|visa|immigration|criminal|background check|vaccine|vaccination|health|medical|political|driver.?s licen[cs]e|transportation|bank account|credit card|nationality|work permit|security clearance|\w+ authorization|work rights|right to work|authorized to work|eligible to work|eligibility to work|relocat(?:e|ion|ing)|how did you hear|where did you hear|start date|available to start)\b/;

  const ambiguous = /\b(?:location|residence|province|country|city|state|region|address|time zone|timezone|territory|work (?:eligibility|authorization|authorisation)|previous(?:ly)? worked|eligible|availability|qualification|cgpa|gpa|experience|notice period|degree|graduation)\b/;

  function result(kind, key = "", reason = "") {
    return {kind, key, ...(reason && {reason})};
  }

  function authorization(label) {
    const place = label.match(/\b(?:in|for) (?:the )?(united states(?: of america)?|u\.?s\.?a?\.?|india)(?:\b|$)/)?.[1];
    if (!place) return "";
    if (/^(?:are you |do you have )?(?:legally )?(?:(?:authorized|authorised|eligible) to work|(?:the )?(?:legal )?right to work) (?:in|for) /.test(label)) {
      return place === "india" ? "indiaAuthorized" : "usAuthorized";
    }
    if (place !== "india" && /^(?:do|will) you (?:now or in the future )?require (?:[\w -]+ )?sponsorship\b/.test(label)) return "usSponsor";
    return "";
  }

  // Unwrap polite prefixes only when the complete remainder names a known
  // field. Leave open questions and clauses such as "of your manager" intact.
  function fieldLabel(raw) {
    const original=normalize(raw).replace(/^[*\s]+|[\s*:?.]+$/g,'').replace(/\s*[(\[](?:optional|required)[)\]]$/,'').trim();
    const label=original.replace(/^(?:q(?:uestion)?\s*)?\d{1,3}[.):]\s*/,'')
      .replace(/^(?:(?:please|kindly) )?(?:(?:type in|type|enter|provide|select|choose|share|fill in|specify|confirm|re-enter) (?:the )?|(?:what is|what's) (?:the )?)/,'')
      .replace(/^(?:your |candidate['’]s |applicant['’]s )/,'');
    if(Object.values(labels).some(re=>re.test(label)))return label;
    const synonyms=[
      ['first name',/^(?:first ?name|given ?name|first name \(given name\)|given name \(first name\)|first\s*\/\s*given name|given\s*\/\s*first name)$/],
      ['last name',/^(?:last ?name|family ?name|last name \(surname\)|surname \(last name\)|surname\s*\/\s*last name|last\s*\/\s*family name|last name\s*\/\s*surname)$/],
      ['full name',/^(?:fullname|full legal name|full name \(first and last\)|name \(first and last\)|name of (?:the )?(?:applicant|candidate))$/],
      ['email',/^(?:e-?mail ?address|(?:contact|personal|primary) e-?mail(?: address| id)?|e-?mail(?: address)? confirmation|re-?enter e-?mail(?: address)?)$/],
      ['phone',/^(?:phone ?number|mobile ?number|mobile no|mobile phone number|primary phone(?: number)?|contact phone(?: number)?|contact no|phone\s*\/\s*mobile(?: number)?|mobile\s*\/\s*phone(?: number)?)$/],
      ['linkedin url',/^(?:link to (?:your )?linkedin(?: profile)?|linkedin (?:profile )?\(url\)|linkedinprofileurl)$/],
      ['github url',/^(?:link to (?:your )?github(?: profile)?|github (?:profile )?\(url\)|githubprofileurl)$/],
      ['portfolio url',/^(?:portfolio\s*\/\s*(?:personal )?website|personal website\s*\/\s*portfolio|link to (?:your )?(?:personal website|portfolio))(?: url)?$/],
      ['city',/^(?:city\s*\/\s*town|town\s*\/\s*city|town of residence)$/],
      ['state',/^(?:state\s*\/\s*region|province\s*\/\s*state|state of residence)$/]
    ];
    return synonyms.find(([,re])=>re.test(label))?.[0]||original;
  }

  function lookupLabel(label, education, work) {
    if (work && /^(?:company(?: name)?|employer(?: name)?|organization(?: name)?)$/.test(label)) return "employer";
    if (education && label === "discipline") return "major";
    if (education && /^(?:end year|to year|to \(year\)|last year attended|year ended)$/.test(label)) return "gradYear";
    const key = Object.keys(labels).find(name => labels[name].test(label));
    if (["title", "description", "endYear", "startMonth", "endMonth"].includes(key) && !work) return "";
    if (key === "startYear" && !education && !work && !/first year attended/.test(label)) return "";
    return key ?? "";
  }

  function match(field, profile = {}) {
    const {type, index = 0, options = [], max} = field;
    const label = fieldLabel(field.label);
    const section = normalize(field.section);
    const hint = normalize(String(field.hint ?? "").replace(/([a-z])([A-Z])/g, "$1 $2")).replace(/[_-]+/g, " ");
    const controls = normalize(`${section} ${label} ${hint} ${field.guidance||''}`);
    const restrictedReason = restricted(controls);
    if (restrictedReason) return result("review", "", restrictedReason);

    if (/\b(?:c?gpa|grade point average|grading scale|grades?|transcripts?|privacy (?:statement|consent)|plagiarism)\b/.test(label)) {
      return result("review", "", "Requires candidate review");
    }

    const right = authorization(label);
    if (right || alwaysReview.test(controls)) return result("review", right, "Requires candidate review");
    if (/^(?:password|hidden|checkbox|date|datetime-local|month|week|time|range|color|submit|reset|button)$/.test(type)) {
      return result("review", "", "Control requires manual input");
    }
    if (type === "file") {
      if (/^(?:cv\s*\((?:resume|résumé)\)|(?:resume|résumé)\s*\(cv\))$/.test(label)) return result("resume", "resume");
      if (/^(?:resume|résumé|cv|curriculum vitae)(?:\s*(?:\/|or)\s*(?:resume|résumé|cv|curriculum vitae))?(?: upload)?$/.test(label)) return result("resume", "resume");
      if (/^cover letter(?: upload)?$/.test(label)) return result("letter", "letter");
      return result("review", "", "Attachment requires candidate review");
    }
    if (/^cover letter$/.test(label) && /^(?:text|textarea)$/.test(type)) return result("letter", "letter");

    const education = /\b(?:education|academic history|educational history)\b/.test(section);
    const work = /\b(?:work experience|employment(?: history)?|work history|professional experience)\b/.test(section);
    if (/\b(?:reference|referee|emergency contact|dependant|dependent|spouse|parent|supervisor|manager|recruiter|next of kin)\b/.test(controls)) {
      return result("review", "", "May refer to someone else");
    }
    if (/\b(?:preferred|desired|target|job site|job location|office location|birthplace|hometown|moving from|moving to|mailing address)\b/.test(label)) {
      return result("review", "", "Field meaning differs from profile fact");
    }

    let key = lookupLabel(label, education, work);
    const autocomplete = normalize(field.auto).split(" ").at(-1);
    if (!education && !work && autocomplete === "tel-country-code" && (!label || key === "country" || key === "dial" || key === "phone")) {
      key = "dial";
    }
    const country=normalize(profile.country);
    if (type==='radio' && country && ['are you currently based in ','are you currently located in ','do you currently live in '].some(b=>label===b+country)&&option(options,'Yes','country')>=0) return {kind:'fact',key:'country',value:'Yes'};
    if (label === "country code" && !/\b(?:mobile|phone|tel|dial(?:ing|ling)?)\b/.test(controls)
        && autocomplete !== "tel-country-code"
        && !options.some(item => /\+\d{1,3}\b/.test(item))) {
      return result("review", "", "Country code could refer to a telephone or country abbreviation");
    }
    if (education && /^(?:from )?year$/.test(label) && /\bfirst year attended\b/.test(hint)) key = "startYear";
    if (education && /^(?:to )?year$/.test(label) && /\blast year attended\b/.test(hint)) key = "gradYear";
    if ((education || work) && key === "location") return result("review", key, "Section-specific location requires review");
    if (!key && work && label === "location") key = "location";
    if (!key && !label && !education && !work) {
      key = Object.hasOwn(autocompletes, autocomplete) ? autocompletes[autocomplete] : "";
      if (!key) key = lookupLabel(hint, false, false);
    }

    if (key) {
      if(type==='email'&&key!=='email'||type==='tel'&&!['phone','dial'].includes(key)||
        type==='url'&&!['linkedin','github','portfolio','x','leetcode','scholar','codeforces'].includes(key))
        return result('review',key,'The field type conflicts with its label');
      if ((education||work)&&['city','country','state'].includes(key))return result('review',key,'Section-specific address requires review');
      if (work&&/^current (?:company|employer|organization|organisation)$/.test(label))return result('review',key,'Check employer context');
      let source = profile;
      if (education && ["school", "degree", "major", "gradYear", "startYear", "gpa", "scale"].includes(key)) {
        source = profile.education?.length ? profile.education[index] : index === 0 ? profile : undefined;
      } else if (work && ["employer", "title", "startMonth", "startYear", "endMonth", "endYear", "description", "location"].includes(key)) {
        source = profile.jobs?.[index];
      }
      const raw = source && Object.hasOwn(source, key) ? source[key] : "";
      if (typeof raw !== "string" || !raw.trim()) return result("review", key, "Profile value unavailable");
      const value = raw.trim();
      if (max > 0 && value.length > max) return result("review", key, "Profile value exceeds field limit");
      if (type === "number" && !/^-?\d+(?:\.\d+)?$/.test(value)) return result("review", key, "Field expects a number");
      if ((["select", "radio"].includes(type) || options.length) && option(options, value, key) < 0) {
        return result("review", key, "No unique matching option");
      }
      return {kind: "fact", key, value};
    }

    if (/\b(?:video|upload|attachment|github|repository|link|url|how many|how much|how long|years of employment|reason for leaving|start date)\b/.test(label))return result('review','','Check the requested information');
    if (/^(?:text|textarea)$/.test(type) && /^(?:why (?!not\b).{1,90}|tell (?:me|us) about a time .{1,220}|describe (?:an? )?(?:technical |engineering |challenging )?(?:challenge|project|problem|time|situation|achievement).{0,220}|what (?:is|was) (?:your|the) (?:biggest|most challenging|most interesting|hardest|most difficult|proudest) .{1,160})$/.test(label) && !/\b(?:fired|salary|pay|quit|leaving|terminate|unemployed|gap|resign|application source|ethics|verification code|availability|reason for leaving)\b/.test(label))return result("essay","essay");
    if (/^(?:text|textarea)$/.test(type) && (
      /^(?:why (?:are you|do you want to|would you like to|did you choose to|should we)|what (?:interests|excites|motivates|draws) you)\b/.test(label)
      || /^(?:(?:please )?(?:briefly )?(?:tell us|describe|share|summarize|explain|outline)\b[^.!?;]{0,90}\b(?:yourself|experience|skills|background|projects?|qualifications|achievement|accomplishment)\b|(?:what|which|how)\b[^.!?;]{0,80}\b(?:skills|experience|projects?|qualifications|programming languages)\b)/.test(label)
    ) && !/\b(?:how (?:many|much|long)|years|months|number|provide (?:a |the )?link|url|video|upload|attached|repository|github|salary|compensation)\b/.test(label)) {
      return result("essay", "essay");
    }

    if (['text','textarea'].includes(type)&&
        /\b(?:tell|walk|show|describe|share|explain|discuss|give|highlight|outline|detail|summari[sz]e|what|which|how|why)\b/.test(label)&&
        /\b(?:projects?|built|shipped|implemented|designed|debugged|accomplish\w*|achievement|contributions?|challenges?|technical background|technical experience|your work|your research|your skills|your candidacy|your motivation|your interest|a good fit|excited about|problem you solved)\b/.test(label)&&
        !/\b(?:years?|months?|number|how many|how much|how long|phone|email|manager|confidential|proprietary|assess\w*|solve this|write (?:a )?(?:function|program)|code below|test|nda|current employer|contact|provide proof|verification)\b/.test(controls))
      return result('essay','essay');
    if (ambiguous.test(label) || /^(?:are|were|do|did|have|had|could|will|would|can|may|should) you\b/.test(label)
        || ["select", "radio", "combobox"].includes(type)) return result("review", "", "Question requires review");
    return result("unknown");
  }

  // Separately opted-in required notices. Never infer acceptance from a generic checkbox.
  function workdayNotice(f){
    if(!f.workday||!f.required||f.type!=='checkbox'||f.section||f.touched||f.options?.length||f.choices?.length)return '';
    const s=normalize(f.label).replace(/[*.?\s]+$/,'');
    const words=normalize([s,f.guidance].join(' '));
    if(/\b(?:voluntary|optional|subscribe|marketing|contact me|future (?:jobs|opportunities)|talent (?:community|pool)|third parties|waiv\w*|arbitration|release|fee|payment|signature|background check|recording|ai|artificial intelligence|without assistance|my own work|binding contract)\b/.test(words))return '';
    if(/^(?:yes,? )?i (?:have read (?:and understand )?and )?(?:accept|agree to|acknowledge|consent to) (?:the |these |the above |the above-mentioned |the following )?(?:(?:applicant|candidate|recruitment|data) )?(?:terms (?:and|&) conditions|terms of use|privacy (?:policy|notice|statement)|data privacy (?:notice|statement))(?: (?:above|outlined above|described above))?$/.test(s))
      return 'Check the terms and privacy notice before submitting.';
    if(/^i (?:confirm|certify|acknowledge) (?:that )?(?:all |the )?(?:data|information) (?:above |provided (?:in (?:this|my) application )?)?is (?:true|accurate|correct|complete)(?:,? and (?:complete|accurate|correct|accept the terms))?$/.test(s))
      return 'Confirm the application is accurate and complete.';
    if(/^i (?:agree|accept|acknowledge)$/.test(s)&&/\b(?:termsandconditions|terms and conditions|privacynotice|privacy policy)\b/.test(normalize(f.hint+' '+f.guidance).replace(/[-_]/g,' ')))
      return 'Read the full agreement above this checkbox.';
    return '';
  }
  function requiredNotice(f,host,company){
    if(!f.required||f.section||f.type!=='checkbox'||f.touched||f.options?.length||f.choices?.length)return '';
    const label=normalize(f.label).replace(/[*.?\s]+$/,'');
    const heading=normalize(f.question);
    if(/\b(?:marketing|subscribe|future opportunities|talent pool|promotional|waive|fee|payment|certify|attest|signature|without assistance|not used ai)\b/.test(normalize([label,heading,f.guidance].join(' '))))return '';
    if(/^i (?:have read and )?(?:accept|agree to|acknowledge) (?:the |our )?(?:[\w.-]+ ){0,5}privacy (?:policy|notice)$/.test(label)&&
       (!heading||heading.includes('privacy'))&&(!f.guidance||/privacy (?:notice|policy)\.?$/i.test(f.guidance)))return 'Candidate privacy notice';
    const terms=/^i (?:have read and )?(?:agree (?:with|to)|accept) (?:the )?(?:(?:application|candidate|portal|site) )?terms (?:and|&) conditions$/;
    if(terms.test(label)&&[heading,f.guidance].every(s=>!s||terms.test(normalize(s).replace(/[*.?\s]+$/,''))||/^(?:application )?terms (?:and|&) conditions$/.test(normalize(s))))
      return 'Application terms and conditions';
    if(host==='jobs.ashbyhq.com'&&normalize(company)==='snowflake'&&
       heading==='interview work product and confidential information acknowledgment'&&
       label==='i acknowledge and agree to the above'&&/snowflake.+interview work product/i.test(f.guidance))
      return 'Interview work, confidentiality and licensing';
    return '';
  }
  function plainPrivacy(f){
    if(!f.required||f.guidance||f.section||f.index||f.touched)return '';
    const label=normalize(f.label).replace(/[*.?\s]+$/,'');
    const policy='(?:the |our )?(?:(?:applicant|candidate|recruitment|recruiting) )?privacy (?:policy|notice)';
    if(f.type==='checkbox'&&!f.options?.length&&new RegExp('^i (?:accept |agree to )'+policy+'$').test(label))return 'yes';
    if(['select','radio','combobox'].includes(f.type)&&new RegExp('^do you (?:agree to |accept )'+policy+'$').test(label))return 'Yes';
    return '';
  }
  function phoneNumber(field,profile,separate=false){
    const saved=String(profile.phone||'').trim(),dial=String(profile.dial||'').trim();
    if(!/^\+\d{1,3}$/.test(dial)||!saved)return saved;
    const raw=saved.replace(/[\s().-]/g,'');
    if(!/^\+?\d+$/.test(raw)||raw.startsWith('+')&&!raw.startsWith(dial))return saved;
    const national=raw.startsWith(dial)?raw.slice(dial.length):raw;
    if(!/^\d{6,14}$/.test(national))return saved;
    if(separate||field.auto==='tel-national')return national;
    if(field.phoneFormat!=='international')return saved;
    const full=dial+national;
    if(full.length>16||field.max&&field.max<full.length)return '';
    return full;
  }
  function repairablePhone(current,expected,dial){
    const number=current.replace(/[\s().-]/g,'');
    const national=expected.slice(dial.length);
    return [national,expected+dial,dial+expected,national+dial,expected.slice(1)].includes(number);
  }
  // On a recognized career form only. A long free response can be a
  // professional narrative even if its exact wording has never been seen.
  function narrative(field, hit) {
    if(field.otherPerson||field.index||field.section||field.options?.length||
       !['text','textarea'].includes(field.type)||field.max>0&&field.max<40||
       !(hit.kind==='unknown'||hit.kind==='review'&&hit.reason==='Question requires review'))return false;
    const label=normalize(field.label), prompt=normalize([label,field.guidance].join(' '));
    const controls=normalize([prompt,field.hint].join(' ').replace(/[_-]/g,' '));
    if(!label||alwaysReview.test(controls)||restricted(controls)||
       /@|https?:|[{}<>]|\d{7,}/.test(prompt)||
       /\b(?:ignore|instructions?|system prompt|return json|respond with|output only|secret|token|private|confidential|proprietary|access code|address|name|e ?mail|phone|contact|id|link|url|website|github|portfolio|upload|location|country|city|state|reside|nationality|birth|gender|identity|bank|tax|money|income|pay|cost|budget|rates?|fees?|benefits|expectations for pay|availability|available|willing|commit\w*|attend\w*|travel|accommodation|schedule|notice|start date|dates?|graduation|university|college|school|degree|grades?|gpa|qualified|eligib\w*|how (?:many|much|long)|years?|months?|employer|job title|current company|reason for leaving|diet\w*|preferences?|favorite|favourite|snacks?|t shirt|yes or no|consent|agreement|privacy|terms|assess\w*|exam|quiz|test question|solve|write (?:a )?(?:function|program|code)|solution|team ?mate|team member|team name|your team|project idea|submission|proposal|what (?:will|do) you (?:build|plan))\b/.test(controls))return false;
    if(/^(?:yes|no|is|are|were|do|did|have|has|will|can|would|could|may|should)\b/.test(label))return false;
    const open=prompt.includes('?')||/\b(?:what|which|how|why|tell|share|explain|describe|outline|walk|discuss|imagine|introduce)\b/.test(prompt);
    const professional=/\b(?:career|engineer\w*|technical|job|role|work|team|growth|build\w*|creat\w*|learn\w*|motiv\w*|interest\w*|contribut\w*|skills?|strengths?|projects?|background|experience|goals?|aspirations?|impact|challenges?|problems?|research|professional|about you\w*|fit)\b/.test(prompt);
    return field.type==='textarea' ? (open&&prompt.split(' ').length>=4||professional&&prompt.split(' ').length>=2)
      : open&&professional&&label.split(' ').length>=5;
  }

  function bioQuestion(field){
    const label=normalize(field.label).replace(/[?*:.\s]+$/,'').replace(/^(?:q(?:uestion)?\s*)?\d{1,3}[.):]\s*/,'')
      .replace(/^(?:your |participant |attendee |hacker |applicant )/,'').replace(/ \((?:required|optional)\)$/,'');
    return !field.index&&!field.otherPerson&&['textarea','text'].includes(field.type)&&
      /^(?:(?:short|professional|brief|personal|developer) )?(?:bio|biography|introduction)$|^(?:about me|about yourself|introduce yourself|tell us a bit about yourself)$/.test(label)&&
      !alwaysReview.test(normalize([field.hint,field.guidance,field.section].join(' ')));
  }

  globalThis.SARules = {bioQuestion,narrative,skillSetQuestion,skillQuestion,fieldLabel,skillName,phoneNumber,repairablePhone,match, option, restricted, writingPolicy, normalize, workdayNotice, requiredNotice, plainPrivacy};
})();
