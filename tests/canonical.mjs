// Opt-in end-to-end smoke of the production form engine. Disposable Chrome,
// fictional contact details & practice PDF, no submission or third-party assets.
import {createRequire} from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const require=createRequire(import.meta.url);
const {chromium}=require(require.resolve('playwright-core',{paths:[process.cwd()]}));
const integrated=process.env.SAF_PANEL==='1';
const tmp=integrated?fs.mkdtempSync(path.join(os.tmpdir(),'stable-greenhouse-')):null;
async function withPanel(){
 const ext=path.join(tmp,'extension');
 fs.cpSync('extension',ext,{recursive:true});
 // Expose cards only in the disposable extension for Playwright assertions.
 const inline=path.join(ext,'inline.js');
 fs.writeFileSync(inline,fs.readFileSync(inline,'utf8').replace("mode:'closed'","mode:'open'"));
 assert.deepEqual(JSON.parse(fs.readFileSync(ext+'/seed.json')), {});
 const manifest=JSON.parse(fs.readFileSync(ext+'/manifest.json'));
 manifest.host_permissions=['https://job-boards.greenhouse.io/*'];
 fs.writeFileSync(ext+'/manifest.json',JSON.stringify(manifest));
 return chromium.launchPersistentContext(path.join(tmp,'profile'),{channel:'msedge',headless:true,serviceWorkers:'block',
   ignoreDefaultArgs:['--disable-extensions'],args:['--disable-extensions-except='+ext,'--load-extension='+ext,'--disable-background-networking']});
}
const browser=integrated?await withPanel():await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking']});
try{
 const page=integrated?browser.pages()[0]||await browser.newPage():await browser.newPage({serviceWorkers:'block'});
 page.setDefaultTimeout(10000);
 await page.goto(pathToFileURL(path.resolve('Try Stable Autofill.html')).href);
 const sample=await page.evaluate(()=>practice);
 Object.assign(sample.profile,{dial:'+91',portfolio:'https://example.org',degree:'Bachelor of Technology',major:'Electrical Engineering',school:process.env.SAF_TEST_SCHOOL||'Stanford University'});
 const url='https://job-boards.greenhouse.io/canonical/jobs/6707669';
 let started=false;
 const blocked=new Set();
 await page.route('**/*',async route=>{
   const r=route.request(), u=new URL(r.url()),kind=r.resourceType();
   if(process.env.SAF_DEBUG&&started&&['xhr','fetch'].includes(kind))console.log('route',r.method(),u.hostname);
   const allowed=u.hostname==='job-boards.cdn.greenhouse.io'&&u.pathname.startsWith('/locales/')||u.href===url&&!started&&kind==='document'||['script','stylesheet','font'].includes(kind)&&['job-boards.cdn.greenhouse.io','job-boards.greenhouse.io'].includes(u.hostname);
   const lookup= ['boards.greenhouse.io','job-boards.greenhouse.io'].includes(u.hostname)&&['fetch','xhr'].includes(kind)&&/schools?|degrees?|disciplines?|educations?/i.test(u.pathname);
   if(u.hostname==='boards.greenhouse.io'&&u.pathname==='/uncacheable_attributes/presigned_fields'&&r.method()==='GET')return route.continue();
   if(r.method()==='POST'&&/\.amazonaws\.com$/.test(u.hostname))return route.fulfill({status:204,headers:{'access-control-allow-origin':'https://job-boards.greenhouse.io'}});
   if(u.protocol==='https:'&&r.method()==='GET'&&(allowed||lookup))return route.continue();
   if(['xhr','fetch','script'].includes(kind))blocked.add(kind+' '+u.hostname+u.pathname.slice(0,80));
   return route.abort();
 });
 const fileReady=page.waitForResponse(r=>new URL(r.url()).pathname==='/uncacheable_attributes/presigned_fields',{timeout:18000}).catch(()=>null);
 await page.goto(url,{waitUntil:'domcontentloaded',timeout:35000});
 await page.locator('form #country').waitFor();
 await page.locator('form #phone.iti__tel-input').waitFor({timeout:9000}).catch(()=>console.log('Hydration check', [...blocked].slice(0,6)));
 const prep=await fileReady;if(prep){await prep.finished();console.log('Upload readiness',prep.status());}
 started=true;
 // A route.fulfill response skips Chromium's XHR upload progress events. Supply
 // the final progress event on the intercepted fixture transport only.
 await page.evaluate(()=>{
   const open=XMLHttpRequest.prototype.open;
   XMLHttpRequest.prototype.open=function(method,url,...args){
     if(method.toUpperCase()==='POST'&&new URL(url,location.href).hostname.endsWith('.amazonaws.com')){
       this.addEventListener('loadstart',()=>setTimeout(()=>this.upload.dispatchEvent(new ProgressEvent('progress',{lengthComputable:true,loaded:1,total:1})),0));
     }
     return open.call(this,method,url,...args);
   };
 });
 await page.evaluate(()=>document.addEventListener('submit',e=>{e.preventDefault();e.stopImmediatePropagation()},true));
 if(process.env.SAF_CATALOG){
   for(const id of ['question_54880912','question_54880917','question_54880907','question_54880908','question_54880909','question_54880915','question_55414238','question_65136745[]','question_65136763','gender','hispanic_ethnicity','veteran_status','disability_status']){
     const control=page.locator('input[id="'+id+'"]');
     await control.click();
     const choices=await page.locator('.select__option').allInnerTexts();
     console.log(id,choices.length>20?choices.filter(x=>/india|asian|decline|not to/i.test(x)):choices);
     await control.press('Escape');await control.blur();
   }
 }
 if(integrated){
   const sw=browser.serviceWorkers()[0]||await browser.waitForEvent('serviceworker',{timeout:6000});
   const panel=await browser.newPage();
   panel.setDefaultTimeout(15000);
   Object.assign(sample.profile,{middle:'Robin',gpa:'8.25',scale:'10'});
   sample.prefs={...sample.prefs,quick:true,attach:true,provider:'codex',schoolFallback:true,fillSelfID:true,fillGrades:true,
     factNotes:{languages:'Python · sample pipeline · 2025',linux:'Linux · test VM',school:'Example examination · 2020'},
     selfID:{gender:'Male',race:'Asian',nationality:'Indian',veteran:'I am not a protected veteran',hispanic:'No',disability:'No, I do not have a disability and have not had one in the past'}};
   Object.assign(sample.prefs,{inline:true,preselectPrivacy:true,aiOnFill:true,joinMiddle:true,fillInterests:true,interestReasons:{Server:'Backend tools',Performance:'Optimizing code',Cloud:'Deployment',Embedded:'Hardware projects'},interests:['Cloud','Performance','Embedded','Server'],schoolAnswers:{travel:'Yes',employers:'1',schoolEvidence:'Class XII · BOARD · 90%\nClass X · BOARD · 88%'}});
   const limited=process.env.SAF_LIMITED==='1';
   if(limited){delete sample.prefs.selfID.hispanic;delete sample.prefs.selfID.disability;}
   await sw.evaluate(sample=>chrome.storage.local.set(sample),sample);
   await panel.goto('chrome-extension://'+new URL(sw.url()).host+'/panel.html');
   await page.bringToFront();
   await sw.evaluate(async()=>{
     const [t]=await chrome.tabs.query({active:true,lastFocusedWindow:true});
     if(!t?.url?.startsWith('https://job-boards.greenhouse.io/canonical/jobs/6707669'))throw Error('Wrong tab');
     await chrome.storage.session.set({['launch'+t.windowId]:{tabId:t.id,time:Date.now()}});
   });
   await panel.waitForFunction(()=>document.querySelector('#time').textContent&&!document.querySelector('#go').disabled);
   const summary=async()=>console.log(await panel.locator('#summary').innerText(),await panel.locator('#time').innerText(),await panel.locator('#review summary').allInnerTexts(),await panel.locator('#rules').innerText());
   await summary();
   assert(await panel.locator('#fillAI').isHidden());
   assert(await panel.locator('#draft').isDisabled());
   assert.equal(await page.locator('.file-upload__filename').innerText(),sample.resumes[0].name);
   assert.equal(await page.locator('.phone-input .select__single-value').innerText(),'+91');
   const select=async id=>page.locator('#'+id).evaluate(e=>e.closest('.select__value-container').innerText);
   assert.equal(await select('question_54880916'),'India');
   assert.equal(await select('school--0'),process.env.SAF_EXPECT_SCHOOL||sample.profile.school);
   assert.match(await select('degree--0'),/Bachelor/);
   assert.equal(await select('discipline--0'),'Electrical Engineering');
   console.log('Selected',await page.locator('form .select__single-value,form .select__multi-value__label').allInnerTexts());
   assert.equal(await select('gender'),'Male');
   assert.equal(await select('question_55414238'),'Male');
   assert.equal(await select('question_65136763'),'Asian');
   assert.equal(await select('hispanic_ethnicity'),limited?'Select...':'No');
   if(!limited)assert.equal(await select('race'),'Asian');
   assert.equal(await select('veteran_status'),sample.prefs.selfID.veteran);
   assert.equal(await select('disability_status'),limited?'Select...':sample.prefs.selfID.disability);
   assert.equal(await page.locator('form .select__multi-value__label').first().innerText(),'Indian');
   assert.equal(await page.locator('#question_54880910').inputValue(),'8.25/10');
   console.log('Details',await page.locator('#first_name').inputValue(),await page.locator('fieldset.checkbox input:checked').count(),await select('question_54880912'),await select('question_54880915'),await page.locator('#question_54880911').inputValue());
   assert.equal(await page.locator('#first_name').inputValue(),'Sam Robin');
   assert.equal(await page.locator('#last_name').inputValue(),'Rivera');
   assert.equal(await page.locator('#question_54880911').inputValue(),sample.prefs.schoolAnswers.schoolEvidence);
   assert.equal(await select('question_54880912'),'Yes');
   assert.equal(await select('question_54880915'),'1');
   assert.equal(await page.locator('fieldset.checkbox input:checked').count(),4);
   await page.locator('[data-stable-guide]').first().waitFor();
   if(process.env.SAF_PREVIEW){
     await page.setViewportSize({width:820,height:925});
     await page.waitForTimeout(300);
     await page.locator('#question_54881950').evaluate(e=>window.scrollTo({top:e.getBoundingClientRect().top+window.scrollY-94,behavior:'instant'}));
     await page.screenshot({path:'docs/images/inline.png'});
   }
   assert.equal(await page.locator('#question_66921562').inputValue(),'');
   assert.equal(await select('question_54880908'),'Select...');
   assert.equal(await select('question_54880909'),'Select...');
   assert.equal(await select('question_54880917'),'Select...');
   await panel.locator('#showFacts').evaluate(b=>b.click());
   await panel.waitForFunction(()=>document.querySelector('#references details[open]'));
   assert(await panel.locator('#writerTools').isHidden());
   assert.match(await panel.locator('#references').textContent(),/sample pipeline/);
   assert.match(await panel.locator('#references').textContent(),/Linux · test VM/);
   assert.match(await panel.locator('#references').textContent(),/Example examination/);
   await page.waitForFunction(()=>document.activeElement.id==='question_54881950');
   if(process.env.SAF_PREVIEW){
     await panel.setViewportSize({width:398,height:880});await panel.evaluate(()=>window.scrollTo(0,0));
     await panel.screenshot({path:'docs/images/my-facts.png'});
   }
   assert.equal(await select('question_54880907'),'Select...');
   assert.equal(await page.locator('form textarea').first().inputValue(),'');
   await page.getByText('Privacy notice · your confirmation').waitFor();
   await page.getByText('Personal declaration').waitFor();
   assert.equal(await page.getByRole('button',{name:'Check grammar'}).count(),0);
   // Only exercise the confirmation on the disposable, write-blocked fixture.
   await page.getByRole('button',{name:'I’ve read and agree to both'}).click();
   await page.waitForFunction(()=>document.getElementById('question_54880917').closest('.select__value-container').innerText.includes('Acknowledge/Confirm'));
   assert.equal(await select('question_54880907'),'Select...');
   console.log('Integrated panel PASS');
 }else{
 for(const file of ['rules','form'])await page.evaluate(fs.readFileSync('extension/'+file+'.js','utf8'));
 if(process.env.SAF_DEBUG){
   await page.locator('#degree--0').click();
   await page.locator('.select__option').first().waitFor();
   console.log('Degrees',await page.locator('.select__option').allInnerTexts());
   await page.locator('#degree--0').press('Escape');
   await page.locator('#degree--0').blur();
   if(process.env.SAF_SCHOOL_LOOKUP){
     const inp=page.locator('#school--0');
     await inp.click();await inp.fill(process.env.SAF_SCHOOL_LOOKUP);
     await page.waitForTimeout(1600);
     console.log('Lookup', (await page.locator('.select__option').allInnerTexts()).slice(0,24),await inp.evaluate(e=>e.closest('.select__container').innerText.slice(-130)));
     await inp.press('Escape');await inp.blur();
   }
 }
 if(process.env.SAF_DEBUG)page.on('console',m=>{if(m.type()==='error')console.log('browser',m.text().replace(/https?:\/\/\S+/g,'[url]').slice(0,130))});
 const result=await page.evaluate(async sample=>{
   const s=await SAForm.action({op:'scan'}), plan=[];
   for(const f of s.rows){
     const m=SARules.match(f,sample.profile);
     if(!f.empty)continue;
     if(m.kind==='fact')plan.push({id:f.id,signature:f.signature,key:m.key,value:m.value,schoolFallback:true});
     if(m.kind==='resume')plan.push({id:f.id,signature:f.signature,key:m.key,doc:sample.resumes[0]});
   }
   const a=await SAForm.action({op:'fill',document:s.id,items:plan});
   for(let i=0;i<30&&document.querySelector('.file-upload__progressbar');i++)await new Promise(r=>setTimeout(r,100));
   const final=await SAForm.action({op:'scan'});
   const retry=await SAForm.action({op:'fill',document:s.id,items:plan});
   const status=()=>final.rows.map(f=>[f.label.slice(0,20),f.required?'*':'-',f.empty?'empty':'done',a.results[f.id]||'-'].join(' '));
   const chosen=id=>document.getElementById(id)?.closest('.select__value-container')?.innerText;
   return {status:status(),repeats:Object.values(retry.results).filter(x=>['Filled','Selection made','Selected locally'].includes(x)).length,ms:a.elapsed,required:final.rows.filter(r=>r.required).length,restricted:!!s.restriction,code:chosen('country'),national:document.querySelector('#phone').value.replace(/\D/g,'').length,degree:chosen('degree--0'),major:chosen('discipline--0'),school:chosen('school--0'),location:chosen('question_54880916'),upload:document.querySelector('.file-upload')?.innerText.slice(-160),file:document.querySelector('.file-upload__filename')?.innerText,essays:[...document.querySelectorAll('textarea')].some(e=>e.value)};
 },sample);
 console.log({...result,status:result.status.filter(x=>!x.endsWith(' -'))});
 assert.equal(result.repeats,0);assert.equal(result.required,18);assert(result.restricted);assert(!result.essays);assert.equal(result.code,'+91');assert.equal(result.national,10);
 assert.equal(result.school,process.env.SAF_EXPECT_SCHOOL||sample.profile.school);assert.equal(result.file,sample.resumes[0].name);assert.equal(result.location,'India');assert.equal(result.major,'Electrical Engineering');assert.match(result.degree,/bachelor/i);
 }
}finally{
 await browser.close();
 if(tmp&&path.dirname(tmp)===path.resolve(os.tmpdir())&&path.basename(tmp).startsWith('stable-greenhouse-'))fs.rmSync(tmp,{recursive:true,force:true,maxRetries:4});
}
