// Public read-only smoke check. Never attach a file, submit a form or share applicant data.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(require.resolve('playwright-core',{paths:[process.cwd()]}));
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking']});
try{
 const p=await browser.newPage({serviceWorkers:'block'});p.setDefaultTimeout(9000);
 let filling=false;
 if(process.env.SAF_DEBUG){
  let count=0;p.on('console',m=>{if(m.type()==='error'&&count<5)console.log(m.text().slice(0,190))});
  p.on('requestfailed',r=>{if(count++<5)console.log(new URL(r.url()).hostname,r.failure()?.errorText)});
  p.on('pageerror',e=>console.log(e.message.slice(0,100)));p.on('response',r=>{if(r.status()>=400&&count++<6)console.log(r.status(),new URL(r.url()).pathname.slice(-45))});
 }
 await p.route('**/*',route=>{
   const req=route.request(),u=new URL(req.url());
   const official=/^(?:job-boards\.greenhouse\.io|job-boards\.cdn\.greenhouse\.io|jobs\.ashbyhq\.com|static\.ashbyhq\.com|cdn\.ashbyprd\.com|jobs\.ashbyprd\.com)$/.test(u.hostname);
   if(official&&!filling&&req.method()==='GET'&&!['image','media'].includes(req.resourceType()))return route.continue();
   if(!filling&&req.method()==='POST'&&u.hostname==='jobs.ashbyhq.com'&&u.pathname.includes('graphql')&&/^query\b/.test(req.postDataJSON()?.query||''))return route.continue();
   if(!filling&&['script','fetch','xhr'].includes(req.resourceType())&&process.env.SAF_DEBUG)console.log(req.method(),u.hostname,u.pathname.slice(0,52));
   return route.abort();
 });
 for(const url of process.argv.slice(2)){
   assert.match(url,/^https:\/\/(?:job-boards\.greenhouse\.io|jobs\.ashbyhq\.com)\//);
   await p.goto('about:blank');
   filling=false;
   await p.goto(url,{waitUntil:'domcontentloaded',timeout:32000});
   await p.locator('input:not([type=hidden])').first().waitFor({state:'visible',timeout:15000}).catch(()=>{});
   // A server-rendered Greenhouse page can show fields before the React
   // modules load. Never cut off the read-only assets midway through startup.
   await p.waitForLoadState('load',{timeout:12000});
   await p.waitForLoadState('networkidle',{timeout:10000}).catch(()=>{});
   if(process.env.SAF_DEBUG)console.log(await p.evaluate(()=>({ready:document.readyState,loaded:performance.getEntriesByType('resource').filter(e=>/\.js(\?|$)/.test(e.name)).length})));
   filling=true;
   if(await p.locator('input').count()===0){console.log('No form',p.url(),(await p.locator('body').innerText()).slice(0,100));process.exitCode=1;continue;}
   for(const name of ['rules','education','facts','portal','form'])await p.evaluate(fs.readFileSync('extension/'+name+'.js','utf8'));
   if(process.env.SAF_SHAPE)console.log(await p.evaluate(()=>[...document.querySelectorAll('input[type=radio], input[type=file], [class*="input-yesno"]')].filter(e=>!e.name||document.getElementsByName(e.name)[0]===e).slice(0,9).map(e=>[e.type,e.name.slice(-8),e.getBoundingClientRect().width, e.closest('label')?.textContent.slice(0,35),e.labels?.[0]?.innerText?.slice(0,25),e.parentElement.parentElement.parentElement.className.slice(0,45),e.closest('.ashby-application-form-field-entry')?.innerText.slice(0,75),e.closest('[role=radiogroup]')?.className])));
   if(process.env.SAF_FIELDS)console.log(await p.evaluate(()=>[...document.querySelectorAll('input:not([type=hidden]),textarea,select')].filter(e=>e.getClientRects().length).slice(0,24).map(e=>[e.id.slice(-22),e.type,e.getAttribute('aria-label'),e.getAttribute('placeholder'),e.parentElement.className.slice(0,30),e.parentElement.parentElement.innerText?.slice(0,30)].filter(Boolean).join(' '))));
   const result=await p.evaluate(async()=>{
     document.addEventListener('submit',e=>{e.preventDefault();e.stopImmediatePropagation()},true);
     const profile={experience:'0',education:[{degreeStatus:'Graduated',startMonth:'September',gradMonth:'April',startYear:'2022',gradYear:'2026'}],usSponsor:'Yes',scholar:'https://scholar.google.com/citations?user=example',first:'Sam',middle:'Robin',last:'Rivera',full:'Sam Robin Rivera',email:'fictional@example.org',phone:'5551234567',dial:'+91',country:'India',linkedin:'https://www.linkedin.com/in/example',portfolio:'https://example.org',github:'https://github.com/example'};
     const s=await SAForm.action({op:'scan'}),items=[];
     for(const f of s.rows){
       const data={profile,prefs:{selfID:{gender:'Male'}},stories:[{text:'Tested Qwen models and LLMs.'}]};
       const a=SAPortal.match(f,data,s)||SAEducation.match(f,data)||(SAFacts.selection(f,data.prefs)?{...SAFacts.selection(f,data.prefs),kind:'fact'}:SARules.match(f,profile));
       if(f.empty&&a.kind==='fact'&&['first','last','full','email','linkedin','portfolio','github','phone','dial','scholar','sponsorship','publicLinks','experience','llmExperience','identity','startYear','gradYear','gradMonth','startMonth'].includes(a.key))
         items.push({id:f.id,signature:f.signature,key:a.key,value:a.value});
     }
     const final=await SAForm.action({op:'fill',document:s.id,context:s.job,items});
     return {policy:s.policy.mode,title:s.job.title,company:s.job.company,location:s.job.location,questions:s.rows.length,likely:s.likely,fields:items.map(i=>[i.key,final.results[i.id]]),labels:s.rows.filter(f=>!items.some(i=>i.id===f.id)).slice(0,12).map(f=>f.label.slice(0,128)),ms:final.elapsed};
   });
   console.log(result);
   if(url.includes('flowtraders/')||url.includes('redwoodresearch/'))assert.equal(result.policy,'blocked');
   for(const [key,status] of result.fields)assert(['Filled','Selection made'].includes(status),key+' '+status);
   const expected=url.includes('flowtraders/')?['startMonth','gradMonth','startYear','gradYear','dial','sponsorship']:url.includes('mistral.ai/')?['experience','llmExperience','identity']:url.includes('redwoodresearch/')?['publicLinks']:[];
   for(const key of expected)assert(result.fields.some(([k])=>k===key),'Missing '+key);
   assert(result.likely&&result.fields.some(([k,s])=>k==='email'&&s==='Filled')&&result.fields.some(([k,s])=>['first','full'].includes(k)&&s==='Filled'));
 }
}finally{await browser.close();}

