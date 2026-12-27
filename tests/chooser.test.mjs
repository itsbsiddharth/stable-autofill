import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const src=readFileSync(new URL('../extension/chooser.js',import.meta.url),'utf8');
const role='https://example.wd1.myworkdayjobs.com/Jobs/job/Test_123';
const url=new URL('https://accounts.google.com/v3/signin/accountchooser');
url.search=new URLSearchParams({redirect_uri:'https://wd1-identity.myworkday.com/wday/authgwy/upc/oidc/rp/callback',scope:'openid email',state:'example:fake',client_id:'fixture.apps.googleusercontent.com'});
const context={URL};vm.runInNewContext(src,context);
const {destination,select}=context.SAChooser;
test('only same Workday tenant callback, chooser and narrow scopes',()=>{
  assert.ok(destination(url,role));
  for(const [a,b] of [['example','other'],['wd1','wd3'],['accountchooser','consent'],['google.com','google.com.invalid'],['openid','profile'],['callback','unexpected']])
    assert.ok(!destination(url.href.replace(a,b),role));
  assert.ok(!destination(url.href+'&scope=openid',role));
});
test('exact visible account only and no form or challenge',async()=>{
  const email='test@example.org';let clicks=0;
  const row={innerText:'Sam\n'+email,getAttribute:()=>email,getClientRects:()=>[1],closest:()=>null,matches:()=>true,click:()=>clicks++};
  context.location={href:url.href};
  const d=context.document={visibilityState:'visible',querySelector:()=>null,querySelectorAll:()=>[row]};
  assert.ok(await select(email));
  d.querySelectorAll=()=>[row,row];assert.ok(!await select(email));
  d.querySelectorAll=()=>[row];row.innerText='Signed out '+email;assert.ok(!await select(email));
  row.innerText='wrong@example.org';assert.ok(!await select(email));
  row.innerText=email;d.querySelector=()=>({});assert.ok(!await select(email));
  assert.equal(clicks,1);
});
