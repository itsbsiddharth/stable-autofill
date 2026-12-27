import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {chromium} from 'playwright-core';

const url='https://practice.invalid/jobs/1';
const pdf='%PDF-1.5\nSynthetic resume\n%%EOF';
const form=`<!doctype html>
<title>Job Application for Software Engineer at Example Labs</title>
<h1>Software Engineer</h1>
<form method="post" action="/submit">
  <label>First name<input name="first"></label>
  <label>Email<input type="email" name="email"></label>
  <label>City<input name="city" value="Existing City"></label>
  <label>Country<select name="country">
    <option value="">Select</option><option value="DE">Germany</option><option value="CA">Canada</option>
  </select></label>
  <label>State<select name="state">
    <option value="">Select</option><option value="BC">British Columbia</option><option value="ON">Ontario</option>
  </select></label>
  <label>Resume<input type="file" accept=".pdf" name="resume"></label>
  <button type="submit">Submit application</button>
</form>
<script>
  window.submits=0;
  HTMLFormElement.prototype.submit=()=>window.submits++;
  window.uploads=0;
  document.addEventListener('submit',event=>{event.preventDefault();window.submits++;},true);
  document.querySelector('[name=resume]').onchange=()=>window.uploads++;
  document.querySelector('[name=first]').addEventListener('input',()=>{
    setTimeout(()=>document.querySelector('form').insertAdjacentHTML('beforeend',
      '<label>Last name<input name="last"></label>'),10);
  },{once:true});
</script>`;

const dir=fs.mkdtempSync(path.join(os.tmpdir(),'stable-mock-'));
const ext=path.join(dir,'extension');
let context;
try{
  fs.cpSync('extension',ext,{recursive:true});
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(ext,'seed.json'))),{});
  const manifestPath=path.join(ext,'manifest.json');
  const manifest=JSON.parse(fs.readFileSync(manifestPath));
  assert(!manifest.host_permissions);
  manifest.host_permissions=['https://practice.invalid/*'];
  fs.writeFileSync(manifestPath,JSON.stringify(manifest));
  context=await chromium.launchPersistentContext(path.join(dir,'profile'),{
    executablePath:process.env.SAF_BROWSER||chromium.executablePath(),
    headless:true,ignoreDefaultArgs:['--disable-extensions'],
    args:['--disable-extensions-except='+ext,'--load-extension='+ext,'--disable-background-networking']
  });
  context.setDefaultTimeout(10000);
  const blocked=[];
  let served=false;
  await context.route('**/*',route=>{
    const request=route.request();
    if(request.url().startsWith('chrome-extension://'))return route.continue();
    if(!served && request.url()===url && request.method()==='GET' && request.isNavigationRequest()){
      served=true;
      return route.fulfill({contentType:'text/html',body:form});
    }
    blocked.push(request.method()+' '+request.url());
    return route.abort();
  });

  const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker');
  await worker.evaluate(data=>chrome.storage.local.set(data),{
    profile:{first:'Sam',last:'Example',email:'sam@example.invalid',country:'Canada',state:'Ontario',city:'Test City',postalCode:'A1A 1A1'},
    prefs:{provider:'local',quick:false,attach:true,log:false,disabled:[]},
    resumes:[{id:'software',label:'Software',name:'mock.pdf',data:Buffer.from(pdf).toString('base64')}],
    stories:[],memory:[],queue:[]
  });
  const panel=await context.newPage();
  await panel.goto('chrome-extension://'+new URL(worker.url()).host+'/panel.html');
  const tab=await context.newPage();
  await tab.goto(url);
  await tab.bringToFront();
  const field=name=>tab.locator('[name='+name+']');
  // Invoke the panel handlers without taking focus away from the application tab.
  async function run(id){
    await panel.locator('#'+id).evaluate(button=>{
      if(button.disabled)throw Error(button.id+' disabled');
      return button.onclick();
    });
    assert.equal(await panel.locator('#error').textContent(),'');
    assert.deepEqual(blocked,[]);
    assert.equal(await tab.evaluate(()=>window.submits),0);
  }

  await panel.waitForFunction(()=>typeof document.querySelector('#scan').onclick==='function');
  await worker.evaluate(async url=>{
    const [active]=await chrome.tabs.query({active:true,lastFocusedWindow:true});
    if(active?.url!==url)throw Error('Mock application is not active');
    await chrome.storage.session.set({['launch'+active.windowId]:{tabId:active.id,time:Date.now()}});
  },url);
  await panel.locator('#go:enabled').waitFor();
  assert.equal(await field('last').count(),0);
  await run('go');
  assert.equal(await field('first').inputValue(),'Sam');
  assert.equal(await field('email').inputValue(),'sam@example.invalid');
  assert.equal(await field('city').inputValue(),'Existing City');
  assert.equal(await field('country').inputValue(),'CA');
  assert.equal(await field('state').inputValue(),'ON');
  assert.equal(await field('last').inputValue(),'Example');
  assert.deepEqual(await field('resume').evaluate(async input=>{
    const [file]=input.files;
    return [input.files.length,file.name,file.type,await file.text()];
  }),[1,'mock.pdf','application/pdf',pdf]);
  console.log('PASS inputs, dropdown, conditional field and fake PDF');

  await field('first').fill('Edited');
  await field('country').selectOption('DE');
  await tab.locator('form').evaluate(form=>form.insertAdjacentHTML('beforeend',
    '<label>Postal code<input name="postal"></label>'));
  await run('go');
  assert.equal(await field('postal').inputValue(),'A1A 1A1');
  assert.equal(await field('first').inputValue(),'Edited');
  assert.equal(await field('country').inputValue(),'DE');
  assert.equal(await tab.evaluate(()=>window.uploads),1);
  console.log('PASS repeat fill preserves edits without reattaching');

  await run('undo');
  assert.equal(await field('postal').inputValue(),'');
  assert.equal(await field('state').inputValue(),'');
  assert.equal(await field('email').inputValue(),'');
  assert.equal(await field('last').inputValue(),'');
  assert.equal(await field('first').inputValue(),'Edited');
  assert.equal(await field('country').inputValue(),'DE');
  assert.equal(await field('city').inputValue(),'Existing City');
  console.log('PASS undo, zero submits and no unexpected requests');
}finally{
  await context?.close();
  fs.rmSync(dir,{recursive:true,force:true});
}
