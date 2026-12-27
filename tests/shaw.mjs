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
manifest.host_permissions=['https://apply.deshaw.com/*'];
fs.writeFileSync(ext+'/manifest.json',JSON.stringify(manifest));
// Only open shadow roots in this temporary copy for Playwright assertions.
const js=ext+'/inline.js';
fs.writeFileSync(js,fs.readFileSync(js,'utf8').replace("mode:'closed'","mode:'open'"));
const context=await chromium.launchPersistentContext(path.join(dir,'profile'),{
  executablePath:process.env.SAF_BROWSER||'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',headless:true,serviceWorkers:"block",ignoreDefaultArgs:['--disable-extensions'],
  viewport:{width:1220,height:846},args:['--disable-extensions-except='+ext,'--load-extension='+ext,'--disable-background-networking','--no-first-run']
});
const errors=[];
context.setDefaultTimeout(8000);
context.on('page',p=>p.on('pageerror',e=>errors.push(String(e))));
try{
  let [sw]=context.serviceWorkers();if(!sw)sw=await context.waitForEvent('serviceworker',{timeout:8000});
  const base=new URL(sw.url()).origin==='null'?'chrome-extension://'+new URL(sw.url()).host:new URL(sw.url()).origin;
  assert(base.endsWith('napmehfafbmbdpeegmificagapblceal'));

  const url='https://apply.deshaw.com/ApplicationPage1.html?entity=DESCO&source=Website&jobs=5295';
  const fixture=fs.readFileSync('tests/fixtures/shaw.html','utf8');
  const tab=context.pages()[0]||await context.newPage();
  tab.on('pageerror',e=>errors.push(String(e)));
  // Every HTTP(S) request is intercepted, including subresources and redirects.
  await context.route(/^https?:\/\//,r=>{
    const req=r.request();
    if(req.method()==='GET'&&req.isNavigationRequest()&&req.url().split('#')[0]===url)
      return r.fulfill({contentType:'text/html; charset=utf-8',body:fixture});
    return r.abort();
  });
  await tab.goto(pathToFileURL(path.resolve('Try Stable Autofill.html')).href);
  const sample=await tab.evaluate(()=>practice);
  const education={school:'Indian Institute of Technology (Indian School of Mines), Dhanbad',degreeStatus:'Graduated',degree:'Bachelor of Technology',major:'Electrical Engineering',gpa:'8.25',scale:'10',startMonth:'October',gradMonth:'June',gradYear:'2026',startYear:'2022'};
  const jobs=[
    {employer:'Example Labs',title:'Research Engineer',startMonth:'August',startYear:'2026',endMonth:'November',endYear:'2026'},
    {employer:'Sample Robotics',title:'Software Fellow',startMonth:'June',startYear:'2024',endMonth:'December',endYear:'2024'}
  ];
  Object.assign(sample.profile,education,{middle:'Robin',phone:'2025550138',dial:'+91',usSponsor:'Yes',notice:'Immediate',education:[education],jobs,
    awards:'First place in the fictional campus robotics contest.',foreignSponsor:'Yes',sponsorExplanation:'I require UK work visa sponsorship.',
    shawNonCompete:'No',shawRecording:'Yes',shawEmployed:'No',indiaAuthorized:'Yes',country:'India'});
  Object.assign(sample.prefs,{quick:true,attach:true,inline:true,joinMiddle:true,fillGrades:true,aiOnFill:false,autoDraft:false,provider:'local'});
  await sw.evaluate(sample=>chrome.storage.local.set(sample),sample);
  const panel=await context.newPage();await panel.goto(base+'/panel.html');
  const expectedSchool='Indian Institute of Technology - Indian School of Mines Dhanbad - IIT(ISM) - Jharkhand - India';
  const selected=kind=>tab.locator('.Select[data-kind="'+kind+'"] .Select-value-label');
  const checked=name=>tab.locator('[name="'+name+'"]:checked').locator('xpath=ancestor::label').innerText({timeout:1000});
  const settled=()=>panel.waitForFunction(()=>document.querySelector('#time').textContent&&!document.querySelector('#go').disabled,null,{timeout:16000});
  async function start(){
    await tab.bringToFront();
    await sw.evaluate(async()=>{
      const [t]=await chrome.tabs.query({active:true,lastFocusedWindow:true});
      if(!t.url.startsWith('https://apply.deshaw.com/ApplicationPage1.html'))throw Error('Inactive fixture');
      await chrome.storage.session.set({['launch'+t.windowId]:{tabId:t.id,time:Date.now()}});
    });
    await settled();
  }
  await tab.goto(url);await start();
  assert.match(await panel.locator('#title').innerText(),/Quant Systems.*Systems Developer.*London/);
  assert.equal(await tab.locator('#number').inputValue(),'+912025550138');
  assert.equal(await tab.locator('#legalFirstName').inputValue(),'Sam');
  assert.equal(await tab.locator('#legalMiddleName').inputValue(),'Robin');
  assert.equal(await tab.locator('#legalLastName').inputValue(),'Rivera');
  assert.equal(await selected('university').innerText({timeout:2000}),expectedSchool);
  assert.equal(await selected('degree').innerText({timeout:2000}),education.degree);
  assert.equal(await selected('major').innerText({timeout:2000}),education.major);
  assert.equal(await tab.locator('#degree-select-box-0 option:checked').innerText(),'Graduated');
  for(const [name,expected] of Object.entries({startDateMonth:'October',startDateYear:'2022',graduationDateMonth:'June',graduationDateYear:'2026'}))
    assert.equal(await tab.locator('#studyDates [name='+name+'] option:checked').innerText(),expected,name);
  for(const [name,expected] of Object.entries({cumulativeGpaAchieved:'8.25',cumulativeGpaTotal:'10',majorGpaAchieved:'',majorGpaTotal:''}))
    assert.equal(await tab.locator('#'+name+'-0').inputValue(),expected,name);
  assert.equal(await selected('honors').count(),0);
  assert.equal(await tab.locator('#otherAwards').inputValue(),sample.profile.awards);
  assert.equal(await tab.locator('[id=college-wrapper]').count(),1);
  await tab.waitForFunction(()=>document.querySelector('#jobTitle-1')?.value==='Software Fellow');
  for(const [i,entry] of jobs.entries()){
    const group=tab.locator('.employment-history-wrapper').nth(i);
    assert.equal(await group.locator('[name=employerName]').inputValue(),entry.employer);
    assert.equal(await group.locator('[name=jobTitle]').inputValue(),entry.title);
    for(const [name,key] of Object.entries({fromDateMonth:'startMonth',fromDateYear:'startYear',toDateMonth:'endMonth',toDateYear:'endYear'}))
      assert.equal(await group.locator('[name='+name+'] option:checked').innerText(),entry[key],name+' row '+i);
  }
  assert.equal(await checked('sponsorship-required'),'Yes');
  assert.equal(await tab.locator('#firm-sponsorship-req-explanation').inputValue(),sample.profile.sponsorExplanation);
  assert.equal(await checked('consent-to-record'),'Yes, I consent to being recorded');
  assert.equal(await checked('hasFinancialTies'),'No');
  assert.equal(await checked('prev-employed'),'No');
  assert.equal(await checked('employment-availability-undefined'),'Immediately');
  assert.equal(await tab.locator('#Resume').evaluate(e=>e.files[0]?.name),sample.resumes[0].name);
  assert.equal(await tab.locator('#minExpectedSalary').inputValue(),'');
  assert.equal(await tab.locator('#maxExpectedSalary').inputValue(),'');
  assert.equal(await tab.locator('form').getAttribute('data-submitted'),null);
  console.log('D. E. Shaw simulation PASS',await panel.locator('#summary').innerText(),await panel.locator('#time').innerText());
  await tab.locator('#otherAwards').fill('Applicant revision');
  await panel.locator('#go').evaluate(b=>b.click());await tab.waitForTimeout(600);await settled();
  assert.equal(await tab.locator('#otherAwards').inputValue(),'Applicant revision');
  assert.equal(await tab.locator('[id=college-wrapper]').count(),1);
  assert.equal(await tab.locator('.employment-history-wrapper').count(),2);
  assert.equal(await tab.locator('form').getAttribute('data-submitted'),null);
  console.log('D. E. Shaw rerun preserves edits and row counts PASS');
  // Navigate through a blank document so the fragment opens an independent fixture.
  await tab.goto('about:blank');await panel.reload();await tab.goto(url+'#wrong');
  await tab.locator('#add-education-background-btn').click();
  await start();
  assert.deepEqual(await selected('university').allInnerTexts(),[expectedSchool,'']);
  await tab.getByRole('button',{name:'Remove empty record'}).click();
  await tab.waitForFunction(()=>document.querySelectorAll('[id=college-wrapper]').length===1);
  assert.equal(await selected('university').innerText(),expectedSchool);
  await tab.waitForFunction(s=>document.querySelector('.Select[data-kind=university] .Select-value-label')?.textContent===s,expectedSchool);
  assert.equal(await tab.locator('form').getAttribute('data-submitted'),null);
  assert.deepEqual(errors,[]);
  console.log('D. E. Shaw automatic correction and extra education removal PASS');
  await tab.goto('about:blank');await panel.reload();await tab.goto(url+'#bundle');
  await tab.locator('#add-another-employee-btn').click();
  await start();
  assert.equal(await tab.locator('#number').inputValue(),'+912025550138');
  assert.equal(await checked('sponsorship-required'),'Yes');
  assert.match(await tab.locator('#firm-sponsorship-req-explanation').inputValue(),/United States and the United Kingdom/);
  assert.equal(await tab.locator('#employerName-1').inputValue(),jobs[1].employer);
  assert.equal(await tab.locator('#jobTitle-1').inputValue(),jobs[1].title);
  assert.equal(await tab.locator('#minExpectedSalary').inputValue(),'');
  assert.equal(await panel.locator('#payGuide a').count(),4);
  assert.match(await panel.locator('#positions summary').innerText(),/eligibility/);
  console.log('Four roles, two employers, duplicated phone prefix and sponsorship PASS',await panel.locator('#time').innerText());
  for(const id of ['legalFirstName','legalMiddleName','number'])await tab.locator('#'+id).fill('');
  await tab.locator('#otherAwards').fill('Keep this edit');
  await panel.locator('#go').evaluate(b=>b.click());
  await tab.waitForFunction(()=>document.querySelector('#legalFirstName').value==='Sam');
  await settled();
  assert.equal(await tab.locator('#number').inputValue(),'+912025550138');
  assert.equal(await tab.locator('#legalMiddleName').inputValue(),'Robin');
  assert.equal(await tab.locator('#otherAwards').inputValue(),'Keep this edit');
  await tab.locator('#legalMiddleName').fill('R');await tab.locator('#number').fill('2025550138');
  await panel.locator('#go').evaluate(b=>b.click());
  await tab.waitForFunction(()=>document.querySelector('#number').value==='+912025550138');
  await settled();
  assert.equal(await tab.locator('#legalMiddleName').inputValue(),'R');
  await panel.locator('.field').filter({hasText:'Middle Name'}).getByText('Restore').click();
  await tab.waitForFunction(()=>document.querySelector('#legalMiddleName').value==='Robin');
  await settled();
  console.log('Manual rerun, contact restore and preservation of edits PASS');
  await tab.getByRole('button',{name:'View pay guide'}).click();
  await panel.locator('#payGuide input').first().fill('200000');
  await panel.locator('#payGuide input').last().fill('250000');
  await panel.locator('#payGuide button').click();
  await tab.waitForFunction(()=>document.querySelector('#maxExpectedSalary').value==='250000');
  assert.equal(await tab.locator('#minExpectedSalary').inputValue(),'200000');
  assert.equal(await tab.locator('form').getAttribute('data-submitted'),null);
  assert.deepEqual(errors,[]);
  console.log('In-page pay guide and opt-in range fill PASS');
  await panel.close();
  await tab.goto('about:blank');await tab.goto(url+'#bundle');
  await tab.bringToFront();
  const started=Date.now();
  assert(await sw.evaluate(async()=>openFloat((await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0])));
  await tab.waitForFunction(()=>document.querySelector('#jobTitle-1')?.value==='Software Fellow');
  const drawer=tab.frames().find(f=>f.url()===base+'/float.html');
  assert(drawer);
  await drawer.locator('#go:enabled').waitFor();
  const duration=Date.now()-started;
  assert.equal(await checked('sponsorship-required'),'Yes');
  assert.equal(await selected('university').innerText(),expectedSchool);
  assert.equal(await tab.locator('#number').inputValue(),'+912025550138');
  assert.equal(await drawer.locator('#payGuide a').count(),4);
  assert.equal(await tab.locator('#Resume').evaluate(e=>e.files[0]?.name),sample.resumes[0].name);
  await drawer.locator('#minimize').click();
  await tab.getByRole('button',{name:'View pay guide'}).click();
  await drawer.locator('#payGuide input').first().waitFor();
  assert.equal(await tab.locator('#minExpectedSalary').inputValue(),'');
  assert.equal(await tab.locator('form').getAttribute('data-submitted'),null);
  assert.deepEqual(errors,[]);
  console.log('Four-role floating drawer, attachment and inline resume PASS. Activation to settled',duration,'ms');
}catch(e){
  for(const p of context.pages()){
    if(p.url().startsWith('chrome-extension:'))console.log((await p.locator('body').innerText()).slice(0,2100));
    if(p.url().startsWith('https://apply.deshaw.com/'))console.log(await p.evaluate(()=>[
      ...[...document.querySelectorAll('input:not([type=radio]),select,textarea,input:checked')].map(x=>[x.id||x.name,x.tagName==='SELECT'?x.selectedOptions[0]?.textContent:x.value]),
      ...[...document.querySelectorAll('.Select-value-label')].map(e=>e.textContent)
    ]));
  }
  console.log(errors);throw e;
}finally{
  await context.close();
  if(path.dirname(dir)===path.resolve(os.tmpdir())&&path.basename(dir).startsWith('stable-test-'))fs.rmSync(dir,{force:true,recursive:true,maxRetries:3});
}
