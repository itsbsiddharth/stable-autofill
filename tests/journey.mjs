// Test the real floating extension frame within a local mock application.
import fs from 'node:fs';
import {saved,questions,accuracy,pass} from './screening-data.mjs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(require.resolve('playwright-core',{paths:[process.cwd()]}));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'stable-journey-'));
const ext=path.join(dir,'extension');
let context;
try{
  fs.cpSync('extension',ext,{recursive:true});
  assert.deepEqual(JSON.parse(fs.readFileSync(ext+'/seed.json')),{});
  const manifest=JSON.parse(fs.readFileSync(ext+'/manifest.json'));
  assert(!manifest.host_permissions);
  manifest.host_permissions=['https://*.myworkdayjobs.com/*','https://accounts.google.com/*'];
  delete manifest.optional_host_permissions;
  fs.writeFileSync(ext+'/manifest.json',JSON.stringify(manifest));
  for(const file of ['inline.js','dock.js','floating.js']){
    const p=path.join(ext,file);
    fs.writeFileSync(p,fs.readFileSync(p,'utf8').replace("mode:'closed'","mode:'open'"));
  }
  // Page 'pageerror' misses failures in Chrome's isolated extension world.
  // Surface observer failures in the disposable fixture without touching production.
  // Model the browser's autofill pseudo-class only in this isolated fixture.
  const wdScript=path.join(ext,'workday.js');
  fs.writeFileSync(wdScript,fs.readFileSync(wdScript,'utf8').replaceAll("matches(':autofill')","matches('[data-browser-saved]')"));
  const formScript=path.join(ext,'form.js');
  const source=fs.readFileSync(formScript,'utf8');
  assert(source.includes('new MutationObserver('));
  fs.writeFileSync(formScript,source.replaceAll('new MutationObserver(',`new (class extends MutationObserver {
    constructor(fn){super((...args)=>{try{fn(...args)}catch(e){document.documentElement.dataset.observerFailure=e.message;}})}
  })(`));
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
  const profile={indiaAuthorized:'Yes',screenEmployee:'No',screenOtherWork:'No',first:'Sam',last:'Example',email:'sam@example.org',country:'India',phone:'9999901234',dial:'+91',foreignSponsor:'Yes',usSponsor:'No',indiaSponsor:'No',
    portfolio:'https://example.org/',x:'https://x.com/example',
    education:[{school:'IIT (ISM) Dhanbad',degree:'Bachelor of Technology',major:'Electrical Engineering',gradYear:'2026'}]};
  await sw.evaluate(profile=>chrome.storage.local.set({profile,
    prefs:{workdayRun:true,workdayTerms:true,inline:true,provider:'local',quick:true,disabled:[],attach:true,fillSelfID:true,selfID:{gender:'Male',race:'Asian',ukEthnicity:'Asian - Indian (United Kingdom)',nationality:'Indian'}},
    resumes:[{id:'ai',label:'AI',name:'ai.pdf',data:btoa('%PDF-1.5 Example')}],stories:[],memory:[],queue:[]
  }),profile);
  const job='https://practice.wd103.myworkdayjobs.com/en-US/Practice/job/Chennai%2C-India/Example-Engineer_2641067';
  const apply=job+'/apply/applyManually';
  let html,reads=0,external=0;
  const role={jobPostingInfo:{title:'Graduate Software Engineer',jobReqId:'2641067',location:'Chennai, India',jobDescription:'<p>Build a database engine with C++ and Python for optical inspection.</p>',canApply:true},hiringOrganization:{name:'Fixture Company'}};
  await context.route(/^https?:/,r=>{
    const req=r.request(),url=req.url();
    if(req.method()==='GET'&&url.startsWith(job)&&req.isNavigationRequest())return r.fulfill({contentType:'text/html',body:'<title>Careers</title>'+html});
    if(url===job.replace('en-US/Practice','wday/cxs/practice/Practice')){
      reads++;return r.fulfill({json:role});
    }
    if(req.method()!=='GET')external++;
    return r.abort();
  });
  const frame=tab.frameLocator('iframe[title="Stable Autofill"]');
  const activate=()=>sw.evaluate(async()=>openFloat((await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0]));
  const launch=async(body,url=apply)=>{
    // End the preceding fixture before clearing its continuation. Otherwise
    // its in-flight save can re-arm the next fixture and toggle the drawer.
    if(tab.url()!=='about:blank')await tab.goto('about:blank');
    await sw.evaluate(async()=>chrome.storage.session.remove('wdRun'+(await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0].id));
    html=body;await tab.goto(url);assert(await activate());
    await frame.locator('#journey').waitFor({timeout:6000});
  };
  const next='<button type=button data-automation-id=bottom-navigation-next-button>Save and Continue</button>';
  const step=(name,body)=>'<div data-automation-id=progressBarActiveStep>'+name+'</div><form onsubmit="window.bad=true;return false">'+body+next+'</form>';
  const first=step('My Information','<label>Given Name(s)*<input required id=first></label><label>Family Name*<input required id=last></label><label>Country<select id=country required><option value="">Select One</option><option>India</option></select></label>');
  const questions=step('Application Questions','<div data-automation-id="formField-section"><label for="rights">Are you authorized to work in the country where this job is located?</label><span data-automation-id=requiredIndicator>*</span><select id=rights><option value="">Select One</option><option>Yes</option><option>No</option></select></div><label>Will you require sponsorship now or in the future?<select required id=sponsor><option value="">Select One</option><option>Yes</option><option>No</option></select></label>');
  const disclosure=step('Voluntary Disclosures','<label><input type=checkbox required id=terms>I have read and agree to the terms and conditions</label><label><input type=checkbox id=marketing>Send me job alerts</label>');
  const review='<h2>Review</h2><button data-automation-id=bottom-navigation-next-button onclick="window.bad=true">Submit</button>';
  const detail=async()=>console.log(await frame.locator('body').innerText({timeout:1000}).catch(()=>''),(await tab.locator('body').innerText()).slice(0,230));
  try{
    await launch('<main><h2>Sign In</h2><button type=button onclick="window.google=(window.google||0)+1">Sign in with Google</button><button type=button>Sign in with email</button></main>');
    await tab.waitForFunction(()=>window.google===1,null,{timeout:6500});
    await tab.evaluate(x=>document.querySelector('main').innerHTML=x,first.replace('id=last','id=last value="Manual"').replace('<form','<aside role=alert>Missing given name</aside><form').replace('id=first','id=first oninput="document.querySelector(\'aside\')?.remove()"'));
    await tab.waitForFunction(()=>document.querySelector('#first')?.value==='Sam',null,{timeout:6500});
    assert.equal(await tab.inputValue('#last'),'Manual');
    assert.equal(await tab.evaluate(()=>window.google),1);
    console.log('Google-only sign-in and recovery with existing manual fields PASS');
    await launch('<main>'+step('Application Questions 1 of 2','<label>Given Name(s)*<input required></label>').replace('data-automation-id=bottom-navigation-next-button','onclick="this.closest(\'main\').innerHTML=\'<h2>Review</h2>\'"')+'</main>');
    await frame.getByText(/Ready for your review/).waitFor();
    const twitter=value=>step('My Experience',`<div data-automation-id="formField-twitter">
      <label for="socialNetworkUrl">Please provide your Twitter handle:</label>
      <input id="socialNetworkUrl" value="${value}" oninput="if(this.value==='https://twitter.com/example')this.nextElementSibling.remove()">
      <span>Invalid Twitter username</span></div>`);
    await launch(twitter('https://x.com/another'));
    await sw.evaluate(async()=>{
      const [tab]=await chrome.tabs.query({active:true,lastFocusedWindow:true});
      await chrome.scripting.executeScript({target:{tabId:tab.id},func:mountFloating,args:[true]});
    });
    await frame.locator('#summary').filter({hasText:'1 invalid'}).waitFor();
    await frame.locator('#wdControl').filter({hasText:'Resume'}).waitFor();
    assert.equal(await tab.inputValue('#socialNetworkUrl'),'https://x.com/another');
    await launch(twitter('https://x.com/example'));
    await tab.waitForFunction(()=>document.querySelector('#socialNetworkUrl')?.value==='https://twitter.com/example');
    console.log('Twitter validation, matching profile repair and protection of another handle PASS');
    const chooser='https://accounts.google.com/v3/signin/accountchooser?'+new URLSearchParams({redirect_uri:'https://wd103-identity.myworkday.com/wday/authgwy/upc/oidc/rp/callback',state:'practice:fake',client_id:'test.apps.googleusercontent.com',scope:'openid email'});
    await sw.evaluate(()=>chrome.storage.local.set({wdGoogle:true}));
    await tab.route('https://accounts.google.com/**',r=>{
      html=first;
      return r.fulfill({contentType:'text/html',body:'<div role=link data-identifier="other@example.org">other@example.org</div><div role=link data-identifier="sam@example.org" onclick="location.href=\''+apply+'\'">sam@example.org</div>'});
    });
    await launch('<button type=button onclick="location.href=\''+chooser+'\'">Sign in with Google</button><button type=button>Sign in with email</button>');
    await tab.waitForFunction(()=>document.querySelector('#first')?.value==='Sam',null,{timeout:10000});
    assert.equal(tab.url(),apply);
    console.log('Mock Google redirect, exact account and automatic return to Workday PASS');
    const readsBeforePosting=reads;
    const stages=[first,questions,disclosure,review];
    await launch('<main><button type=button data-automation-id=jobPostingApplyButton>Apply</button></main><script>const steps='+JSON.stringify(stages)+';window.answers=[];let i=0;const main=document.querySelector("main");document.onclick=ev=>{if(!ev.target.matches("button"))return;if(ev.target.textContent==="Apply"){main.innerHTML=\'<button type=button data-automation-id=applyManually>Apply Manually</button>\';return;}if(ev.target.textContent==="Apply Manually"){history.pushState({},"",location.pathname+"/apply/applyManually");}else if(ev.target.textContent==="Save and Continue"){answers.push([...main.querySelectorAll("input,select")].map(e=>e.type==="checkbox"?e.checked:e.value));}else {window.bad=true;return;}main.innerHTML=steps[i++];};</script>',job);
    await frame.getByText(/Ready for your review/).waitFor({timeout:12000});
    assert.deepEqual(await tab.evaluate(()=>window.answers),[['Sam','Example','India'],['Yes','No'],[true,false]]);
    assert.equal(await tab.evaluate(()=>window.bad),undefined);
    assert.equal(await frame.locator('#title').textContent(),'Graduate Software Engineer');
    assert.match(await frame.locator('#wdChecks').innerText(),/terms/);
    assert.match(await frame.locator('#description').inputValue(),/optical inspection/);
    assert.equal(reads-readsBeforePosting,1);
    console.log('Posting → Apply manually → My Information → Questions → Disclosures → Review PASS');
    await launch('<form><label>Email Address<input type=email></label><label>Password<input type=password></label><button type=button onclick="window.bad=true">Sign In</button></form>');
    await tab.waitForFunction(()=>document.querySelector("input[type=email]").value==="sam@example.org");
    assert.equal(await tab.evaluate(()=>window.bad),undefined);
    await tab.evaluate(x=>{document.querySelector('form').outerHTML=x;},first);
    await tab.waitForFunction(()=>document.querySelector('#first')?.value==='Sam');
    console.log('Sign-in email filled, missing password left to Chrome, manual login resumes PASS');
    await launch('<form><label>Email<input type=email value="other@example.org"></label><input type=password><button>Sign In</button></form>');
    await frame.getByText(/different email/).waitFor();
    assert.equal(await tab.locator('input[type=email]').inputValue(),'other@example.org');
    await launch('<form><label>Email<input type=email></label><input type=password autocomplete=new-password><input type=password><button>Create Account</button></form>');
    await frame.getByText(/suggested password/).waitFor();
    assert.equal(await tab.locator('input[type=email]').inputValue(),'sam@example.org');
    console.log('Conflicting identity and new-account handoff PASS');
    await launch(`<main><form><input type=email><input type=password autocomplete=new-password><input type=password>
      <div>Already have an account? <button type=button onclick="document.querySelector('main').replaceChildren(document.querySelector('template').content.cloneNode(true))">Sign In</button></div>
      </form></main><template><form onsubmit="event.preventDefault();window.logins=(window.logins||0)+1">
      <input type=email value="sam@example.org"><input type=password data-browser-saved><button type=submit>Sign In</button></form></template>`);
    await tab.waitForFunction(()=>window.logins===1);
    await tab.waitForTimeout(650);
    assert.equal(await tab.evaluate(()=>window.logins),1);
    console.log('Existing sign-in selected and browser-saved password with matching plain email used once PASS');
    await launch('<p>Enter your verification code</p><input autocomplete=one-time-code>');
    await frame.locator('#openMail').waitFor();
    assert.equal(await frame.locator('#review .field').count(),0);
    console.log('Verification handoff PASS');
    await launch(step('Application Questions','<div data-automation-id=formField-question><label for=custom>Which date was agreed?</label><span data-automation-id=requiredIndicator>*</span><input id=custom></div>')+'<script>document.onclick=()=>window.bad=true</script>');
    await frame.getByText(/Check Which date/).waitFor();
    assert.equal(await tab.evaluate(()=>window.bad),undefined);
    await launch(first.replace('Save and Continue','Submit application')+'<script>document.onclick=()=>window.bad=true</script>');
    await frame.getByText(/Ready for your review/).waitFor();
    assert.equal(await tab.evaluate(()=>window.bad),undefined);
    await launch(first.replace('<option>India','<option selected>Canada</option><option>India')+'<script>document.onclick=()=>window.bad=true</script>');
    await frame.getByText(/Check the selected country/).first().waitFor();
    assert.equal(await tab.locator('#country').inputValue(),'Canada');
    assert.equal(await tab.locator('#first').inputValue(),'');
    assert.equal(await tab.evaluate(()=>window.bad),undefined);
    console.log('Conflicting default country paused before entering personal details PASS');
    await launch(first+'<script>document.querySelector("button").onclick=()=>location.href=location.pathname+"?step=review"</script>');
    html=review;
    await tab.waitForURL(/step=review/);
    await frame.getByText(/Ready for your review/).waitFor({timeout:8000});
    assert.equal(await tab.evaluate(()=>window.bad),undefined);
    console.log('Full page reload resumes on the same job and stops at Review PASS');
    await launch(disclosure.replace('Save and Continue','Check manually'));
    await frame.getByText(/No unique next button/).waitFor();
    assert(await tab.locator('#terms').isChecked());
    assert.equal(await tab.locator('[data-stable-guide]').count(),1);
    assert.match(await tab.locator('[data-stable-guide]').evaluate(e=>e.shadowRoot.querySelector('section').innerText),/Read before submitting/);
    console.log('Required agreement preselected with inline reminder PASS');
    if(process.env.SAF_TEST_AI_FILL==='1'){
      await sw.evaluate(async()=>{
        const {prefs}=await chrome.storage.local.get('prefs');
        await chrome.storage.local.set({prefs:{...prefs,provider:'codex',context:'selected',aiOnFill:true},
          stories:[{id:'P1',title:'Python project',text:'I built a Python API to validate invoices and used SQL for reports.'}]});
      });
      const options=['High School','Bachelors of Arts or Science (Bachelors)','Masters of Technology (Masters)'];
      const education=step('My Experience','<div role="group" aria-labelledby="Education-1-panel"><h3 id="Education-1-panel">Education</h3><div data-automation-id="formField-degree"><label for="deg">Degree*</label><button type="button" aria-required="true" aria-haspopup="listbox" id="deg">Select One</button></div></div>');
      await launch('<main>'+education+'</main><script>const b=document.getElementById("deg");b.onkeydown=e=>{if(e.key==="Escape")document.querySelector("ul")?.remove()};b.onclick=()=>{const ul=document.createElement("ul");ul.role="listbox";document.body.append(ul);for(const s of '+JSON.stringify(options)+'){const li=document.createElement("li");li.role="option";li.textContent=s;li.onclick=()=>{b.textContent=s;window.chosen=s;ul.remove()};ul.append(li)}};document.onclick=e=>{if(e.target.textContent==="Save and Continue")document.querySelector("main").innerHTML='+JSON.stringify(review)+'}</script>');
      await frame.getByText(/Ready for your review/).waitFor({timeout:100000});
      assert.equal(await tab.evaluate(()=>window.chosen),options[1]);
      assert.match(await frame.locator('#wdChecks').innerText(),/AI category/);
      assert.equal(await tab.evaluate(()=>window.bad),undefined);
      console.log('Real model selects grouped degree from a blank Workday menu and flags it at Review PASS');
      const essay=step('Application Questions','<label>Describe a Python project you built<textarea required></textarea></label>');
      await launch('<main>'+first+'</main><script>let i=0;document.onclick=ev=>{if(ev.target.textContent!=="Save and Continue")return;const main=document.querySelector("main");if(i++){window.answer=document.querySelector("textarea").value;main.innerHTML='+JSON.stringify(review)+'}else main.innerHTML='+JSON.stringify(essay)+'};</script>');
      await frame.getByText(/Ready for your review/).waitFor({timeout:100000});
      assert.match(await tab.evaluate(()=>window.answer),/Python|API/);
      assert.match(await frame.locator('#wdChecks').innerText(),/Written answers/);
      assert.equal(await tab.evaluate(()=>window.bad),undefined);
      console.log('Automatic real Codex writing on the second Workday step and final Review handoff PASS');
    }
    await sw.evaluate(()=>chrome.storage.local.set({wdLinks:true}));
    html=first.replace('Save and Continue','Check manually');
    await tab.goto(apply+'?fresh=1');
    await tab.waitForFunction(()=>document.getElementById('first').value==='Sam');
    await frame.getByText(/No unique next button/).waitFor();
    console.log('Direct link with test-profile site grant starts without toolbar PASS');
    await sw.evaluate(()=>chrome.storage.local.set({wdLinks:false}));
    html=first;
    await tab.goto(apply+'?disabled=1');
    await tab.waitForTimeout(650);
    assert.equal(await tab.locator('#first').inputValue(),'');
    assert.equal(await tab.locator('iframe[title="Stable Autofill"]').count(),0);
    assert.equal(external,0);
    console.log('Unresolved required, final submit exclusion and no external writes PASS');
  }catch(e){await detail();throw e;}
}finally{
  await context?.close();
  if(path.dirname(dir)===path.resolve(os.tmpdir())&&path.basename(dir).startsWith('stable-journey-'))fs.rmSync(dir,{force:true,recursive:true,maxRetries:3});
}
