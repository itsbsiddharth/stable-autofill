// Public Snowflake markup with fictional answers, all form writes blocked.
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
  manifest.host_permissions=['https://jobs.ashbyhq.com/*'];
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
  // Only allow public job data and location search. No analytics, uploads, autosaves or submissions.
  await tab.route('**/*',route=>{
    const r=route.request(),u=new URL(r.url());
    if(r.method()==='GET'&&['document','stylesheet','script','other'].includes(r.resourceType()))return route.continue();
    if(r.method()==='POST'&&u.hostname==='jobs.ashbyhq.com'&&['ApiJobPosting','ApiOrganizationFromHostedJobsPageName','ApiAutocompleteGeoLocation'].includes(r.postDataJSON()?.operationName))return route.continue();
    return route.abort();
  });
  await tab.goto('https://jobs.ashbyhq.com/snowflake/bc74e54d-04d7-4946-9a2c-e2e48f67a251/application',{waitUntil:'domcontentloaded'});
  await tab.locator('#_systemfield_name').waitFor();
  const activate=()=>sw.evaluate(async()=>openFloat((await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0]));
  const frame=tab.frameLocator('iframe[title="Stable Autofill"]');

  // Keep the local input, but don't initiate a real upload.
  await tab.evaluate(()=>document.addEventListener('change',ev=>{if(ev.target.type==='file')ev.stopImmediatePropagation()},true));
  await activate();
  await frame.locator('#content').waitFor();

  await frame.locator('#beforeSubmit').waitFor();
  await frame.locator('#go:enabled').waitFor();
  assert.match(await frame.locator('#summary').textContent(),/15 of 16 answered · 0 required left/);
  assert.equal(await frame.locator('#company').textContent(),'Snowflake');
  assert.equal(await frame.locator('#role').inputValue(),'Software Engineer - Database Search');
  assert.match(await frame.locator('#postingInfo').textContent(),/Berlin, Germany/);
  assert.match(await frame.locator('#description').inputValue(),/database engine/i);
  assert.deepEqual(await frame.locator('#review summary span').allTextContents(),['14 of 14 filled','1 of 2 filled']);
  assert.equal(await tab.locator('input[role=combobox]').inputValue(),profile.location);
  assert.deepEqual(await tab.locator('[aria-pressed=true]').allTextContents(),['Yes','No','No','Yes']);
  const selected=await tab.locator('fieldset input[type=radio]:checked').evaluateAll(rows=>rows.map(e=>e.labels[0].textContent));
  assert.match(selected[0],/citizen of a different country/);
  assert.match(selected[1],/never been employed by PwC/);
  assert.equal(await tab.locator('fieldset input[type=checkbox]:checked').count(),2);
  assert.equal(await frame.locator('#beforeSubmit button').count(),2);
  assert.match(await tab.locator('input[type=text][required]').last().inputValue(),/Research Fellow, Example Lab/);
  await frame.locator('[data-view=write]').click();
  assert.equal(await frame.locator('#answerList button').count(),16);
  assert.equal(await frame.locator('#method').isVisible(),false);
  assert.equal(await frame.locator('#beforeSubmit').isVisible(),true);
  console.log('Ashby live, no submissions or uploads',await frame.locator('#summary').innerText(),await frame.locator('#time').innerText());
  await tab.locator('fieldset input[type=checkbox]').last().uncheck({force:true});
  await frame.locator('#answerRun').click();
  await frame.locator('#go:enabled').waitFor({state:'attached'});
  await tab.waitForTimeout(500);
  assert.equal(await tab.locator('fieldset input[type=checkbox]:checked').count(),1);
  assert.match(await frame.locator('#summary').textContent(),/1 required left/);
  console.log('Manual opt-out preserved on retry');
}finally{
  await context?.close();
  fs.rmSync(dir,{recursive:true,force:true});
}


