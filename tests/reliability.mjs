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
    profile:{first:'Sam',middle:'Robin',last:'Rivera',email:'sam@example.org',country:'India',city:'Hyderabad',education:[{major:'Electrical Engineering',degree:'B.Tech'}]},
    prefs:{inline:true,preselectPrivacy:true,provider:'codex',joinMiddle:true,quick:true,aiOnFill:true,disabled:[],context:'selected'},
    resumes:[],stories:[{id:'P1',title:'Python project',tags:['Python'],text:'I built a Python tool.'}],memory:[],queue:[]
  }));
  const tab=context.pages()[0]||await context.newPage();
  let markup='',seq=0;
  await tab.route('**/*',route=>route.request().isNavigationRequest()?route.fulfill({contentType:'text/html',body:markup}):route.abort());
  const harness=await context.newPage();await harness.goto(base+'/panel.html');
  await harness.evaluate(()=>{
    globalThis.calls=[];
    SAWrite.generate=async req=>{
      if(req.prompt.startsWith('Classify an anonymous major')){
        calls.push({menu:true});
        return SAWrite.parse(JSON.stringify({answers:[{id:'engineering',text:'O1',sources:[]}]}),req);
      }
      const input=JSON.parse(req.prompt.split('\n').at(-1));
      calls.push(input);
      if(calls.length===2&&globalThis.editDuringCorrection){
        globalThis.editDuringCorrection=false;
        const [active]=await chrome.tabs.query({active:true,lastFocusedWindow:true});
        await chrome.scripting.executeScript({target:{tabId:active.id},func:()=>{
          const el=document.querySelector('#short');
          el.value='My own answer.';
          el.dispatchEvent(new Event('input',{bubbles:true}));
        }});
      }
      await new Promise(r=>setTimeout(r,160));
      const answers=input.questions.map(q=>{
        const repeated=calls.filter(call=>call.questions?.some(o=>o.question===q.question)).length>1;
        const text=q.question.includes('mistake')?'I used Rust.':
          q.question.includes('Python')&&!repeated?'I built a Python tool that helped me check the results of my experiments.':'I built a Python tool.';
        return {id:q.id,text,sources:['P1']};
      });
      return SAWrite.parse(JSON.stringify({answers}),req);
    };
  });
  const failures=[];
  async function check(name,fn){
    if(process.argv[2]&&!name.includes(process.argv[2]))return;
    try{await fn();console.log('PASS',name);}
    catch(error){failures.push(name);console.log('FAILED',name,error.message,await harness.locator('#error').textContent());}
  }
  async function open(body){
    markup='<title>Job Application for Python Engineer at Juniper Labs</title><h1>Python Engineer</h1><form onsubmit="event.preventDefault();window.sent=true">'+body+'<button>Submit application</button></form>';
    await tab.goto('https://practice.invalid/jobs/'+(++seq));await tab.bringToFront();
    await harness.evaluate(()=>{calls.length=0;});
    await sw.evaluate(async()=>{
      const t=(await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0];
      await chrome.storage.session.set({['launch'+t.windowId]:{tabId:t.id,time:Date.now()}});
    });
    await harness.locator('#content').waitFor();
    await tab.waitForTimeout(520);
    await harness.locator('#go:enabled').waitFor();
  }
  await check('required education category without Workday',async()=>{
    await open('<label>Major<select required id=major><option value="">Select</option><option>General Engineering</option><option>Business</option></select></label><label>Why are you interested in this role?<textarea id=essay></textarea></label>');
    assert.equal(await tab.locator('#major').inputValue(),'General Engineering');
    assert.equal(await tab.locator('#essay').inputValue(),'I built a Python tool.');
    assert.equal(await harness.locator('#error').textContent(),'');
  });
  await check('late options and readonly fields',async()=>{
    await open('<label>First name<input id=first></label><label>Country<select id=country><option value="">Select</option></select></label><label>City<input id=city readonly></label>');
    await tab.evaluate(()=>{
      document.querySelector('#country').add(new Option('India','IN'));
      document.querySelector('#city').readOnly=false;
    });
    await tab.waitForTimeout(1100);
    assert.deepEqual(await tab.evaluate(()=>['country','city'].map(k=>document.getElementById(k).value)),['IN','Hyderabad']);
  });
  await check('delayed fields in an open shadow root and same-origin frame',async()=>{
    await open('<label>First name<input id=first></label><div id=box></div><script>document.querySelector("#box").attachShadow({mode:"open"}).innerHTML="<b>Details</b>"</script><iframe id=part srcdoc="<b>More</b>"></iframe>');
    await tab.evaluate(()=>{
      document.querySelector('#box').shadowRoot.innerHTML='<label>City<input id=city></label>';
      document.querySelector('#part').contentDocument.body.innerHTML='<label>Last name<input id=last></label>';
    });
    await tab.waitForTimeout(1100);
    assert.equal(await tab.locator('#city').inputValue(),'Hyderabad');
    assert.equal(await tab.frameLocator('#part').locator('#last').inputValue(),'Rivera');
    await tab.locator('#city').fill('');
    await tab.frameLocator('#part').locator('#last').fill('');
    await tab.waitForTimeout(1800);
    assert.equal(await tab.locator('#city').inputValue(),'');
    assert.equal(await tab.frameLocator('#part').locator('#last').inputValue(),'');
  });
  await check('one correction for only the answer outside the limit',async()=>{
    await open('<label>Describe your experience with Python<textarea id=short maxlength=36></textarea></label><label>Why this role?<textarea id=done></textarea></label>');
    assert.equal(await tab.locator('#short').inputValue(),'I built a Python tool.');
    assert.equal(await tab.locator('#done').inputValue(),'I built a Python tool.');
    assert.deepEqual(await harness.evaluate(()=>calls.map(c=>c.questions.map(q=>q.question))),[['Describe your experience with Python','Why this role?'],['Describe your experience with Python']]);
    assert.equal(await tab.evaluate(()=>!!window.sent),false);
  });
  await check('second oversized answer stays out of the form',async()=>{
    await open('<label>Describe your experience with Python<textarea id=short maxlength=15></textarea></label>');
    assert.equal(await tab.locator('#short').inputValue(),'');
    assert.equal(await harness.evaluate(()=>calls.length),2);
  });
  await check('manual answer during correction wins',async()=>{
    await harness.evaluate(()=>{globalThis.editDuringCorrection=true;});
    await open('<label>Describe your experience with Python<textarea id=short maxlength=36></textarea></label>');
    assert.equal(await harness.evaluate(()=>calls.length),2);
    assert.equal(await tab.locator('#short').inputValue(),'My own answer.');
  });
  await check('question nested in fieldset with a generic response box',async()=>{
    await open('<fieldset><legend>What would you like to work on here?</legend><div><label>Your answer<textarea id=nested></textarea></label></div></fieldset>');
    assert.equal(await tab.locator('#nested').inputValue(),'I built a Python tool.');
  });
  assert.deepEqual(failures,[]);
  assert.deepEqual(errors,[]);
}catch(e){
  for(const p of context.pages())console.log(p.url(),(await p.locator('body').innerText()).slice(0,450),await p.locator('[data-stable-guide] section').allInnerTexts());
  console.log(errors);throw e;
}finally{
  await context.close();
  if(path.dirname(dir)===path.resolve(os.tmpdir())&&path.basename(dir).startsWith('stable-test-'))fs.rmSync(dir,{force:true,recursive:true,maxRetries:3});
}

