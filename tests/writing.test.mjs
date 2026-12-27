import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/rules.js';
import '../extension/studio.js';
import '../extension/writing.js';
const job={title:'Developer',company:'Demo',description:'Build Python APIs'};
const data={profile:{email:'do-not-include@example.org'},stories:[{id:'s',title:'Shipping Python tools',tags:['Python'],text:'I built a Python release tool and added 12 tests.'}],prefs:{context:'selected'}};
const q=[{id:'f1',label:'Describe your experience with Python',max:120}];
const inputFor=r=>JSON.parse(r.prompt.split('\n').at(-1));
test('only selected examples leave the local profile in selected mode',()=>{
  const r=SAWrite.batch(q,job,data,{data:'SECRET',text:'Private CV'});
  assert(!r.prompt.includes(data.profile.email));assert(!r.prompt.includes('Private CV'));assert(!r.prompt.includes('SECRET'));
  assert(r.prompt.includes('release tool'));
});
test('full mode includes text, never binary data or unrelated storage',()=>{
  const r=SAWrite.batch(q,job,{...data,profile:{...data.profile,screenIntelAccuracy:'SECRET',screenGovTies:'SECRET'},prefs:{context:'all'},letter:'SECRET'},{data:'SECRET',text:'Private CV'});
  assert(r.prompt.includes('Private CV')&&r.prompt.includes(data.profile.email));assert(!r.prompt.includes('SECRET'));
});
test('batch parser rejects extraneous IDs, duplicates and missing envelopes',()=>{
  const r=SAWrite.batch(q,job,data);
  for(const answers of [[{id:'bad',text:'bad'}],[{id:'f1',text:'a'},{id:'f1',text:'b'}],null])assert.throws(()=>SAWrite.parse(JSON.stringify({answers}),r));
  assert.throws(()=>SAWrite.parse('oops',r));
});
test('check unsupported claims and missing sources',()=>{
  const r=SAWrite.batch(q,job,data);
  const answers=SAWrite.parse(JSON.stringify({answers:[{id:'f1',text:'I built 100 things.',sources:['x']}]}),r);
  assert(answers.get('f1').notes.length>=2);
});
test('decline drafting restricted listings and empty batches',()=>{
  assert.throws(()=>SAWrite.batch(q,{...job,restricted:'Restricted'},data));
  assert.throws(()=>SAWrite.batch([],job,data));
});
test('protected questions never become general experience responses',()=>{
  for(const label of ['Will you require sponsorship?','I certify these answers are my own','My manager’s email','Do you have a work visa?','Please enter your expected salary']){
    assert.equal(SARules.match({label,type:'textarea'},{}).kind,'review',label);
  }
});
test('deduplicates relevant evidence and keeps one job detail in the default request',()=>{
  const fields=[...q,{id:'f2',label:'How have you used Python?'},{id:'f3',label:'Do you need visa sponsorship?'}];
  const listing={...job,description:`${'Benefits include free snacks and team events. '.repeat(120)} Build and maintain Python APIs.`};
  const saved={...data,prefs:{},stories:[{id:'other',title:'Painting',text:'I restored a painted sign.'},...data.stories]};
  const r=SAWrite.batch(fields,listing,saved,{text:'Private CV'});
  const input=inputFor(r);
  assert.equal(input.description,'Build and maintain Python APIs.');
  assert.deepEqual(input.questions.map(({id,sources})=>({id,sources})),[{id:'f1',sources:['s']},{id:'f2',sources:['s']}]);
  assert.deepEqual(input.evidence,[{id:'s',text:data.stories[0].text}]);
  assert.equal(r.fields.length,2);
  assert.ok(r.prompt.length<1400);
});
test('flags evidence from a different question and retains the draft for review',()=>{
  const fields=[...q,{id:'f2',label:'Describe your experience with Rust'}];
  const saved={...data,stories:[...data.stories,{id:'r',title:'Rust',text:'I developed a Rust tool.'}]};
  const req=SAWrite.batch(fields,job,saved);
  const result=SAWrite.parse(JSON.stringify({answers:[{id:'f1',text:'I built a Python tool.',sources:['s','r']}]}),req);
  assert.deepEqual(result.get('f1').sources,['s']);
  assert.match(result.get('f1').notes.join(' '),/unavailable for this question/);
});
test('editor includes the supplied document once as citable evidence',()=>{
  const fields=[{id:'edit',label:'Rewrite this passage.'}];
  const document='I ran 25 integration tests.';
  const req=SAWrite.batch(fields,job,data,null,'',{document});
  assert.equal(req.prompt.split(document).length,2);
  const result=SAWrite.parse(JSON.stringify({answers:[{id:'edit',text:document,sources:['document']}]}),req);
  assert.deepEqual(result.get('edit').notes,[]);
});
test('blocks the canonical own-words declaration before any batch is built',()=>{
  const description='During this application process I agree to use only my own words. I understand that plagiarism, the use of AI or other generated content will disqualify my application.';
  assert.throws(()=>SAWrite.batch(q,{...job,description},data),/Personal writing required/);
  assert.equal(SAStudio.draft(q[0].label,{...job,description},data.stories).text,'');
});
test('duplicate facts leave room for a distinct result in a letter',()=>{
  const story=data.stories[0];
  const stories=[story,{...story,id:'copy',text:'  '+story.text.replace('built','built  ')},
    {...story,id:'more',text:story.text.replace('12','13')}];
  const req=SAWrite.batch([{...q[0],kind:'letter'}],job,{...data,stories});
  const input=inputFor(req);
  assert.deepEqual(input.evidence.map(e=>e.text),[story.text,stories[2].text]);
  assert.deepEqual(input.questions[0].sources,input.evidence.map(e=>e.id));
  assert.match(req.prompt,/Never invent motivation/);
});
test('a matching draft remains the sole source for its fact',()=>{
  const req=SAWrite.revise(q[0],data.stories[0].text,job,data,null,'refine');
  assert.deepEqual(inputFor(req).questions[0].sources,['applicant-draft']);
  assert.equal(req.evidence.length,1);
});
test('full context preserves distinct titles and extra resume details',()=>{
  const story=data.stories[0];
  const saved={...data,prefs:{context:'all'},stories:[story,{...story,id:'copy'}]};
  const input=cv=>inputFor(SAWrite.batch(q,job,saved,{text:cv}));
  assert.equal(input(story.text).resume,undefined);
  assert.equal(input(story.text).evidence.length,1);
  saved.stories.push({...story,id:'other',title:'Release engineering'});
  const cv=story.text+' I also documented the build.';
  assert.equal(input(cv).resume,cv);
  assert.equal(input(cv).evidence.length,2);
});

test('explicit word limits flag drafts without truncating applicant claims',()=>{
  for(const [guidance,bounds,flag] of [
    ['Maximum 3 words',{max:3},true],['Between 3-6 words',{min:3,max:6},false],
    ['Word limit: 4',{max:4},true],['Use under 6 words',{max:5},true],
    ['At least 7 words',{min:7},true],['6 words or fewer',{max:6},false],
    ['Exactly 6 words',{min:6,max:6},false],['Within 120 characters',undefined,false]
  ]){
    const r=SAWrite.batch([{...q[0],guidance}],job,data);
    assert.deepEqual(inputFor(r).questions[0].wordBounds,bounds);
    const text='I built a Python release tool.';
    const d=SAWrite.parse(JSON.stringify({answers:[{id:'f1',text,sources:['s']}]}),r).get('f1');
    assert.equal(d.text,text);
    assert.equal(d.notes.some(n=>n.includes('words')),flag,guidance);
  }
});
