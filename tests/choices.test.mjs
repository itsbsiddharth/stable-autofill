import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/rules.js';
import '../extension/facts.js';

const {academic, interests, layoutProfile, reference}=SAFacts;
const field=(label,props={})=>({label,type:'text',...props});

test('layout only joins applicant names for an opted-in two-part form',()=>{
  const profile={first:'Alex',middle:'Robin',last:'Baker',full:'Alex Robin Baker'};
  const data={profile,prefs:{joinMiddle:true}};
  const first=field('First name');
  const last=field('Last name');
  assert.deepEqual(layoutProfile(first,[first,last],data),{...profile,first:'Alex Robin'});
  assert.equal(layoutProfile(last,[first,last],data),profile);
  assert.equal(layoutProfile(first,[first,last],{...data,prefs:{}}),profile);
  assert.equal(layoutProfile(first,[first],data),profile);
  for(const middle of [field('Middle name'),field('Middle initial (optional)'),field('',{auto:'additional-name'})]){
    assert.equal(layoutProfile(first,[first,middle,last],data),profile);
  }
  const refFirst=field('First name',{section:'Professional References'});
  const refLast=field('Last name',{section:'Professional References'});
  assert.equal(layoutProfile(refFirst,[refFirst,refLast],data),profile);
  assert.equal(layoutProfile(first,[first,refLast],data),profile);
  assert.equal(layoutProfile(first,[first,{...first},last],data),profile);
  const joined={...profile,first:'Alex Robin'};
  assert.equal(layoutProfile(first,[first,last],{...data,profile:joined}),joined);
});

test('project interest suggestions preserve actual option labels and omit unrelated history',()=>{
  const group=field('Which kinds of projects are you most excited about working on? *',{
    type:'checkbox',options:['Server','Cloud','Performance','Observability']
  });
  const data={prefs:{interests:[' server ','Cloud Computing','PERFORMANCE','Server'],
    interestReasons:{server:'Backend systems',Cloud:'Distributed computing'}},
    stories:[{id:'P1',title:'Past coursework'}]};
  assert.deepEqual(interests(group,data),['Server','Performance']);
  assert.deepEqual(reference(group,data),{
    topic:'interests',title:'Project interests',facts:['Server · Backend systems','Performance']
  });
  assert.deepEqual(interests({...group,options:['Server','SERVER']},data),[]);
  assert.deepEqual(interests({...group,label:'Which projects have you worked on?'},data),[]);
  assert.deepEqual(interests({...group,type:'radio'},data),[]);
  assert.equal(reference(group,{...data,prefs:{}}),undefined);
});

test('travel uses a saved answer only on the exact question',()=>{
  const question='We require all colleagues to meet in person 2-4 times a year, at internal company events lasting between 1-2 weeks. We try to pick new and interesting locations that will likely require international travel and entry requirement visas and vaccinations. Are you willing and able to commit to this?';
  const prefs={schoolAnswers:{travel:'Yes'}};
  const travel=field(question,{type:'select'});
  assert.deepEqual(academic(travel,prefs),{kind:'fact',key:'schoolAnswers',value:'Yes'});
  assert.equal(academic(travel,{}),null);
  assert.equal(academic({...travel,label:'Are you willing to travel?'},prefs),null);
  assert.equal(academic({...travel,type:'checkbox'},prefs),null);
  assert.equal(academic({...travel,label:question+' I agree.'},prefs),null);
});
