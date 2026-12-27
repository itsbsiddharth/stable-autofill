// Small field companions rendered outside site controls in closed shadow roots.
// No applicant text is put in hidden form fields, input attributes or page events.
(()=>{
  if(globalThis.SAInline)return;
  const active=new Map();
  const css=[
    ':host([hidden]){display:none!important}:host{all:initial;display:block!important;box-sizing:border-box!important;flex-basis:100%;grid-column:1/-1;width:100%;min-width:0;max-width:100%;margin:7px 0 10px;}',
    '*{box-sizing:border-box}section{font:13px/1.47 system-ui,sans-serif;text-align:left;color:#203933;background:#f3f9f6;border:1px solid #cadfd5;border-radius:9px;padding:8px 11px;overflow-wrap:anywhere}',
    '.warning{background:#fff9ee;border-color:#efd9ae;color:#614417}.top,.actions{display:flex;align-items:center;gap:7px;flex-wrap:wrap}b{font-size:12px;flex:1;min-width:130px}i{font:700 10px/1 system-ui;color:#0c674f;letter-spacing:.6px}',
    'button{font:600 12px/1.4 system-ui;color:#0c674f;background:white;border:1px solid #bdd8cb;border-radius:7px;padding:4px 8px;cursor:pointer;max-width:100%}button:hover{background:#e4f4ed}button:disabled{cursor:wait;opacity:.7}button:focus-visible{outline:2px solid #187960}button.close{font-size:18px;padding:0 5px;background:transparent;border:0;color:inherit}',
    '.actions:not(:empty),.note:not(:empty),.message:not(:empty){margin-top:6px}.note,.message{font-size:12px}.message{font-weight:600}details{margin-top:5px}summary{cursor:pointer;color:inherit;font-weight:600;font-size:12px}ul{margin:5px 0;padding:0 0 0 17px}li+li{margin-top:3px}p{white-space:pre-wrap;margin:9px 0} [hidden]{display:none!important}@media print{:host{display:none!important}}'
  ].join('');
  const make=(d,tag,t='',cls='')=>{const e=d.createElement(tag);e.textContent=t;e.className=cls;return e};
  function mount(f,g,documentId){
    const d=f.e.ownerDocument,host=make(d,'div');
    host.setAttribute('data-sa-ignore','');host.setAttribute('data-stable-guide',f.id);
    const root=host.attachShadow({mode:'closed'});
    const node=(t,s,c)=>make(d,t,s,c);
    const card=node('section','',g.warning?'warning':''),row=node('div','','top'),bar=node('div','','actions');
    const message=node('div','','message'),preview=node('div');
    message.setAttribute('role','status');
    const button=(name,fn,cls='')=>{
      const b=node('button',name,cls);b.type='button';
      b.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();if(event.isTrusted)fn();});return b;
    };
    const record={host,e:f.e,signature:g.signature,key:JSON.stringify(g),message,preview};
    let directions;
    if(g.actions?.some(([action])=>action==='refine')){
      directions=node('textarea');
      directions.rows=2;directions.maxLength=600;directions.autocomplete='off';
      directions.setAttribute('aria-label','Directions for this answer');
      directions.placeholder='Optional directions, e.g. focus on debugging and keep it under 60 words';
      directions.style.cssText='display:block;width:100%;resize:vertical;font:inherit;color:inherit;background:white;border:1px solid #bdd8cb;border-radius:6px;padding:6px;margin-top:7px';
      for(const name of ['keydown','keyup','keypress','input','beforeinput','paste'])directions.addEventListener(name,e=>e.stopPropagation());
      directions.addEventListener('input',()=>{preview.replaceChildren();message.textContent='';});
      record.directions=directions;
    }
    const send=async action=>{
      if(record.pending||!host.isConnected||!f.e.isConnected)return;
      record.pending=true;
      message.textContent=action==='apply'?'Checking your text…':'Working on this question…';
      const controls=[...root.querySelectorAll('button:not(.close),textarea')];
      controls.forEach(b=>b.disabled=true);
      try{
        if(globalThis.SADockHost)await globalThis.SADockHost.open();
        if(!host.isConnected||!f.e.isConnected)throw Error();
        const res=await chrome.runtime.sendMessage({event:'field-action',document:documentId,id:f.id,signature:g.signature,action,directions:['generate','refine'].includes(action)?directions?.value.trim():undefined});
        if(!res)throw Error();
        message.textContent=res.message;
        record.keepStatus=action==='apply'&&/expired|changed|too long/.test(res.message);
        preview.replaceChildren();
        if(res.preview){
          preview.append(node('p',res.preview));
          const buttons=node('div','','actions');
          if(res.canApply)buttons.append(button('Use edit',()=>send('apply')));
          buttons.append(button('Keep my text',()=>{preview.replaceChildren();message.textContent='Your text was kept.';}));
          preview.append(buttons);
        }
      }catch{message.textContent='Open Stable Autofill on this tab to reconnect.';}
      finally{
        record.pending=false;controls.forEach(b=>b.disabled=false);
        if(!preview.childElementCount&&host.isConnected){
          try{await chrome.runtime.sendMessage({event:'refresh-guides',document:documentId});}catch{}
        }
      }
    };
    const close=button('×',()=>{host.hidden=true;host.style.setProperty('display','none','important')},'close');
    close.setAttribute('aria-label','Hide this guide');
    row.append(node('i','STABLE'),node('b',g.title),close);
    card.append(row,node('div',g.note||'','note'));
    if(g.facts?.length){
      const details=node('details'),ul=node('ul');
      details.open=!!g.expand;
      for(const fact of g.facts)ul.append(node('li',fact));
      details.append(node('summary',g.heading||'My facts'),ul);
      record.details=details;card.append(details);
    }
    for(const [action,label] of g.actions||[])bar.append(button(label,()=>send(action)));
    if(directions)card.append(directions);
    card.append(bar,message,preview);root.append(node('style',css),card);
    const anchor=f.type==='checkbox'&&!f.choices?.length?f.e.closest('label')||f.e:f.type==='checkbox'?f.e.closest('fieldset,[role=group]')||f.e:
      f.e.closest('.Select,.text-input-wrapper,.select__container,[class*="_fieldEntry_"],[role=radiogroup]')||f.e.closest('label')||f.e;
    anchor.after(host);
    return record;
  }
  function sync(list,fields,documentId){
    const keep=new Set();
    for(const g of list){
      const f=fields.get(g.id);
      if(!f?.e.isConnected||f.signature&&f.signature!==g.signature)continue;
      const prior=active.get(g.id);
      keep.add(g.id);
      if(prior?.host.isConnected&&prior.e===f.e&&prior.signature===g.signature&&(prior.key===JSON.stringify(g)||prior.pending))continue;
      prior?.host.remove();
      const next=mount(f,g,documentId);
      if(next.directions&&prior?.directions&&prior.e===f.e&&prior.signature===g.signature)next.directions.value=prior.directions.value;
      if(prior?.keepStatus&&prior.e===f.e&&prior.signature===g.signature)next.message.textContent=prior.message.textContent;
      if(prior?.details&&next.details)next.details.open=prior.details.open;
      if(prior?.host.hidden){next.host.hidden=true;next.host.style.setProperty('display','none','important');}
      active.set(g.id,next);
    }
    for(const [key,old] of active)if(!keep.has(key)){old.host.remove();active.delete(key);}
  }
  globalThis.SAInline={sync};
})();
