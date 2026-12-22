const test = require('node:test');
const assert = require('node:assert/strict');
const {workoutWeeks} = require('../js/calc');
const {suggest} = require('../js/progression');
const {validate} = require('../js/backup');
const {SCHEMA_VERSION,runMigrations} = require('../js/migrations');
const sessions = (...days) => days.map(d=>({type:d<0?'cardio':'strength',date:'2026-12-'+String(Math.abs(d)).padStart(2,'0')}));
const count=(entries,date,goal,source)=>workoutWeeks(entries,e=>e.type,date,goal,source);

test('Count one workout per date, ignore future dates and daily tasks',()=>{
  const w=count([...sessions(21,-21,22,22,23),{date:'2026-12-20',type:null}],'2026-12-22');
  assert.equal(w.days,2);
  assert.equal(w.goal,3);
  assert.equal(w.current,0);
  assert.equal(w.dates.size,2);
});
test('A pending week keeps the prior streak through Sunday and lapses on Monday',()=>{
  const log=sessions(7,8,13,14,16,20,21,22);
  const w=count(log,'2026-12-27');
  assert.equal(w.current,2);
  assert.equal(w.best,2);
  assert.equal(count(log,'2026-12-28').current,0);
  assert.equal(count([...log,...sessions(27)],'2026-12-28').current,3);
  assert.equal(count(log,'2026-12-28').best,2);
});
test('Select lifting, cardio or both, and allow the original once-weekly rule',()=>{
  const entries=sessions(14,-14,-20,21,22,-22,-23);
  assert.equal(count(entries,'2026-12-23',2,'cardio').current,2);
  assert.equal(count(entries,'2026-12-23',2,'strength').current,1);
  assert.equal(count(entries,'2026-12-23',3,'all').current,1);
  assert.equal(count(entries,'2026-12-23',1,'strength').current,2);
  assert.equal(count(entries,'2026-12-23',7,'all').current,0);
});
test('A v99 upgrade preserves settings and original entries, including untagged work',()=>{
  const old={version:20,settings:{theme:'dark',homeOrder:['training','checklist']},exercises:[],entries:[],pendingLifts:[]};
  assert.deepEqual(runMigrations(structuredClone(old),{}),{...old,version:SCHEMA_VERSION});
});
test('Pending manual and light workouts match only their saved entry type',()=>{
  const date='2026-01-07';
  for (const light of [true,false]){
    const source={exercises:[{id:'pull',name:'Pull-up',kind:'reps'}],
      entries:[{id:'saved',exerciseId:'pull',date,light,sets:[{addedWeight:15,reps:5}]}]};
    const check=session=>validate({...source,pendingLifts:[{exerciseId:'pull',entryId:'saved',session,date,rows:[{addedWeight:15,reps:'4',rpe:''}]}]},{schemaVersion:SCHEMA_VERSION,macroKeys:[]});
    assert.equal(check(light?'practice':'regular'),null);
    assert.ok(check(light?'regular':'practice'));
  }
});
test('The existing progression fallback leaves an unknown load blank',()=>{
  const plan=history=>suggest(history,'2026-01-07','main',5,{});
  assert.equal(plan([]).weight,null);
  assert.equal(plan([{id:'e',date:'2026-01-01',sets:[{weight:135,reps:5}]}]).weight,115);
});
