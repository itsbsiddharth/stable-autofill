// Local-only profile comparison and recovery on a fictional job.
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
    profile:{postalStreet:'20 Test Road',postalStreet2:'Example District',first:'Sam',last:'Rivera',email:'sam@example.org',workdaySkills:'Python, SQL, Git',jobs:[{title:'Research Fellow',employer:'Lab Example'}]},
    prefs:{provider:'local',context:'selected',quick:true,aiOnFill:false,inline:false,disabled:[]},
    stories:[{id:'P1',title:'Python project',text:'I built a Python API to validate invoices and used SQL for reports.'}],resumes:[],queue:[],memory:[]
  }));
  await tab.route(/^https?:/,route=>route.request().isNavigationRequest()?route.fulfill({contentType:'text/html',body:`
  <title>Job Application for Software Engineer at Fixture</title><h1>Software Engineer</h1>
  <form><label>First Name<input name=first></label>
  <label>Last Name<input name=last></label><label>Address Line 1<input name=street value="Example District"></label>
  <label>Email<input name=email type=email value="different@example.org"></label>
  <div hidden id=conditional><label>Describe a Python project you built<textarea id="new"></textarea></label></div><button type=button>Next</button><button>Submit application</button></form>` }):route.abort());
  await tab.goto('https://practice.invalid/jobs/8');
  const activate=()=>sw.evaluate(async()=>openFloat((await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0]));
  const frame=tab.frameLocator('iframe[title="Stable Autofill"]');


  tab.on('pageerror',e=>console.log(e.message)); await activate();
  await frame.locator('#content').waitFor();
  await tab.waitForFunction(()=>document.querySelector('[name=first]').value==='Sam');

  await tab.waitForFunction(()=>document.querySelector('[name=last]').value==='Rivera');
  await tab.evaluate(()=>setTimeout(()=>document.querySelector('[name=first]').value='',350));
  await tab.locator('[name=last]').fill('');
  await tab.waitForTimeout(500);
  await tab.waitForFunction(()=>document.querySelector('[name=first]').value==='Sam',null,{timeout:3500});
  assert.equal(await tab.locator('[name=first]').inputValue(),'Sam');
  assert.equal(await tab.locator('[name=last]').inputValue(),'');
  await frame.locator('#audit').click();
  await frame.getByText('Different from your saved profile',{exact:true}).first().waitFor();
  assert.equal(await tab.locator('[name=email]').inputValue(),'different@example.org');
  assert.equal(await tab.locator('[name=street]').inputValue(),'Example District');
  assert.equal(await frame.getByText('Different from your saved profile',{exact:true}).count(),2);
  await tab.locator('[name=street]').fill('20 Test Road, Example District');
  await tab.locator('[name=email]').fill('sam@example.org');
  await frame.locator('#audit').click();
  await frame.getByText('Different from your saved profile',{exact:true}).first().waitFor({state:'hidden'});
  console.log('Lost answer restored, user deletion preserved, conflicting email flagged without overwrite PASS');
}finally{
  await context?.close();
  fs.rmSync(dir,{recursive:true,force:true});
}

