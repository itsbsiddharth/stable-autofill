import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/rules.js';
import '../extension/education.js';
import '../extension/portal.js';

const page={likely:true,job:{company:'Example'},host:'example.wd1.myworkdayjobs.com'};
const profile={screenEmployee:'No',screenOtherWork:'No',x:'https://x.com/person',linkedin:'https://linkedin.com/in/person'};
const ask=(label,type='radio',saved=profile,disabled=[])=>SAPortal.match({label,workday:true,type,section:''},{profile:saved,prefs:{disabled}},page);
test('Employer-specific Workday question with internal application instructions',()=>{
  const label='Have You Been Previously Employed By Example? (If you are a current Example employee, please DO NOT use this application process. Apply through the Example intranet website.)*';
  assert.equal(ask(label)?.value,'No');
  assert.notEqual(ask(label.replace('By Example','By Other'))?.value,'No');
  assert.notEqual(ask(label.replace('By Example','By Example or an affiliate'))?.value,'No');
  assert.notEqual(ask(label,'radio',profile,['screenEmployee'])?.value,'No');
  assert.notEqual(ask(label,'radio',{...profile,jobs:[{employer:'Example'}]})?.value,'No');
});
test('Workday job location, agency history and professional years remain scoped',()=>{
  const job={...page,job:{company:'Example',location:'Chennai, India'}};
  const answer=(label,overrides={},context=job)=>SAPortal.match({label,type:'combobox',workday:true,section:''},
    {profile:{...profile,indiaSponsor:'No',experience:'0',...overrides},prefs:{disabled:[]}},context)?.value;
  const sponsorship='Will you now, or in the future, require Example sponsorship to legally work in the job location?';
  assert.equal(answer(sponsorship),'No');
  assert.equal(answer(sponsorship,{},page),undefined);
  assert.equal(answer(sponsorship.replace('Example','Another')),undefined);
  const subsidiary='Have you worked or are you currently working for Example or any of its subsidiaries as either an employee or contractor?';
  const scoped={...job,flow:{tenant:'example'}};
  assert.equal(answer(subsidiary,{},scoped),'No');
  assert.equal(answer(subsidiary,{},job),undefined);
  assert.equal(answer(subsidiary,{screenOtherWork:'Yes'},scoped),undefined);
  const agency='Are you currently or have you within the last 12 months ever worked at Example through a third-party company or agency?';
  assert.equal(answer(agency),'No');
  assert.equal(answer(agency,{jobs:[{employer:'Example'}]}),undefined);
  assert.equal(answer(agency.replace('Example','Another')),undefined);
  assert.equal(answer('How many years of relevant professional experience do you have related to this position?'),'0');
  const question='How many years of relevant professional experience do you have related to this position?';
  assert.equal(SAPortal.match({label:question,section:question,type:'combobox',workday:true},
    {profile:{experience:'0'},prefs:{disabled:[]}},job)?.value,'0');
  assert.equal(answer('How many years of Python experience do you have?'),undefined);
  assert.equal(SARules.option(['Select One','No prior experience','0-2 years of experience'],'0','experience'),1);
});
test('Social links and handles use the corresponding saved profile only',()=>{
  assert.equal(ask('Please provide your LinkedIn profile:','text')?.value,profile.linkedin);
  assert.equal(ask('Please provide your Twitter handle:','text')?.value,'@person');
  assert.equal(ask('Twitter handle','url')?.value,'https://twitter.com/person');
  assert.equal(SAPortal.match({label:'Twitter handle',type:'text',section:'',workday:true,wdSocialUrl:true},{profile,prefs:{disabled:[]}},page).value,'https://twitter.com/person');
  assert.equal(ask('Please provide your Facebook profile:','text')?.value,undefined);
  assert.equal(ask('Twitter handle','text',{...profile,x:'https://x.com/name/status/123'})?.value,undefined);
  assert.equal(ask('Twitter handle','text',profile,['x'])?.value,undefined);
});
test('AI menu resolution uses only the menu, rejecting conflicting levels and unsupported answers',()=>{
  const menu=['Select One','Bachelors of Arts or Science (Bachelors)','Masters of Technology (Masters)'];
  const group=SAEducation.category(menu,'B.Tech');
  assert.equal(group.choice,menu[1]);
  assert.equal(group.request.prompt.includes('B.Tech'),false);
  assert.equal(SAEducation.category([...menu,'B.Tech'],'B.Tech'),undefined);
  assert.equal(SAEducation.category([...menu,menu[1]],'B.Tech'),undefined);
  assert.equal(SAEducation.category(menu,'M.Tech'),undefined);
  assert.equal(SAEducation.category(['Business','Engineering and Technology'],'Electrical Engineering','major').level,'engineering');
  assert.equal(SAEducation.category(['English','Engineering and Technology'],'Physics','major'),undefined);
  assert.equal(SAEducation.category(['Qualification awarded','Pending'],'Graduated','degreeStatus').level,'graduated');
  assert.equal(SAEducation.category(['Basic','Excellent'],'Fluent','wdLevel'),undefined);
  assert.equal(SAEducation.category(['Yes','No'],'Yes','workRights'),undefined);
});
test('Workday menu aliases preserve degrees, ratings and source specificity',()=>{
  const pick=SARules.option;
  assert.equal(pick(['Bachelor of Science','B.Tech - Bachelor of Technology'],'Bachelor of Technology','degree'),1);
  assert.equal(pick(['Bachelor’s Degree or equivalent','PhD'],'B.Tech','degree'),0);
  assert.equal(pick(['Bachelor of Science','B.E.'],'B.Tech','degree'),-1);
  assert.equal(pick(['1 - Basic','4 - Advanced','5 - Native'],'Fluent','wdLevel'),1);
  assert.equal(pick(['1 - Basic','Advanced','Fluent (4)','Native'],'Fluent','wdLevel'),2);
  assert.equal(pick(['1 - Low','2 - Medium','3 - High'],'Fluent','wdLevel'),2);
  assert.equal(pick(['Bachelor of Science','Bachelor of Engineering',"Bachelor's equivalent (international or other)"],'Bachelor of Technology','degree'),2);
  assert.equal(pick(["Bachelor's equivalent (international or other)",'Bachelor of Technology'],'Bachelor of Technology','degree'),1);
  assert.equal(pick(['High','Fluent'],'Fluent','wdLevel'),1);
  assert.equal(pick(['High','High'],'Fluent','wdLevel'),-1);
  assert.equal(pick(['Basic','High','Excellent'],'Fluent','wdLevel'),2);
  assert.equal(pick(['Proficient','Advanced','Full Professional Proficiency','Native'],'Fluent','wdLevel'),2);
  assert.equal(pick(['Advanced','Level 5 \u2013 Fluent','Excellent'],'Fluent','wdLevel'),1);
  assert.equal(pick(['Native / Fluent','Certified Fluent','C2 - Fluent','Advanced'],'Fluent','wdLevel'),0);
  assert.equal(pick(['Native or bilingual proficiency','Fluent (certified)','Level C1','5'],'Fluent','wdLevel'),-1);
  assert.equal(pick(['4 - Excellent','Excellent (4)','High'],'Fluent','wdLevel'),-1);
  assert.equal(pick(['Native','C2'],'Fluent','wdLevel'),-1);
  assert.equal(pick(['LinkedIn','Social Network: X.com'],'X.com','source'),1);
  assert.equal(pick(['Twitter','LinkedIn'],'X.com','source'),0);
  assert.equal(pick(['Career Site','Indeed'],'Company Website','source'),0);
  assert.equal(pick(['Employee Referral','LinkedIn'],'X.com','source'),-1);
});

