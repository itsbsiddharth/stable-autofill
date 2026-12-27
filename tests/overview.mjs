// Offline overview retrieval and verification shortcut. All navigation uses local fixtures.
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
  manifest.host_permissions=['https://jobs.ashbyhq.com/*','https://careers.oracle.com/*'];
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

  const profile={first:'Sam',last:'Rivera',full:'Sam Rivera',email:'sam@example.org',phone:'9000000000',dial:'+91',linkedin:'https://www.linkedin.com/in/example/',
    city:'Hyderabad',country:'India',state:'Telangana',location:'Hyderabad, Telangana, India',screenEmployee:'No',screenOtherWork:'No',screenPwC:'No',screenRelocation:'Yes',screenUSPerson:'No',screenUSOther:'Yes',screenNotice:'Yes',foreignAuthorized:'No',foreignSponsor:'Yes',screenVisa:'Yes',
    jobs:[{title:'Research Fellow',employer:'Example Lab',endYear:'2025'}]};
  await sw.evaluate(profile=>chrome.storage.local.set({profile,prefs:{inline:false,provider:'codex',quick:true,aiOnFill:false,disabled:[],context:'selected',attach:true,preselectPrivacy:true},
    resumes:[{name:'sample.pdf',label:'Software',id:'software',text:'example software',data:btoa('%PDF-1.4 fictional example')}],stories:[],memory:[],queue:[]}),profile);

  const parent='https://jobs.ashbyhq.com/fixture/11111111-1111-1111-1111-111111111111';
  const schema={'@type':'JobPosting',title:'Engineer - Search',hiringOrganization:{name:'Example'},jobLocation:{address:{addressLocality:'Berlin',addressCountry:'Germany'}},description:'<p>Search indexing and query optimization</p>'};
  const oracle='https://careers.oracle.com/en/sites/jobsearch/job/12345/apply/email';
  let overviewCalls=0;
  await context.route(/^https?:/,route=>{
    const url=route.request().url();
    if(url===oracle)return route.fulfill({contentType:'text/html',body:'<title>Engineer - Oracle Careers</title><main><h1>Job application</h1><form><label>Email address<input type=email></label></form></main>'});
    if(url===parent+'/application?private=skip')return route.fulfill({contentType:'text/html',body:'<title>Engineer - Search @ Example</title><h1>Engineer - Search</h1><form><label>First name<input name=first></label><label>Enter the verification code<input autocomplete="one-time-code" id=otp></label><button>Submit application</button></form>'});
    if(url===parent){
      overviewCalls++;
      return route.fulfill({contentType:'text/html',body:'<script type="application/ld+json">'+JSON.stringify(schema)+'</script>'});
    }
    if(url.startsWith('https://mail.google.com/'))return route.fulfill({contentType:'text/html',body:'<h1>Test mailbox</h1>'});
    return route.abort();
  });
  await tab.goto(parent+'/application?private=skip');
  const activate=()=>sw.evaluate(async()=>openFloat((await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0]));
  const frame=tab.frameLocator('iframe[title="Stable Autofill"]');


  await activate();
  await frame.locator('#content').waitFor();
  await frame.locator('#go:enabled').waitFor();
  assert.equal(await frame.locator('#description').inputValue(),'Search indexing and query optimization');
  assert.equal(await frame.locator('#employer').inputValue(),'Example');
  assert.match(await frame.locator('#postingInfo').textContent(),/Berlin, Germany/);
  assert.equal(await tab.locator('#otp').inputValue(),'');
  assert.equal(await frame.locator('#review .field').count(),1);
  assert.equal(overviewCalls,1);
  // Intercept the extension API itself. A new extension-created tab may bypass request routing.
  const button=frame.locator('#openMail');
  await button.evaluate(el=>{chrome.tabs.create=async ({url})=>{el.dataset.requested=url;};});
  await button.click();
  const url=new URL(await button.getAttribute('data-requested'));
  assert.equal(url.origin,'https://mail.google.com');
  assert.equal(url.searchParams.get('authuser'),profile.email);
  assert.match(decodeURIComponent(url.hash),/verification code/);
  console.log('Posting fallback fetched once without query, OTP untouched, filtered Gmail shortcut PASS');
  await tab.goto(oracle);
  await activate();
  await frame.locator('#go:enabled').waitFor();
  await tab.evaluate(()=>{
    document.querySelector('form').innerHTML='<p>The verification code was sent to your email.</p>'+
      Array.from({length:6},(_,i)=>'<input maxlength=1 aria-label="Enter verification code digit '+(i+1)+' of six.">').join('')+
      '<button type=button onclick="window.verified=(window.verified||0)+1">VERIFY</button>';
  });
  await frame.locator('#verifyEmail').waitFor();
  await tab.waitForSelector('input[autocomplete=one-time-code]:focus');
  assert.equal(await tab.locator('input[autocomplete=one-time-code]').count(),1);
  assert.equal(await frame.locator('#review .field').count(),0);
  assert.match(await frame.locator('#summary').textContent(),/Waiting for verification/);
  assert.equal(await tab.evaluate(()=>window.verified),undefined);
  await button.evaluate(el=>{chrome.tabs.create=async ({url})=>{el.dataset.requested=url;};});
  await button.click();
  assert.match(decodeURIComponent(new URL(await button.getAttribute('data-requested')).hash),/from:noreply@oracle\.com/);
  const boxes=tab.locator('input[maxlength="1"]');
  for(let i=0;i<5;i++)await boxes.nth(i).fill('1');
  await tab.waitForTimeout(450);
  assert.equal(await tab.evaluate(()=>window.verified),undefined);
  assert.equal(await tab.locator('input[required]').count(),0);
  await boxes.last().fill('2');
  await tab.waitForFunction(()=>window.verified===1);
  await boxes.last().fill('3');
  await tab.waitForTimeout(450);
  assert.equal(await tab.evaluate(()=>window.verified),1);
  await tab.evaluate(()=>{history.pushState({},'',location.pathname.replace('/email','/profile'));document.querySelector('form').innerHTML='<label>First name<input name=first_name></label><button type=button onclick="window.sent=true">Submit application</button>';});
  await frame.locator('#verifyEmail').waitFor({state:'hidden'});
  await tab.waitForFunction(()=>document.querySelector('input').value==='Sam');
  assert.equal(await tab.evaluate(()=>window.sent),undefined);
  console.log('Oracle in-place verification, first-field browser hint, scoped Gmail fallback and automatic resume PASS');
  await tab.evaluate(()=>{document.querySelector('form').innerHTML='<label>Postal code<input id=post></label><input type=hidden autocomplete=one-time-code>';});
  await tab.waitForTimeout(400);
  assert.equal(await frame.locator('#verifyEmail').isVisible(),false);
  await tab.evaluate(()=>{document.querySelector('form').innerHTML='<label>Confirmation<input name=emailOtp autocomplete=off></label>';});
  await frame.locator('#verifyEmail').waitFor();
  assert.equal(await tab.locator('input').getAttribute('autocomplete'),'off');
  assert.equal(await frame.locator('#review .field').count(),0);
  await tab.evaluate(()=>{document.querySelector('form').innerHTML='<label>First name<input></label>';});
  await frame.locator('#verifyEmail').waitFor({state:'hidden'});
  await tab.evaluate(()=>{
    history.pushState({},'',location.pathname.replace('/profile','/email'));
    document.querySelector('form').innerHTML='<p>Verification code</p>'+'<input maxlength=1 size=1 required>'.repeat(6)+
      '<button type=button onclick="window.manual=(window.manual||0)+1">VERIFY</button>';
  });
  await tab.waitForSelector('input[autocomplete=one-time-code]:focus');
  for(let i=0;i<6;i++)await boxes.nth(i).fill('4');
  await tab.getByRole('button',{name:'VERIFY',exact:true}).click();
  await tab.waitForTimeout(500);
  assert.equal(await tab.evaluate(()=>window.manual),1);
  console.log('Oracle manual Verify cancels delayed click PASS');
  await tab.evaluate(()=>{
    const reset=document.createElement('button');
    reset.type='reset';reset.textContent='Send New Code';
    document.querySelector('form').append(reset);
  });
  const resend=tab.getByRole('button',{name:'Send New Code'});
  await resend.click();
  await tab.waitForSelector('input[autocomplete=one-time-code]:focus');
  for(let i=0;i<6;i++)await boxes.nth(i).fill('5');
  await tab.waitForFunction(()=>window.manual===2);
  await resend.click();
  await tab.evaluate(()=>document.querySelectorAll('input').forEach(el=>el.replaceWith(el.cloneNode())));
  await tab.waitForSelector('input[autocomplete=one-time-code]:focus');
  for(let i=0;i<6;i++)await boxes.nth(i).fill('6');
  await tab.waitForTimeout(550);
  assert.equal(await tab.evaluate(()=>window.manual),3);
  console.log('Oracle resend with reused and replaced inputs PASS');
  console.log('Hidden OTP, postal code and explicit autocomplete opt-out PASS');
}finally{
  await context?.close();
  fs.rmSync(dir,{recursive:true,force:true});
}
