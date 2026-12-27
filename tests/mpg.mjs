// Test the real floating extension frame within a local mock application.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(require.resolve('playwright-core',{paths:[process.cwd()]}));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'stable-mpi-'));
const ext=path.join(dir,'extension');
let context;
try{
  fs.cpSync('extension',ext,{recursive:true});
  assert.deepEqual(JSON.parse(fs.readFileSync(ext+'/seed.json')),{});
  const manifest=JSON.parse(fs.readFileSync(ext+'/manifest.json'));
  assert(!manifest.host_permissions);
  manifest.host_permissions=['https://apply.cis.mpg.de/*'];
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
  context.setDefaultTimeout(8000);
  context.on('page',p=>p.on('pageerror',e=>console.log('page error',e.message)));
  const sw=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker');
  const base='chrome-extension://'+new URL(sw.url()).host;
  const tab=context.pages()[0]||await context.newPage();
  const path1='/applications/123/edit';
  const profile={first:'Sam',last:'Rivera',email:'sam@example.org',country:'India',dial:'+91',phone:'9999901234',
    mpiCity:'Postal City',mpiState:'Postal State',city:'Default City',mpiPostal:'100001',mpiStreet:'11 Street',mpiStreet2:'Unit 3',
    mpiApplication:path1,mpiBirthday:'2000-01-31',mpiBirthCity:'Birth Town',mpiBirthCountry:'Canada',mpiCitizenship:'Canadian',
    mpiResearch:'AI / Machine Learning / Robotics / Vision',mpiRefName:'Example Referee',mpiRefEmail:'ref@example.org',
    portfolio:'https://example.org/',education:[{school:'Test College',degree:'Bachelor of Technology',major:'Engineering',gradYear:'2025',gpa:'8.4',scale:'10'}]};
  await sw.evaluate(profile=>chrome.storage.local.set({profile,
    prefs:{inline:true,provider:'local',quick:true,disabled:[],attach:true,fillSelfID:true,selfID:{gender:'Male'},fillGrades:true},
    resumes:['software','research'].map(id=>({id,label:id,name:id+'.pdf',data:btoa('%PDF-1.5 Example')})),stories:[],memory:[],queue:[]
  }),profile);
  function field(name,label,type='text',opts=[]){
    const id='id_'+name,attr='id="'+id+'" name="'+name+'"';
    const control=type==='select'?'<select '+attr+'><option value="">Please choose</option>'+opts.map((o,i)=>'<option value="'+(i+1)+'">'+o+'</option>').join('')+'</select>':
      type==='textarea'?'<textarea '+attr+'></textarea>':'<input type="'+type+'" '+attr+'>';
    return '<div class="form-group '+(type==='file'?'file-upload js-file-upload':'')+'"><label for="'+id+'">'+label+'</label>'+control+'</div>';
  }
  const country=['Argentina','Canada','India'];
  const body=['<title>Internship Application - Edit - Application System - Computer and Information Science @ Max Planck Society</title><h1>Application</h1><form>',
    '<input disabled value="Locked" id="first_name"><input disabled id="last_name">',
    field('gender','Gender','select',['Female','Male']),field('birthday','Date of Birth'),field('birth_city','City of Birth'),
    field('birth_country','Country of Birth','select',country),field('citizenship','Citizenship'),'<h3>Address</h3>',
    field('address_street','Line 1'),field('address_street2','Line 2'),field('address_city','City'),field('address_state','State / Province'),field('address_zip_code','Zip Code'),field('address_country','Country','select',country),
    field('phone_number','Phone Number (optional)'),field('url','Web Page (optional)'),field('where_hear_option','How did you find out about the program?','select',['Other']),field('where_hear','Details (optional)','textarea'),
    field('field','Area of Research','select',['Other',profile.mpiResearch]),field('cv','CV (Resume)','file'),field('purpose_statement','Statement of Purpose','file'),
    field('faculty_of_contact','Have you already spoken to any MPI faculty about the application? (Optional)'),field('faculty_of_interest','Are there any specific MPI faculty you are interested in working with? (optional)'),field('time_periods','Time period(s) you are available for the internship'),field('additional_remarks','Additional remarks','textarea'),
    ...['ugrad','masters'].flatMap(level=>['<h3>'+(level==='ugrad'?'Undergraduate':'Master / Diploma Degree')+'</h3>',
      ...Object.entries({degree_type:'Degree Type',university:'University',year:'Year',overall_gpa:'Overall Grade Point Average (GPA)',major_gpa:'GPA in Major Subject',class_rank:'Rank in Class',num_students:'Number of Students in Class'}).map(([k,label])=>field(level+'-'+k,label)),
      level==='ugrad'?field('undergraduate_tscript','Undergraduate Transcript','file'):field('transcript','Masters Transcript','file')]),
    '<h2>References</h2>You need at least 1 reference to submit the application',
    ...[0,1,2].flatMap(i=>['<h3>Reference #'+(i+1)+'</h3>',field('ref_'+i+'-name','Name'),field('ref_'+i+'-email','Email','email')]),
    '<button>Submit application</button></form>'].join('');
  let posts=0;
  await context.route(/^https?:/,r=>{
    if(r.request().method()!=='GET')posts++;
    return r.request().isNavigationRequest()&&r.request().method()==='GET'?r.fulfill({contentType:'text/html',body}):r.abort();
  });
  const frame=tab.frameLocator('iframe[title="Stable Autofill"]');
  const activate=async()=>{
    assert(await sw.evaluate(async()=>openFloat((await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0])));
    await frame.locator('#go:enabled').waitFor();
    await tab.waitForFunction(()=>document.querySelector('#id_address_street').value);
    await frame.locator('#go:enabled').waitFor();
  };
  const read=k=>tab.locator('#id_'+k).inputValue();
  try{
    await tab.goto('https://apply.cis.mpg.de'+path1);
    await activate();
    assert.equal(await frame.locator('#review .field').count(),44);
    assert.equal(await tab.locator('#first_name').inputValue(),'Locked');
    assert.match(await frame.locator('#company').innerText(),/max planck society/i);
    assert.equal(await frame.locator('#resume').inputValue(),'research');
    assert.match(await read('cv'),/research.pdf$/);
    for(const [k,v] of Object.entries({birthday:profile.mpiBirthday,birth_city:profile.mpiBirthCity,birth_country:'2',citizenship:profile.mpiCitizenship,
      address_street2:profile.mpiStreet2,address_city:profile.mpiCity,address_state:profile.mpiState,address_country:'3',address_zip_code:profile.mpiPostal,
      gender:'2',phone_number:'+91'+profile.phone,url:profile.portfolio,field:'2','ref_0-name':profile.mpiRefName,'ref_0-email':profile.mpiRefEmail,
      'ugrad-degree_type':'Bachelor of Technology in Engineering','ugrad-year':'2025','ugrad-overall_gpa':'8.4/10','ugrad-university':'Test College'}))
        assert.equal(await read(k),v,k);
    for(const k of ['masters-degree_type','masters-university','masters-overall_gpa','ugrad-major_gpa','ugrad-class_rank','ref_1-email','ref_2-name','purpose_statement','transcript','undergraduate_tscript','time_periods','where_hear_option'])assert.equal(await read(k),'',k);
    console.log('Fresh form',await frame.locator('#summary').innerText(),await frame.locator('#time').innerText());
    await tab.goto('https://apply.cis.mpg.de/applications/456/edit');
    for(const level of ['ugrad','masters']){
      await tab.locator('#id_'+level+'-degree_type').fill('Bachelor of Technology');
      await tab.locator('#id_'+level+'-university').fill('Test College');
    }
    await tab.locator('#id_phone_number').fill(profile.phone);
    await tab.locator('#id_birth_city').fill('Keep this edit');
    await activate();
    assert.equal(await read('ref_0-email'),'');assert.equal(await read('field'),'');
    assert.match(await frame.locator('#summary').innerText(),/1 reference needed/);
    assert.equal(await read('phone_number'),'+91'+profile.phone);
    await tab.getByRole('button',{name:'Use Bachelor of Technology in Engineering'}).click();
    await tab.waitForFunction(()=>document.querySelector('#id_ugrad-degree_type').value==='Bachelor of Technology in Engineering');
    await frame.getByRole('button',{name:'Clear duplicate'}).click();
    await tab.waitForFunction(()=>!document.querySelector('#id_masters-university').value);
    assert.equal(await read('masters-degree_type'),'');
    assert.equal(await read('ugrad-university'),'Test College');
    assert.equal(await read('birth_city'),'Keep this edit');
    await tab.locator('#id_ref_1-name').fill('Teacher');
    await tab.locator('#id_ref_1-email').fill('other@example.org');
    await frame.locator('#scan').click();
    await frame.getByText(/answered · Review requirements/).waitFor();
    await frame.locator('#undo').click();
    await tab.waitForFunction(()=>document.querySelector('#id_masters-university').value==='Test College');
    assert.equal(await read('ref_1-name'),'Teacher');assert.equal(posts,0);
    console.log('Old form repair, scoped answers, second referee and undo passed.');
  }catch(e){
    console.log(await frame.locator('body').innerText({timeout:900}).catch(()=>''));throw e;
  }
}finally{
  await context?.close();
  if(path.dirname(dir)===path.resolve(os.tmpdir())&&path.basename(dir).startsWith('stable-mpi-'))fs.rmSync(dir,{force:true,recursive:true,maxRetries:3});
}


