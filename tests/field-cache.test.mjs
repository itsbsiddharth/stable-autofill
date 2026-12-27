import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/rules.js';
import '../extension/education.js';
import '../extension/studio.js';
import '../extension/writing.js';
import '../extension/facts.js';
import '../extension/suggest.js';

const profile={education:[{school:'Example University',degree:'Bachelor',major:'Engineering'}],workdaySkills:'Python, SQL, Git, PyTorch, Linux'};
const data={profile,prefs:{disabled:[]}};
const field={id:'one',label:'Which institution awarded your undergraduate degree?',type:'text',kind:'unknown',hint:'id_1234567890',empty:true};
const request=(fields,d=data)=>SASuggest.attach(null,SASuggest.available(fields,d));
const storage=()=>({state:{},async get(){return structuredClone(this.state)},async set(change){Object.assign(this.state,structuredClone(change))}});
const choose=key=>async req=>SAWrite.parse(JSON.stringify({answers:req.fields.map(f=>({id:f.id,text:key,sources:[]}))}),req);

test('Repeated questions re-read current profile and never persist labels or values',async()=>{
  const store=storage();
  const req=request([field]);
  assert(!req.prompt.includes(profile.education[0].school));
  assert(!req.prompt.includes(field.hint));
  assert.equal((await SASuggest.resolve(req,store,choose('school'))).get('one').text,'Example University');
  const updated={...data,profile:{education:[{...profile.education[0],school:'New Institution'}]}};
  const again=request([{...field,id:'two'}],updated);
  const result=await SASuggest.resolve(again,store,()=>assert.fail('unnecessary request'));
  assert.equal(result.get('two').text,'New Institution');
  assert.equal(result.get('two').reused,true);
  assert.match(JSON.stringify(store.state),/^\{"fieldMeanings":\[\["[a-f0-9]{64}","school"\]\]\}$/);
  assert(!request([field],{...data,prefs:{disabled:['school','degree']}}));
  assert(!request([field],{...data,profile:{education:[...profile.education,...profile.education]}}));
  for(const f of [{touched:true},{empty:false},{guidance:'Your work visa'},{hint:'referee'},{label:'Your secondary school attended'},{label:'School email'},{label:'University 1234567890'}])assert(!request([{...field,...f}]));
});

test('Options and instructions invalidate a match and outages preserve local hits',async()=>{
  const store=storage();
  const f={...field,type:'select',options:['Example University','Other']};
  let calls=0;
  const generate=async req=>{calls++;return choose('school')(req)};
  for(const x of [f,f,{...f,options:['Example University','Different']},{...f,guidance:'Undergraduate only'}])
    await SASuggest.resolve(request([x]),store,generate);
  assert.equal(calls,3);
  const req=request([f,{...field,id:'extra',label:'Your academic discipline'}]);
  let partial;
  const result=await SASuggest.resolve(req,store,async r=>{partial=r;throw Error('offline')});
  assert(!partial.prompt.includes(f.label));
  assert.equal(result.partial,true);
  assert.equal(result.size,1);
  assert.equal(result.get('one').text,'Example University');
  await assert.rejects(SASuggest.resolve(req,storage(),async()=>{throw Error('offline')}),/offline/);
  assert.equal((await SASuggest.resolve(req,storage(),choose('unknown'))).size,0);
});

test('A duplicate question costs a single classification even on first encounter',async()=>{
  const store=storage(),req=request([field,{...field,id:'dup'}]);
  let sent;
  const answers=await SASuggest.resolve(req,store,async r=>{sent=r.fields.length;return choose('school')(r)});
  assert.equal(sent,1);
  assert.equal(answers.size,2);
  assert.equal(answers.get('dup').text,answers.get('one').text);
  const {hits,missing}=await SASuggest.lookup(req.fields,store);
  assert.equal(hits.size,2);
  assert.equal(missing.length,0);
});

test('Mixed requests reuse only the writing and always resolve current facts locally',async()=>{
  const store=storage(),cache=new Map(),calls=[];
  const base={fields:[{id:'essay'}],evidence:[],prompt:'Write about Example Co using story A'};
  const resolve=req=>SASuggest.resolve(req,store,async partial=>{
    calls.push(partial.prompt);
    return new Map(partial.fields.map(f=>[f.id,f.records?
      {record:f.records[0].key,text:f.records[0].value}:{text:'Draft',notes:[],sources:['A']}]));
  });
  const run=(d,scope='role1',draft=base,fields=[field])=>SASuggest.withDraftCache(
    SASuggest.attach(draft,SASuggest.available(fields,d)),scope,cache,resolve);
  const first=await run(data);
  first.get('essay').text='Edited';
  const updated={...data,profile:{education:[{...profile.education[0],school:'Another School'}]}};
  const second=await run(updated);
  assert.equal(calls.length,1);
  assert.equal(second.get('essay').text,'Draft');
  assert.equal(second.get('one').text,'Another School');
  assert.equal(second.get('one').reused,true);
  await run(updated,'role1',base,[{...field,label:'Your academic discipline'}]);
  assert.equal(calls.length,2);
  assert(!calls[1].includes('story A'));
  await run(updated,'role2');
  await run(updated,'role2',{...base,prompt:base.prompt+' changed'});
  assert.equal(calls.length,4);
  assert(!JSON.stringify([...cache.values()].map(m=>[...m])).includes('University'));
  const incomplete=new Map();
  await SASuggest.withDraftCache(base,'role',incomplete,async()=>new Map());
  assert.equal(incomplete.size,0);
});

test('Verified manual batch imports reuse keys and reject unrelated values',async()=>{
  const store=storage(),req=request([field]);
  await SASuggest.rememberImported(req.fields,[{id:field.id,key:'school',value:'Invented'}],store);
  assert.equal((await SASuggest.lookup(req.fields,store)).hits.size,0);
  await SASuggest.rememberImported(req.fields,[{id:field.id,key:'school',value:'Example University'}],store);
  assert.equal((await SASuggest.lookup(req.fields,store)).hits.size,1);
  assert(!JSON.stringify(store.state).includes('Example University'));
});

test('Short skill lists use saved role-ranked terms within the field limit',()=>{
  const skills=(label,props={})=>SAFacts.skillList({type:'textarea',label,...props},profile,{title:'SQL Data Engineer'})?.value;
  assert.equal(skills('Please list your top 2 technical skills'),'SQL, Python');
  assert.equal(skills('Technical skills (comma separated)',{max:6}),'SQL');
  assert.equal(skills('Core skills',{max:2}),undefined);
  assert.equal(skills('Skills',{section:'References'}),undefined);
  assert.equal(skills('Skills',{guidance:'Include years of experience'}),undefined);
  assert.equal(skills('Describe your technical skills'),undefined);
  assert(!skills('Preferred skills'));
});

