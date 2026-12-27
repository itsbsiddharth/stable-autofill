// Integration tests use only an ephemeral profile, fictional data and network-intercepted fixtures.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import os from 'node:os';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(require.resolve('playwright-core',{paths:[process.cwd()]}));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'stable-test-'));
const ext=path.join(dir,'extension');
fs.cpSync('extension',ext,{recursive:true});
// Count script loads only in the temporary extension, before the engine guard.
fs.appendFileSync(ext+'/form.js','\ndocument.documentElement.dataset.loads=String(1+Number(document.documentElement.dataset.loads||0));\n');
const manifest=JSON.parse(fs.readFileSync(ext+'/manifest.json'));
assert.deepEqual(JSON.parse(fs.readFileSync(ext+'/seed.json')),{});
assert(!manifest.host_permissions);
manifest.host_permissions=['https://practice.invalid/*'];
fs.writeFileSync(ext+'/manifest.json',JSON.stringify(manifest));
const context=await chromium.launchPersistentContext(path.join(dir,'profile'),{
  executablePath:process.env.SAF_BROWSER||'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',headless:true,ignoreDefaultArgs:['--disable-extensions'],
  viewport:{width:1220,height:846},args:['--disable-extensions-except='+ext,'--load-extension='+ext,'--disable-background-networking','--no-first-run']
});
const errors=[];
context.setDefaultTimeout(8000);
context.on('page',p=>p.on('pageerror',e=>errors.push(String(e))));
try{
  let [sw]=context.serviceWorkers();if(!sw)sw=await context.waitForEvent('serviceworker',{timeout:8000});
  const base=new URL(sw.url()).origin==='null'?'chrome-extension://'+new URL(sw.url()).host:new URL(sw.url()).origin;
  assert(base.endsWith('napmehfafbmbdpeegmificagapblceal'));
  const page=context.pages()[0]||await context.newPage();
  await page.goto(pathToFileURL(path.resolve('Try Stable Autofill.html')).href);
  await page.frameLocator('#practice').locator('#go').click();
  await page.waitForFunction(()=>document.querySelector('[name=first_name]').value==='Sam');
  console.log('Standalone practice PASS');
  await page.goto(base+'/demo.html');
  const panel=page.frameLocator('#practice');
  await panel.locator('#go').click();
  await panel.locator('#go:enabled').waitFor();
  console.log('practice',await panel.locator('#summary').innerText(),await panel.locator('#time').innerText(),await panel.locator('#error').textContent());
  fs.mkdirSync('docs/images',{recursive:true});
  await page.screenshot({path:'docs/images/practice.png'});
  assert.equal(await page.locator('input[name=first_name]').inputValue(),'Sam');
  assert.equal(await page.locator('#auth').inputValue(),'');
  assert.match(await panel.locator('#summary').innerText(),/^9 of 12 answered/);
  assert.equal(await page.locator('#cv').evaluate(e=>e.files[0]?.name),'Sam-Rivera-Software.pdf');
  await panel.locator('[data-view=write]').click();await panel.locator('#draft').click();
  assert.match(await panel.locator('.answer textarea').first().inputValue(),/Python/);
  await panel.locator('.answer input').first().check();await panel.locator('#insertAll').click();
  await page.waitForFunction(()=>document.querySelector('#example').value.includes('Python'));
  await panel.locator('[data-view=fill]').click();
  await page.locator('[name=first_name]').fill('My edit');await panel.locator('#undo').click();
  await page.waitForFunction(()=>document.querySelector('[name=email]').value==='');
  assert.equal(await page.locator('[name=first_name]').inputValue(),'My edit');
  const fixture=await page.evaluate(()=>practice);
  Object.assign(fixture.profile,{portfolio:'https://example.org/portfolio',notice:'Immediate',city:'Hyderabad',state:'Telangana',degree:'Bachelor of Technology',school:'Indian Institute of Technology (Indian School of Mines), Dhanbad',major:'Electrical Engineering',gpa:'7.55',scale:'10',startYear:'2022',location:'Hyderabad, Telangana, India',github:'https://example.org/github'});
  fixture.prefs.quick=true;fixture.prefs.log=true;
  await sw.evaluate(d=>chrome.storage.local.set(d),fixture);
  await page.goto(base+'/options.html');await page.waitForSelector('#profile-fields input');
  await page.screenshot({path:'docs/images/settings.png'});
  await page.locator('#native-status').click();
  await page.waitForFunction(()=>!document.querySelector('#native-status').disabled);
  console.log('Native messaging test from disposable browser',await page.locator('#connection-result').textContent());
  if(process.env.SAF_TEST_CHATGPT==='1'){
    const smoke=await page.evaluate(async d=>{
      const start=performance.now();
      const reply=await chrome.runtime.sendNativeMessage('com.stableautofill.writer',{op:'draft',provider:'codex',prompt:'Answer this fictional project question with one short factual sentence in text. Use JSON answers with id "f1", sources ["P1"]. No tools. Question: What did you build? Evidence: '+d.stories[0].text});
      return {reply,ms:Math.round(performance.now()-start)};
    },fixture);
    assert.equal(smoke.reply.ok,true,smoke.reply.error);
    const answer=JSON.parse(smoke.reply.text).answers[0];
    assert.equal(answer.id,'f1');assert.match(answer.text,/Python|release|API/i);
    console.log('Chrome native messaging transport + ChatGPT schema PASS',smoke.ms,'ms');
  }
  await page.evaluate(()=>chrome.storage.local.set({editorJob:{title:'Junior Software Engineer',company:'Demo',description:'Developer tools with Python APIs'}}));
  await page.goto(base+'/editor.html?id=software');await page.waitForSelector('textarea');
  await page.locator('#draft').fill('First bullet\nSecond bullet');await page.locator('#move-up').click();
  assert.equal(await page.locator('#draft').inputValue(),'Second bullet\nFirst bullet');
  await page.locator('#save').click();await page.waitForSelector('#versions li');
  await page.goto(base+'/queue.html');
  const tab=await context.newPage();
  let markup='';
  await tab.route('**/*',route=>route.request().isNavigationRequest()?route.fulfill({contentType:'text/html',body:markup}):route.abort());
  const harness=await context.newPage();await harness.goto(base+'/panel.html');
  const basic='<title>Job Application for Software Engineer at Juniper Labs</title><h1>Software Engineer</h1><form><label>First Name<input name="first"></label><label>Email<input type="email" name="email"></label><label>Resume<input id="cv" type="file"></label><label>Why do you want to work here?<textarea></textarea></label><label><input type="checkbox">I agree to the terms</label><button>Submit application</button></form>';
  markup=basic;await tab.goto('https://practice.invalid/jobs/1');await tab.bringToFront();
  async function invoke(){
    await sw.evaluate(async()=>{
      const t=(await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0];
      if(!t?.url?.startsWith('https://practice.invalid/'))throw Error('Inactive fixture');
      await chrome.storage.session.set({['launch'+t.windowId]:{tabId:t.id,time:Date.now()}});
    });
  }
  await invoke();
  try{await tab.waitForFunction(()=>document.querySelector('input[name=first]').value==='Sam');}
  catch(e){console.log('launch failed',await harness.locator('body').innerText(),errors);throw e;}
  await harness.waitForFunction(()=>document.querySelector('#time').textContent);
  console.log('production scripting dispatch',await harness.locator('#summary').innerText(),await harness.locator('#time').innerText());
  assert.match(await tab.locator('#cv').inputValue(),/Sam-Rivera/);
  await harness.waitForFunction(()=>!document.querySelector('#go').disabled);
  assert.equal(await tab.locator('html').getAttribute('data-loads'),'1');
  await harness.locator('#scan').evaluate(b=>b.onclick());
  assert.equal(await tab.locator('html').getAttribute('data-loads'),'1');
  // Reproduce the user's same-URL reload while the side panel stays open.
  await tab.reload();await tab.bringToFront();
  await harness.locator('#go').evaluate(b=>b.click());
  await tab.waitForFunction(()=>document.querySelector('input[name=first]').value==='Sam');
  await harness.waitForFunction(()=>!document.querySelector('#go').disabled);
  assert.equal(await harness.locator('#error').textContent(),'');
  assert.match(await tab.locator('#cv').inputValue(),/Sam-Rivera/);
  assert.equal(await tab.locator('html').getAttribute('data-loads'),'1');
  console.log('Single engine load, rescan, same URL reload + Fill this page recovery PASS');
  await page.waitForFunction(()=>document.body.innerText.includes('Juniper Labs'));
  assert.match(await page.locator('body').innerText(),/Filled/);
  await harness.locator('[data-view=write]').click();
  await harness.locator('#draft').click();
  assert.match(await harness.locator('#answers textarea').first().inputValue(),/Python/);
  await harness.locator('[data-view=fill]').click();
  await harness.locator('#scan').click();
  assert.equal(await tab.locator('textarea').inputValue(),'');
  markup=basic.replace('<form>','<form><p>Write in your own words.</p>');await tab.goto('https://practice.invalid/jobs/2');await invoke();
  await harness.waitForFunction(()=>!document.querySelector('#rules').hidden&&!document.querySelector('#go').disabled);
  assert(await harness.locator('#draft').isDisabled());
  markup=basic+'<script>document.querySelector("[name=first]").oninput=()=>!document.querySelector("#added")&&setTimeout(()=>document.querySelector("form").insertAdjacentHTML("beforeend","<label>Last name<input id=added></label>"),10)</script>';
  await tab.goto('https://practice.invalid/jobs/3');await invoke();
  await tab.waitForFunction(()=>document.querySelector('#added')?.value==='Rivera');
  console.log('Conditional follow-up pass and restricted writing PASS');
  // A repeated toolbar click must preserve manual edits and never mark the job submitted.
  await harness.waitForFunction(()=>!document.querySelector('#go').disabled);
  await tab.locator('input[name=first]').fill('Manual entry');
  await invoke();await harness.waitForFunction(()=>document.querySelector('#notice').textContent.includes('Existing answers kept. Check the remaining fields below.'));
  assert.equal(await tab.locator('input[name=first]').inputValue(),'Manual entry');
  assert.equal(await sw.evaluate(async()=>(await chrome.storage.local.get('queue')).queue.filter(x=>x.url.endsWith('/jobs/3')).length),1);
  markup=basic+'<label>Favorite programming language<input id="favorite"></label>';
  await tab.goto('https://practice.invalid/jobs/4');await invoke();
  await harness.getByRole('button',{name:'Teach',exact:true}).waitFor();
  await harness.waitForFunction(()=>!document.querySelector('#go').disabled);
  await harness.getByRole('button',{name:'Teach',exact:true}).click();
  await harness.locator('#review textarea').fill('Python');
  await harness.getByRole('button',{name:'Save and fill'}).click();
  await tab.waitForFunction(()=>document.querySelector('#favorite').value==='Python');
  await harness.waitForFunction(()=>!document.querySelector('#go').disabled);
  await tab.goto('https://practice.invalid/jobs/5');await invoke();
  await tab.waitForFunction(()=>document.querySelector('#favorite').value==='Python');
  await harness.waitForFunction(()=>!document.querySelector('#go').disabled);
  markup=markup.replace('Juniper Labs','Other Company');
  await tab.goto('https://practice.invalid/jobs/6');await invoke();
  await tab.waitForFunction(()=>document.querySelector('[name=first]').value==='Sam');
  await harness.waitForFunction(()=>!document.querySelector('#go').disabled);
  assert.equal(await tab.locator('#favorite').inputValue(),'');
  console.log('Exact-answer learning, employer isolation, repeated clicks and deduplication PASS');
  markup=basic+'<button type="button" id="continue">Save and Continue</button><script>document.querySelector("#continue").onclick=()=>{document.querySelector("form").innerHTML="<label>Last name<input id=nextfield></label><label>Résumé<input id=nextfile type=file></label>"}</script>';
  await tab.goto('https://practice.invalid/jobs/7');await invoke();
  await tab.waitForFunction(()=>document.querySelector('[name=first]').value==='Sam');
  await harness.waitForFunction(()=>!document.querySelector('#go').disabled);
  await harness.locator('#extra summary').click();
  await harness.locator('#follow').check();
  await tab.locator('#continue').click();
  await tab.waitForFunction(()=>document.querySelector('#nextfield')?.value==='Rivera');
  assert.equal(await tab.locator('#nextfile').inputValue(),'');
  console.log('Opt-in same-page continuation PASS');
  if(process.env.SAF_TEST_AI_FILL==='1'){
    // Exercise the real one-click provider path against a fictional application.
    const prefs={...fixture.prefs,provider:'codex',context:'selected',autoDraft:false};
    await sw.evaluate(prefs=>chrome.storage.local.set({prefs}),prefs);
    markup=basic.replace('Why do you want to work here?','Describe a Python project you built.').replace('</form>','<label>Share the URL of your GitHub profile<input type=url id="public-code"></label></form>');
    await tab.goto('https://practice.invalid/jobs/8');await tab.bringToFront();await invoke();
    await tab.waitForFunction(()=>document.querySelector('input[name=first]').value==='Sam');
    await harness.waitForFunction(()=>!document.querySelector('#go').disabled);
    await harness.getByText('✦ Generate with AI').waitFor();
    await harness.locator('#fillAI').evaluate(b=>b.click());
    try{await tab.waitForFunction(()=>/Python|API/i.test(document.querySelector('textarea').value),null,{timeout:90000});}
    catch(e){console.log(await harness.locator('#error').textContent(),await harness.locator('#notice').textContent());throw e;}
    assert.equal(await tab.locator('input[type=checkbox]').isChecked(),false);
    assert.equal(await tab.locator('#public-code').inputValue(),fixture.profile.github);
    console.log('Single-click native AI insertion on an allowed fictional application PASS');
  }
  const cases=fs.readdirSync('tests/fixtures').filter(x=>x.endsWith('.html')&&x!=='shaw.html').sort((a,b)=>b.localeCompare(a));
  const times=[];
  // Reuse one isolated fixture tab. The extension UI checks above are finished.
  await harness.close();await page.close();
  for(const name of [...cases,'reference','shadow','alert','controlled','restricted','hidden','delayed','history','iframe','otp','controlled','controlled','controlled','controlled']){
    const extra={
      reference:'<section><h2>References</h2><label>First name<input id="ref"></label><label>Phone<input id="refphone"></label></section>',
      shadow:'<div id="shadow"></div><script>document.querySelector("#shadow").attachShadow({mode:"open"}).innerHTML="<label>Last name<input></label>"</script>',
      alert:'<form id="job-alert"><label>Email<input id="alert"></label></form>',
      controlled:'<script>document.querySelector("[name=email]").addEventListener("input",e=>{e.target.dataset.triggered=1})</script>',
      restricted:'<p>Do not use AI to answer application questions.</p>',
      hidden:'<label style="display:none">First name<input id="hidden"></label><label>First name<input id="frozen" value="User value"></label><label>Last name<input disabled id="dis"></label>',
      delayed:'<script>document.querySelector("[name=email]").onchange=()=>setTimeout(()=>document.querySelector("[name=email]").value="",15)</script>',
      history:'<section><h3>Work experience</h3><fieldset class="experience-entry"><label>Company<input></label><label>Job title<input></label></fieldset><fieldset class="experience-entry"><label>Company<input></label><label>Job title<input></label></fieldset></section>',
      iframe:'<iframe srcdoc="<label>Last name<input></label>"></iframe>',
      otp:'<label>Email<input autocomplete="one-time-code" id="pin"></label><input id="pw" type="password" aria-label="First name">'
    }[name];
    markup=extra?basic+extra:fs.readFileSync('tests/fixtures/'+name,'utf8');
    await tab.goto('https://practice.invalid/'+name,{waitUntil:'domcontentloaded'});
    await tab.addScriptTag({path:'extension/rules.js'});await tab.addScriptTag({path:'extension/form.js'});
    const stats=await tab.evaluate(async d=>{
      window.submitted=false;
      document.addEventListener('submit',e=>{e.preventDefault();window.submitted=true;});
      d.profile.jobs=[{employer:'Alpha',title:'Fellow'},{employer:'Beta',title:'Intern'}];
      const start=performance.now(),r=await SAForm.action({op:'scan'});
      const facts=r.rows.map(f=>({...f,...SARules.match(f,d.profile)}));
      const items=facts.filter(f=>f.empty&&['fact','resume'].includes(f.kind)).map(f=>({id:f.id,value:f.value,key:f.key,signature:f.signature,doc:f.kind==='resume'?d.resumes[0]:undefined}));
      const post=await SAForm.action({op:'fill',document:r.id,items});
      return {time:Math.round(performance.now()-start),n:r.rows.length,items:items.length,kind:facts.map(s=>[s.label.slice(0,18),s.key||s.kind,post.results[s.id]||'-']),restriction:r.restriction,submitted:window.submitted};
    },fixture);
    assert(!stats.submitted);if(name==='controlled')times.push(stats.time);
    console.log(name,stats.time+'ms',stats.items+'/'+stats.n,JSON.stringify(stats.kind.filter(r=>r[2]!=='-')));
    if(name==='google-form.html')assert.equal(await tab.locator('[role=listbox] [aria-selected=true]').innerText(),'Immediate');
    if(name==='lever.html'){assert.equal(stats.items,8);assert.equal(await tab.locator('input[name=resume]').evaluate(e=>e.files.length),1);}
    if(name==='greenhouse-combo.html'){assert.equal(await tab.locator('.select__single-value').innerText(),'India');assert.equal(await tab.locator('#consent').isChecked(),false);}
    if(name==='workday.html')assert.equal(await tab.locator('[data-automation-id=selectedItem]').count(),2);
    if(name==='controlled')assert.equal(await tab.locator('[name=email]').getAttribute('data-triggered'),'1');
    if(name==='reference'){assert.equal(await tab.locator('#ref').inputValue(),'');assert.equal(await tab.locator('#refphone').inputValue(),'');}
    if(name==='shadow')assert.equal(await tab.locator('#shadow input').inputValue(),'Rivera');
    if(name==='alert')assert.equal(await tab.locator('#alert').inputValue(),'');
    if(name==='hidden'){assert.equal(await tab.locator('#hidden').inputValue(),'');assert.equal(await tab.locator('#frozen').inputValue(),'User value');assert.equal(await tab.locator('#dis').inputValue(),'');}
    if(name==='otp'){assert.equal(await tab.locator('#pin').inputValue(),'');assert.equal(await tab.locator('#pw').inputValue(),'');}
    if(name==='restricted')assert(stats.restriction);
    if(name==='delayed')assert(stats.kind.some(k=>k[1]==='email'&&k[2]==='Verify on page'));
    if(name==='history')assert.deepEqual(await tab.locator('fieldset input').evaluateAll(ns=>ns.map(n=>n.value)),['Alpha','Fellow','Beta','Intern']);
    if(name==='iframe')assert.equal(await tab.frameLocator('iframe').locator('input').inputValue(),'Rivera');
    if(name==='greenhouse-plain.html')assert.equal(await tab.locator('#auth').inputValue(),'');
  }
  assert.deepEqual(errors,[]);
  console.log('PASS. Controlled scan + fill + verification timing in milliseconds',times);
}finally{
  await context.close();
  if(path.dirname(dir)===path.resolve(os.tmpdir())&&path.basename(dir).startsWith('stable-test-'))fs.rmSync(dir,{force:true,recursive:true,maxRetries:3});
}


