import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/rules.js';
import '../extension/portal.js';
import '../extension/studio.js';
import '../extension/suggest.js';
import '../extension/writing.js';

const profile={jobs:[{employer:'Sample Institute',title:'Research Fellow'}],screenEmployee:'No',screenOtherWork:'No',screenRelocation:'Yes',screenUSPerson:'No',screenUSOther:'Yes',foreignSponsor:'Yes',foreignAuthorized:'No',indiaAuthorized:'Yes',indiaSponsor:'No',workdaySkills:'Git, Python, SQL'};
const data={profile,prefs:{disabled:[]}};
const job={title:'Engineer - Database Search',company:'Sample Corp',location:'Berlin, Germany'};
const page={host:'jobs.ashbyhq.com',likely:true,job};
const ask=(label,props={},j=job)=>SAPortal.match({type:'radio',label,...props},data,{...page,job:j});

test('Residence, job location and sponsorship are separate facts',()=>{
  const right='For Sample Corp to anticipate possible immigration timelines and obligations, could you confirm you are currently authorized to work in the country to which you are applying?';
  const sponsor='Will you require company sponsorship now or in the future to maintain or extend your current work authorization status?';
  assert.equal(ask(right).value,'No');
  assert.equal(ask(sponsor).value,'Yes');
  assert.equal(ask(right,{}, {...job,location:'Pune, India'}).value,'Yes');
  assert.equal(ask(sponsor,{}, {...job,location:'Pune, India'}).value,'No');
  for(const target of [{location:''},{location:'Worldwide'},{multi:true},{location:'Berlin and India'}]){
    assert.equal(ask(right,{}, {...job,...target}).kind,'review');
    assert.equal(ask(sponsor,{}, {...job,...target}).kind,'review');
  }
  assert.equal(ask('Are you willing to relocate?').value,'Yes');
  assert.notEqual(ask('Are you willing to relocate at your own expense?')?.kind,'fact');
});

test('Experience is labeled as a fellowship and an employer denial is scoped',()=>{
  assert.match(ask('Where have you most recently worked?',{type:'text'}).value,/Research Fellow, Sample Institute/);
  assert.equal(ask('Have you worked at Sample Corp in the past in a Full-time, Part-time, contractor or Intern capacity?').value,'No');
  assert.notEqual(ask('Have you worked at Sample Institute?',{},{...job,company:'Sample Institute'})?.kind,'fact');
  assert.notEqual(ask('Have you worked for another entity?')?.kind,'fact');
});

test('A required notice must match its wording and context',()=>{
  const check=(f,host='jobs.ashbyhq.com')=>SARules.requiredNotice({type:'checkbox',required:true,...f},host,'Snowflake');
  const terms={question:'Interview Work Product and Confidential Information Acknowledgment',label:'I acknowledge and agree to the above.',guidance:'Snowflake engineering interview process (Interview Work Product)'};
  assert(check(terms));
  assert(!check(terms,'elsewhere.example'));
  assert(!check({...terms,touched:true}));
  assert(!check({...terms,required:false}));
  assert(!check({...terms,question:'Marketing'}));
  assert(!check({label:'I accept the terms and certify that I did not use AI'}));
  assert(check({label:'I have read and agree to the Candidate Privacy Notice.'}));
});

test('The AI may choose a skill set key, only locally verified skills are inserted',()=>{
  const f={type:'multiselect',id:'s',label:'Which languages have you tried?',kind:'review',key:'multiselect',empty:true,options:['Rust','Python','SQL']};
  const req=SASuggest.attach(null,SASuggest.available([f],data));
  assert(!/Rust|Python|SQL/.test(req.prompt));
  const parse=text=>SAWrite.parse(JSON.stringify({answers:[{id:'s',text,sources:[]}]}),req);
  assert.equal(parse('Rust').size,0);
  assert.deepEqual(parse('usedSkills').get('s').text,['Python','SQL']);
  for(const field of [{guidance:'Choose only one'},{label:'Which languages have you used in production?'},{touched:true},{empty:false},{type:'select'}])
    assert.equal(SASuggest.available([{...f,...field}],data).length,0);
});
