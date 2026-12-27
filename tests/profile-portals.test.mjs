import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/rules.js';
import '../extension/portal.js';

const profile={full:'Robin Example',email:'robin@example.org',phone:'2025550101',
  location:'Example City',github:'https://github.com/example',linkedin:'https://linkedin.com/in/example',
  portfolio:'https://example.org'};
const match=(label,field={},page={},disabled=[])=>SAPortal.match(
  {label,type:'text',empty:true,...field},{profile,prefs:{disabled}},
  {likely:true,host:'jobs.lever.co',...page});

test('Applicant contact aliases on job portals use saved facts',()=>{
  for(const [label,key,type,host] of [
    ['Candidate full name *','full','text','jobs.eu.lever.co'],
    ['Applicant email address','email','email','jobs.lever.co'],
    ['Primary mobile number','phone','tel','jobs.lever.co'],
    ['Where are you currently based?','location','text','jobs.ashbyhq.com'],
    ['LinkedIn profile, if available','linkedin','url','jobs.ashbyhq.com'],
    ['GitHub profile link (optional)','github','url','jobs.lever.co'],
    ['Website / Portfolio URL','portfolio','url','jobs.lever.co']
  ]){
    const result=match(label,{type},{host});
    assert.equal(result?.key,key,label);
    assert.equal(result?.value,profile[key],label);
  }
  assert.equal(match('Personal website link',{section:'Links'},{host:'careers.example.org',profile:true})?.value,profile.portfolio);
});

test('Portal aliases preserve context, exclusions and manual input',()=>{
  const label='Applicant email address';
  for(const page of [{likely:false},{blocked:true},{verification:true},{restriction:'restricted'},
    {host:'jobs.lever.co.example.org'},{host:'example.org'}])
    assert.notEqual(match(label,{},page)?.kind,'fact');
  for(const field of [{touched:true},{empty:false},{index:1},{section:'References'},
    {section:'Work Experience'},{type:'tel'},{max:4},{hint:'managerEmail'},
    {guidance:'Emergency contact'},{guidance:'Password reset'},{hint:'referral_email'}])
    assert.notEqual(match(label,field)?.kind,'fact',JSON.stringify(field));
  assert.notEqual(match(label,{},{},['email'])?.kind,'fact');
  for(const q of ['Preferred job location','Other website','Company portfolio','GitHub repository URL'])
    assert.notEqual(match(q)?.kind,'fact',q);
});
