// Intercepted navigation and guarded submission on a fictional job.
import {spawn} from 'node:child_process';
import {once} from 'node:events';
const withAgent=process.argv.includes('--agent');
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
  manifest.host_permissions=['https://jobs.lever.co/*'];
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
    prefs:{provider:'local',context:'selected',quick:true,aiOnFill:false,inline:false,disabled:[]},
    stories:[{id:'P1',title:'Python project',text:'I built a Python API to validate invoices and used SQL for reports.'}],resumes:[],queue:[],memory:[]
  }));
  await tab.route(/^https?:/,route=>route.request().isNavigationRequest()?route.fulfill({contentType:'text/html',body:`
  <title>Job Application for Software Engineer at Fixture</title><h1>Software Engineer</h1>
  <form onsubmit="event.preventDefault();window.sent++"><label>First Name<input name=first required></label>
  <label>Last Name<input name=last required></label>
  <button type=button id=advance>Next</button></form>
  <template><label>Email<input name=email type=email required></label>
  <label>Resume<input type=file required></label><button type=submit>Submit application</button></template>
  <script>window.sent=0;document.querySelector('#advance').onclick=()=>document.querySelector('form').innerHTML=document.querySelector('template').innerHTML;</script>` }):route.abort());
  await tab.goto('https://jobs.lever.co/fixture/12345678-1111-2222-3333-123456789012/apply');
  const activate=()=>sw.evaluate(async()=>openFloat((await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0]));
  const frame=tab.frameLocator('iframe[title="Stable Autofill"]');


  let result;
  if(withAgent){
    await sw.evaluate(async()=>{const {prefs}=await chrome.storage.local.get('prefs');await chrome.storage.local.set({prefs:{...prefs,agentProgress:true}});});
    const helper=spawn('powershell.exe',['-NoProfile','-File',path.resolve('tools/workday-agent.ps1'),'-Url',tab.url(),'-WaitForFresh','-WaitSeconds','12','-JobContext','Build Python tools for invoicing.','-FoundVia','Company Website'],{windowsHide:true});
    let output='';
    helper.stdout.on('data',chunk=>output+=chunk);
    helper.stderr.on('data',chunk=>console.error(chunk.toString()));
    result=once(helper,'close').then(([code])=>({code,output}));
    await tab.waitForTimeout(1600);
  }
  tab.on('pageerror',e=>console.log(e.message)); await activate();
  await frame.locator('#content').waitFor();
  await tab.waitForFunction(()=>document.querySelector('[name=first]').value==='Sam');

  await tab.waitForFunction(()=>document.querySelector('[name=last]').value==='Rivera');
  if(withAgent){
    assert.equal(await frame.locator('#contextInfo').innerText(),'Agent context');
    assert.match(await frame.locator('#description').inputValue(),/Build Python tools for invoicing/);
    const {code,output}=await result;
    assert.equal(code,0);assert.equal(JSON.parse(output).answered,2);
    assert.doesNotMatch(output,/invoicing|example.org/);
    console.log('PowerShell to native helper to Chrome drawer and back PASS');
  }
  await frame.locator('#walk').click();
  await tab.waitForFunction(()=>document.querySelector('[name=email]')?.value==='sam@example.org');
  await frame.locator('#reviewSend').waitFor();
  assert.equal(await tab.evaluate(()=>window.sent),0);
  await tab.locator('input[type=file]').setInputFiles({name:'sample.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-fictional')});
  await tab.waitForTimeout(1000);
  const review=async()=>{
    await frame.locator('#reviewSend').click();
    await frame.locator('#verifiedSend').check({timeout:3000});
  };
  await review();
  await tab.evaluate(()=>document.querySelector('[name=email]').value='changed@example.org');
  await frame.locator('#sendOnce').click();
  await frame.getByText(/No click made/).waitFor();
  assert.equal(await tab.evaluate(()=>window.sent),0);
  await sw.evaluate(()=>chrome.storage.local.set({queue:[]}));
  await tab.evaluate(()=>document.querySelector('[name=email]').value='sam@example.org');
  await review();await frame.locator('#sendOnce').click();
  await tab.waitForFunction(()=>window.sent===1);
  await review();await frame.locator('#sendOnce').click();
  await frame.getByText(/Check the application log/).waitFor();
  assert.equal(await tab.evaluate(()=>window.sent),1);
  console.log('Same-document Next, required upload, changed answer stop and one-click reservation PASS');
} catch(e){
  console.log(await context.pages()[0].frames().find(f=>f.url().includes('chrome-extension'))?.locator('body').innerText());
  throw e;
}finally{
  await context?.close();
  fs.rmSync(dir,{recursive:true,force:true});
}


