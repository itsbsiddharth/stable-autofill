// Fictional job. Use the registered native helper with automatic insertion.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(require.resolve('playwright-core',{paths:[process.cwd()]}));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'stable-float-'));
const ext=path.join(dir,'extension');
let context;
try{
  fs.cpSync('extension',ext,{recursive:true});
  assert.deepEqual(JSON.parse(fs.readFileSync(ext+'/seed.json')),{});
  const manifest=JSON.parse(fs.readFileSync(ext+'/manifest.json'));
  assert(!manifest.host_permissions);
  manifest.host_permissions=['https://practice.invalid/*'];
  fs.writeFileSync(ext+'/manifest.json',JSON.stringify(manifest));
  for(const file of ['inline.js','dock.js','floating.js']){
    const p=path.join(ext,file);
    fs.writeFileSync(p,fs.readFileSync(p,'utf8').replace("mode:'closed'","mode:'open'"));
  }
  context=await chromium.launchPersistentContext(path.join(dir,'profile'),{
    executablePath:process.env.SAF_BROWSER||'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless:true,ignoreDefaultArgs:['--disable-extensions'],
    args:['--disable-extensions-except='+ext,'--load-extension='+ext,'--disable-background-networking','--no-first-run']
  });
  context.setDefaultTimeout(12500);
  context.on('page',p=>p.on('pageerror',e=>console.log('page error',e.message)));
  const sw=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker');
  const base='chrome-extension://'+new URL(sw.url()).host;
  const tab=context.pages()[0]||await context.newPage();


  await sw.evaluate(()=>chrome.storage.local.set({
    profile:{education:[{school:'Example Institute',degree:'Bachelor',major:'Physics',gradYear:'2025'}],github:'https://github.com/fixture',full:'Sam Rivera',city:'Paris',first:'Sam',last:'Rivera',email:'sam@example.org',workdaySkills:'Python, SQL, Git',jobs:[{title:'Research Fellow',employer:'Lab Example'}]},
    prefs:{provider:'codex',context:'selected',quick:true,aiOnFill:true,inline:false,disabled:[]},
    stories:[{id:'P1',title:'Python project',text:'I built a Python API to validate invoices and used SQL for reports.'}],resumes:[],queue:[],memory:[]
  }));
  await tab.route(/^https?:/,route=>route.request().isNavigationRequest()?route.fulfill({contentType:'text/html',body:`
  <title>Python Hackathon Registration</title><h1>Python Hackathon Registration</h1>
  <p>Build a Python API for invoice validation.</p>
  <form onsubmit="event.preventDefault();window.sent=true">
  <label>Participant full name<input id=person></label>
  <label>Email<input type=email id=mail></label>
  <label>College name<input id=college></label>
  <label>Which subject did you concentrate on during your undergraduate studies?<input id=study></label>
  <label>Where can we browse your public GitHub contributions?<input id=public type=url></label>
  <label>Your favorite snack<input id=snack></label>
  <label>Short bio<textarea id=bio></textarea></label>
  <fieldset><legend>What would you like to get out of this weekend?</legend>
    <label>Your answer<textarea id=weekend aria-describedby=help maxlength=270></textarea></label>
    <small id=help>Connect it to your interest in invoice validation. At most 40 words.</small>
  </fieldset>
  <label>What do you want to learn from other builders?<input id=learn maxlength=260></label>
  <label>What is your availability for the weekend?<textarea id=dates></textarea></label>
  <label>What is your favorite snack?<textarea id=food></textarea></label>
  <label>What is your project idea?<textarea id=entry></textarea></label>
  <label>What are you hoping to learn here?<textarea id=own>My own thoughts</textarea></label>
  <fieldset><legend>Team member 2</legend><label>Full name<input id=peer></label><label>Email<input id=peeremail type=email></label></fieldset>
  <label>I can attend on Saturday<input id=commit type=checkbox></label>
  <button>Register</button></form>` }):route.abort());
  await tab.goto('https://practice.invalid/jobs/8');
  const activate=()=>sw.evaluate(async()=>openFloat((await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0]));
  const frame=tab.frameLocator('iframe[title="Stable Autofill"]');


  tab.on('pageerror',e=>console.log(e.message)); await activate();
  await frame.locator('#content').waitFor();
  await tab.waitForFunction(()=>document.querySelector('#person').value==='Sam Rivera',null,{timeout:5000});
  await tab.waitForTimeout(1200);
  await frame.locator('#go:enabled').waitFor({timeout:95000});
  const values=await tab.evaluate(()=>Object.fromEntries([...document.querySelectorAll('input,textarea')].map(e=>[e.id,e.type==='checkbox'?e.checked:e.value])));
  console.log(values,await frame.locator('#notice').innerText(),await frame.locator('#error').textContent());
  assert.equal(values.study,'Physics');
  assert.equal(values.college,'Example Institute');
  assert.equal(values.mail,'sam@example.org');
  assert.equal(values.public,'https://github.com/fixture');
  assert.match(values.bio,/Python|invoice/i);
  assert.match(values.weekend,/invoice|validation/i);
  assert(values.weekend.length<=270&&values.weekend.trim().split(/\s+/).length<=40);
  assert.match(values.learn,/API|Python|SQL|invoice|validat|report/i);
  assert.equal(values.own,'My own thoughts');
  assert.equal(values.peer+values.peeremail+values.snack+values.dates+values.food+values.entry,'');
  assert.equal(values.commit,false);
  assert(!await tab.evaluate(()=>window.sent));
  assert.equal((await sw.evaluate(async()=>(await chrome.storage.local.get('queue')).queue)).length,0);
  console.log('Registration, novel phrasing, bio and teammate boundaries PASS');
}finally{
  await context?.close();
  fs.rmSync(dir,{recursive:true,force:true});
}
