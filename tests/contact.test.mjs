import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/rules.js';
import '../extension/education.js';
import '../extension/facts.js';
import '../extension/portal.js';
import '../extension/studio.js';
import '../extension/writing.js';
const profile={first:'Jean',last:'Example',full:'Jean Example',phone:'8675550989',email:'jean@example.org',
  postalStreet:'42 North Park',postalStreet2:'Garden Colony',postalCode:'123456',city:'Hyderabad',bangaloreRoles:'Yes',
  linkedin:'https://example.org/me',education:[{school:'University',major:'Statistics'}]};
const field=(label,props={})=>({label,type:'text',...props});
test('Unwrap polite, numbered and placeholder wording without weakening context',()=>{
  for(const [label,k] of [['Q1. Please provide your first name *','first'],['2) Last Name (Surname)','last'],['Enter your full legal name','full'],
    ['Kindly enter your contact number','phone'],['What is your personal email address?','email'],['Link to your LinkedIn profile','linkedin']]){
    assert.equal(SARules.match(field(label),profile).value,profile[k],label);
  }
  assert.equal(SAEducation.match(field('Please specify your field of study'),{profile}).value,'Statistics');
  for(const f of [field('Provide your manager’s name'),field('Email',{guidance:'Your emergency contact'}),field('Email',{type:'tel'}),
    field('Enter your work email'),field('Name on card'),field('Enter your password'),field('Please enter your city of birth')])
    assert.notEqual(SARules.match(f,profile).kind,'fact',f.label);
});
test('Contact fill needs a unique, complete form and skips manual edits',()=>{
  const first={...field('First name'),kind:'fact',key:'first',empty:true,contactGroup:1};
  const email={...first,key:'email'};
  assert.deepEqual(SAFacts.contactFields([first,{...email,contactGroup:2}]),[]);
  assert.deepEqual(SAFacts.contactFields([first,email,{...first,contactGroup:2},{...email,contactGroup:2}]),[]);
  assert.deepEqual(SAFacts.contactFields([first,{...email,touched:true},{...first,key:'employer'}]),[first]);
});
test('Skill choice groups use the complete saved vocabulary and no implicit expertise',()=>{
  const p={workdaySkills:'C++, Python, SQL, Git'};
  const pick=(label,guidance,options=['Git','Go','C++ Programming Language','Java'])=>SAFacts.skillOptions({type:'checkbox',options,label,guidance},p)?.value;
  assert.deepEqual(pick('Which programming languages have you used? (Select all that apply)'),['Git','C++ Programming Language']);
  assert.deepEqual(pick('Technical skills','Select all that apply'),['Git','C++ Programming Language']);
  assert(!pick('Technical skills','Select up to two.'));
  assert(!pick('Which skills are you proficient in?'));
  assert(!pick('Skills','', ['Git','Git (Version Control System)']));
  assert(!pick('Skills','Only paid roles'));
});
test('Notice and professional years use the saved units and a unique option',()=>{
 const ask=(label,type,options=[],guidance='')=>SAPortal.match({label,type,options,guidance},{profile:{notice:'Immediate',experience:'0'}},{likely:true,job:{}})?.value;
 assert.equal(ask('What is your notice period (in days)?','number'),'0');
 assert.equal(ask('Notice period','select',['30 days','Immediate joiner']),'Immediate joiner');
 assert.equal(ask('Can you join immediately?','radio',['Yes','No']),'Yes');
 assert.equal(ask('How many years of professional experience do you have?','select',['0–1 years','2–3 years']),'0–1 years');
 assert.equal(ask('Total work experience (years)','number'),'0');
 assert.equal(ask('Years of experience','select',['0–2','< 1 year']),undefined);
 assert.equal(ask('Years of experience','number',[],'Include research fellowships'),undefined);
 assert.equal(ask('How many years of professional experience do you have with Java?','number'),undefined);
 assert.equal(ask('Can you start immediately without a work visa?','radio',['Yes','No']),undefined);
 assert.equal(ask('When can you start?','text',[],'Use calendar date YYYY-MM-DD'),undefined);
});
test('Mailing and job-specific current location are independent',()=>{
  const page={likely:true,job:{location:'Bengaluru, India'},rows:[field('City'),field('Address Line 1'),field('Address Line 2'),field('Postal code')]};
  const match=(label,props={},p=page)=>SAPortal.match(field(label,props),{profile},p)?.value;
  const city=label=>SAPortal.roleLocation(field(label),{kind:'fact',key:'city',value:profile.city},profile,page).value;
  assert.equal(city('Current city'),'Bangalore');
  assert.equal(city('City'),'Hyderabad');
  assert.equal(match('Address Line 1'),profile.postalStreet);
  assert.equal(match('Address Line 2'),profile.postalStreet2);
  assert.equal(match('Zip / Postal code'),profile.postalCode);
  assert.equal(match('Street address',{}, {...page,rows:[field('City')]}),'42 North Park, Garden Colony');
  for(const props of [{max:5},{section:'Work Experience'},{hint:'manager address'},{auto:'billing address-line1'},{section:'References'}])assert(!match('Address Line 1',props));
  assert(!match('PIN Code',{}, {...page,rows:[]}));
  assert(!match('Postal code',{}, {...page,likely:false}));
  const req=SAWrite.batch([field('Describe your work',{id:'p'})],{title:'Developer',description:''},{profile,prefs:{context:'all'},stories:[]},{});
  for(const k of ['postalStreet','postalStreet2','postalCode'])assert(!req.prompt.includes(profile[k]));
});

test('Workday Indian legal and local names keep the middle name in both pairs',()=>{
  const rows=['Given Name(s)','Family Name','Local Given Name(s)','Local Family Name'].map(label=>field(label,{workday:true}));
  rows.push(field('Country',{wdCountry:'India'}));
  const data={profile:{...profile,country:'India',middle:'Alex'},prefs:{joinMiddle:true}};
  const answer=i=>SAPortal.match(rows[i],data,{likely:true,rows})?.value;
  assert.equal(answer(0),'Jean Alex');
  assert.equal(answer(2),'Jean Alex');
  rows.push(field('Middle Name'));
  assert.equal(answer(2),'Jean');
  assert.notEqual(answer(0),'Jean Alex');
});
