// Disposable side panel harness. Edge headless doesn't expose browser chrome.
// Stub only the sidePanel open/close surface, not the worker or forms.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(require.resolve('playwright-core',{paths:[process.cwd()]}));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'stable-dock-'));
const ext=path.join(dir,'extension');
let context;
try{
  fs.cpSync('extension',ext,{recursive:true});
  assert.deepEqual(JSON.parse(fs.readFileSync(ext+'/seed.json')),{});
  const manifest=JSON.parse(fs.readFileSync(ext+'/manifest.json'));
  assert(!manifest.host_permissions);
  manifest.host_permissions=['https://practice.invalid/*'];
  fs.writeFileSync(ext+'/manifest.json',JSON.stringify(manifest));
  for(const file of ['inline.js','dock.js']){
    const p=path.join(ext,file);
    fs.writeFileSync(p,fs.readFileSync(p,'utf8').replace("mode:'closed'","mode:'open'"));
  }
  const worker=path.join(ext,'worker.js');
  fs.writeFileSync(worker,fs.readFileSync(worker,'utf8').replace('await chrome.sidePanel.open({windowId:tab.windowId});','globalThis.opened=(globalThis.opened||0)+1;'));
  const dock=path.join(ext,'dock.js');
  fs.writeFileSync(dock,fs.readFileSync(dock,'utf8')
    .replace("typeof chrome.sidePanel?.close!=='function'","false")
    .replace('await chrome.sidePanel.close({windowId:tab.windowId});','window.closedPanel=true;'));
  context=await chromium.launchPersistentContext(path.join(dir,'profile'),{
    executablePath:process.env.SAF_BROWSER||'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless:true,ignoreDefaultArgs:['--disable-extensions'],
    args:['--disable-extensions-except='+ext,'--load-extension='+ext,'--disable-background-networking','--no-first-run']
  });
  context.setDefaultTimeout(8000);
  const sw=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker');
  const base='chrome-extension://'+new URL(sw.url()).host;
  const tab=context.pages()[0]||await context.newPage();
  await sw.evaluate(()=>chrome.storage.local.set({
    profile:{first:'Sam',last:'Rivera',email:'sam@example.org',country:'India'},
    prefs:{inline:true,provider:'codex',quick:true,aiOnFill:false,disabled:[],context:'selected'},
    resumes:[],stories:[],memory:[],queue:[]
  }));
  await tab.route('**/*',route=>route.request().isNavigationRequest()?route.fulfill({contentType:'text/html',
    body:'<title>Job Application for Software Engineer at Juniper Labs</title><h1>Software Engineer</h1><form><label>First Name<input name=first></label><label>Last Name<input name=last></label><label>Email<input type=email name=email></label><label for=why>Describe your experience with Python</label><textarea id=why></textarea><button>Submit application</button></form>'
  }):route.abort());
  await tab.goto('https://practice.invalid/jobs/22');
  const harness=await context.newPage();
  async function panel(){
    await harness.goto(base+'/panel.html');
    await harness.evaluate(()=>{
      SAWrite.generate=async req=>{
        const f=req.fields[0];
        return SAWrite.parse(JSON.stringify({answers:[{id:f.id,text:'I have the draft.',sources:[]}]}),req);
      };
    });
    await tab.bringToFront();
  }
  async function minimize(){
    await harness.locator('#minimize:enabled').waitFor();
    await harness.evaluate(()=>document.getElementById('minimize').click());
    await harness.waitForFunction(()=>window.closedPanel);
    await tab.locator('[data-stable-dock]').waitFor();
    await panel(); // simulate Chrome recreating the closed panel in its new document
  }
  await panel();
  await sw.evaluate(async()=>{
    const t=(await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0];
    await chrome.storage.session.set({['launch'+t.windowId]:{tabId:t.id,time:Date.now()}});
  });
  await tab.waitForFunction(()=>document.querySelector('input').value==='Sam');
  await tab.getByRole('button',{name:'Check grammar'}).waitFor();
  assert.equal(context.pages().filter(p=>p.url().startsWith(base+'/options.html')).length,0);
  await tab.locator('[name=first]').fill('');
  await harness.evaluate(()=>document.getElementById('style').value='Keep sentences short.');
  await minimize();
  await tab.getByRole('button',{name:'Restore Stable Autofill'}).click();
  await tab.locator('[data-stable-dock]').waitFor({state:'detached'});
  assert.equal(await harness.locator('#style').inputValue(),'Keep sentences short.');
  assert.equal(await tab.locator('[name=first]').inputValue(),'');
  await tab.locator('#why').fill('i has teh draft');
  await minimize();
  await tab.getByRole('button',{name:'Check grammar'}).click();
  await tab.getByRole('button',{name:'Use edit'}).waitFor();
  assert.equal(await tab.locator('#why').inputValue(),'i has teh draft');
  assert.equal(await tab.locator('[name=first]').inputValue(),'');
  assert.equal(await sw.evaluate(()=>globalThis.opened),2);
  const [options]=await Promise.all([context.waitForEvent('page'),harness.evaluate(()=>SADock.settings())]);
  await options.waitForURL(base+'/options.html*');
  await options.waitForLoadState();
  await harness.evaluate(()=>SADock.settings('#behavior'));
  await harness.evaluate(()=>SADock.settings());
  assert.equal(context.pages().filter(p=>p.url().startsWith(base+'/options.html')).length,1);
  console.log('Minimize, restore, no refill, inline continuation and single settings tab PASS');
}finally{
  await context?.close();
  if(path.dirname(dir)===path.resolve(os.tmpdir())&&path.basename(dir).startsWith('stable-dock-'))fs.rmSync(dir,{force:true,recursive:true,maxRetries:3});
}
