import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/rules.js';
import '../extension/portal.js';
import {saved,questions,pass,accuracy} from './screening-data.mjs';

const page={host:'intel.wd1.myworkdayjobs.com',likely:true,job:{title:'Engineer',location:'Malaysia, Penang'}};
const ask=(label,p=saved,change={},type='combobox')=>SAPortal.match({label,type},{profile:p},{...page,...change});
test('numbered applicant questions work on all three choice controls',()=>{
  for(const type of ['combobox','radio','select']){
    const hits=questions.map((s,i)=>ask((i+1)+'. '+s+'*',saved,{},type));
    assert.deepEqual(hits.map(x=>x?.value),['No','No','No','No','No',accuracy,'No','No']);
    assert.equal(hits[6].key,'workRightsVisa');
    assert.equal(SARules.option(['Yes, I am a citizen','No, I already have a visa',pass],hits[6].value,hits[6].key),2);
  }
});
test('work rights depend on location, saved status and the actual alternatives',()=>{
  const q=questions[6],auth=location=>ask(q,saved,{job:{location}});
  assert.equal(auth('Bengaluru, India').value,'Yes');
  assert.equal(auth('Penang').value,'No');
  assert.equal(auth('India / Malaysia').kind,'review');
  assert.equal(auth('Worldwide').kind,'review');
  assert.equal(ask(q,saved,{job:{location:'India',multi:true}}).kind,'review');
  assert.equal(ask(q,{...saved,foreignSponsor:'No'}).key,'workRights');
  assert.equal(ask(q,{...saved,screenVisa:''}).key,'workRights');
  assert.equal(ask('Question 3: Will you require visa sponsorship?').value,'Yes');
  assert.equal(ask('Are you legally entitled to work in India?').value,'Yes');
  assert.equal(ask('Are you legally entitled to work in Peru?',saved,{job:{location:'India'}}).kind,'review');
  assert.equal(SARules.option(['Yes','No'],'No','workRightsVisa'),1);
  assert.equal(SARules.option([pass],'No','workRights'),-1);
  assert.equal(SARules.option(['No, I am a citizen','No, I do not require an employment visa'],'No','workRightsVisa'),-1);
  assert.equal(SARules.option([pass,pass],'No','workRightsVisa'),-1);
});
test('screening choices never imply additional conditions, consent or employment history',()=>{
  for(const s of ['Have you ever worked with us as an employee or a fellow?','Are you an employee of Example or a contractor?',
    'Do you own shares?','Are you free of any non-compete agreement?','Will you sign a non-compete agreement?',
    'Do you agree to transfer intellectual property?','I certify that I have read and agree to all terms.',
    'Have you been employed by Example as an intern?','Are you eligible to work in Malaysia and willing to relocate?']){
    assert.notEqual(ask(s)?.kind,'fact',s);
  }
  assert.notEqual(ask(questions[5],saved,{host:'other.wd1.myworkdayjobs.com'})?.kind,'fact');
  assert.notEqual(ask(questions[5]+' I waive my rights.')?.kind,'fact');
  assert.notEqual(ask(questions[5],{...saved,screenIntelAccuracy:'No'})?.kind,'fact');
  assert.notEqual(ask(questions[7],{...saved,screenOfficial:''})?.kind,'fact');
  assert.notEqual(ask(questions[7],{...saved,screenGovTies:'Yes'})?.kind,'fact');
  assert.notEqual(ask(questions[0],{...saved,screenEmployee:'Yes'})?.kind,'fact');
  for(const q of questions)assert.notEqual(ask(q,{})?.kind,'fact');
});
test('equivalent questions at other employers use local answers',()=>{
  for(const q of ['Are you currently an employee of Example?', 'Have you previously been employed by G-Research? CURRENT EMPLOYEES: Please apply via the internal portal instead.',
    'Have you ever been an employee of Example?','Do you have any immediate family members currently working at Example?',
    'Are you bound by a non-compete agreement?', 'Do you own any intellectual property rights?',
    'Do you plan to maintain other employment?', 'Are you a government official?', 'Do you have a close relationship with a government official?']){
    assert.equal(ask(q,saved,{host:'example.org'})?.value,'No',q);
  }
});

