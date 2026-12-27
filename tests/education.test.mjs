import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/rules.js';
import '../extension/education.js';

const {option,queries,match}=SAEducation;
const dhanbad='Indian Institute of Technology (Indian School of Mines), Dhanbad';
const record={school:'University of Example, Newton',degree:'B.Tech.',major:'Physics',
  degreeStatus:'Graduated',gpa:'8.20',scale:'10',gradYear:'2024',startYear:'2020'};
const data={profile:{education:[record,{school:'College A',degree:'Master of Science',gradYear:'2028'}]},prefs:{fillGrades:true}};
const field=(label,more={})=>({label,type:'text',section:'Education',...more});

test('D. E. Shaw institution catalog and separated GPA fields',()=>{
  const wrong='Indian Institute of Science & Management Ranchi - Jharkhand - India';
  const short='Indian School of Mines - Dhanbad - Jharkhand - India';
  const long='Indian Institute of Technology (Indian School of Mines) - Dhanbad - Jharkhand - India';
  assert.equal(option([wrong],dhanbad,'school'),-1);
  assert.equal(option([wrong,short],dhanbad,'school'),1);
  assert.equal(option([wrong,long],dhanbad,'school'),1);
  assert.equal(option([wrong,short,long],dhanbad,'school'),2);
  assert.equal(option([long,short,wrong],dhanbad,'school'),0);
  assert.equal(option([wrong,short,long,long],dhanbad,'school'),-1);
  assert.equal(match(field('Degree Status *',{type:'select',options:['Now attending','Graduated','Incomplete']}),data).value,'Graduated');
  assert.equal(match(field('Field of Study (Max 2)',{type:'combobox'}),data).value,'Physics');
  assert.equal(match(field('Honors: (Max 2)',{type:'combobox'}),data),null);
  const withMore={...data,profile:{education:[{...record,majorGpa:'3.5',majorScale:'4',honors:'Example distinction'}]}};
  assert.equal(match(field('Honors: (Max 2)',{type:'combobox'}),withMore).value,'Example distinction');
  for (const [label,value,majorValue] of [['Achieved','8.20','3.5'],['Total','10','4']]) {
    const overall=field('GPA/Grade (Cumulative) '+label,{type:'number'});
    const major=field('GPA/Grade (Major) '+label,{type:'number'});
    assert.equal(match(overall,data).value,value);
    assert.equal(match(major,data),null);
    assert.equal(match(major,withMore).value,majorValue);
    assert.equal(match(overall,withMore).value,value);
    assert.equal(match(overall,{...withMore,prefs:{fillGrades:false}}),null);
  }
});

test('Complete institution aliases never collapse unrelated IITs or university campuses',()=>{
  const wrong=['IIT Bombay','Indian Institute of Technology Delhi','IIT (BHU) Varanasi',
    'Indian Institute of Technology','Dhanbad','Jharkhand','ISM','ISM University','IIT Kharagpur, Dhanbad Centre'];
  for(const label of ['Indian School of Mines','Indian School of Mines University, Dhanbad',
    'Indian Institute of Technology (ISM) Dhanbad','IIT (ISM), Dhanbad, Jharkhand, India',
    'IIT Dhanbad','ISM Dhanbad','I.I.T. (I.S.M.) Dhanbad','Indian Institute of Technology, Dhanbad – India']){
    assert.equal(option([...wrong,label],dhanbad,'school'),wrong.length,label);
    assert.equal(option([dhanbad],label,'school'),0,label);
  }
  assert.equal(option(wrong,dhanbad,'school'),-1);
  assert.equal(option(['IIT ISM Dhanbad','Indian School of Mines'],dhanbad,'school'),-1);
  assert.equal(option([dhanbad,dhanbad],dhanbad,'school'),-1);
  assert.equal(option(['University of Example (Newton)'],'Univ. of Example, Newton','school'),0);
  assert.equal(option(['University of Example'],'University of Example (Newton)','school'),-1);
  assert.equal(option(['Universität Zürich'],'Universitat Zurich','school'),0);
  assert(queries(dhanbad,'school').includes('Indian School of Mines'));
  assert.deepEqual(queries(record.school,'school'),[record.school]);
});

