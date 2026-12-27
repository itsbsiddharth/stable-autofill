import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/rules.js';
import '../extension/studio.js';
import '../extension/writing.js';

const stories=[
  {id:'py',text:'I built a Python API.'},
  {id:'rs',text:'I built a Rust API.'},
  {id:'other',text:'Private unrelated note.'}
];
function request(label,guidance,title='Python API developer'){
  return SAWrite.batch([{id:'q',label,guidance}],{title,description:''},
    {stories,profile:{email:'private@example.org'}},{text:'Private CV'});
}

test('generic project questions use the role and send only one saved fact',()=>{
  for(const [title,id] of [['Python API developer','py'],['Rust API developer','rs']]){
    const result=request('Describe a recent project.',undefined,title);
    assert.deepEqual(result.sourcesByField.get('q'),[id]);
    assert.deepEqual(result.evidence,[stories.find(s=>s.id===id)]);
    assert.doesNotMatch(result.prompt,/private/i);
  }
});
test('guidance distinguishes relevant examples without overriding a specific question',()=>{
  assert.deepEqual(request('Describe your API experience','Focus on Rust').evidence,[stories[1]]);
  assert.deepEqual(request('Describe your Python experience','Focus on Rust').evidence,[stories[0]]);
});
test('no role-only fallback for unsupported specifics, protected fields or unrelated roles',()=>{
  for(const args of [['Describe a project using Kubernetes'],['Describe a failure'],['Describe a project','Expected salary'],['Describe a project',undefined,'Illustrator']]){
    assert.throws(()=>request(...args),{code:'NO_EXAMPLES'});
  }
});

const listing={title:'API developer',description:'Build Python APIs. Build Rust APIs.'};
const field={id:'q',label:'Describe your API experience'};
const snippet=result=>JSON.parse(result.prompt.split('\n').at(-1)).description;
test('a rough draft selects a matching example and job responsibility',()=>{
  const result=SAWrite.revise(field,'I used Rust.',listing,{stories},null,'refine');
  assert.deepEqual(result.sourcesByField.get('q'),['applicant-draft','rs']);
  assert.equal(snippet(result),'Build Rust APIs.');
  assert.doesNotMatch(result.prompt,/private|Python/i);
});
test('applicant directions refine choices without overruling the question or employer guidance',()=>{
  const select=overrides=>SAWrite.batch([{...field,directions:'Focus on Rust',...overrides}],listing,{stories});
  assert.deepEqual(select({}).evidence,[stories[1]]);
  assert.equal(snippet(select({})),'Build Rust APIs.');
  assert.deepEqual(select({guidance:'Use a Python example'}).evidence,[stories[0]]);
  assert.deepEqual(select({label:'Describe your Python API experience'}).evidence,[stories[0]]);
  assert.throws(()=>select({label:'Describe your Kubernetes experience'}),{code:'NO_EXAMPLES'});
});

test('batches link each question to its job detail and reuse repeated excerpts',()=>{
  const fields=['Rust','Python','Rust'].map((skill,i)=>({
    id:String(i),label:'Describe your '+skill+' experience'
  }));
  const result=SAWrite.batch(fields,listing,{stories});
  const input=JSON.parse(result.prompt.split('\n').at(-1));
  assert.deepEqual(input.description,[
    {jobDetail:1,text:'Build Rust APIs.'},{jobDetail:2,text:'Build Python APIs.'}
  ]);
  assert.deepEqual(input.questions.map(q=>[q.jobDetail,q.sources]),[
    [1,['rs']],[2,['py']],[1,['rs']]
  ]);
  assert.doesNotMatch(result.prompt,/private/i);
});

test('extra job details yield to the request budget without dangling references',()=>{
  const fields=['Rust','Python'].map((skill,i)=>({id:String(i),label:'Describe your '+skill+' experience'}));
  const run=()=>SAWrite.batch(fields,listing,{stories});
  fields[0].guidance='x'.repeat(22000-run().prompt.length);
  const result=run();
  const input=JSON.parse(result.prompt.split('\n').at(-1));
  assert.ok(result.prompt.length<=22000);
  assert.equal(typeof input.description,'string');
  assert.ok(input.questions.every(q=>!('jobDetail' in q)));
});

test('explicit technical questions outrank an unrelated role title',()=>{
  const stories=[{id:'a',text:'I used Python for reporting.'},
    {id:'b',text:'I built a CrewAI research app.'},
    {id:'c',text:'I reduced GPU memory use.'},
    {id:'d',text:'I studied activation patching.'}];
  for(const [topic,id] of [['agentic workflows','b'],['VRAM','c'],['mechanistic interpretability','d']]){
    const result=SAWrite.batch([{id:'q',label:'Describe your experience with '+topic}],
      {title:'Python developer',description:'Write Python reports.'},{stories});
    assert.deepEqual(result.sourcesByField.get('q'),[id]);
  }
});
