import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import '../extension/rules.js';
import '../extension/facts.js';
import '../extension/studio.js';
import '../extension/writing.js';
const {selection,grade,academic,reference,tidy}=SAFacts;
const data={profile:{education:[{degree:'Bachelor of Science',gpa:'8.25',scale:'10'}]},
  prefs:{fillGrades:true,schoolAnswers:{mathematics:'Top 20% at school'},factNotes:{linux:'Example VM\nSaved fact only',school:'Example board 2020'},selfID:{gender:'Male',hispanic:'No',nationality:'Indian',race:'Asian'}},
  stories:[{id:'P1',title:'Python',text:'I built Python software.',tags:['Python']}]};
const field=(label,type='combobox',extra={})=>({label,type,...extra});
test('only saved choices, no demographic inference',()=>{
  for(const [label,value] of [['Gender*','Male'],['Are you Hispanic / Latino?','No'],['Please indicate your nationality:*','Indian'],['Please identify your race','Asian']])
    assert.equal(selection(field(label),data.prefs).value,value);
  for(const label of ['Disability status','Veteran Status','I agree to a disability disclosure','Race of manager','Are you a citizen?'])
    assert.equal(selection(field(label),data.prefs),null);
  assert.equal(selection(field('Gender','text'),data.prefs),null);
  assert.equal(selection(field('Gender','radio',{section:'References'}),data.prefs),null);
});
test('Workday primary citizenship and specific UK ethnicity are separate saved choices',()=>{
  const uk='Asian - Indian (United Kingdom)',prefs={selfID:{...data.prefs.selfID,ukEthnicity:uk}};
  const wd=label=>field(label,'combobox',{workday:true});
  const eth=wd('What is your ethnicity?*');
  assert.equal(selection(eth,prefs).value,uk);
  assert.equal(selection(eth,{selfID:{nationality:'Indian'}}),null);
  assert.equal(selection({...eth,options:['Asian','Other']},prefs).value,'Asian');
  assert.equal(selection(wd('What is your primary nationality / citizenship?*'),prefs).value,'Indian');
  assert.equal(selection(wd('Additional citizenships, passports, or residency rights'),prefs),null);
  assert.equal(SARules.option(['Indonesia','India'],'Indian','identity'),1);
  assert.equal(SARules.option(['Asian - Other (United Kingdom)','American Indian'],uk,'identity'),-1);
  assert.equal(SARules.option(['India','India'],'Indian','identity'),-1);
});
test('grades require explicit settings and compatible scales',()=>{
  for(const label of ['GPA','CGPA (out of 10)','What is your final bachelor CGPA out of 10?'])
    assert.equal(grade(field(label,'text'),data)?.value,'8.25');
  for(const label of ['GPA on a 4.0 scale','GPA out of 4','Explain your grades','Class XII CGPA','How did you perform in mathematics at high school?'])
    assert.equal(grade(field(label,'text'),data),undefined);
  assert.equal(grade(field('GPA','number',{guidance:'Enter it on a 4-point scale'}),data),undefined);
  assert.equal(grade(field('GPA','number',{index:1}),data),undefined);
  assert.equal(grade(field('CGPA','text'),{...data,prefs:{}}),undefined);
  assert.equal(academic(field('How did you perform in mathematics at high school?'),data.prefs).value,'Top 20% at school');
  assert.equal(academic(field('How did you perform in your native language at high school?'),data.prefs),null);
});
test('reference cards use saved facts and stay outside model context',()=>{
  assert.deepEqual(reference(field('Describe your Linux experience','textarea'),data).facts,['Example VM','Saved fact only']);
  assert.equal(reference(field('I agree to use only my own words'),data),undefined);
  assert.equal(reference(field('Please share evidence of your high school results','textarea'),data).facts[0],'Example board 2020');
  for(const context of ['all','selected']){
    const {prompt}=SAWrite.batch([{id:'f1',label:'Describe your Python project',kind:'essay'}],{title:'Python developer',description:'Build software using Python'}, {...data,prefs:{...data.prefs,context}});
    assert.doesNotMatch(prompt,/Saved fact only|Example board|selfID|mathematics/);
  }
});
test('local copy edits preserve numbers, ordinary URLs and inline code',()=>{
  assert.equal(tidy("i didnt  use the the API . I used 3.0 at https://example.org/i \u0060i  = 2\u0060"),"I didn't use the API. I used 3.0 at https://example.org/i \u0060i  = 2\u0060");
});
test('upgrade seeds new preferences once and preserves edits, PDFs and prior answers',async()=>{
  const seed={profile:{email:'sample@example.org'},prefs:{context:'selected',fillGrades:true,fillSelfID:true,selfID:{gender:'X',race:'stored'},factNotes:{linux:'VM'}}};
  const state={profile:{email:seed.profile.email,first:'Edited'},prefs:{context:'all',fillSelfID:false,selfID:{gender:'Edited'}},resumes:[{id:'copy'}],initialized:true,compactV1:true};
  const box={chrome:{storage:{local:{setAccessLevel:async()=>{},get:async()=>state,set:async obj=>Object.assign(state,obj)}},runtime:{getURL:x=>x}},navigator:{locks:{request:(name,fn)=>fn()}},fetch:async()=>({json:async()=>seed})};
  vm.runInNewContext(fs.readFileSync('extension/common.js','utf8'),box);
  await box.SA.ready();
  assert.equal(state.prefs.fillSelfID,true);assert.equal(state.prefs.selfID.gender,'Edited');
  assert.equal(state.prefs.factNotes.linux,'VM');assert.equal(state.profile.first,'Edited');
  assert.equal(state.resumes[0].id,'copy');assert.equal(state.prefs.context,'all');
  state.prefs.fillSelfID=false;await box.SA.ready();assert.equal(state.prefs.fillSelfID,false);
});
