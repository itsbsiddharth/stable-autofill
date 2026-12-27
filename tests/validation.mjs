// Fictional fixture. All navigation is intercepted and no applications are submitted.
import assert from 'node:assert/strict';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(require.resolve('playwright-core',{paths:[process.cwd()]}));
const browser=await chromium.launch({...(process.env.SAF_BROWSER?{executablePath:process.env.SAF_BROWSER}:{channel:'chrome'}),headless:true,args:['--disable-background-networking']});
try{
  const p=await browser.newPage();
  await p.route('**/*',r=>r.fulfill({contentType:'text/html',body:`
    <title>Job Application for Engineer at Fixture</title><form>
    <label>First name<input value=Sam aria-describedby="help first-error"></label>
    <span id=help>Use legal name.</span><span id=first-error>Invalid input.</span>
    <label>Last name<input value=Rivera aria-errormessage=feedback aria-describedby=feedback></label>
    <span id=feedback hidden>Please correct spelling.</span>
    <label>Email<input type=email value=wrong></label>
    <fieldset><legend>Skills</legend><label><input type=checkbox name=s checked>Python</label>
    <label><input type=checkbox name=s aria-invalid=TRUE>SQL</label></fieldset>
    <label>City<input value=Paris aria-describedby=tip></label>
    <span id=tip>Required for this role.</span><span role=alert>Unrelated alert</span>
    </form>`}));
  await p.goto('https://practice.invalid/jobs/1');
  for(const name of ['rules','education','facts','portal','form'])await p.addScriptTag({path:'extension/'+name+'.js'});
  const scan=()=>p.evaluate(async()=>(await SAForm.action({op:'scan'})).rows);
  const rows=await scan();
  assert.deepEqual(rows.map(f=>f.invalid),[true,false,true,true,false]);
  assert.equal(rows[0].guidance,'Use legal name.');
  await p.evaluate(()=>{
    document.querySelector('#first-error').hidden=true;
    document.querySelector('#feedback').hidden=false;
    document.querySelector('[aria-invalid]').setAttribute('aria-invalid','false');
    document.querySelector('[type=email]').value='sam@example.org';
  });
  const corrected=await scan();
  assert.equal(corrected[1].guidance,'');
  assert.deepEqual(corrected.map(f=>f.invalid),[false,true,false,false,false]);
  await p.setContent('<title>Developer profile</title><form><label>Participant full name<input></label><label>Email<input type=email></label><label>GitHub profile<input type=url></label><label>Graduation year<input></label><label>Short bio<textarea></textarea></label></form>');
  const profile=await p.evaluate(async()=>{
    const state=await SAForm.action({op:'scan'});
    const data={profile:{full:'Sam Rivera',github:'https://github.com/fixture',education:[{gradYear:'2025'}]},prefs:{disabled:[]}};
    return [state.careerProfile,state.likely,...state.rows.map(r=>SAPortal.match(r,data,state)?.key)];
  });
  assert.deepEqual(profile,[true,true,'full','review','github','gradYear','essay']);
  await p.setContent('<title>Hackathon registration</title><h1>Project submission</h1><form><label>Full name<input></label><label>Email<input></label><label>GitHub<input></label></form>');
  assert.match(await p.evaluate(async()=>(await SAForm.action({op:'scan'})).blocked),/contest/i);
  console.log('Developer profile and contest entry separation PASS');
  console.log('Linked field errors, choice errors, guidance isolation and correction PASS');
}finally{await browser.close();}
