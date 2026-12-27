import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/pay.js';

const roles=['Software Developer, NYC','Quant Systems: Systems Developer (London), LON','Software Developer Intern (New York) – Summer 2027, NYC','Applied AI Engineer, NYC'];
function sample(titles=roles,currency='USD'){
  const fields=[
    {type:'select',label:'Currency:',hint:'salaryCurrency currency',currency},
    {type:'number',label:'Minimum base salary expected',empty:true},
    {type:'number',label:'Maximum base salary expected',empty:true},
    {type:'select',label:'Currency:',hint:'bonusCurrency currency',currency:'GBP'},
    {type:'number',label:'Minimum Annual bonus expected',empty:true},
    {type:'number',label:'Maximum Annual bonus expected',empty:true}
  ].map((f,i)=>({...f,id:'f'+i,signature:f.label+i}));
  return {host:'apply.deshaw.com',id:'form',likely:true,rows:fields,job:{title:titles.join(' / ').slice(0,150),roles:titles,multi:titles.length>1}};
}
test('Bundled New York and London roles show four distinct sources but leave a shared range open',()=>{
  const plan=SAPay.guide(sample());
  assert.equal(plan.suggest,undefined);
  assert.equal(plan.optional,true);
  assert.equal(plan.unit,'USD');
  assert.deepEqual(plan.quotes.map(q=>[q.low,q.high,q.period]),[
    [275000,275000,'year'],[undefined,undefined,undefined],[25000,25000,'month'],[225000,275000,'year']
  ]);
  assert.match(plan.advice,/Leave it blank/);
  assert(plan.quotes.every(q=>q.href.startsWith('https://www.deshaw.com/careers/')));
});
test('Only exact single annual job and currency matches provide suggested numbers',()=>{
  const ai=sample([roles[3]]);
  assert.equal(SAPay.guide(ai).suggest.low,225000);
  for(const invalid of [
    sample([roles[3]],'GBP'),sample([roles[3]],''),sample([roles[0]],'$'),sample([roles[2]]),sample([roles[1]]),
    sample(['Associate Software Developer, NYC']),{...ai,host:'jobs.example.org'}
  ])assert.equal(SAPay.guide(invalid).suggest,undefined);
  assert.equal(SAPay.guide({...ai,blocked:true}),undefined);
  assert.equal(SAPay.guide({...ai,rows:ai.rows.concat(ai.rows[1])}),undefined);
});
test('Explicit range fills only blank base fields after rechecking job, document, currency and edits',async()=>{
  const page=sample(),plan=SAPay.guide(page);
  let result;
  const fill=rows=>{result=rows.map(r=>[r.field.id,r.value]);};
  for(const [min,max] of [['',''],['0','5'],['250','230'],['10e3','99999'],['5k','60'],['-1','100']]){
    await assert.rejects(SAPay.commit(plan,min,max,async()=>page,fill));
  }
  const partiallyFilled=sample();partiallyFilled.rows[1].empty=false;
  for(const stale of [sample([roles[0]]),sample(roles,'GBP'),partiallyFilled,{...page,id:'changed'},{...page,blocked:true}]){
    await assert.rejects(SAPay.commit(plan,'200000','275000',async()=>stale,fill));
  }
  assert.equal(result,undefined);
  await SAPay.commit(plan,'245000','275000',async()=>page,fill);
  assert.deepEqual(result,[['f1','245000'],['f2','275000']]);
});
