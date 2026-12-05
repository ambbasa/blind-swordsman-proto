import assert from 'node:assert/strict';
import { newSignature, tickSignature, signatureCut, signatureInput } from '../../v2/js/modules/signatureRites.js';

const clip = (x,z) => ({x,z});
const home = {x:0,z:0}, hero = {x:3,z:0};
function encounter(kind,cycle=false) {
  const boss = { ...home, r:1 };
  return {boss, r:newSignature(kind,boss,hero,home,clip,cycle)};
}
function tick(e,p,dt) { return tickSignature(e.r,e.boss,p,dt,clip); }
for (const fps of [20,30,60,120]) {
  for (const outcome of ['clear','evade','hit']) {
    const e=encounter('bell',true);
    const aim=outcome==='evade'?{x:0,z:4}:hero;
    while (!e.r.beat) tick(e,aim,1/fps);
    const angle=e.r.angle;
    const dodge=outcome==='hit'?aim:{x:-3,z:-3};
    let result;
    for(let i=0;i<fps*3&&!result;i++) result=tick(e,dodge,1/fps);
    assert.equal(result,outcome);
    assert.equal(e.r.angle,angle,'locked direction');
  }
}
for(const burn of [false,true]) {
  const e=encounter('lamps');
  const bait=burn?e.r.props[0]:home;
  tick(e,bait,3);
  const survivor=e.r.props[1];
  tick(e,survivor,1.3);
  assert.equal(!!e.r.props[0].used,burn);
  assert.equal(tick(e,survivor,.01),'clear');
}
{
  const e=encounter('bell');
  const behind={x:11,z:0};
  tick(e,behind,4);tick(e,behind,1);
  assert.equal(tick(e,behind,1),'evade','hiding behind a bell is safe, not a bait clear');
}
{
  const e=encounter('lamps');tick(e,home,3);
  assert.equal(tick(e,{x:2.4,z:0},1.3),'hit','blast boundary inclusive');
}
for(const action of ['early','break','stale','miss','clear']) {
  const e=encounter('sheath'),r=e.r;
  if(action==='early'){signatureInput(r,'tap');assert.equal(r.outcome,'hit');continue;}
  tick(e,hero,r.duration);
  signatureInput(r,'tap');assert.equal(r.beat,2);
  if(action==='break'){signatureInput(r,'down');assert.equal(r.outcome,'hit');continue;}
  tick(e,hero,r.duration);r.releaseAt=100;
  signatureCut(r,e.boss,hero,home,()=>action==='miss'?1.01:1,action==='stale'?99:100);
  assert.equal(tick(e,hero,2),action==='clear'?'clear':'hit');
}
for(const [p,result] of [[{x:0,z:-2},'clear'],[{x:0,z:2},'hit'],[{x:0,z:6},'evade']]){
  const e=encounter('shoulder');assert.equal(tick(e,p,2),result);
}
for(const n of [1,2,3]){
  const e=encounter('pearls');
  for(const p of e.r.props.slice(1,n+1)){
    const hit=(x,z)=>Math.hypot(p.x-x,p.z-z);
    signatureCut(e.r,e.boss,p,p,hit);signatureCut(e.r,e.boss,p,p,hit);
  }
  assert.equal(e.r.marks,n);
  assert.equal(tick(e,e.r.props[0],0.01),'clear');
}
{
  const e=encounter('pearls');assert.equal(tick(e,e.r.target,9),'hit','ignoring fragments fails');
  const greedy=encounter('pearls');greedy.r.marks=1;
  assert.equal(tick(greedy,hero,2),'hit');
}
console.log('PASS signature rites: swept collisions at 4 frame rates, lock, burning, hold, stale input, flank, fragment rewards');

const { STAGES, stageOf } = await import('../../v2/js/modules/stages.js');
const owned = new Set();
const actSkills = new Map();
const kit = boss => [...boss.patterns, ...(boss.phase2 || []), ...(boss.phase3 || [])];
for (const stage of STAGES) {
  const list = kit(stage.boss);
  if (stage.id % 4 !== 0) {
    for (const skill of list) {
      assert.ok(!owned.has(skill), 'duplicate non-capstone boss skill: ' + skill);
      owned.add(skill);
      if (!actSkills.has(stage.act)) actSkills.set(stage.act, new Set());
      actSkills.get(stage.act).add(skill);
    }
  } else {
    /* v400: 각 막 결전 보스(4·8·12·16장)는 해당 막의 모든 스킬을 종합 시험으로 사용 */
    const req = actSkills.get(stage.act) || new Set();
    const capSet = new Set(list);
    for (const skill of req) {
      assert.ok(capSet.has(skill), `act ${stage.act} capstone missing act skill: ${skill}`);
    }
    assert.ok(capSet.size > req.size, `act ${stage.act} capstone needs its own signature skill`);
  }
  assert.deepEqual(kit(stageOf(stage.id + 16).boss), list);
}
