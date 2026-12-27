// Test the real floating extension frame within a local mock application.
import fs from 'node:fs';
import {saved,questions,accuracy,pass} from './screening-data.mjs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(require.resolve('playwright-core',{paths:[process.cwd()]}));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'stable-workday-'));
const ext=path.join(dir,'extension');
let context;
try{
  fs.cpSync('extension',ext,{recursive:true});
  assert.deepEqual(JSON.parse(fs.readFileSync(ext+'/seed.json')),{});
  const manifest=JSON.parse(fs.readFileSync(ext+'/manifest.json'));
  assert(!manifest.host_permissions);
  manifest.host_permissions=['https://practice.wd103.myworkdayjobs.com/*','https://intel.wd1.myworkdayjobs.com/*'];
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
  const profile={first:'Sam',last:'Example',email:'sam@example.org',country:'India',phone:'9999901234',dial:'+91',foreignSponsor:'Yes',usSponsor:'No',indiaSponsor:'No',
    portfolio:'https://example.org/',x:'https://x.com/example',
    education:[{school:'IIT (ISM) Dhanbad',degree:'Bachelor of Technology',major:'Electrical Engineering',gradYear:'2026'}]};
  await sw.evaluate(profile=>chrome.storage.local.set({profile,
    prefs:{inline:true,provider:'local',quick:true,disabled:[],attach:true,fillSelfID:true,selfID:{gender:'Male',race:'Asian',ukEthnicity:'Asian - Indian (United Kingdom)',nationality:'Indian'}},
    resumes:[{id:'ai',label:'AI',name:'ai.pdf',data:btoa('%PDF-1.5 Example')}],stories:[],memory:[],queue:[]
  }),profile);
  let body;
  await context.route(/^https?:/,r=>r.request().method()==='GET'&&r.request().isNavigationRequest()?r.fulfill({contentType:'text/html',body}):r.abort());
  const frame=tab.frameLocator('iframe[title="Stable Autofill"]');
  const open=async(html,step)=>{
    body='<title>Graduate Machine Learning Engineer</title><h1>Graduate Machine Learning Engineer</h1><form onsubmit="window.submitted=true;return false">'+html+'<button type="submit">Save and Continue</button></form>';
    const url=step==='screening'?'https://intel.wd1.myworkdayjobs.com/en-US/External/job/Malaysia%2C-Penang/Example-Engineer-_JR0000-1/apply/applyManually':
      'https://practice.wd103.myworkdayjobs.com/en-US/Practice/job/London-UK/Graduate-Machine-Learning-Engineer_R123/apply/'+step;
    assert.equal(await tab.evaluate(()=>document.documentElement.dataset.observerFailure),undefined);
    await tab.goto(url);
    assert(await sw.evaluate(async()=>openFloat((await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0])));
    await frame.locator('#go:enabled').waitFor();
  };
  const run=async()=>{
    await frame.locator('#go:enabled').click();await tab.waitForTimeout(300);
    await frame.locator('#go:enabled').waitFor();
    assert(!await tab.evaluate(()=>window.submitted));
  };
  const dropdown=(id,label,options)=>'<div data-automation-id="formField-'+id+'"><label for="'+id+'">'+label+'*</label><button type="button" aria-haspopup="listbox" id="'+id+'" aria-required="true" onclick="menu(this,'+JSON.stringify(options).replaceAll('"','&quot;')+')">Select One</button></div>';
  const menus=`<script>
    function menu(b,values){
      let list=document.createElement('ul');list.role='listbox';document.body.append(list);
      setTimeout(()=>values.forEach(name=>{
        const li=document.createElement('li');li.role='option';li.textContent=name;
        li.onclick=()=>{b.textContent=name;list.remove()};list.append(li);
      }),50)
    }
  </script>`;
  try{
    await open('<label>First Name<input name=first></label>','observation');
    await tab.waitForFunction(()=>document.querySelector('[name=first]').value==='Sam');
    await tab.evaluate(()=>document.querySelector('form').append(document.createElement('label')));
    assert.equal(await tab.evaluate(()=>document.documentElement.dataset.observerFailure),undefined);
    console.log('Isolated observer · ordinary Workday fields without an upload box PASS');
    await open(`<section><h2>Autofill with Resume</h2><p>We do not require a covering letter</p>
      <input hidden type=file id="file-upload-input-ref" onchange="window.count=(window.count||0)+1;const pdf=this.files[0].name;this.value='';this.nextElementSibling.textContent='Uploading';setTimeout(()=>this.nextElementSibling.textContent=pdf+' Successfully Uploaded!',240)"><span id=status>Drop file here or Select file</span></section>`,'resume');
    await tab.waitForFunction(()=>window.count&&document.querySelector('#status').innerText.includes('Successfully'));
    assert.match(await tab.innerText('#status'),/ai.pdf Successfully/);await run();
    assert.equal(await tab.evaluate(()=>window.count),1);
    console.log('Resume step · upload accepted after input reset, no duplicate');
    await open(menus+dropdown('device','Phone Device Type',['Home','Mobile'])+`
      <div data-automation-id=formField-dial><label>Country Phone Code*</label><div data-automation-id=multiSelectContainer>
        <span data-automation-id=selectedItem>India (+91)</span><input type=search aria-label=Search></div></div>
      <div data-automation-id=formField-phone><label for=phone>Phone Number*</label><input type=tel id=phone value="+91 9999901234" oninput="this.nextElementSibling.textContent=''"><span>Enter a phone number in the valid format</span></div>
      <label>Phone Extension<input id=extension></label>`,'information');
    await tab.waitForFunction(()=>document.querySelector('#phone').value==='9999901234');
    assert.equal(await tab.innerText('#device'),'Mobile');
    assert.equal(await tab.inputValue('#extension'),'');
    await tab.fill('#phone','+91 9999901235');await run();assert.equal(await tab.inputValue('#phone'),'+91 9999901235');
    await tab.fill('#phone','');await run();assert.equal(await tab.inputValue('#phone'),'9999901234');
    console.log('Phone · matching prefix repaired, other number preserved, blank refilled');
    await open(`<div data-automation-id=formField-phone><label for=phone>Phone Number*</label><input type=tel id=phone value="+91 9999901234"></div>
      <div data-automation-id=formField-dial><label>Country Phone Code*</label><div data-automation-id=multiSelectContainer>
        <input id=country type=text aria-label=Search onkeydown="if(event.key==='Enter')menuCode(this)"><ul id=codeChoices></ul></div></div>
      <script>
        function menuCode(input){
          codeChoices.innerHTML='<li role=option>United Kingdom (+44)</li><li role=option>India (+91)</li>';
          codeChoices.lastChild.onclick=()=>{input.value='';input.insertAdjacentHTML('beforebegin','<span data-automation-id=selectedItem>India (+91)</span>');codeChoices.replaceChildren()};
        }
      </script>`,'dial');
    await tab.waitForFunction(()=>document.querySelector('#phone').value==='9999901234');
    assert.equal(await tab.innerText('[data-automation-id=selectedItem]'),'India (+91)');
    console.log('Blank dial picker · selection verified before number repair');
    await open(`<section><h2>Education</h2><button type=button onclick="window.wrong=true">Add Another</button>
      <div data-automation-id=formField-school><label>School or University*</label>
      <div data-automation-id=multiSelectContainer><input type="search" id="school" aria-label="Search" aria-controls="results" onkeydown="search(event)"></div>
      <ul id=results role=listbox aria-labelledby="school">No Items</ul></div></section>
      <section><h2>Resume/CV</h2><label>Upload a file (5MB max)<input type=file required onchange="window.wrong=true"></label><div>ai.pdf Successfully Uploaded!</div></section>
      <section><h2>Websites</h2><p>Add any relevant websites.</p><button type=button id=add onclick="addRow()">Add</button></section>
      <script>
        window.terms=[];
        function search(e){
          if(e.key!=='Enter')return;
          const term=e.target.value;terms.push(term);
          setTimeout(()=>{
            const choices=['Indian Institute of Technology Bombay','Indian Institute of Science & Management Ranchi'];
            if(term==='Indian School of Mines')choices.push('Indian School of Mines University');
            results.replaceChildren();
            for(let name of choices){
              const li=document.createElement('li');li.setAttribute('data-automation-id','promptOption');li.textContent=name;
              li.onclick=()=>{results.replaceChildren();school.value='';setTimeout(()=>{
                const span=document.createElement('span');span.setAttribute('data-automation-id','selectedItem');span.textContent=name;school.before(span)
              },65)};results.append(li);
            }
          },60)
        }
        function addRow(){setTimeout(()=>{
          const row=document.createElement('div');row.innerHTML='<h3>Websites '+(document.querySelectorAll(".url").length+1)+'</h3><label>URL*<input class=url required type=text></label>';
          add.before(row);add.textContent='Add Another'
        },60)}
      </script>`,'experience');
    await tab.waitForFunction(()=>document.querySelectorAll('.url')[1]?.value&&document.querySelector('[data-automation-id=selectedItem]'));
    assert.equal(await tab.innerText('[data-automation-id=selectedItem]'),'Indian School of Mines University');
    assert.deepEqual(await tab.evaluate(()=>terms),['Dhanbad','Indian School of Mines']);
    const urls=()=>tab.locator('.url').evaluateAll(rows=>rows.map(e=>e.value));
    assert.deepEqual(await urls(),[profile.portfolio,profile.x]);
    await run();assert.deepEqual(await urls(),[profile.portfolio,profile.x]);
    await tab.locator('.url').first().fill('');await run();assert.deepEqual(await urls(),[profile.portfolio,profile.x]);
    assert(!await tab.evaluate(()=>window.wrong));assert.match(await frame.locator('#summary').innerText(),/0 required left/);
    console.log('Experience · delayed school alias, two URL rows, rerun, existing upload');
    await open(`<section><h2>Education</h2><div data-automation-id=formField-school>
       <label for=school>School or University*</label>
       <div data-automation-id=multiSelectContainer><input type=text id=school aria-controls=results onkeydown="if(event.key==='Enter')results.innerHTML='<li role=option onclick=window.wrong=true>Indian Institute of Technology Delhi</li>'"></div>
       <ul role=listbox id=results>No Items</ul></div></section>
       <section><h2>Cover letter</h2><label>Upload a file (5MB max)<input type=file id=letter onchange="window.wrong=true"></label></section>
       <section><h2>Websites</h2><label>URL*<input required type=url value="https://twitter.com/example/"></label><label>URL*<input required type=url id=site></label>
       <button type=button onclick="window.wrong=true">Add Another</button></section>`,'missing');
    await tab.waitForFunction(()=>document.getElementById('site').value);
    await frame.locator('#go:enabled').waitFor();
    assert.equal(await tab.inputValue('#site'),profile.portfolio);
    assert.equal(await tab.inputValue('#school'),'');
    assert(!await tab.evaluate(()=>window.wrong||window.submitted));
    assert.match(await frame.locator('#summary').innerText(),/1 required left/);
    console.log('No match · wrong campus skipped, cover letter preserved, Twitter URL recognized');
    await open(menus+dropdown('eth','What is your ethnicity?',['Asian - Other (United Kingdom)','Asian - Indian (United Kingdom)','American Indian'])+
      dropdown('nation','What is your primary nationality / citizenship?',['Indonesia','India','United Kingdom'])+
      dropdown('extra','Additional citizenships, passports, or residency rights (if applicable)',['India','United Kingdom'])+
      dropdown('gender','What is your gender identity?',['Female','Male'])+
      '<label><input type=checkbox id=terms>I confirm the data above is correct and accept the terms</label>','disclosures');
    await tab.waitForFunction(()=>document.querySelector('#gender').innerText==='Male');
    assert.equal(await tab.innerText('#eth'),'Asian - Indian (United Kingdom)');
    assert.equal(await tab.innerText('#nation'),'India');assert.equal(await tab.innerText('#extra'),'Select One');
    assert(!await tab.isChecked('#terms'));assert(!await tab.evaluate(()=>window.submitted));
    console.log('Disclosures · explicit choices, additional passports and declaration untouched');
    await open(menus+dropdown('sponsor','Will you require visa sponsorship?',['Yes','No'])+`
      <button type=button id=next onclick="history.replaceState(null,'','?step=2');document.querySelector('form').innerHTML=document.getElementById('newStep').innerHTML">Save and Continue</button>
      <template id=newStep><section><h2>Websites</h2><button type=button onclick="this.insertAdjacentHTML('beforebegin','<label>URL*<input type=url></label>');this.textContent='Add Another'">Add</button></section></template>`,'flow');
    await tab.waitForFunction(()=>document.querySelector('#sponsor').innerText==='Yes');
    await frame.locator('#go:enabled').waitFor();
    await frame.locator('#follow').evaluate(e=>e.closest('details').open=true);
    await frame.locator('#follow').check();
    await tab.click('#next');
    await tab.waitForFunction(()=>document.querySelectorAll('input[type=url]')[1]?.value);
    assert.deepEqual(await tab.locator('input[type=url]').evaluateAll(rows=>rows.map(e=>e.value)),[profile.portfolio,profile.x]);
    console.log('Follow step · sponsorship from job location, user-initiated step, both links');
    await sw.evaluate(async()=>{
      const {profile}=await chrome.storage.local.get('profile');
      Object.assign(profile,{workdayEnglish:'Yes', workdaySkills:'Python,C++,Machine Learning,Git',
        jobs:[{title:'Engineer',employer:'Example',description:'Built a parser.',startMonth:'August',startYear:'2026',endMonth:'November',endYear:'2026'}]});
      profile.education[0].startYear='2022';
      await chrome.storage.local.set({profile});
    });
    const spin=(prefix,part)=>`<input id="${prefix}-dateSection${part}-input" role=spinbutton aria-label="${part}" aria-valuetext="${part==='Month'?'MM':'YYYY'}"
      onkeydown="if(/^\\d$/.test(event.key)){event.preventDefault();this.value+=event.key;this.setAttribute('aria-valuetext',Number(this.value))}">`;
    const workDate=key=>['Month','Year'].map(part=>spin('workExperience-4--'+key+'Date',part)).join('');
    const levels=['Listening','Comprehension','Overall','Reading','Speaking','Writing'];
    const prompt=(id,label)=>`<div data-automation-id="formField-${id}"><label for="${id}--${id}">${label}</label>
      <div data-automation-id=multiSelectContainer><input id="${id}--${id}" data-automation-id=searchBox onkeydown="catalog(event)">
      ${id==='skills'?'<div role=option data-automation-id=selectedItem><div data-automation-id=promptOption>Python</div></div>':''}</div></div>`;
    const group=(id,inner)=>`<div role=group aria-labelledby="${id}"><h4 id="${id}">${id.split('-')[0]}</h4>${inner}</div>`;
    const add=(action)=>`<button form="noowner" data-automation-id=add-button onclick="${action};this.textContent='Add Another'">Add</button>`;
    await open(menus+'<h2>My Experience</h2>'+
      group('Work-Experience-1-panel','<label>Company<input id="workExperience-4--companyName" value="Example"></label><label>Role Description<textarea id="workExperience-4--roleDescription" onblur="window.savedDescription=this.value"></textarea></label>'+workDate('start')+workDate('end'))+
      group('Education-1-panel',prompt('fieldOfStudy','Field of Study*')+spin('education-5--firstYearAttended','Year')+spin('education-5--lastYearAttended','Year'))+
      group('Languages-section',add("this.before(document.querySelector('template').content.cloneNode(true))"))+
      '<template>'+group('Language-1-panel',dropdown('language-64--language','Language',['French','English'])+
        '<label>I am fluent in this language.<input id="language-64--native" type=checkbox></label>'+
        levels.map(s=>dropdown(s,s,s==='Listening'?['1 - Low','2 - Medium','3 - High']:['1 - Beginner','5 - Fluent'])).join(''))+'</template>'+
      group('Skills-section',prompt('skills','Type to Add Skills'))+
      group('Websites-section',add("this.insertAdjacentHTML('beforebegin','<label>URL*<input type=url></label>')"))+
      `<script>
        function catalog(ev){
          if(ev.key!=='Enter')return;
          ev.preventDefault();
          const e=ev.target,root=e.parentElement,skill=e.id==='skills--skills',q=e.value;
          const options=skill?['Java',q==='C++'?'C++ Programming Language':q==='Machine Learning'?'Machine Learning (ML)':q]:
            ['Electrical and Computer Engineering','Electrical Engineering','Electrical Engineering','Electrical Engineering Technology'];
          setTimeout(()=>{
            const menu=document.createElement('div');menu.dataset.automationId='activeListContainer';
            for(const name of options){
              const row=document.createElement('div');row.role='option';row.dataset.automationId='menuItem';
              row.innerHTML='<div data-automation-id=promptLeafNode><div data-automation-id=promptOption>'+name+'</div></div>';
              row.onclick=()=>{
                menu.remove();e.value='';row.dataset.automationId='selectedItem';row.onclick=null;root.append(row);
              };
              menu.append(row);
            }
            if(!skill){
              const rows=[...menu.children];
              menu.className='ReactVirtualized__Grid';
              menu.style.cssText='height:80px;overflow:auto';
              const spacer=document.createElement('div');spacer.style.height='240px';
              menu.replaceChildren(rows[0],spacer);
              menu.onscroll=()=>{if(menu.scrollTop>=90)menu.replaceChildren(...rows)};
            }
            document.body.append(menu);
          },90);
        }
      </script>`,'experience');
    await frame.locator('#go:enabled').waitFor({timeout:18000});
    await tab.waitForFunction(()=>document.querySelectorAll('[data-automation-id=selectedItem]').length===5,null,{timeout:12000});
    const check=async()=>{
      assert.deepEqual(await tab.locator('input[role=spinbutton]').evaluateAll(rows=>rows.map(e=>e.value)),['08','2026','11','2026','2022','2026']);
      assert.equal(await tab.evaluate(()=>window.savedDescription),'Built a parser.');
      assert.equal(await tab.innerText('#language-64--language'),'English');
      assert(await tab.isChecked('#language-64--native'));
      for(const s of levels)assert.equal(await tab.innerText('#'+s),s==='Listening'?'3 - High':'5 - Fluent');
      assert.deepEqual(await tab.locator('[data-automation-id=selectedItem]').allTextContents(),['Electrical Engineering','Python','Machine Learning (ML)','C++ Programming Language','Git']);
      assert.deepEqual(await tab.locator('input[type=url]').evaluateAll(rows=>rows.map(e=>e.value)),[profile.portfolio,profile.x]);
      assert(!await tab.evaluate(()=>window.submitted));
    };
    await check();await run();await check();
    console.log('Experience · duplicate exact major, scoped dates, English, five levels, ranked skills and two links survive rerun');
    await open(menus+group('Languages-section',group('Language-1-panel',
      dropdown('language-4--language','Language',['English','French']).replace('Select One','French')+
      dropdown('Other','Reading',['5 - Fluent','1 - Beginner'])))+
      group('Websites-section','<button data-automation-id=add-button onclick="window.wrong=true">Add</button>')+
      group('Work-Experience-1-panel','<label>Company<input id="workExperience-4--companyName" value="Other"></label>'+workDate('start'))+
      group('Education-1-panel',spin('education-5--firstYearAttended','Year').replace('onkeydown=',`onblur="this.value='';this.setAttribute('aria-valuetext','YYYY')" onkeydown=`)),
      'protected');
    await run();
    assert(!await tab.evaluate(()=>window.wrong||window.submitted));
    assert.equal(await tab.innerText('#Other'),'Select One');
    assert.deepEqual(await tab.locator('input[role=spinbutton]').evaluateAll(rows=>rows.map(e=>e.value)),['','','']);
    assert.match(await frame.locator('body').innerText(),/Check date on page/);
    console.log('Guards · submitter, unrelated language and employer skipped, rejected date remains for review');
    await sw.evaluate(async saved=>{
      const {profile}=await chrome.storage.local.get('profile');
      await chrome.storage.local.set({profile:{...profile,...saved}});
    },saved);
    const posting='https://practice.wd103.myworkdayjobs.com/en-US/Practice/job/London-UK/Graduate-Machine-Learning-Engineer_R123';
    const detail='Build SQL tooling and maintain Python models for a research team.';
    body='<title>Graduate Machine Learning Engineer</title><h1>Graduate Machine Learning Engineer</h1><div data-automation-id="jobPostingDescription">'+detail+'</div>';
    await tab.goto(posting+'?source=private');
    assert(await sw.evaluate(async()=>openFloat((await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0])));
    await frame.locator('#description').waitFor({state:'attached'});
    await sw.evaluate(async()=>{
      for(let i=0;i<100;i++){
        const {jobBriefs}=await chrome.storage.session.get('jobBriefs');
        if(jobBriefs?.length&&!JSON.stringify(jobBriefs).includes('private'))return;
        await new Promise(r=>setTimeout(r,60));
      }
      throw Error('Missing session role context');
    });
    await open('<label>First Name<input name="first"></label>','applyManually');
    assert.equal(await frame.locator('#description').inputValue(),detail);
    const expected=['No','No','No','No','No',accuracy,pass,'No'];
    await open(menus+'<h3>Application Questions</h3>'+questions.map((s,i)=>
      dropdown('primaryQuestionnaire--'+i,(i+1)+'. '+s,i===5?[accuracy]:i===6?['Yes, I am a citizen','No, I already have a work visa',pass]:['Yes','No'])
    ).join(''),'screening');
    assert(!((await frame.locator('#description').inputValue()).includes(detail)));
    console.log('Workday posting remembered on matching application only');
    const answers=tab.locator('button[id^="primaryQuestionnaire--"]');
    await tab.waitForFunction(()=>document.getElementById('primaryQuestionnaire--7').innerText==='No');
    await frame.locator('#go:enabled').waitFor();
    assert.deepEqual(await answers.allTextContents(),expected);
    assert.match(await frame.locator('#summary').innerText(),/8 of 8 answered/);
    assert(!await tab.evaluate(()=>window.submitted));
    await answers.nth(0).click();
    await tab.getByRole('option',{name:'Yes',exact:true}).click();
    await run();
    assert.deepEqual(await answers.allTextContents(),['Yes',...expected.slice(1)]);
    assert.equal(await tab.evaluate(()=>document.documentElement.dataset.observerFailure),undefined);
    console.log('Screening · 8/8, pass/visa choice, certification, manual change preserved and no submission');
  }catch(e){
    console.log(await frame.locator('body').innerText({timeout:900}).catch(()=>''));throw e;
  }
}finally{
  await context?.close();
  if(path.dirname(dir)===path.resolve(os.tmpdir())&&path.basename(dir).startsWith('stable-workday-'))fs.rmSync(dir,{force:true,recursive:true,maxRetries:3});
}




