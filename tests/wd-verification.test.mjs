import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
import '../extension/rules.js';

const script=name=>new Script(readFileSync(new URL('../extension/'+name+'.js',import.meta.url),'utf8'));
const workday=script('workday'),journey=script('journey');
const base='/Careers/job/City/Engineer_J123';
function stage(page,attrs={},dialog=''){
  const location=new URL('https://fixture.wd1.myworkdayjobs.com'+base+'/apply');
  const input={...attrs,get value(){assert.fail('read protected input');},set value(_){assert.fail('wrote protected input');}};
  const document={body:{innerText:page},visibilityState:'visible',querySelectorAll(selector){
    if(selector.includes('progressBarActiveStep'))return [{innerText:'My Information'}];
    if(selector.includes('aria-modal')&&dialog)return [{innerText:dialog}];
    if(selector.includes('autocomplete~')&&attrs.autocomplete)return [input];
    if(selector.startsWith('input:not('))return [input];
    return [];
  }};
  const context={location,document,SARules:globalThis.SARules};
  workday.runInNewContext(context);
  const wd=context.SAWorkday({visible:e=>!e.hidden,text:e=>e?.innerText||'',attr:(e,k)=>e?.[k]||''});
  const flow=wd.stage();
  if(flow.kind==='verification'){
    assert.equal(flow.savedLogin,false);
    assert.equal(flow.paused,true);
    for(const action of ['account','next'])assert.equal(wd.act(action,'',flow),'pause');
  }
  return flow.kind;
}

test('Workday recognizes verification over a step without inspecting input values',()=>{
  for(const prompt of ['Check your inbox','Verify your identity','Enter the 6-digit code','We sent you a code',
    'One-time password','Resend code','Enter your verification code','Send a verification code'])
    assert.equal(stage(prompt),'verification',prompt);
  for(const attrs of [{name:'OTP1'},{id:'emailVerificationCode'},{'aria-label':'Authentication code'},
    {'data-automation-id':'oneTimePasscode'},{autocomplete:'section-login one-time-code'},{placeholder:'Security PIN'}])
    assert.equal(stage('',attrs),'verification');
  assert.equal(stage('x'.repeat(5100),{},'Enter the code we sent'),'verification');
  assert.equal(stage('Security check. Enter your verification code'),'challenge');
  assert.equal(stage('Enter your postal code',{name:'postalCode'}),'step');
  assert.equal(stage('Employment verification',{id:'verificationCode',hidden:true}),'step');
});

const page=(kind,extra={})=>({flow:{base,req:'J123',kind,step:kind==='step'?'My Information':''},rows:[],...extra});
async function run(sequence,{saved,active=()=>true,cancelAt}={}){
  let now=0,scans=0,fills=0,controller,record=saved;
  const controls={},shown=[],actions=[],plans=[];
  const session={get:async key=>({[key]:record}),remove:async()=>{record=undefined;},
    set:async obj=>{record=obj.wdRun1;plans.push(record);}};
  const context={chrome:{storage:{session}},crypto:{randomUUID:()=>String(plans.length)},Date:{now:()=>now},
    setTimeout(fn,ms){
      now+=ms;
      if(now>90000)throw Error('unbounded wait');
      if(cancelAt&&now>=cancelAt)controller.cancel();
      fn();
    }};
  journey.runInNewContext(context);
  controller=context.SAJourney({$:id=>controls[id]??={},bound:1,role:base,initial:page('verification'),
    valid:()=>true,active:()=>active(now),busy:()=>false,scan:()=>sequence(scans++,now),
    adopt:s=>shown.push([s.flow.kind,!!s.nativeCode]),fill:()=>{fills++;},fields:()=>[],
    act:action=>{actions.push(action);return 'sent';}});
  await controller.start();
  assert.equal(controller.active(),false);
  assert.equal(record,undefined);
  assert.ok(now<=75000);
  return {now,scans,fills,actions,shown,plans,status:controls.wdStatus.textContent};
}

test('late native suggestion, loading and sign-in bounce resume passively at the same job',async()=>{
  const login=page('signin');
  login.flow.savedLogin=true;
  const sequence=[page('step',{verification:true}),page('verification',{nativeCode:true}),
    page('waiting',{rows:[{}]}),login,page('create'),page('step')];
  const result=await run(i=>sequence[i]||page('step'));
  assert.deepEqual(result.shown.slice(0,2),[['verification',false],['verification',true]]);
  assert.deepEqual(result.actions,[]);
  assert.equal(result.fills,1);
  assert.ok(result.plans.every(p=>p.attempted&&!p.google&&p.authUntil===75000));
});

test('only one sign-in across verification, then stop at review',async()=>{
  const login=page('signin');
  login.flow.savedLogin=true;
  const sequence=[login,page('verification'),login,page('review')];
  const result=await run(i=>sequence[i]);
  assert.deepEqual(result.actions,['account']);
  assert.equal(result.fills,0);
  assert.match(result.status,/Ready for your review/);
});

test('verification rerenders do not reset the deadline or rewrite the continuation',async()=>{
  const result=await run(i=>page('verification',{rows:[{id:i}]}));
  assert.equal(result.now,75000);
  assert.ok(result.scans<40);
  assert.equal(result.plans.length,1);
  assert.match(result.status,/then resume/);
  const saved={...result.plans[0],until:4000,authUntil:4000};
  const resumed=await run(i=>page(i%2?'verification':'signin'),{saved});
  assert.equal(resumed.now,4000);
  assert.deepEqual(resumed.actions,[]);
});

test('passive wait skips inactive scans and stops on cancel, challenge or changed job',async()=>{
  const away=await run(i=>page(i?'review':'verification'),{active:now=>now===0||now>5000});
  assert.equal(away.scans,2);
  assert.match(away.status,/Ready for your review/);
  const paused=await run(()=>page('verification'),{cancelAt:300});
  assert.match(paused.status,/Paused/);
  assert.equal(paused.scans,1);
  const other=page('step');
  other.flow.req='J124';
  for(const next of [other,page('step',{blocked:true}),page('challenge',{verification:true})]){
    const result=await run(i=>i?next:page('verification'));
    assert.deepEqual(result.actions,[]);
    assert.equal(result.fills,0);
    assert.equal(result.scans,2);
  }
});
