import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/rules.js';
import '../extension/studio.js';
import '../extension/writing.js';

const field={id:'f1',label:'Describe your experience with Python',guidance:'Use a concrete example.',max:140};
const job={title:'Backend engineer',company:'Example Labs',description:'Build and maintain Python APIs.'};
const data={
  profile:{email:'private@example.org'},prefs:{context:'all'},stories:[
    {id:'python',title:'Python release tool',tags:['Python'],text:'I built a Python release tool and added 12 tests.'},
    {id:'gardening',title:'Gardening',text:'I planted a row of blue flowers.'}
  ]
};
const resume={text:'Private résumé text',data:'Private résumé binary'};
const grammarInstruction='Applicants may use AI tools only for grammar checks.';
const request=(draft,mode='grammar',listing=job,question=field)=>SAWrite.revise(question,draft,listing,data,resume,mode);
const reply=(text,sources=[])=>JSON.stringify({answers:[{id:field.id,text,sources}]});
const inputFor=r=>JSON.parse(r.prompt.split('\n').at(-1));

test('proofreading sends the draft and output constraints only',()=>{
  const draft='i has teh draft about Python and 12 tests';
  const r=request(draft);
  assert.deepEqual(inputFor(r),{id:field.id,draft,max:field.max});
  assert.deepEqual(r.evidence,[]);
  assert.deepEqual(SAWrite.parse(reply('I have the draft about Python and 12 tests.'),r).get(field.id),{
    text:'I have the draft about Python and 12 tests.',sources:[],notes:[]
  });
  assert.throws(()=>SAWrite.parse(reply(draft,['python']),r),/cite sources/);
});

test('proofreading rejects changes to claims, names, figures, punctuation and word order',()=>{
  const draft='I did not build the GitHub tool for 2 people at Foo Labs.';
  const r=request(draft);
  for(const changed of [
    'I did build the GitHub tool for 2 people at Foo Labs.',
    'I did not build the GitLab tool for 2 people at Foo Labs.',
    'I did not build the GitHub tool for 12 people at Foo Labs.',
    'I did not build the GitHub tool for 2 people at Foo labs.',
    'I did not build the GitHub tool for 2 people at Foo Labs?',
    'I did not build the tool GitHub for 2 people at Foo Labs.'
  ])assert.throws(()=>SAWrite.parse(reply(changed),r),/grammar-only/,changed);
  assert.equal(SAWrite.parse(reply(draft),r).get(field.id).text,draft);
});

test('grammar-only permission is enforced for every revision and batch',()=>{
  const limited={...job,description:grammarInstruction,policy:SARules.writingPolicy(grammarInstruction),restricted:'Grammar only'};
  assert.equal(limited.policy.mode,'grammar');
  assert.doesNotThrow(()=>request('I wrote this draft.', 'grammar',limited));
  assert.throws(()=>request('I wrote this draft.', 'refine',limited),/Personal writing required/);
  assert.throws(()=>SAWrite.batch([field],{...job,policy:limited.policy},data),/Personal writing required/);
  for(const blocked of [
    {...job,restricted:'Manual writing only'},
    {...job,policy:{mode:'blocked'}},
    {...limited,description:'Do not use AI at all.'}
  ])for(const mode of ['grammar','refine']){
    assert.throws(()=>request('I wrote this draft.',mode,blocked),/Personal writing required/);
  }
  assert.throws(()=>request('I wrote this draft.','grammar',job,{...field,label:'In your own words, describe your work.'}),/Personal writing required/);
  assert.throws(()=>request('','grammar'),/Enter your own draft/);
});

test('refining sends the question, role and relevant evidence alongside the applicant draft',()=>{
  const draft='I added 12 tests to a Python release tool.';
  const r=request(draft,'refine');
  const input=inputFor(r);
  assert.equal(input.role,job.title);
  assert.equal(input.description,job.description);
  assert.equal(input.questions[0].question,field.label);
  assert.deepEqual(input.questions[0].sources,['applicant-draft','python']);
  assert.deepEqual(input.evidence.map(({id})=>id),['applicant-draft','python']);
  assert.equal(input.evidence[0].text,draft);
  assert.equal(input.profile,undefined);
  assert.equal(input.resume,undefined);
  assert.deepEqual(SAWrite.parse(reply(draft,['applicant-draft']),r).get(field.id).notes,[]);
  const notes=SAWrite.parse(reply('I added 50 tests to a Python release tool.',['python','gardening']),r).get(field.id).notes.join(' ');
  assert.match(notes,/Unsupported numbers/);
  assert.match(notes,/did not cite your draft/);
  assert.match(notes,/unavailable for this question/);
});

test('answer directions and voice stay separate from evidence and grammar',()=>{
  const q={...field,directions:'Use a short debugging example.'};
  const profile={...data,prefs:{voice:'Prefer short sentences.'}};
  const make=mode=>SAWrite.revise(q,'I built a tool.',job,profile,resume,mode,'Two sentences');
  const input=inputFor(make('refine'));
  assert.equal(input.questions[0].directions,q.directions);
  assert.equal(input.voice,profile.prefs.voice);
  assert.equal(input.writingPreferences,'Two sentences');
  assert.ok(!JSON.stringify(input.evidence).includes('debugging'));
  assert.deepEqual(inputFor(make('grammar')),{id:q.id,draft:'I built a tool.',max:q.max});
});
