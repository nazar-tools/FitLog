const test=require('node:test');
const assert=require('node:assert/strict');
const L=require('../js/labs');
const backup=require('../js/backup');
const {SCHEMA_VERSION,runMigrations}=require('../js/migrations');
const day='2026-01-03';
const sample={date:'2026-01-01',marker:'Sample A',panel:'Panel A',result:'12.0',unit:'U/L',reference:'10–12'};
const stage=(rows,old=[])=>L.stage({format:L.format,results:rows},old,day);
const status=(result,reference,flag='')=>L.status({result,reference,flag});
test('Numeric comparisons preserve strictness at the boundary, including zero',()=>{
  for(const [ref,expected] of [['<2','High'],['≤2','In range'],['>=2','In range'],['>2','Low'],['2–5','In range'],['0-2','In range']]){
    assert.equal(status('2',ref),expected);
  }
  assert.equal(status('0','0–2'),'In range');
  assert.equal(status('-2','-1 to 2'),'Low');
  assert.equal(status('13','10–12'),'High');
  assert.equal(status('11','10–12','Flagged'),'Flagged');
});
test('Bounded and qualitative observations are never treated as absolute numbers',()=>{
  for(const value of ['<0.1','≤1','Negative','Clear',''])assert.equal(L.number(value),null);
  assert.equal(status('<0.1','0.2–3'),'');
  assert.equal(status('10','Not established'),'');
  assert.equal(status('Negative','Negative/Trace'),'');
  assert.equal(stage([{...sample,result:0}]).additions[0].result,'0');
});
test('No duplicate, conflicting, or ambiguous-time reading overwrites a saved result',()=>{
  const old=stage([{...sample,time:'09:00'}]).additions;
  const source=structuredClone(old);
  const next=stage([old[0],{...sample,result:'11'}, {...sample,time:'09:01'}],old);
  assert.equal(next.additions.length,1);
  assert.deepEqual(next.skipped.map(r=>r.conflict),[false,true]);
  assert.deepEqual(old,source);
  assert.equal(stage([sample,sample]).skipped.length,1);
});
test('Group matching measurements by marker, panel and exact unit, latest first',()=>{
  const newDraw={...sample,date:day,reference:'13–15'};
  const groups=L.group(stage([sample,newDraw,{...sample,unit:'mU/L'},{...sample,panel:'Other'}]).additions);
  assert.equal(groups.length,3);
  assert.deepEqual(groups[0].map(L.status),['Low','In range']);
  assert.equal(groups[0][0].date,day);
});
test('Reject malformed, oversized and future values before any writes',()=>{
  for(const change of [{date:'2025-02-29'},{date:'2026-01-04'},{time:'29:00'},{result:''},{result:false},{result:'1.4.4'},{marker:' '},{unit:'u'.repeat(31)},{reference:'12–3'},{flag:'xx'},{unknown:true}]){
    assert.throws(()=>stage([sample,{...sample,...change}]),/Result 2/);
  }
  assert.throws(()=>L.stage({results:[sample]}));
  assert.throws(()=>stage([]));
});
test('v100 upgrades only the version and full restore validates labs',()=>{
  const prior={version:21,settings:{weekTarget:4},entries:[],exercises:[],measurements:[],pendingLifts:[]};
  const current=runMigrations(structuredClone(prior),{});
  assert.deepEqual(current,{...prior,version:SCHEMA_VERSION});
  const ctx={schemaVersion:SCHEMA_VERSION,macroKeys:[],todayIso:day};
  const labResults=stage([sample]).additions;
  assert.equal(backup.validate({...current,labResults},ctx),null);
  assert.match(backup.validate({...current,labResults:[sample,sample]},ctx),/Repeated/);
  assert.match(backup.validate({...current,labResults:[{result:12}]},ctx),/Invalid/);
  assert.match(backup.validate({format:L.format,results:[sample]},ctx),/Manage/);
  assert.match(backup.validate({...current,labResults},{...ctx,schemaVersion:21}),/newer/);
});
