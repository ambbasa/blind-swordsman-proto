// Boss-clock choreography. Props, strike origins and cues are shared with the renderer.
const names = { bell: '도깨비의 깨진 대종', lamps: '저승사자의 등불 빚', sheath: '구미호의 납도', shoulder: '외팔 검귀의 어깨 읽기', pearls: '여의주 파편' };
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const copy = p => ({ x: p.x, z: p.z });
const polar = (p, angle, length) => ({ x: p.x + Math.cos(angle) * length, z: p.z + Math.sin(angle) * length });
const bearing = (p, q) => Math.atan2(q.z - p.z, q.x - p.x);
// Projecting an out-of-arena endpoint radially would bend a charge away from its aim.
function aimEndpoint(r, clip) {
  const far = polar(r.origin, r.angle, 14);
  if (distance(far,clip(far.x,far.z,0.8)) < 0.001) return far;
  let near = 0, outside = 14;
  for (let i = 0; i < 12; i++) {
    const length = (near + outside) / 2;
    const p = polar(r.origin,r.angle,length);
    if (distance(p,clip(p.x,p.z,0.8)) < 0.001) near = length;
    else outside = length;
  }
  return polar(r.origin,r.angle,near);
}

export function newSignature(kind, boss, hero, arena, clip, cycle = false) {
  const center = arena || boss;
  const a = distance(boss, center) > 1 ? bearing(boss, center) : bearing(boss, hero);
  const r = { kind, name: names[kind], beat: 0, time: 0, duration: 2.4, props: [], origin: copy(boss),
    angle: bearing(boss, hero), previousHero: copy(hero), side: boss.shoulderSide || 1, marks: 0, pulse: 0 };
  function put(model, label, p, height) {
    r.props.push({ ...clip(p.x, p.z, 1.5), model, label, height });
  }
  if (kind === 'bell') {
    put('interactiveBelfry', '울릴 대종', polar(boss, a, 9), 3.3);
    if (cycle) put('bellGate', '금이 간 종', polar(boss, a + 1.4, 5), 2.6);
    r.duration = 4;
    r.end = aimEndpoint(r,clip);
  } else if (kind === 'lamps') {
    for (const offset of [-1, 1]) put('lantern', '혼등', polar(center, a + offset, 4.5), 2.1);
    r.target = copy(hero);
  } else if (kind === 'pearls') {
    put('bronzeCenser', '반납 제단', polar(center, a + Math.PI, 3.8), 2.1);
    for (let i = 0; i < 3; i++) put('interactiveBloodstone', '여의주 파편', polar(center, a + (i-1)*1.1, 5), 1.25);
    r.target = copy(hero); r.duration = 9;
  } else if (kind === 'shoulder') {
    r.duration = 1.65;
    boss.shoulderSide = -r.side;
    const hand = polar(boss, r.angle + r.side * Math.PI / 2, 0.95);
    r.props.push({...hand, model:'../weapons/baekgol_glaive', height:2.3});
  } else {
    r.duration = 1.35;
    r.props.push({...copy(boss), model:'../weapons/cheonyeo_flame', height:1.1});
  }
  return r;
}
export function signatureHint(r) {
  switch (r.kind) {
    case 'bell': return ['대종 앞에서 돌진을 유도!', '방향 고정 · 스와이프로 베어 넘겨라', '돌진 경로 이탈!'][r.beat];
    case 'lamps': return ['두 등불에서 떨어져 바닥 불길 유도', '위치 고정! 일섬으로 불길 밖으로', '켜진 등불에 몸이 닿으면 해제!'][r.beat];
    case 'sheath': return ['첫 불꽃을 기다리세요', '지금! 화면을 한 번 탭', '잔불 · 새 획을 멈추세요', '발도 · 보스를 베세요!'][r.beat];
    case 'shoulder': return r.side === 1 ? '오른어깨가 들렸다 · 반대편으로!' : '왼어깨가 들렸다 · 반대편으로!';
    case 'pearls': return r.marks ? '파편 '+r.marks+'개 · 제단에 몸을 대어 반납' : '파편을 베어 제단으로 · 반납 필수';
  }
}
function next(r, dt) { r.beat++; r.time = 0; r.duration = dt; }
function end(r, outcome) { r.outcome = outcome; return outcome; }
export function signatureInput(r, input) {
  if (r?.kind !== 'sheath' || r.outcome) return false;
  if (input === 'tap' && r.beat === 1) { next(r, 1.25); return true; }
  if (r.beat === 2 || (input === 'tap' && r.beat === 0)) { end(r,'hit'); return true; }
  return false;
}
export function signatureCut(r, boss, from, to, segDist, inputTime) {
  if (!r || r.outcome) return;
  const hits = (p, radius) => segDist(p.x,p.z,from.x,from.z,to.x,to.z) <= radius;
  if (r.kind === 'sheath' && r.beat === 3 && inputTime >= r.releaseAt && hits(boss, boss.r || 1.1)) end(r,'clear');
  if (r.kind === 'pearls') for (const p of r.props.slice(1)) {
    if (!p.used && hits(p,1.05)) { p.used = true; r.marks++; }
  }
}
// First contact with a disc along a segment, including starts inside and tangency.
function contact(from,to,p,radius) {
  const x=from.x-p.x, z=from.z-p.z, dx=to.x-from.x, dz=to.z-from.z;
  const c=x*x+z*z-radius*radius, a=dx*dx+dz*dz, b=x*dx+z*dz;
  if (c<=0) return 0;
  if (!a || b>=0 || b*b<a*c) return Infinity;
  const u=c/(-b+Math.sqrt(b*b-a*c));
  return u<=1 ? u : Infinity;
}
export function tickSignature(r,boss,hero,dt,clip) {
  if (r.outcome) return r.outcome;
  r.time += dt;
  const due = r.time + 1e-9 >= r.duration;
  if (r.kind === 'bell') {
    if (!r.beat) {
      const aim = bearing(r.origin,hero);
      if (r.angle !== aim) { r.angle = aim; r.end = aimEndpoint(r,clip); }
      if (due) {
        r.baited = distance(r.origin,hero) < distance(r.origin,r.props[0]) - 1.05;
        next(r,0.85);
      }
    } else if (r.beat===1) {
      if (due) next(r,0.65);
    } else {
      const u=Math.min(1,r.time/r.duration);
      const pos={x:r.origin.x+(r.end.x-r.origin.x)*u,z:r.origin.z+(r.end.z-r.origin.z)*u};
      const shield=contact(boss,pos,r.props[0],1.05);
      const broken=r.props[1] ? contact(boss,pos,r.props[1],1.05) : Infinity;
      const heroHit=contact({x:boss.x-r.previousHero.x,z:boss.z-r.previousHero.z},{x:pos.x-hero.x,z:pos.z-hero.z},{x:0,z:0},1);
      const first=Math.min(shield,broken,heroHit,1);
      boss.x+=(pos.x-boss.x)*first; boss.z+=(pos.z-boss.z)*first;
      if (heroHit<=1 && heroHit===first) return end(r,'hit');
      if (shield<=1 && shield===first) return end(r,r.baited ? 'clear' : 'evade');
      if (broken<=1 || due) return end(r,'evade');
    }
  } else if (r.kind==='lamps') {
    if (!r.beat) { r.target=copy(hero); if (due) next(r,1.25); }
    else if (r.beat===1 && due) {
      for (const p of r.props) p.used=distance(p,r.target)<=2.4;
      if (distance(hero,r.target)<=2.4 || r.props.every(p=>p.used)) {
        r.failureHint = r.props.every(p=>p.used) ? '등불이 모두 꺼졌습니다 · 불길을 멀리 유도하세요' : '불길에 맞았습니다 · 자리가 고정되면 벗어나세요';
        return end(r,'hit');
      }
      next(r,4);
    } else if (r.beat===2) {
      if (r.props.some(p=>!p.used && contact(r.previousHero,hero,p,1.25)<=1)) return end(r,'clear');
      if (due) {
        r.failureHint = '정화 시간 초과 · 켜진 등불에 닿으세요';
        return end(r,'hit');
      }
    }
  } else if (r.kind==='sheath' && due) {
    if (r.beat===0) next(r,1.6);
    else if (r.beat===2) next(r,2);
    else return end(r,'hit');
  } else if (r.kind==='shoulder' && due) {
    const lateral=-(hero.x-boss.x)*Math.sin(r.angle)+(hero.z-boss.z)*Math.cos(r.angle);
    if (distance(hero,boss)>5) return end(r,'evade');
    return end(r,lateral*r.side < -0.15 ? 'clear' : 'hit');
  } else if (r.kind==='pearls') {
    if (r.marks && distance(hero,r.props[0])<=1.25) return end(r,'clear');
    if (r.marks) {
      if (!r.tracking) { r.tracking=true; r.target=copy(hero); }
      r.pulse+=dt;
      if (r.pulse>=2) {
        r.lastPulse = r.target;
        if (distance(hero,r.target)<=1.65) return end(r,'hit');
        r.pulse=0; r.target=copy(hero);
      }
    }
    if (due) return end(r,'hit');
  }
  r.previousHero=copy(hero);
  return null;
}
