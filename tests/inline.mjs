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
const manifest=JSON.parse(fs.readFileSync(ext+'/manifest.json'));
assert.deepEqual(JSON.parse(fs.readFileSync(ext+'/seed.json')),{});
assert(!manifest.host_permissions);
manifest.host_permissions=['https://practice.invalid/*'];
fs.writeFileSync(ext+'/manifest.json',JSON.stringify(manifest));
// Only open shadow roots in this temporary copy for Playwright assertions.
const js=ext+'/inline.js';
fs.writeFileSync(js,fs.readFileSync(js,'utf8').replace("mode:'closed'","mode:'open'"));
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

  await sw.evaluate(()=>chrome.storage.local.set({
    profile:{first:'Sam',middle:'Robin',last:'Rivera',email:'sam@example.org',country:'India',city:'Hyderabad'},
    prefs:{inline:true,preselectPrivacy:true,provider:'codex',joinMiddle:true,quick:true,aiOnFill:false,disabled:[],context:'selected'},
    resumes:[],stories:[{id:'P1',title:'Python project',tags:['Python'],text:'I built a Python tool.'}],memory:[],queue:[]
  }));
  const tab=context.pages()[0]||await context.newPage();
  let markup='',seq=0;
  await tab.route('**/*',route=>route.request().isNavigationRequest()?route.fulfill({contentType:'text/html',body:markup}):route.abort());
  const harness=await context.newPage();await harness.goto(base+'/panel.html');
  await harness.evaluate(()=>{
    globalThis.calls=[];
    SAWrite.generate=async req=>{
      const f=req.fields[0];
      calls.push(JSON.parse(req.prompt.split('\n').at(-1)));
      await new Promise(r=>setTimeout(r,250));
      const text=req.grammarOriginal?'I have the draft.':'I built a Python tool.';
      const sources=req.grammarOriginal?[]:req.revision?['applicant-draft']:['P1'];
      return SAWrite.parse(JSON.stringify({answers:[{id:f.id,text,sources}]}),req);
    };
  });
  async function open(policy='',question='Describe your experience with Python',extra=''){
    markup='<title>Job Application for Software Engineer at Juniper Labs</title><h1>Software Engineer</h1><p>'+policy+'</p><form><label>First Name<input name="first"></label><label>Last Name<input name="last"></label><label>Email<input type=email name="email"></label><label for="why">'+question+'</label><textarea id="why"></textarea>'+extra+'<button>Submit application</button></form>';
    await tab.goto('https://practice.invalid/jobs/'+(++seq));await tab.bringToFront();
    if(seq===1)await tab.evaluate(()=>document.querySelector('input').addEventListener('input',()=>setTimeout(()=>{
      document.querySelector('form').insertAdjacentHTML('beforeend','<label>City<input id="city"></label>');
    },850),{once:true}));
    await sw.evaluate(async()=>{
      const t=(await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0];
      await chrome.storage.session.set({['launch'+t.windowId]:{tabId:t.id,time:Date.now()}});
    });
    await tab.waitForFunction(()=>document.querySelector('input').value==='Sam Robin');
    await tab.locator('[data-stable-guide]').first().waitFor();
  }
  const btn=name=>tab.getByRole('button',{name,exact:true}),why=tab.locator('#why');
  // Prefilled contact fields leave no initial write to arm a conditional scan.
  markup='<title>Job Application for Software Engineer at Juniper Labs</title><h1>Software Engineer</h1><style>.collapsed{display:none}</style><form><label>First Name<input value="Sam Robin"></label><label>Last Name<input value="Rivera"></label><label>Email<input type=email value="sam@example.org"></label><label>City<input id="lateCity" disabled></label><label class="collapsed" id="lateQuestion">Describe your experience with Python<textarea id="lateEssay"></textarea></label><label style="display:none" id="lateCountry">Country<input id="country"></label><button>Submit application</button></form>';
  await tab.goto('https://practice.invalid/jobs/prefilled');await tab.bringToFront();
  await sw.evaluate(async()=>{
    const [t]=await chrome.tabs.query({active:true,lastFocusedWindow:true});
    const {prefs}=await chrome.storage.local.get('prefs');
    await chrome.storage.local.set({prefs:{...prefs,aiOnFill:true}});
    await chrome.storage.session.set({['launch'+t.windowId]:{tabId:t.id,time:Date.now()}});
  });
  await harness.locator('#go:enabled').waitFor();
  await tab.evaluate(()=>{document.querySelector('#lateCity').disabled=false;});
  await tab.waitForFunction(()=>document.querySelector('#lateCity').value==='Hyderabad');
  await tab.evaluate(()=>{
    document.querySelector('#lateEssay').addEventListener('input',()=>document.querySelector('#lateCountry').style.display='block');
    document.querySelector('#lateQuestion').classList.remove('collapsed');
  });
  await tab.waitForFunction(()=>document.querySelector('#lateEssay').value==='I built a Python tool.');
  await tab.waitForFunction(()=>document.querySelector('#country').value==='India');
  assert.equal(await harness.evaluate(()=>calls.length),1);
  await sw.evaluate(async()=>{const {prefs}=await chrome.storage.local.get('prefs');await chrome.storage.local.set({prefs:{...prefs,aiOnFill:false}})});
  console.log('Prefilled form, enabled field, CSS reveal and AI-dependent field PASS');
  await open('Applicants may use AI tools only for grammar checks.');
  const directions=tab.getByLabel('Directions for this answer');
  await btn('Check grammar').waitFor();
  assert.equal(await directions.count(),0);
  assert.equal(await btn('Improve my draft').count(),0);
  await tab.waitForFunction(()=>document.querySelector('#city')?.value==='Hyderabad');
  await why.fill('i has teh draft');await btn('Check grammar').click();await btn('Use edit').waitFor();
  assert.equal(await why.inputValue(),'i has teh draft');
  await btn('Use edit').click();await tab.waitForFunction(()=>document.querySelector('#why').value==='I have the draft.');
  await harness.locator('#undo').click();await tab.waitForFunction(()=>document.querySelector('#why').value==='i has teh draft');
  console.log('Grammar preview, confirmation, undo and late fields PASS');
  await open();
  await directions.fill('Focus on testing');
  await btn('Draft with AI').click();
  await btn('Draft with AI').waitFor({state:'hidden'});
  assert.equal(await harness.evaluate(()=>calls.at(-1).questions[0].directions),'Focus on testing');
  await tab.getByText('AI draft · verify facts').waitFor();
  assert.equal(await why.inputValue(),'I built a Python tool.');
  await directions.fill('Lead with debugging');
  await why.fill('my draft about a Python tool');await btn('Improve my draft').click();await btn('Use edit').waitFor();
  assert.equal(await harness.evaluate(()=>calls.at(-1).questions[0].directions),'Lead with debugging');
  await why.fill('Newer draft');await btn('Use edit').click();await btn('Use edit').waitFor({state:'hidden'});
  await tab.getByText(/draft changed|expired/).waitFor();
  assert.equal(await why.inputValue(),'Newer draft');
  await btn('Improve my draft').click();await tab.getByText(/Technology claims need evidence/).waitFor();
  assert.equal(await btn('Use edit').count(),0);
  await btn('Keep my text').click();
  await why.fill('I built a tool using Python');
  await btn('Improve my draft').click();await btn('Use edit').waitFor();
  await directions.fill('Keep it short');assert.equal(await btn('Use edit').count(),0);
  await btn('Improve my draft').click();await btn('Use edit').click();
  await tab.waitForFunction(()=>document.querySelector('#why').value==='I built a Python tool.');
  console.log('Inline writing, stale draft protection and revision PASS');
  await sw.evaluate(async()=>{const {prefs}=await chrome.storage.local.get('prefs');await chrome.storage.local.set({prefs:{...prefs,aiOnFill:true}})});
  await open('Do not use AI tools to write any answers. Use only your own words.');
  await tab.getByText('Write this yourself').waitFor();
  assert.equal(await btn('Check grammar').count(),0);assert.equal(await why.inputValue(),'');
  await btn('Hide this guide').click();await tab.getByText('Write this yourself').waitFor({state:'hidden'});
  await open();
  await tab.getByText('AI draft · verify facts').waitFor();assert.equal(await why.inputValue(),'I built a Python tool.');
  await open('','Anything else you would like us to know?');
  await tab.getByText('Suggested answer. Does it sound like you?').waitFor();
  await tab.getByText(/Based on Python project/).waitFor();
  assert.equal(await why.inputValue(),'I built a Python tool.');
  await why.fill('My own experience with Python');
  await btn('Improve my draft').click();
  await btn('Use edit').waitFor();
  await btn('Keep my text').click();
  assert.equal(await why.inputValue(),'My own experience with Python');
  console.log('Unfamiliar question, evidence label and optional revision PASS');
  await open('','Describe your experience with archaeological excavation');
  await tab.getByText('Add your own details',{exact:true}).waitFor();
  assert.equal(await why.inputValue(),'');
  console.log('Candidate-only writing, automatic drafting and missing examples PASS');
  await open('Use only your own words.',undefined,'<label><input required type="checkbox" id="plain">I agree to the candidate privacy policy.</label><label><input id="read" type="checkbox" required>I have read and agree to the candidate privacy policy.</label><label><input id="mixed" type="checkbox" required>I accept the privacy notice and terms.</label><label><input id="opt" type="checkbox">I agree to the privacy policy</label>');
  await tab.getByText('Review privacy agreement').waitFor();
  assert.deepEqual(await tab.locator('input[type=checkbox]:checked').evaluateAll(es=>es.map(e=>e.id)),['plain']);
  await tab.locator('#plain').uncheck();await harness.locator('#go').click();
  await tab.waitForTimeout(450);assert.equal(await tab.locator('#plain').isChecked(),false);
  console.log('Plain privacy preference, review flag, exclusions and manual deselection PASS');
  await sw.evaluate(async()=>{
    const {profile,prefs}=await chrome.storage.local.get(['profile','prefs']);
    profile.education=['Example Tech','Example College'].map((school,i)=>({school,degree:'Bachelor of Technology',degreeStatus:'Graduated',gradYear:String(2026-i)}));
    await chrome.storage.local.set({profile,prefs:{...prefs,aiOnFill:false}});
  });
  markup='<title>Candidate profile</title><h1>Candidate profile</h1><form><label>First Name<input id="given"></label><label>Last name<input></label><label>Email<input type="email"></label><div class="education-entry"><label>Institution<input></label><label>Degree<input></label><label>Degree status<select><option>Select</option><option>Graduated</option></select></label></div><button type="button" id="edu">Add Education</button><button>Save Profile</button></form>';
  await tab.goto('https://practice.invalid/profile');await tab.bringToFront();
  await tab.evaluate(()=>{
    document.querySelector('#edu').onclick=e=>e.currentTarget.before(document.querySelector('.education-entry').cloneNode(true));
    document.querySelector('form').onsubmit=e=>{e.preventDefault();document.title='Unexpected submit'};
  });
  await sw.evaluate(async()=>{const [t]=await chrome.tabs.query({active:true,lastFocusedWindow:true});await chrome.storage.session.set({['launch'+t.windowId]:{tabId:t.id,time:Date.now()}});});
  await tab.waitForFunction(()=>document.querySelectorAll('.education-entry input')[2]?.value==='Example College');
  assert.equal(await tab.locator('#given').inputValue(),'Sam Robin');
  assert.equal(await tab.locator('select').first().inputValue(),'Graduated');
  await harness.locator('#go:enabled').waitFor();
  await harness.locator('#go').evaluate(b=>b.click());await tab.waitForTimeout(300);
  assert.equal(await tab.locator('.education-entry').count(),2);
  assert.equal(await tab.title(),'Candidate profile');
  await harness.locator('[data-view=match]').evaluate(b=>b.click());
  await harness.locator('#role').fill('Infrastructure Engineer');
  await harness.locator('#analyze').evaluate(b=>b.click());
  await harness.locator('#scores [role=status]').waitFor();
  assert.equal(await harness.locator('#title').textContent(),'Infrastructure Engineer');
  console.log('Profile with no job description, add second education, no duplicate, update match PASS');
  assert.deepEqual(errors,[]);
}catch(e){
  for(const p of context.pages())console.log(p.url(),(await p.locator('body').innerText()).slice(0,450),await p.locator('[data-stable-guide] section').allInnerTexts());
  console.log(errors);throw e;
}finally{
  await context.close();
  if(path.dirname(dir)===path.resolve(os.tmpdir())&&path.basename(dir).startsWith('stable-test-'))fs.rmSync(dir,{force:true,recursive:true,maxRetries:3});
}

