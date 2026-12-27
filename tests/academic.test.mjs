import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/rules.js';
import '../extension/portal.js';
import '../extension/studio.js';
import '../extension/writing.js';
const profile={city:'Default',bangaloreRoles:'Yes',mpiApplication:'/applications/123/edit',mpiRefName:'Example Referee',mpiRefEmail:'ref@example.org',mpiBirthCity:'Example town',education:[{degree:'Bachelor of Arts',school:'University',gpa:'8.25',scale:'10'}]};
const data={profile,prefs:{fillGrades:true,context:'all'}};
const page={likely:true,host:'apply.cis.mpg.de',job:{mpi:true,application:profile.mpiApplication},rows:[]};
const match=(mpiKey,props={})=>SAPortal.match({mpiKey,type:'text',label:'Example'},data,{...page,...props});
test('A specific role city can override the default but never a postal or academic record',()=>{
 const city=(job,f={})=>SAPortal.roleLocation({label:'Current city',...f},{kind:'fact',key:'city',value:'Default'},profile,{likely:true,job}).value;
 assert.equal(city({location:'Bengaluru, Karnataka, India'}),'Bangalore');
 assert.equal(city({title:'Engineer (Bangalore)'},{options:['Bengaluru']}),'Bengaluru');
 for(const job of [{location:'New York'},{location:'Bangalore / Hyderabad'},{location:'Bengaluru',multi:true},{location:'Bengaluru',mpi:true},{description:'Bangalore'}])assert.equal(city(job),'Default');
 for(const f of [{section:'Education'},{label:'Home city'},{hint:'postal_address'}])assert.equal(city({location:'Bangalore'},f),'Default');
});
test('The degree level and GPA scale come from one record',()=>{
 assert.equal(match('ugrad-overall_gpa').value,'8.25/10');
 for(const k of ['ugrad-major_gpa','masters-university','masters-degree_type','masters-overall_gpa','masters-year','ugrad-class_rank','ugrad-num_students'])assert.equal(match(k).kind,'review');
 assert.equal(SAPortal.match({mpiKey:'ugrad-overall_gpa'},{...data,prefs:{fillGrades:false}},page).kind,'review');
});
test('A referee is tied to one application and cannot complete a different person’s entry',()=>{
 assert.equal(match('ref_0-name').value,profile.mpiRefName);
 assert.equal(match('ref_0-email',{rows:[{mpiKey:'ref_0-name',refereeValue:'Another referee'}]}).kind,'review');
 assert.equal(match('ref_0-email',{job:{mpi:true,application:'/applications/42/edit'}}).kind,'review');
 assert.equal(match('ref_1-email').kind,'review');
});
test('Full context excludes application-only profile details',()=>{
 const result=SAWrite.batch([{id:'Q1',kind:'essay',label:'Why this role?'}],{company:'Example',title:'Developer',description:''},data);
 assert(!result.prompt.includes('mpiBirthCity')&&!result.prompt.includes(profile.mpiRefEmail));
});
test('Only an unambiguous CV label should match',()=>{
 const file=label=>SARules.match({type:'file',label}).kind;
 assert.equal(file('CV (Resume)'),'resume');
 for(const label of ['Undergraduate Transcript','CV (Resume) and transcript','Statement of Purpose','Master’s Transcript'])assert.equal(file(label),'review');
});
