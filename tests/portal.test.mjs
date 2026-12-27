import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/rules.js';
import '../extension/portal.js';
import '../extension/studio.js';
import '../extension/writing.js';
import '../extension/suggest.js';
import '../extension/common.js';
const data={profile:{indiaSponsor:'No',foreignSponsor:'Yes',usSponsor:'Yes',indiaAuthorized:'Yes',foreignAuthorized:'No',currentCTC:'0',expectedCTC:'Negotiable',shawNonCompete:'No',sponsorExplanation:'UK sponsorship needed.',github:'https://github.com/example'},prefs:{disabled:[]},stories:[{id:'S1',text:'I developed a Python parser.'}]};
const ask=(label,location,props={},extra={})=>SAPortal.match({label,type:'radio',options:['Yes','No'],...props},data,{likely:true,job:{location},...extra});
test('Four selected roles share sponsorship only when each choice is known and agrees',()=>{
  const host='apply.deshaw.com';
  const askBundle=roles=>ask("Will you require the firm's sponsorship to obtain, maintain, or extend your employment authorization in the location(s) for which you are applying?",'',{},{host,job:{multi:true,roles}});
  assert.equal(askBundle(['Developer, NYC','Systems Developer, LON','Developer Intern (New York)','AI Engineer, NYC']).value,'Yes');
  assert.equal(askBundle(['Software Engineer, Bengaluru','Software Engineer, Mumbai']).value,'No');
  assert.equal(askBundle(['Developer, NYC','Developer, Hyderabad']).kind,'review');
  assert.equal(askBundle(['Developer, NYC','Developer, Remote']).kind,'review');
  assert.equal(askBundle([]).kind,'review');
});
test('International masks, national-only inputs and constrained phone repairs',()=>{
  const f={phoneFormat:'international'},p={dial:'+91',phone:'2025550138'};
  assert.equal(SARules.phoneNumber(f,p),'+912025550138');
  assert.equal(SARules.phoneNumber(f,{...p,phone:'+91 20255 50138'}),'+912025550138');
  assert.equal(SARules.phoneNumber(f,p,true),'2025550138');
  assert.equal(SARules.phoneNumber({...f,auto:'tel-national'},p),'2025550138');
  assert.equal(SARules.phoneNumber({},p),'2025550138');
  assert.equal(SARules.phoneNumber({...f,max:10},p),'');
  for(const v of ['+912025550138+91','2025550138','+91+912025550138'])assert(SARules.repairablePhone(v,'+912025550138','+91'));
  for(const v of ['+12025550138','2025550139','+912025550138'])assert(!SARules.repairablePhone(v,'+912025550138','+91'));
});
test('Location-based decisions respect work country, ambiguity and polarity',()=>{
  const q='Will you now, or in the future, require sponsorship for employment visa status?';
  assert.equal(ask(q,'Hyderabad, India').value,'No');
  assert.equal(ask(q,'London').value,'Yes');
  assert.equal(ask(q,'London, Ontario').kind,'review');
  assert.equal(ask(q,'Worldwide remote').kind,'review');
  assert.equal(ask(q,'Come work with us').kind,'review');
  assert.equal(ask(q,'Join us in India').value,'No');
  assert.equal(ask(q,'US').value,'Yes');
  assert.equal(ask('Will you require sponsorship if your visa expires?', 'London').kind,'review');
  assert.equal(ask(q,'India or London').kind,'review');
  assert.equal(ask('Are you legally authorized to work in India?','').value,'Yes');
  assert.equal(ask('Will you require sponsorship to work in the United States?','',{type:'text'}).value,'Yes');
  assert.equal(ask('Will you require sponsorship? If yes, explain','London',{type:'text'}).kind,'review');
  assert.equal(ask('Are you authorized to work in the UK without sponsorship?','London').kind,'review');
  assert.equal(ask(q,'London',{section:'Reference'}),null);
  assert.equal(ask('Current CTC','London',{type:'text'}),null);
  assert.equal(ask('Expected salary','India',{type:'text'}).value,'Negotiable');
  assert.equal(ask('Expected salary','India',{type:'number'}),null);
});
test('Company answers stay in scope and optional UK pay is never estimated',()=>{
  const host='apply.deshaw.com',q='Are you bound to any non-compete agreement?';
  assert.equal(ask(q,'UK',{}, {host}).value,'No');
  assert.equal(ask(q,'UK',{}, {host:'example.org'}),null);
  assert.equal(ask('Minimum base salary expected','London',{type:'number',hint:'minExpectedSalary'},{host}).kind,'review');
  assert.equal(ask('Please explain','London',{type:'textarea',hint:'firm-sponsorship-req-explanation'},{host,sponsorNo:true}).kind,'review');
  const france=ask('Please explain','France',{type:'textarea',hint:'firm-sponsorship-req-explanation'},{host});
  assert.match(france.value,/sponsorship/);assert.doesNotMatch(france.value,/UK|United Kingdom/);
  assert.notEqual(SA.cleanUrl('https://apply.deshaw.com/ApplicationPage1.html?jobs=123'),SA.cleanUrl('https://apply.deshaw.com/ApplicationPage1.html?jobs=456'));
});
test('Model chooses a key. No contact values in the matching prompt. Only local approved values pass.',()=>{
 const field={id:'a',type:'url',label:'Share the URL of your GitHub profile',kind:'unknown',empty:true};
 const skill={...field,id:'b',type:'radio',label:'Have you used Python?',kind:'review',options:['Yes','No']};
 const list=SASuggest.available([field,skill,{...field,touched:true},{...field,label:'Manager GitHub profile'},{...skill,label:'Have you used Python for 10 years?'},{...skill,label:'Have you used React?'},{...skill,label:'Are you expert in Python?'}],data);
 assert.deepEqual(list.map(x=>x.id),['a','b']);
 const req=SASuggest.attach(null,list);
 assert(!req.prompt.includes(data.profile.github));
 const parse=(a,b)=>SAWrite.parse(JSON.stringify({answers:[{id:'a',text:a,sources:[]},{id:'b',text:b,sources:[]}]}),req);
 assert.equal(parse('https://example.com','Yes').size,0);
 assert.equal(parse('github','skill').get('a').text,data.profile.github);
 assert.equal(parse('github','skill').get('b').text,'Yes');
});
test('Workday lazy dropdowns use only supported experience, never identity or invented claims',()=>{
 const skill={id:'a',type:'combobox',workday:true,label:'Have you used Python?',kind:'review',options:[],empty:true};
 const byLabel=label=>({...skill,label});
 const list=SASuggest.available([skill,byLabel('Have you used C++?'),byLabel('Have you used Python professionally for 3 years?'),
   byLabel('What is your ethnicity?'),byLabel('Which assessment would you prefer?'),{...skill,guidance:'Must have work authorization'},
   {...skill,options:['Strong','Beginner']},{...skill,workday:false}],data);
 assert.equal(list.length,1);
 const req=SASuggest.attach(null,list);
 assert.deepEqual(SAWrite.parse('{"answers":[{"id":"a","text":"skill"}]}',req).get('a').text,'Yes');
 assert.equal(SAWrite.parse('{"answers":[{"id":"a","text":"expert"}]}',req).size,0);
 assert.equal(SASuggest.available([byLabel('Have you used Git?')],{...data,stories:[{id:'x',text:'I used GitHub.'}]}).length,0);
});
test('Screening instructions stay out of automatic drafting',()=>{
 assert.equal(SARules.writingPolicy('We will be screening answers for use of AI and plagiarism.').mode,'blocked');
 assert.equal(SARules.writingPolicy('Our team builds AI screening systems.').mode,'open');
});

