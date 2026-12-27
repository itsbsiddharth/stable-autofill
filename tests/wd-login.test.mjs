import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import '../extension/rules.js';

const source=readFileSync(new URL('../extension/workday.js',import.meta.url),'utf8');
const candidate='applicant@example.org';

// No real browser or credential. Any attempted access to the password fails immediately.
function login({username=candidate,emailSaved=true,passwordSaved=true,create=false,error=false,consent=false}={}){
  const location=new URL('https://fixture.wd1.myworkdayjobs.com/en-US/Careers/job/City/Engineer_J123/apply/applyManually');
  const form={action:location.href,querySelectorAll:query};
  const field={form,isConnected:true,closest:()=>null};
  const email={...field,value:username,matches:s=>s===':autofill'&&emailSaved};
  const password={...field,closest:()=>form,matches:s=>s===':autofill'&&passwordSaved,
    autocomplete:create?'new-password':'current-password',
    get value(){assert.fail('password read');},set value(_){assert.fail('password write');}};
  const button={...field,innerText:'Sign In','data-automation-id':'signInSubmitButton',clicks:0,click(){this.clicks++;}};
  function query(selector){
    if(selector==='input[type=password]')return [password];
    if(selector.includes('input[type=email]'))return [email];
    if(selector.includes('signInSubmitButton')||selector==='button,input[type=submit]')return [button];
    if(selector.includes('errorMessage')&&error)return [{innerText:'Login failed'}];
    if(selector==='input[type=checkbox]'&&consent)return [{required:true,checked:false}];
    return [];
  }
  const document={visibilityState:'visible',body:{innerText:'Sign In'},querySelectorAll:query};
  const context={location,document,URL,SARules:globalThis.SARules};
  runInNewContext(source,context);
  const wd=context.SAWorkday({visible:()=>true,text:e=>e?.innerText||'',attr:(e,k)=>e?.[k]||'',
    set:(field,value)=>{assert.equal(field,email);field.value=value;}});
  const stage=wd.stage();
  return {stage,button,email,form,document,location,act:(overrides={})=>wd.act('account',candidate,{...stage,...overrides})};
}

test('Workday signs in once only with a matching email and browser-autofilled password',()=>{
  const w=login({username:candidate.toUpperCase()});
  assert.equal(w.stage.savedLogin,true);
  assert.equal(w.act(),'sent');
  assert.equal(w.act(),'pending');
  assert.equal(w.button.clicks,1);
  const reloaded=login();
  assert.equal(reloaded.act({attempted:true}),'pending');
  assert.equal(reloaded.button.clicks,0);
});

test('Workday preserves another account and refuses partial or stale autofill',()=>{
  const other=login({username:'other@example.org'});
  assert.equal(other.act(),'different');
  assert.equal(other.email.value,'other@example.org');
  assert.equal(other.button.clicks,0);
  const plain=login({emailSaved:false});
  assert.equal(plain.act(),'sent');
  assert.equal(plain.act(),'pending');
  assert.equal(plain.button.clicks,1);
  assert.equal(login({username:'other@example.org',emailSaved:false}).act(),'different');
  for(const w of [login({passwordSaved:false}),login({username:''}),login({error:true}),login({consent:true})]){
    assert.equal(w.act(),'manual');
    assert.equal(w.button.clicks,0);
  }
  const stale=login();
  assert.equal(stale.act({savedLogin:false}),'manual');
  assert.equal(stale.button.clicks,0);
});

test('Only email is entered for manual sign-in and account creation',()=>{
  for(const create of [false,true]){
    const w=login({username:'',emailSaved:false,passwordSaved:false,create});
    assert.equal(w.act(),create?'create':'manual');
    assert.equal(w.email.value,candidate);
    assert.equal(w.button.clicks,0);
  }
});

test('Sign-in stops after navigation, loss of visibility or foreign form target',()=>{
  const w=login();
  w.form.action='https://unrelated.example/login';
  assert.equal(w.act(),'manual');
  w.form.action=w.location.href;
  w.document.visibilityState='hidden';
  assert.equal(w.act(),'changed');
  w.document.visibilityState='visible';
  w.location.pathname=w.location.pathname.replace('J123','J124');
  assert.equal(w.act(),'changed');
  assert.equal(w.button.clicks,0);
});
