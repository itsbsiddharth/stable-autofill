// Test the real floating extension frame within a local mock application.
import fs from 'node:fs';
import {saved,questions,accuracy,pass} from './screening-data.mjs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(require.resolve('playwright-core',{paths:[process.cwd()]}));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'stable-wd-public-'));
const ext=path.join(dir,'extension');
let context;
try{
  fs.cpSync('extension',ext,{recursive:true});
  assert.deepEqual(JSON.parse(fs.readFileSync(ext+'/seed.json')),{});
  const manifest=JSON.parse(fs.readFileSync(ext+'/manifest.json'));
  assert(!manifest.host_permissions);
  manifest.host_permissions=['https://kla.wd1.myworkdayjobs.com/*','https://intel.wd1.myworkdayjobs.com/*'];
  fs.writeFileSync(ext+'/manifest.json',JSON.stringify(manifest));
  for(const file of ['inline.js','dock.js','floating.js']){
    const p=path.join(ext,file);
    fs.writeFileSync(p,fs.readFileSync(p,'utf8').replace("mode:'closed'","mode:'open'"));
  }
  // Page 'pageerror' misses failures in Chrome's isolated extension world.
  // Surface observer failures in the disposable fixture without touching production.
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
  const profile={indiaAuthorized:'Yes',screenEmployee:'No',screenOtherWork:'No',first:'Sam',last:'Example',email:'sam@example.org',country:'India',phone:'9999901234',dial:'+91',foreignSponsor:'Yes',foreignAuthorized:'No',usSponsor:'No',indiaSponsor:'No',
    portfolio:'https://example.org/',x:'https://x.com/example',
    education:[{school:'IIT (ISM) Dhanbad',degree:'Bachelor of Technology',major:'Electrical Engineering',gradYear:'2026'}]};
  await sw.evaluate(profile=>chrome.storage.local.set({profile,
    prefs:{workdayRun:true,workdayTerms:true,inline:true,provider:'local',quick:true,disabled:[],attach:true,fillSelfID:true,selfID:{gender:'Male',race:'Asian',ukEthnicity:'Asian - Indian (United Kingdom)',nationality:'Indian'}},
    resumes:[{id:'ai',label:'AI',name:'ai.pdf',data:btoa('%PDF-1.5 Example')}],stories:[],memory:[],queue:[]
  }),profile);
  const cases=[
    ['https://kla.wd1.myworkdayjobs.com/en-US/UR/job/Chennai%2C-India/Intern---Co-Op-Technical_2641067','KLA','Intern / Co-Op Technical','Chennai','Yes','No'],
    ['https://intel.wd1.myworkdayjobs.com/en-US/External/job/Linux-Kernel-Engineering-Intern_JR0289698','Intel','Linux Kernel Engineering Intern','Poland','No','Yes']
  ];
  const frame=tab.frameLocator('iframe[title="Stable Autofill"]');
  const html='<title>Careers</title><main><h2>Application Questions</h2><div data-automation-id="formField-primaryQuestionnaire"><span data-automation-id="formLabel">Are you legally authorized to work in the country where this job is located?</span><span data-automation-id="requiredIndicator">*</span><div role=radiogroup><label><input type=radio name=rights>Yes</label><label><input type=radio name=rights>No</label></div></div><label>Will you require sponsorship now or in the future?<select id=visa required><option value="">Select One</option><option>Yes</option><option>No</option></select></label></main>';
  let reads=0;
  const replay=process.env.SAF_WD_PUBLIC_FIXTURE?JSON.parse(fs.readFileSync(process.env.SAF_WD_PUBLIC_FIXTURE,'utf8')):null;
  tab.on('response',r=>{if(r.url().includes('/wday/cxs/'))console.log('Public description',r.status(),r.headers()['content-type']);});
  await context.route(/^https?:/,r=>{
    const u=new URL(r.request().url());
    if(r.request().isNavigationRequest())return r.fulfill({contentType:'text/html',body:html});
    if(r.request().method()==='GET'&&u.pathname.startsWith('/wday/cxs/')&&!u.search&&cases.some(([url])=>url.startsWith(u.origin)&&url.endsWith(u.pathname.split('/job/').at(-1)))){
      reads++;
      if(replay)return r.fulfill({json:replay.find(item=>u.pathname.endsWith('_'+item.jobPostingInfo.jobReqId))});
      return r.continue();
    }
    return r.abort();
  });
  for(const [url,brand,title,place,rights,visa] of cases){
    await tab.goto(url+'/apply/applyManually?source=private');
    assert(await sw.evaluate(async()=>openFloat((await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0])));
    await frame.locator('#journey').waitFor();
    await frame.getByText('Resume',{exact:true}).waitFor({timeout:8000}).catch(()=>{});
    console.log(await frame.locator('#postingInfo').textContent(),await frame.locator('#title').textContent(),(await frame.locator('#description').inputValue()).length,await frame.locator('#summary').textContent(),await frame.locator('#wdStatus').textContent());
    assert.equal(await frame.locator('#company').textContent(),brand);
    assert.equal(await frame.locator('#title').textContent(),title);
    assert((await frame.locator('#postingInfo').textContent()).includes(place));
    assert((await frame.locator('#description').inputValue()).length>600);
    assert.match(await frame.locator('#review').innerText(),/2 of 2 filled/);
    assert.equal(await tab.locator('input:checked').evaluate(e=>e.labels[0].textContent),rights);
    assert.equal(await tab.locator('#visa').inputValue(),visa);
  }
  assert.equal(reads,2);
  console.log('Public KLA + Intel job descriptions with local-only screening forms PASS');
}finally{
  await context?.close();
  if(path.dirname(dir)===path.resolve(os.tmpdir())&&path.basename(dir).startsWith('stable-wd-public-'))fs.rmSync(dir,{force:true,recursive:true,maxRetries:3});
}
