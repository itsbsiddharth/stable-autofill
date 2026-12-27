// Test the real floating extension frame within a local mock application.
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
  // Delay only the fictional classification reply, so a second tab starts before the first returns.
  fs.appendFileSync(path.join(ext,'writing.js'),`
    SAWrite.generate=async req=>{
      const {calls=0}=await chrome.storage.local.get('calls');
      await chrome.storage.local.set({calls:calls+1});
      if(req.prompt.includes('Sample Institute')||req.prompt.includes('sam@example.org'))throw Error('Leaked local values');
      while(!(await chrome.storage.local.get('release')).release)await new Promise(r=>setTimeout(r,40));
      return SAWrite.parse(JSON.stringify({answers:req.fields.map(f=>({id:f.id,text:'school',sources:[]}))}),req);
    };
  `);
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
  context.on('page',p=>p.on('pageerror',e=>console.log('page error',e.message)));
  const sw=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker');
  const base='chrome-extension://'+new URL(sw.url()).host;
  const tab=context.pages()[0]||await context.newPage();
  await sw.evaluate(()=>chrome.storage.local.set({
    profile:{first:'Sam',last:'Rivera',email:'sam@example.org',country:'India',dial:'+91'},
    prefs:{inline:true,provider:'codex',quick:true,aiOnFill:false,disabled:[],context:'selected'},
    resumes:[],stories:[],memory:[],queue:[]
  }));
  await tab.route(/^https?:/,route=>route.request().isNavigationRequest()?route.fulfill({contentType:'text/html',
    body:'<title>Job Application for Software Engineer at Juniper Labs</title><h1>Software Engineer</h1><form><label>First Name<input name=first></label><label>Last Name<input name=last></label><label>Email<input type=email name=email></label><label for=why>Describe your experience with Python</label><textarea id=why></textarea><button>Submit application</button></form>'
  }):route.abort());
  await tab.goto('https://practice.invalid/jobs/22');
  tab.on('pageerror',e=>console.log('Page error',e.message));
  tab.on('console',e=>{if(e.type()==='error')console.log(e.text().slice(0,180))});
  const activate=()=>sw.evaluate(async()=>openFloat((await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0]));
  const frame=tab.frameLocator('iframe[title="Stable Autofill"]');
  try{
    assert(await activate());
    await tab.waitForFunction(()=>document.querySelector('[name=first]').value==='Sam');
    await frame.locator('#go:enabled').waitFor();
    await tab.getByRole('button',{name:'Check grammar'}).waitFor();
    await frame.locator('#style').evaluate(el=>el.value='Keep this style');
    await tab.locator('[name=first]').fill('');
    await tab.getByRole('button',{name:'Collapse Stable Autofill'}).click();
    await tab.getByRole('button',{name:'Show Stable Autofill'}).click();
    assert.equal(await frame.locator('#style').inputValue(),'Keep this style');
    assert.equal(await tab.locator('[name=first]').inputValue(),'');
    await frame.locator('#go').click();
    await tab.waitForFunction(()=>document.querySelector('[name=first]').value==='Sam');
    await frame.locator('#go:enabled').waitFor();
    if(process.env.SAF_SCREENSHOT)await tab.screenshot({path:path.join(os.tmpdir(),'sa-float-test.png')});
    await frame.locator('#swapSide').click();
    await tab.waitForFunction(()=>document.querySelector('[data-stable-drawer]').shadowRoot.querySelector('.left'));
    await frame.locator('#minimize').click();
    await tab.getByRole('button',{name:'Show Stable Autofill'}).waitFor();
    await activate();
    await tab.waitForFunction(()=>document.querySelector('[data-stable-drawer]').shadowRoot.querySelector('.box').getBoundingClientRect().x<11);
    await frame.locator('#dismissFloat').click();
    await tab.locator('[data-stable-drawer]').waitFor({state:'detached'});
    assert.equal(await sw.evaluate(()=>globalThis.opened||0),0);
    assert.equal(await tab.locator('input[name=first]').inputValue(),'Sam');
    console.log('Floating frame, quick fill, collapse, restore, rerun, switch side, toolbar toggle and close PASS');
    await tab.goto('https://practice.invalid/jobs/late');
    await tab.evaluate(()=>{const form=document.querySelector('form');form.remove();setTimeout(()=>document.body.append(form),950);});
    await activate();
    await tab.waitForFunction(()=>document.querySelector('[name=first]')?.value==='Sam');
    await frame.locator('#dismissFloat:enabled').click();
    await tab.locator('[data-stable-drawer]').waitFor({state:'detached'});
    console.log('Late rendering in an initially empty application PASS');
    await tab.goto('https://practice.invalid/jobs/dial');
    await tab.evaluate(()=>{
      document.querySelector('form').insertAdjacentHTML('beforeend','<div class="phone-input"><div class="select-shell"><div class="select__value-container"><label>Country<input id="country" role="combobox" aria-expanded="false" aria-controls="dialList"></label></div></div></div>');
      const input=document.querySelector('#country');
      let tries=0;
      input.onmousedown=()=>{
        if(++tries===1)return;
        input.setAttribute('aria-expanded','true');
        const menu=document.createElement('div');menu.id='dialList';menu.setAttribute('role','listbox');
        menu.innerHTML='<div role="option">India (+91)</div>';
        input.closest('.select-shell').append(menu);
        menu.firstChild.onclick=()=>{
          input.insertAdjacentHTML('beforebegin','<span class="select__single-value">India (+91)</span>');
          input.value='';input.setAttribute('aria-expanded','false');menu.remove();
        };
      };
    });
    await activate();
    await tab.locator('.select__single-value').waitFor();
    await frame.locator('#dismissFloat:enabled').click();
    await tab.locator('[data-stable-drawer]').waitFor({state:'detached'});
    console.log('Dial picker first click ignored, bounded retry PASS');
    // A host-created frame must never initialize the extension.
    await tab.evaluate(src=>{const el=document.createElement('iframe');el.src=src;el.id='fake';document.body.append(el);},base+'/float.html');
    const fake=tab.frameLocator('#fake');
    await fake.locator('body').waitFor();
    await tab.evaluate(()=>document.querySelector('#fake').contentWindow.postMessage({stableTicket:'fake'},'*'));
    await fake.locator('body').waitFor({state:'detached'});
    assert.equal(await tab.locator('[data-stable-drawer]').count(),0);
    await sw.evaluate(async()=>{
      const {profile,prefs}=await chrome.storage.local.get(['profile','prefs']);
      await chrome.storage.local.set({profile:{...profile,education:[{school:'Sample Institute'}]},prefs:{...prefs,aiOnFill:true}});
    });
    const setup=async (t,index)=>{
      await t.route('https://practice.invalid/profile/*',r=>r.fulfill({contentType:'text/html',
        body:'<h1>Candidate Profile</h1><form onsubmit="window.wrong=true;return false"><label>Email<input type=email></label><label>First Name<input id=first></label><label>Which institution awarded your undergraduate degree?<input id=academic></label><button>Submit</button></form>'}));
      await t.goto('https://practice.invalid/profile/'+index);await t.bringToFront();
      assert(await activate());
      await t.waitForFunction(()=>document.querySelector('#first').value==='Sam');
    };
    await setup(tab,1);
    await sw.evaluate(async()=>{for(let i=0;i<70;i++){if((await chrome.storage.local.get('calls')).calls)return;await new Promise(r=>setTimeout(r,50))}throw Error('Classification did not start')});
    const second=await context.newPage();
    await setup(second,2);
    await second.fill('#first','Manual choice');
    await sw.evaluate(()=>chrome.storage.local.set({release:true}));
    for(const t of [tab,second]){
      await t.waitForFunction(()=>document.querySelector('#academic').value==='Sample Institute');
      assert(!await t.evaluate(()=>window.wrong));
    }
    assert.equal(await tab.inputValue('#first'),'Sam');
    assert.equal(await second.inputValue('#first'),'Manual choice');
    assert.equal(await sw.evaluate(async()=>(await chrome.storage.local.get('calls')).calls),1);
    await second.close();await tab.bringToFront();
    console.log('Two tab-bound fills · one model call, current profile reused, manual answer preserved PASS');
    await sw.evaluate(async()=>{
      const {profile,prefs}=await chrome.storage.local.get(['profile','prefs']);
      await chrome.storage.local.set({profile:{...profile,education:[{school:'Updated Institute'}]},prefs:{...prefs,provider:'agy'}});
    });
    await setup(tab,3);
    await tab.waitForFunction(()=>document.querySelector('#academic').value==='Updated Institute');
    assert.equal(await sw.evaluate(async()=>(await chrome.storage.local.get('calls')).calls),1);
    await sw.evaluate(async()=>{
      const {prefs}=await chrome.storage.local.get('prefs');
      await chrome.storage.local.set({prefs:{...prefs,provider:'codex'}});
    });
    console.log('Gemini manual mode reuses classification with updated local value and no model call PASS');
    await sw.evaluate(async()=>{
      const {profile}=await chrome.storage.local.get('profile');
      await chrome.storage.local.set({profile:{...profile,workdaySkills:'Python, C++, SQL, Git',postalStreet:'22 Main',postalStreet2:'Unit 15',postalCode:'123456',phone:'9876543210',city:'Hyderabad',bangaloreRoles:'Yes'}});
    });
    const visitForm=async (title,html,index)=>{
      const url='https://practice.invalid/other/'+index;
      await tab.route(url,r=>r.fulfill({contentType:'text/html',body:'<title>'+title+'</title><h1>'+title+'</h1><form onsubmit="window.wrong=true;return false">'+html+'</form>'}));
      await tab.goto(url);
      assert(await activate());
      await frame.locator('#go:enabled').waitFor();
    };
    const contact='<input id=first placeholder="Enter your first name"><label>2) Last Name (Surname)<input id=last></label><label>What is your personal email address?<input id=email type=email></label><label>Phone<input type=tel id=phone></label><label>Street Address<input id=street></label><label>City<input id=city></label><label>Postal Code<input id=zip></label><button>Send</button>';
    await visitForm('Contact us',contact,1);
    await tab.waitForFunction(()=>document.getElementById('phone').value==='9876543210');
    assert.deepEqual(await tab.locator('input').evaluateAll(nodes=>nodes.map(n=>n.value)),['Sam','Rivera','sam@example.org','9876543210','','','']);
    assert(!await tab.evaluate(()=>window.wrong));
    await visitForm('Billing and checkout',contact,2);
    assert(!await tab.locator('input').evaluateAll(nodes=>nodes.some(n=>n.value)));
    await visitForm('Candidate Profile',contact+'<label>Address line 2<input id=line2></label>',3);
    await tab.waitForFunction(()=>document.getElementById('zip').value==='123456');
    assert.equal(await tab.inputValue('#street'),'22 Main');
    assert.equal(await tab.inputValue('#line2'),'Unit 15');
    assert(!await tab.evaluate(()=>window.wrong));
    console.log('Ordinary contact scope, checkout exclusion and job profile address PASS');
    await visitForm('Job Application',`
      <fieldset><legend>Which programming languages have you used? (Select all that apply)</legend>
      <label><input type=checkbox name=py>Python</label>
      <label><input type=checkbox name=cpp>C++ Programming Language</label>
      <label><input type=checkbox name=java>Java</label></fieldset>
      <label>Technical skills<select multiple id=skills><option>Git</option><option>Go</option><option>SQL</option></select></label>
      <label>Expertise with 5+ years of paid experience<select multiple id=expert><option>Python</option><option>SQL</option></select></label>
      <label>Skills<select multiple id=mine><option selected>Other</option><option>SQL</option></select></label>
      <button>Submit application</button>`,4);
    const selected=()=>tab.evaluate(()=>[...document.querySelectorAll('input:checked,option:checked')].map(n=>n.name||n.value));
    await tab.waitForFunction(()=>document.querySelector('#skills').selectedOptions.length===2);
    assert.deepEqual(await selected(),['py','cpp','Git','SQL','Other']);
    await frame.locator('#undo:enabled').click();
    await tab.waitForFunction(()=>!document.querySelector('#skills').selectedOptions.length);
    assert.deepEqual(await selected(),['Other']);
    assert(!await tab.evaluate(()=>window.wrong));
    console.log('Checkbox skills, native multiple select, unsupported claims, preservation and undo PASS');
    // Simulate an application blocking an embedded panel.
    await tab.goto('https://practice.invalid/jobs/23');
    await tab.evaluate(()=>{const m=document.createElement('meta');m.httpEquiv='Content-Security-Policy';m.content="frame-src 'none'";document.head.append(m);});
    // An extension frame may load even on a restrictive host. Simulate failed startup by
    // removing the frame before its authenticated initialization can complete.
    await tab.evaluate(()=>new MutationObserver(()=>{
      const host=document.querySelector('[data-stable-drawer]');
      host?.shadowRoot?.querySelector('iframe')?.remove();
    }).observe(document.body,{childList:true}));
    assert(await activate());
    await tab.getByRole('button',{name:'Open Stable Autofill in Chrome'}).click();
    await tab.locator('[data-stable-drawer]').waitFor({state:'detached'});
    assert.equal(await sw.evaluate(()=>globalThis.opened||0),1);
    console.log('Untrusted frame rejected and native fallback requested PASS');
  }catch(e){
    console.log(await tab.evaluate(()=>document.querySelector('[data-stable-drawer]')?.shadowRoot?.querySelector('.box')?.className));
    console.log(tab.frames().map(f=>f.url()));
    console.log((await tab.locator('body').innerText()).slice(0,240));
    for(const f of tab.frames().slice(1))console.log((await f.locator('body').innerText({timeout:500}).catch(()=>'' )).slice(0,400));
    throw e;
  }
}finally{
  await context?.close();
  if(path.dirname(dir)===path.resolve(os.tmpdir())&&path.basename(dir).startsWith('stable-float-'))fs.rmSync(dir,{force:true,recursive:true,maxRetries:3});
}
