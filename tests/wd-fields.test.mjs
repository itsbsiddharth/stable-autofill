import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/rules.js';
import '../extension/portal.js';

const history=[{employer:'Maple Lab',location:'Remote',title:'Research Fellow'},{employer:'Pine Institute',location:'Paris',title:'Research Fellow'}];
const profile={jobs:history,screenEmployee:'No',screenOtherWork:'No',country:'India',state:'Telangana'};
const page={host:'fixture.wd1.myworkdayjobs.com',job:{company:'Aurora',location:'Chennai, India'},likely:true};
const ask=(label,{field={},facts={},context={},disabled=[]}={})=>SAPortal.match(
  {workday:true,label,type:'radio',options:['Yes','No'],...field},
  {profile:{...profile,...facts},prefs:{disabled}},{...page,...context});
const notice=(label,extra={})=>SARules.workdayNotice({workday:true,type:'checkbox',required:true,label,...extra});

test('Workday previous work requires both saved denials and the correct company',()=>{
  const q='Have you ever worked for us before?';
  for(const label of [q,'Have you previously worked at our company?','Have you worked for our organisation in the past?']){
    assert.equal(ask(label)?.value,'No',label);
  }
  for(const params of [
    {facts:{screenEmployee:'Yes'}},{facts:{screenOtherWork:undefined}},
    {disabled:['screenOtherWork']},{disabled:['screenEmployee']},
    {context:{job:{company:'Maple Lab'}}},{context:{job:{}}},{context:{blocked:true}},
    {field:{workday:false}},{field:{section:'References'}}
  ])assert.notEqual(ask(q,params)?.kind,'fact',JSON.stringify(params));
  assert.notEqual(ask('Have you worked for us or any affiliate?')?.kind,'fact');
});
test('Workday uses the work record location separately from the applicant address',()=>{
  for(const [index,record] of history.entries()){
    const match=ask('Location',{field:{type:'text',section:'Work Experience',index}});
    assert.equal(match?.value,record.location);
  }
  assert.equal(ask('Country/Region')?.value,'India');
  assert.equal(ask('State / Territory')?.value,'Telangana');
});
test('Workday discovery source must be explicitly supplied and match the question',()=>{
  const context={wdSource:'LinkedIn'},field={type:'combobox'};
  for(const label of ['How did you hear about us?','How did you learn about this opportunity?','Source']){
    assert.equal(ask(label,{context,field})?.value,'LinkedIn');
    assert.notEqual(ask(label,{field})?.kind,'fact');
    assert.notEqual(ask(label,{context,field:{...field,workday:false}})?.kind,'fact');
  }
  assert.notEqual(ask('Who referred you?',{context,field})?.kind,'fact');
});
test('Workday preselection needs a single required agreement with review guidance',()=>{
  assert.match(notice('I have read and agree to the terms and conditions.*'),/terms/);
  assert.match(notice('I accept the candidate privacy notice.'),/privacy/);
  assert.match(notice('I confirm that the information provided in my application is accurate and complete.'),/accurate/);
  assert.match(notice('I agree',{hint:'formField-termsAndConditions'}),/agreement/);
  assert.equal(notice('I agree'),'');
  for(const patch of [{touched:true},{required:false},{workday:false},{section:'References'},{type:'radio'},{choices:[{}]},{options:['Yes','No']}]){
    assert.equal(notice('I accept the privacy policy',patch),'');
  }
});
test('Workday required flags alone do not authorize extra commitments',()=>{
  for(const guidance of ['Includes arbitration','Join the talent community','Consent to recording','Optional marketing','Share with third parties','Sign without assistance','I have not used AI','Background check','Pay a fee','Waiver of notice']){
    assert.equal(notice('I agree to the terms and conditions',{guidance}),'',guidance);
  }
});
