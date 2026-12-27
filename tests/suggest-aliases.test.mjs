import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/rules.js';
import '../extension/education.js';
import '../extension/studio.js';
import '../extension/writing.js';
import '../extension/facts.js';
import '../extension/suggest.js';

const education=[{school:'Example Institute',major:'Physics',degree:'Bachelor',gradYear:'2025',startYear:'2021'}];
const profile={education,portfolio:'https://example.org/me',linkedin:'https://example.org/network'};
function find(label,extra={},disabled=[],local=profile){
  return SASuggest.available([{id:'q',type:'text',kind:'unknown',empty:true,section:'Education',label,...extra}],
    {profile:local,prefs:{disabled}});
}

test('unfamiliar labels offer only the matching local key',()=>{
  for(const [label,key] of [['Awarding body','school'],['Your principal subject','major'],
    ['Level of academic attainment','degree'],['Year of conferral','gradYear'],['Entry year','startYear'],
    ['Please share your personal webpage','portfolio'],['Linked In profile URL','linkedin']]){
    const extra=key in profile?{section:'',type:'url'}:{};
    const fields=find(label,extra);
    const value=profile[key]??education[0][key];
    assert.deepEqual(fields[0]?.records,[{key,value}],label);
    const req=SASuggest.attach(null,fields);
    assert(!req.prompt.includes(value));
    assert.equal(SAWrite.parse(JSON.stringify({answers:[{id:'q',text:'unlisted'}]}),req).size,0);
    assert.equal(find(label,extra,[key]).length,0);
  }
});

test('ambiguous, sensitive and incompatible answers stay out of classification',()=>{
  for(const [label,extra] of [['Entry year',{section:''}],['Principal subject',{guidance:'Include passport number'}],
    ['Degree and institution'],['Personal website or LinkedIn profile',{section:''}],
    ['Year of conferral',{max:3}],['Principal subject',{type:'select',options:['Law','Art']}],
    ['Personal webpage',{section:'',hint:'tax id'}],['Your preferred principal subject']])
    assert.deepEqual(find(label,extra),[],label);
  assert.deepEqual(find('Principal subject',{},[],{education:[...education,...education]}),[]);
});

test('semantic matching uses form context, excludes values and requires a valid record',()=>{
  const extra={section:'',surface:'event registration'};
  const fields=find('Which subject did you concentrate on during your undergraduate studies?',extra);
  const req=SASuggest.attach(null,fields);
  assert.match(req.prompt,/event registration/);
  assert.doesNotMatch(req.prompt,/Physics|Example Institute|example.org|2025/);
  const answer=text=>SAWrite.parse(JSON.stringify({answers:[{id:'q',text,sources:[]}]}),req);
  assert.equal(answer('major').get('q').text,'Physics');
  assert.equal(answer('invented').size,0);
  assert.equal(answer('Physics').size,0);
  for(const changed of [{otherPerson:true},{touched:true},{empty:false},{guidance:'Enter your passport number'}])
    assert.deepEqual(find('Training focus',{...extra,...changed}),[]);
  const menu=find('Scholastic focus',{...extra,kind:'review',type:'select',options:['Physics','Art']});
  assert.deepEqual(menu[0].records,[{key:'major',value:'Physics'}]);
  assert.deepEqual(find('Scholastic focus',{...extra,type:'select',options:['Yes','No']}),[]);
});
