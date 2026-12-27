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
  const slow=process.argv.includes('--slow-fixture');
  if(slow)fs.appendFileSync(path.join(ext,'writing.js'),`
    SAWrite.generate=async req=>{
      await new Promise(r=>setTimeout(r,8500));
      return SAWrite.parse(JSON.stringify({answers:[{id:req.fields[0].id,text:'I built a Python API to validate invoices and used SQL for reports.',sources:['P1']}]}),req);
    };
  `);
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
    profile:{city:'Paris',first:'Sam',last:'Rivera',email:'sam@example.org',workdaySkills:'Python, SQL, Git',jobs:[{title:'Research Fellow',employer:'Lab Example'}]},
    prefs:{provider:'codex',context:'selected',quick:true,aiOnFill:true,inline:false,disabled:[]},
    stories:[{id:'P1',title:'Python project',text:'I built a Python API to validate invoices and used SQL for reports.'}],resumes:[],queue:[],memory:[]
  }));
  await tab.route(/^https?:/,route=>route.request().isNavigationRequest()?route.fulfill({contentType:'text/html',body:`
  <title>Job Application for Software Engineer at Fixture</title><h1>Software Engineer</h1>
  <form><label>First Name<input name=first></label>
  <label>Last Name<input name=last></label>
  <label>Email<input name=email type=email></label>
  <div hidden id=conditional><label>Describe a Python project you built<textarea id="new"></textarea></label></div><button type=button>Next</button><button>Submit application</button></form>` }):route.abort());
  await tab.goto('https://practice.invalid/jobs/8');
  const activate=()=>sw.evaluate(async()=>openFloat((await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0]));
  const frame=tab.frameLocator('iframe[title="Stable Autofill"]');


  tab.on('pageerror',e=>console.log(e.message)); await activate();
  await frame.locator('#content').waitFor();
  await tab.waitForFunction(()=>document.querySelector('[name=first]').value==='Sam');
  await tab.waitForTimeout(1000);
  await tab.evaluate(()=>{
    document.querySelector("form").insertAdjacentHTML("beforeend",
      '<label>Describe your favorite Python project<textarea id="mine">My own answer</textarea></label>');
  });
  await tab.waitForTimeout(slow?8200:3900);
  await tab.evaluate(()=>document.querySelector('#conditional').hidden=false);
  if(slow){
    await frame.locator('#go:disabled').waitFor();
    await tab.evaluate(()=>document.querySelector('form').insertAdjacentHTML('beforeend','<label>City<input id=lateCity></label>'));
  }
  await tab.waitForFunction(()=>/Python|API/.test(document.querySelector('#new').value),null,{timeout:90000});
  assert.equal(await tab.locator('#mine').inputValue(),'My own answer');
  if(slow)await tab.waitForFunction(()=>document.querySelector('#lateCity').value==='Paris');
  await frame.locator('#go:enabled').waitFor();
  await tab.evaluate(()=>document.querySelector('button').onclick=()=>{
    document.querySelector('form').insertAdjacentHTML('beforeend','<label>Describe a project where you used SQL<textarea id="second"></textarea></label>');
  });
  await tab.getByRole('button',{name:'Next',exact:true}).click();
  await tab.waitForFunction(()=>/SQL|invoice/i.test(document.querySelector('#second').value),null,{timeout:90000});
  assert.equal(await tab.locator('#mine').inputValue(),'My own answer');
  console.log('Next step automatic answer PASS');
  console.log('Late question filled and existing answer preserved PASS');
}finally{
  await context?.close();
  fs.rmSync(dir,{recursive:true,force:true});
}
