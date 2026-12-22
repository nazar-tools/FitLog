const {test} = require('node:test');
const assert = require('node:assert/strict');
const B = require('../js/body.js');
const backup = require('../js/backup.js');
const {SCHEMA_VERSION,runMigrations} = require('../js/migrations.js');
const waist = {tracker:'Waist',date:'2026-01-07',value:32,unit:'in'};
const before = () => ({
  trackers:[{id:'a',name:'Weight',unitKind:'weight'},{id:'b',name:'Waist',unitKind:'length'}],
  measurements:[{id:'original',date:'2026-01-06',trackerId:'b',value:81}]
});
const options = {
  kgPerLb:0.45359237,
  id:(() => {let n=0;return prefix=>prefix+'_'+(++n);})(),
  validDate:d=>backup.validDate(d,'2026-01-08')&&d<='2026-01-08',
  check:(tracker,v)=>v<=0 ? 'Out of range' : null
};
const stage = (rows,source=before())=>B.stage(rows,source,options);
test('Preview maps case and whitespace, preserves the source and converts once',()=>{
  const source=before();
  const {trackers,additions}=stage([{...waist,tracker:' waist  '},{...waist,tracker:'Weight',unit:'kg',value:45.359237}],source);
  assert.deepEqual(source,before());
  assert.equal(trackers.length,2);
  assert.equal(additions[0].trackerId,'b');
  assert.equal(additions[0].value,81.28);
  assert.ok(Math.abs(additions[1].value-100)<1e-8);
});
test('The preview never overwrites an existing reading or a previous input row',()=>{
  const rows=[waist,waist,{...waist,date:'2026-01-06'}];
  const preview=stage(rows);
  assert.deepEqual(preview.skipped.map(s=>s.reason),['Duplicate','Date already used']);
  assert.equal(preview.additions.length,1);
  assert.equal(stage(rows,{trackers:preview.trackers,measurements:[...before().measurements,...preview.additions]}).additions.length,0);
});
test('Two sides create separate optional Body trackers and retain notes',()=>{
  const rows=['Biceps · L','Biceps · R'].map(tracker=>({...waist,tracker,note:' Relaxed ',unit:'cm',value:33.25}));
  const {trackers,additions}=stage([...rows,{...rows[0],date:'2026-01-08'}]);
  assert.equal(trackers.length,4);
  assert.equal(trackers[2].showOnDashboard,false);
  assert.notEqual(additions[0].trackerId,additions[1].trackerId);
  assert.equal(additions[0].note,'Relaxed');
  assert.equal(additions[0].trackerId,additions[2].trackerId);
});
test('Invalid units, dates or values abort the entire preview',()=>{
  for (const wrong of [{unit:'lb'},{tracker:'Other',unit:'%'},{value:'30'},{value:Infinity},{value:-1},
       {trackerId:'a'},{trackerId:'unlisted'},{date:'2026-02-29'},{date:'2026-01-09'},{note:'x'.repeat(201)}]){
    const source=before();
    assert.throws(()=>stage([waist,{...waist,...wrong}],source),/Row 2/);
    assert.deepEqual(source,before());
  }
  assert.throws(()=>stage({entries:[]}));
});
test('Ambiguous or archived trackers require resolution',()=>{
  const source=before();
  source.trackers.push({name:'Waist',unitKind:'length',id:'c'});
  assert.throws(()=>stage([waist],source),/More than one/);
  assert.equal(stage([{...waist,trackerId:'c'}],source).additions[0].trackerId,'c');
  source.trackers[2].archived=true;
  assert.throws(()=>stage([{...waist,trackerId:'c'}],source),/restore/);
});
test('Backups with or without partial plans load. Orphan and duplicate plans fail validation',()=>{
  const draft={exerciseId:'press',entryId:'saved',session:'main',date:'2026-01-07',rows:[{weight:135,reps:'5',rpe:''}]};
  const source={exercises:[{id:'press',name:'Bench',kind:'weight'}],entries:[{id:'saved',exerciseId:'press',date:draft.date,training:'main',sets:[{weight:130,reps:5}]}]};
  const check=pendingLifts=>backup.validate({...source,pendingLifts},{schemaVersion:SCHEMA_VERSION,macroKeys:[]});
  assert.equal(check(),null);assert.equal(check([draft]),null);
  assert.ok(check([draft,draft]));
  assert.ok(check([{...draft,entryId:'missing'}]));
  assert.ok(check([{...draft,rows:[{reps:'bad'}]}]));
});

test('v98 migration changes only the schema version and prevents an old import',()=>{
  const old={version:19,settings:{homeSections:{training:false},extra:'keep'},exercises:[],entries:[],...before()};
  const source=JSON.parse(JSON.stringify(old));
  const upgraded=runMigrations(source,{});
  assert.deepEqual(upgraded,{...old,version:SCHEMA_VERSION});
  assert.match(backup.validate(upgraded,{schemaVersion:19,macroKeys:[]}),/newer/);
  assert.equal(backup.validate(upgraded,{schemaVersion:SCHEMA_VERSION,macroKeys:[]}),null);
});
