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
    profile:{first:'Sam',last:'Rivera',email:'sam@example.org',workdaySkills:'Python, SQL, Git',jobs:[{title:'Research Fellow',employer:'Lab Example'}]},
    prefs:{provider:'codex',context:'selected',quick:true,aiOnFill:true,inline:false,disabled:[]},
    stories:[{id:'P1',title:'Python project',text:'I built a Python API to validate invoices and used SQL for reports.'}],resumes:[],queue:[],memory:[]
  }));
  await tab.route(/^https?:/,route=>route.request().isNavigationRequest()?route.fulfill({contentType:'text/html',body:`
  <title>Job Application for Software Engineer at Fixture</title><h1>Software Engineer</h1>
  <form><label>First Name<input name=first></label>
  <label>Describe a Python project you built<textarea></textarea></label>
  <label>What was your most recent role title?<select id=role><option value="">Select</option><option>Research Fellow</option><option>Engineer</option></select></label>
  <label>Which database tools have you used? Select all that apply<select id=tools multiple><option>SQL</option><option>MongoDB</option><option>Redis</option></select></label>
  <fieldset><legend>Which of these programming languages have you tried?</legend>
  <label><input name=lang type=checkbox>Python</label><label><input name=lang type=checkbox>Rust</label></fieldset>
  <label>Do you have experience with Git?<select id=git><option value="">Select</option><option>Yes</option><option>No</option></select></label>
  <label><input id=marketing type=checkbox>Subscribe to future emails</label>
  <button>Submit application</button></form>`}):route.abort());
  await tab.goto('https://practice.invalid/jobs/8');
  const activate=()=>sw.evaluate(async()=>openFloat((await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0]));
  const frame=tab.frameLocator('iframe[title="Stable Autofill"]');


  tab.on('pageerror',e=>console.log(e.message)); await activate();
  await frame.locator('#content').waitFor();
  await tab.waitForFunction(()=>document.querySelector('[name=first]').value==='Sam');
  await tab.waitForTimeout(450);
  await frame.locator('#go:enabled').waitFor({timeout:110000});
  console.log(await frame.locator('#notice').innerText(),await frame.locator('#error').textContent(),await frame.locator('#review').innerText());
  assert.match(await tab.locator('textarea').inputValue(),/Python|API/);
  assert.equal(await tab.locator('#role').inputValue(),'Research Fellow');
  assert.equal(await tab.locator('#tools').inputValue(),'SQL');
  assert.equal(await tab.locator('[name=lang]').first().isChecked(),true);
  assert.equal(await tab.locator('[name=lang]').last().isChecked(),false);
  assert.equal(await tab.locator('#git').inputValue(),'Yes');
  assert.equal(await tab.locator('#marketing').isChecked(),false);
  const picker=frame.locator('#assistantModel');
  const prefs=()=>sw.evaluate(async()=>(await chrome.storage.local.get('prefs')).prefs);
  assert.equal(await picker.inputValue(),'codex');
  await frame.locator('[data-view=write]').click();
  await picker.selectOption('local');
  await frame.locator('#assistantModel:enabled').waitFor();
  assert.equal((await prefs()).provider,'local');
  assert.equal((await prefs()).aiOnFill,false);
  const model=await picker.locator('option[value^="codex:"]').first().getAttribute('value');
  await picker.selectOption(model);
  await frame.locator('#assistantModel:enabled').waitFor();
  assert.equal((await prefs()).codexModel,model.slice(6));
  assert.equal((await prefs()).aiOnFill,true);
  await frame.locator('#autoAnswer').uncheck();
  await frame.locator('#assistantModel:enabled').waitFor();
  assert.equal((await prefs()).aiOnFill,false);
  assert.equal((await prefs()).context,'selected');
  assert.match(await tab.locator('textarea').inputValue(),/Python|API/);
  console.log('Model selection, AI off and automatic mode persistence PASS');
  console.log('Real automatic AI, text + single choice + multiselect + checkbox PASS');
}finally{
  await context?.close();
  fs.rmSync(dir,{recursive:true,force:true});
}