import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

test('Workday validation messages preserve website and language fields and Resume/CV target',()=>{
  const input={labels:['URL* Error: The field URL is required and must have a value.'],id:'site1',closest:()=>null};
  const section={matches:()=>false,querySelectorAll:s=>s.startsWith('input')?[input]:[]};
  const document={querySelectorAll:()=>[],querySelector:()=>section};
  const context={document,location:{hostname:'sample.wd1.myworkdayjobs.com'},SARules};
  runInNewContext(readFileSync(new URL('../extension/workday.js',import.meta.url),'utf8'),context);
  const wd=context.SAWorkday({visible:()=>true,text:s=>s?.text||s||'',attr:()=>''});
  assert.equal(wd.websites().inputs[0],input);
  const control={text:'English',matches:()=>false};
  const panel={querySelector:()=>control};
  for(const label of ['Listening* Error: The field Listening is required.','Writing Level*','Reading Proficiency','Speaking (Required)']){
    const field={id:'unknown',closest:s=>s.includes('Language')?panel:null,labels:[label],matches:s=>s==='button,select'};
    assert.equal(wd.language(field).kind,'level');
    assert.equal(wd.language(field).current,'english');
    field.id='language-1--reading';
    field.labels=['Select One'];
    assert.equal(wd.language(field).kind,'level');
  }
  const file={labels:['Upload file'],ownerDocument:{querySelectorAll:s=>s.startsWith('input')?[file]:[]},closest:()=>null};
  file.parentElement={matches:()=>false,querySelector:()=>null,querySelectorAll:s=>s.startsWith('input')?[file]:['Resume/CV']};
  assert.equal(wd.uploadInfo(file).box,file.parentElement);
  file.labels=['Cover letter'];
  assert.equal(wd.uploadInfo(file),undefined);
});
test('Workday uses scoped employer answers, citizenship and experience',()=>{
  const context={...page,job:{location:'Bangalore, India',title:'Software Engineer'},flow:{tenant:'example',req:'R42'}};
  const prefs={disabled:[],employerFacts:{example:{issuedId:'No'},'example:R42':{minimumAge:'Yes'}}};
  const p={...profile,indiaAuthorized:'Yes',indiaSponsor:'No',mpiCitizenship:'Indian',experience:'0',expectedCTC:'Negotiable'};
  const pick=(label,data=p,ctx=context,type='combobox')=>SAPortal.match({label,type,workday:true,section:''},{profile:data,prefs},ctx);
  const id='Have you ever been issued a Example Employee ID or Example email address? This includes individuals who were Interns, Co-Ops, Temporary, and Contractors at Example.';
  assert.equal(pick(id)?.value,'No');
  assert.equal(pick(id.replaceAll('Example','Different'))?.value,undefined);
  const age='Do you meet the minimum age requirements for the role in the location to which you are applying?';
  assert.equal(pick(age)?.value,'Yes');
  assert.equal(pick(age,p,{...context,flow:{tenant:'example',req:'R43'}})?.value,undefined);
  const rights='Do you have the right to work in the location to which you are applying?';
  assert.equal(pick(rights)?.key,'workRightsCitizen');
  assert.equal(pick(rights,{...p,mpiCitizenship:''})?.key,'workRights');
  assert.equal(SARules.option(['Yes - I hold citizenship','Yes - I hold a valid work permit / VISA'],'Yes','workRightsCitizen'),0);
  assert.equal(SARules.option(['Yes - I hold citizenship'],'Yes','workRights'),-1);
  assert.equal(pick('What are your salary expectations?',p,context,'textarea')?.value,'Negotiable');
  assert.equal(pick('How many years of relevant work experience related to this position do you have?')?.value,'0');
  assert.equal(pick('Will you now or in the future require sponsorship for an employment visa for any of the posted locations (for example, if you are on a temporary visa)?')?.value,'No');
});
