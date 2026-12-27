import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/rules.js';
import '../extension/facts.js';

test('Workday shortlists saved skills by role and avoids equivalent chips',()=>{
  const p={workdaySkills:'Python,SQL,C++,Machine Learning,Git,PyTorch,Deep Learning,Algorithms,Debugging,Linux,Unit Testing,JavaScript,Data Structures'};
  const j={title:'Graduate Talent (AI Software Development Engineer)',description:'Use PyTorch with TensorFlow.'};
  const top=SAFacts.workdaySkills(p,j);
  assert.equal(top[0],'PyTorch');
  assert.equal(top.length,10);
  assert(!top.includes('TensorFlow'));
  assert.deepEqual(SAFacts.workdaySkills(p,j,null,['C++ Programming Language','Machine Learning (ML)']),top.filter(x=>!['C++','Machine Learning'].includes(x)));
  assert.deepEqual(SAFacts.workdaySkills(p,j,null,top),[]);
  assert.deepEqual(SAFacts.workdaySkills({},j),[]);
  assert.equal(SAFacts.workdaySkills(p,{title:'SQL Data Engineer'})[0],'SQL');
});
test('Workday matching preserves skill distinctions and only uses confirmed fluency',()=>{
  assert.equal(SARules.option(['C','C#','C++ Programming Language'],'C++','wdSkills'),2);
  assert.equal(SARules.option(['JavaScript'],'Java','wdSkills'),-1);
  assert.equal(SARules.option(['Machine Learning (ML)'],'Machine Learning','wdSkills'),0);
  assert.equal(SARules.option(['1 - Basic','5 - Fluent'],'Fluent','wdLevel'),1);
  assert.equal(SARules.option(['Native / Fluent'],'Fluent','wdLevel'),0);
  assert.equal(SARules.option(['Native','Beginner'],'Fluent','wdLevel'),-1);
});
