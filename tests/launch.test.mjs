import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const script=readFileSync(new URL('../extension/launch.js',import.meta.url),'utf8');
const job='/example/01234567-89ab-cdef-0123-456789abcdef';
const source='https://jobs.lever.co'+job;
function harness(url=source){
  const calls=[],tab={id:7,active:true,url};
  const context={URL,Date:{now:()=>context.time},time:0,document:{visibilityState:'visible'},
    location:{href:url,assign:target=>calls.push(target)},mountFloating(){},
    chrome:{tabs:{onUpdated:{addListener(){}},onRemoved:{addListener(){}}},
      scripting:{async executeScript({target,func,args=[]}){
        if(func===context.mountFloating)calls.push([target.documentIds[0],args[0]]);
        else return [{result:func(...args),documentId:'doc'}];
      }}}};
  vm.runInNewContext(script,context);
  return {context,calls,start:()=>context.launchApplication(tab),
    complete:(next,active=true)=>{context.location.href=next;
      return context.continueApplication(7,{status:'complete'},{...tab,url:next,active});}};
}
for(const [host,suffix] of [['jobs.lever.co','apply'],['jobs.eu.lever.co','apply'],['jobs.ashbyhq.com','application']]){
  test(host+' opens only once and preserves attribution',async()=>{
    const base='https://'+host+job;
    const h=harness(base+'/?via=test#overview');
    await h.start();
    const target=base+'/'+suffix+'?via=test';
    assert.deepEqual(h.calls,[target]);
    await h.complete(target);
    await h.complete(target);
    assert.deepEqual(h.calls,[target,['doc',true]]);
  });
}
test('rejects unrelated pages and existing application routes',()=>{
  for(const url of [source+'/apply',source+'/submit',source.replace('https','http'),
    source.replace('.co','.co.invalid'),source.replace('jobs','user@jobs'),source+'/extra',source.slice(0,-1)])
    assert.equal(harness().context.applicationURL(url),null);
});
test('redirects, inactive tabs and expiry cancel continuation',async()=>{
  const target=source+'/apply';
  for(const [url,active,time] of [[target.replace('example','other')],[target.replace('0123','4321')],
    [target.replace('jobs.','jobs.eu.')],[target+'/submit'],[target,false],[target,true,21000]]){
    const h=harness();
    await h.start();
    h.context.time=time||0;
    await h.complete(url,active);
    await h.complete(target);
    assert.deepEqual(h.calls,[target]);
  }
});