test('Specific degrees outrank levels. A major is never broadened to a different program',()=>{
  const values=['Ph.D.','Bachelor’s Degree','B.E.','B.S.','Bachelor of Technology (B.Tech.)'];
  assert.equal(option(values,'B.Tech','degree'),4);
  assert.equal(option(values.slice(0,-1),'B.Tech.','degree'),1);
  assert.equal(option(['Bachelor of Science','B.E.','M.Tech.'],'B.Tech','degree'),-1);
  assert.equal(option(['Bachelor of Science'],'Bachelor’s Degree','degree'),-1);
  assert.equal(option(['B.E./B.Tech.'],'Bachelor of Technology','degree'),0);
  assert.equal(option(['PhD'],'Doctor of Philosophy','degree'),0);
  assert.equal(option(['Electrical, Electronics and Communications Engineering','Electrical Engg.'],'Electrical Engineering','major'),1);
  assert.equal(option(['Electrical Engineering Technology','Electrical and Electronics Engineering'],'Electrical Engineering','major'),-1);
  assert.equal(option(['Electrical Engineering (EE)'],'EE','major'),0);
});

test('Degree completion requires a supplied status, never just the graduation year',()=>{
  const status=field('Degree status *',{type:'select',options:['In progress','Degree awarded','Dropped out']});
  assert.deepEqual(match(status,data),{kind:'fact',key:'degreeStatus',value:'Graduated'});
  assert.equal(match({...status,index:1},data),null);
  assert.equal(match({...status,options:['Not completed','In progress']},data),null);
  assert.equal(match(field('Have you graduated?',{type:'radio',options:['Yes','No']}),data).value,'Yes');
  assert.equal(match(field('Have you graduated?',{index:1}),data),null);
  assert.equal(match(field('Degree status',{section:''}),{profile:{...record,degreeStatus:''}}),null);
  assert.equal(match(field('Graduation year (optional)',{index:1}),data).value,'2028');
  assert.equal(match(field('Major',{index:1}),data),null);
  assert.equal(match(field('Degree',{index:2}),data),null);
  assert.equal(match(field('Discipline'),data).value,'Physics');
  assert.equal(match(field('Honors'),data),null);
});

test('No filling other people or unrelated questions, malformed dates or out-of-scope forms',()=>{
  for(const f of [
    field('Degree',{section:'References'}),field('Degree',{section:'Work Experience'}),
    field('University',{hint:'managerCollege'}),field('Degree',{type:'file'}),
    field('Highest degree',{type:'checkbox'}),field('Major',{guidance:'Enter your second major'}),
    field('Degree',{max:2}),field('School',{index:-1}),field('School',{type:'number'}),
    field('Expected date of graduation'),field('Graduation year',{section:'High school'}),
    field('Degree status',{section:'Spouse education'}),field('Discipline',{section:''}),
    field('Name'),field('High school GPA')
  ])assert.equal(match(f,data),null,f.label);
});

test('GPA scale controls honor saved preferences and compatible numeric formats',()=>{
  for(const label of ['GPA','CGPA','GPA (out of 10)','GPA / CGPA','Overall GPA']){
    assert.equal(match(field(label),data).value,'8.20');
  }
  assert.equal(match(field('Out of',{type:'select',options:['4','10.0','100']}),data).value,'10');
  assert.equal(match(field('GPA scale',{type:'combobox',options:['4-point scale','10-point scale']}),data).key,'scale');
  assert.equal(match(field('GPA'),{...data,prefs:{fillGrades:false}}),null);
  for(const f of [field('GPA out of 4'),field('GPA',{guidance:'Please report on a 4.0 scale'}),
    field('GPA',{index:1}),field('Class XII GPA'),field('GPA',{guidance:'Convert to a percentage'}),
    field('GPA scale',{type:'radio',options:['4','5']}),field('Out of',{section:''})]){
    assert.equal(match(f,data),null);
  }
});
