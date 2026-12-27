// Local, opt-in salary preview. No network requests or persistent salary history.
// Published amounts are snapshots of the linked roles, not inferred applicant targets.
(()=>{
  'use strict';
  const shaw=[
    [/^software developer, (?:nyc|new york)$/i,'Software Developer · NYC','software-developer-2646',275000,275000,'year'],
    [/^applied ai engineer, (?:nyc|new york)$/i,'Applied AI Engineer · NYC','applied-ai-engineer-5375',225000,275000,'year'],
    [/^software developer intern \(new york\) - summer 2027, (?:nyc|new york)$/i,'Developer Intern · NYC 2027','software-developer-intern-new-york-summer-2027-5894',25000,25000,'month'],
    [/^quant systems: systems developer \(london\), (?:lon|london)$/i,'Systems Developer · London','quant-systems-systems-developer-london-5295']
  ];
  const norm=value=>String(value||'').trim().replace(/[‐‑–—]/g,'-').replace(/\s+/g,' ');
  function bound(f){
    if(!['number','text'].includes(f.type))return '';
    const label=norm(f.label).toLowerCase().replace(/[ *:]+$/,'');
    return label.match(/^(minimum|maximum) (?:expected )?(?:annual )?base salary(?: expected)?$/)?.[1]||'';
  }
  function currency(field){
    const selected=norm(field?.currency);
    if(!selected)return '';
    if(/\bUSD\b|^US\$|^U\.?S\.? dollars?$|^United States dollars?$/i.test(selected))return 'USD';
    if(/\bGBP\b|pounds? sterling|british pounds?|^£$/i.test(selected))return 'GBP';
    return selected.slice(0,45);
  }
  function guide(page,fields=page?.rows||[]){
    if(!page?.likely||page.blocked)return;
    const min=fields.filter(f=>bound(f)==='minimum'),max=fields.filter(f=>bound(f)==='maximum');
    if(min.length!==1||max.length!==1)return;
    const pair=[min[0],max[0]],optional=pair.every(f=>!f.required);
    const selectors=fields.filter(f=>f.type==='select'&&/currency/i.test(f.label));
    const money=selectors.find(f=>/\bsalaryCurrency\b/i.test(f.hint))||(selectors.length===1&&!/bonus/i.test(selectors[0].hint+' '+selectors[0].label)?selectors[0]:undefined);
    const unit=currency(money),job=page.job||{};
    const roles=job.roles?.length?job.roles:[job.title];
    const multi=!!job.multi||roles.length>1;
    const quotes=[];
    if(page.host==='apply.deshaw.com'){
      for(const role of roles){
        const row=shaw.find(([re])=>re.test(norm(role)));
        if(!row)continue;
        const [,label,slug,low,high,period]=row;
        quotes.push({label,href:'https://www.deshaw.com/careers/'+slug,low,high,period});
      }
    }
    const suggest=!multi&&unit==='USD'&&quotes[0]?.period==='year'?quotes[0]:undefined;
    const advice=multi?'One range would apply to every selected role. '+(optional?'Leave it blank when locations, pay periods or job levels differ.':'Check the range with the recruiter first.'):
      suggest?'Compare the posted base with your target before filling. Bonuses stay separate.':
      quotes[0]?.period==='month'?'This internship lists monthly pay. Check which period the form expects.':
      quotes[0]?.period==='year'?'Select USD on the form and rescan to use the published range.':
      'No confirmed base range for this role. '+(optional?'Keep it open to avoid setting a low target.':'Check the local market before choosing a range.');
    const key=JSON.stringify([page.id,page.host,job.company,job.title,roles,multi,unit,money?.id,pair.map(f=>[f.id,f.signature,f.empty,f.required])]);
    return {pair,unit,quotes,suggest,optional,advice,key,empty:pair.every(f=>f.empty)};
  }
  function range(min,max){
    const values=[min,max].map(v=>String(v).trim());
    if(!values.every(v=>/^[1-9]\d{0,11}$/.test(v))||Number(min)>Number(max))throw Error('Use positive whole amounts with the minimum first.');
    return values;
  }
  async function commit(plan,min,max,scan,fill){
    const values=range(min,max),fresh=guide(await scan());
    if(!plan?.empty||!fresh?.empty||fresh.key!==plan.key)throw Error('The form or currency changed. Rescan before filling.');
    return fill(fresh.pair.map((field,i)=>({field,value:values[i]})));
  }
  function render(container,{page,fields,busy,scan,fill}){
    if(!container)return;
    const plan=guide(page,fields);
    if(!plan){container.replaceChildren();delete container.payKey;return;}
    if(container.payKey===plan.key&&container.firstElementChild){
      for(const el of container.querySelectorAll('button,input'))el.disabled=!!busy;
      return;
    }
    container.payKey=plan.key;
    const node=(tag,text='',cls='')=>{const e=document.createElement(tag);e.textContent=text;e.className=cls;return e;};
    const format=n=>n.toLocaleString('en-US');
    const details=node('details','','fit');
    details.open=!!container.firstElementChild?.open;
    container.replaceChildren(details);
    details.append(node('summary','Base salary guide'+(plan.optional?' · Optional':'')+(plan.unit?' · '+plan.unit:'')),node('p',plan.advice));
    for(const q of plan.quotes){
      const link=node('a',q.label+' ↗','link');
      link.href=q.href;link.rel='noopener noreferrer';link.target='_blank';
      const value=q.low?'$'+format(q.low)+(q.high!==q.low?'–$'+format(q.high):'')+' / '+q.period:'No range listed';
      const row=node('div','','row');
      row.append(link,node('small',value));details.append(row);
    }
    if(plan.quotes.length)details.append(node('small','Employer postings checked 24 Dec 2026. Open the links to confirm current figures.'));
    if(!plan.empty){details.append(node('small','Existing salary entries kept. Clear both fields and rescan to replace them.'));return;}
    const inputs=node('div','','row');
    function amount(title,v){
      const label=node('label',title),input=node('input');
      input.type='text';input.inputMode='numeric';input.autocomplete='off';input.maxLength=12;
      input.value=v?String(v):'';input.disabled=!!busy;
      label.append(input);inputs.append(label);return input;
    }
    const min=amount('Minimum',plan.suggest?.low),max=amount('Maximum',plan.suggest?.high);
    const button=node('button','Fill base range'+(plan.unit?' · '+plan.unit:''),'wide');
    button.type='button';button.disabled=!!busy;
    const status=node('small');status.setAttribute('role','status');
    const refresh=()=>{
      if(!min.value&&!max.value){status.textContent='Enter your own whole amounts. Check the form currency first.';return;}
      try{
        const [a,b]=range(min.value,max.value).map(Number);
        status.textContent=[plan.unit||'Check the form currency',a===b?format(a)+' for both fields':format(a)+' to '+format(b)].join(' · ');
      }catch(e){status.textContent=e.message;}
    };
    min.oninput=max.oninput=refresh;refresh();
    button.onclick=async()=>{
      button.disabled=true;
      try{await commit(plan,min.value,max.value,scan,fill);}
      catch(e){status.textContent=e.message;}
      finally{button.disabled=false;}
    };
    details.append(inputs,status,button);
  }
  function open(container){
    const details=container?.querySelector('details');
    if(details){details.open=true;details.scrollIntoView({block:'nearest'});details.querySelector('summary').focus({preventScroll:true});}
  }
  globalThis.SAPay={render,open,guide,commit,isBase:f=>!!bound(f)};
})();
