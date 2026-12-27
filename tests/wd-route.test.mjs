import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=name=>readFileSync(new URL('../extension/'+name+'.js',import.meta.url),'utf8');
const env=vm.createContext({URL});
vm.runInContext(source('common'),env);
const key=env.SA.workdayKey;
const wdCode=new vm.Script(source('workday'));
const host='https://kla.wd1.myworkdayjobs.com';
const path='/en-US/UR/job/Chennai%2C-India/Intern---Co-Op-Technical_2641067';
const job=host+path;
const apply=job+'/apply/applyManually';
function workday(url){
  const ctx=vm.createContext({location:new URL(url)});
  wdCode.runInContext(ctx);
  return ctx.SAWorkday?.({});
}

test('Workday identifies the same job across locale, comma, tracking and step changes',()=>{
  const canonical=host+'/UR/job/Chennai-India/Intern---Co-Op-Technical_2641067';
  for(const url of [job,job+'/',canonical,apply,apply+'?source=LinkedIn#step3',apply.replace('en-US','de-DE').replace('%2C',','),apply.replace('%2C','%2c')]){
    assert.equal(key(url),canonical);
    const wd=workday(url),r=wd.route();
    assert.equal(r.tenant,'kla');
    assert.equal(r.site,'UR');
    assert.equal(r.id,'2641067');
    assert.equal(r.applying,url.includes('/apply'));
    assert.equal(wd.locationLabel(),'Chennai India');
  }
});

test('Short URLs preserve the requisition and do not use the locale as an office',()=>{
  const url='https://intel.wd1.myworkdayjobs.com/en-US/External/job/Linux-Kernel-Engineering-Intern_JR0289698';
  const adapter=workday(url+'/apply/applyManually');
  assert.equal(adapter.locationLabel(),'');
  assert.equal(adapter.route().id,'JR0289698');
  assert.equal(adapter.route().slug,'Linux-Kernel-Engineering-Intern');
  assert.equal(adapter.route().applying,true);
  assert.equal(key(url),url.replace('/en-US',''));
  assert.equal(key(url),key(url+'/apply'));
});

test('A role, site, location, employer or Workday cluster change breaks the continuation',()=>{
  for(const [from,to] of [['kla.','other.'],['.wd1.','.wd12.'],['/UR/','/External/'],['Chennai','Hyderabad'],['Intern---','Fellow---'],['2641067','2641068']]){
    const changed=apply.replace(from,to);
    assert(key(changed));
    assert.notEqual(key(changed),key(apply));
    assert(workday(changed).route());
  }
});

test('Non-job, insecure and lookalike pages cannot start Workday continuation',()=>{
  for(const url of [host+'/UR/login',host+'/UR/job',job+'/unknown',job.replace('2641067','pending'),apply.replace('https:','http:'),apply.replace('.com/','.com.other.test/'),apply.replace('wd1','tenant')]){
    assert.equal(key(url),'');
    assert.equal(workday(url)?.route(),undefined);
  }
  assert.equal(key('malformed'),'');
});
test('Workday repost metadata must identify the exact path and underlying requisition',async()=>{
  const location=new URL(apply.replace('2641067','2641067-1'));
  for(const [id,path,ok] of [['2641067',job.slice(job.indexOf('/job/'))+'-1',true],['2641067','/job/other',false],['264106',job.slice(job.indexOf('/job/'))+'-1',false]]){
    const jobPostingInfo={jobReqId:id,externalPath:path,title:'Engineer',jobDescription:'Build software'};
    const ctx=vm.createContext({location,AbortSignal,SARules:{normalize:s=>String(s).toLowerCase()},fetch:async()=>({ok:true,headers:{get:()=>'application/json'},json:async()=>({jobPostingInfo})})});
    wdCode.runInContext(ctx);
    const wd=ctx.SAWorkday({});
    await wd.loadJob();
    assert.equal(!!wd.posting(),ok);
  }
});
