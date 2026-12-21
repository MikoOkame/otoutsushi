/* =====================================================================
   5. 鳥（羽結びのモデル。森の鳥はテクスチャを替えるだけ、メカバードは金属の材質）
   ===================================================================== */
let GLTF = null; const TEX = {};
const b64buf = s=>{ const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; };
function birdTex(image){ const t = new THREE.Texture(image); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true; return t; }
const PERCH_TEX = {};
function loadAssets(){
  const jobs = [new Promise((res, rej)=>new GLTFLoader().parse(b64buf(ASSETS.glb), '', g=>{ GLTF = g; res(); }, rej))];
  for (const key of ['bark', 'leaf'])
    jobs.push(new Promise((res, rej)=>{ const img = new Image(); img.onload = ()=>{ const t = new THREE.Texture(img); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.needsUpdate = true; PERCH_TEX[key] = t; res(); }; img.onerror = rej; img.src = 'data:image/jpeg;base64,' + ASSETS.perch[key]; }));
  for (const key in ASSETS.tex){
    jobs.push(new Promise((res, rej)=>{ const img = new Image(); img.onload = ()=>{ TEX[key] = birdTex(img); res(); }; img.onerror = rej; img.src = 'data:image/jpeg;base64,' + ASSETS.tex[key]; }));
  }
  return Promise.all(jobs);
}
let BIRD_K = 1, BIRD_FOOT = 0, BIRD_H = 0.3;
function measureBird(){
  const root = cloneSkinned(GLTF.scene), mixer = new THREE.AnimationMixer(root), clip = GLTF.animations.find(c=>c.name === 'idle');
  if (clip) { mixer.clipAction(clip).play(); mixer.update(0.01); }
  root.updateMatrixWorld(true);
  const box = new THREE.Box3(), v = new V3();
  root.traverse(o=>{ if (o.isSkinnedMesh){ const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i += 3){ o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld); box.expandByPoint(v); } } });
  const h = box.max.y - box.min.y || 1;
  BIRD_K = 0.36/h; BIRD_FOOT = -box.min.y*BIRD_K; BIRD_H = 0.36;
}
let mechaMat = null, birdSeed = 11;
/* 継ぎ目（テクスチャの暗い線）は金属にしない：テクスチャの明るさから metalnessMap と aoMap を作り、粗さも 1 にする（音綴りの穴と同じ作り、2026-12-15） */
function seamMask(mat){
  try{
    const im = mat.map.image, w = im.naturalWidth || im.width, h = im.naturalHeight || im.height, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const cx = cv.getContext('2d'); cx.drawImage(im, 0, 0); const src = cx.getImageData(0, 0, w, h).data, md = new ImageData(w, h);
    for (let i = 0; i < src.length; i += 4){
      const L = .3*src[i] + .59*src[i+1] + .11*src[i+2], k = Math.max(0, Math.min(1, (L - 110)/50));   // 110 以下は継ぎ目、160 以上は金属
      md.data[i] = md.data[i+1] = md.data[i+2] = Math.round(k*255); md.data[i+3] = 255;
    }
    const mm = new THREE.Texture(md); mm.flipY = false; mm.needsUpdate = true; mat.metalnessMap = mm; mat.aoMap = mm;
    mat.onBeforeCompile = sh=>{ sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>',
      '#include <roughnessmap_fragment>\n  roughnessFactor = mix(1.0, roughnessFactor, texture2D(metalnessMap, vMetalnessMapUv).b);'); };
  }catch(e){ console.warn('seam mask', e); }
}
function makeBird(texKey, mecha){
  const root = cloneSkinned(GLTF.scene);
  const mat = mecha
    ? new THREE.MeshStandardMaterial({map:TEX[texKey], metalness:0.75, roughness:1, roughnessMap:roughTex, envMap, envMapIntensity:1.2})
    : new THREE.MeshLambertMaterial({map:TEX[texKey], emissive:0x221c14});
  if (mecha) { mechaMat = mat; seamMask(mat); }
  root.traverse(o=>{ if (o.isMesh) { o.material = mat; o.frustumCulled = false; } });
  const obj = new THREE.Group(), inner = new THREE.Group(); inner.add(root); obj.add(inner);
  inner.scale.setScalar(BIRD_K); inner.position.y = BIRD_FOOT;
  const rnd = mulberry(birdSeed += 7);
  const b = {obj, inner, mat, tex:texKey, mixer:new THREE.AnimationMixer(root), acts:{}, cur:'', curAct:null, then:null,
    pos:new V3(), yaw:0, flight:null, home:null, visible:true,
    songs:[], holdSing:false, singUntil:0, wait:null, rnd, idleT:2 + rnd()*4};
  b.mixer.addEventListener('finished', e=>{ if (e.action === b.curAct && b.then) { const f = b.then; b.then = null; f(); } });
  scene.add(obj);
  anim(b, 'idle', {fade:0});
  return b;
}
function anim(b, name, {fade = 0.25, once = false, then = null, speed = 1} = {}){
  if (b.cur === name && !once) return;
  let a = b.acts[name]; if (!a) { const clip = GLTF.animations.find(c=>c.name === name); if (!clip) return; a = b.acts[name] = b.mixer.clipAction(clip); }
  a.reset(); a.timeScale = speed; a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity); a.clampWhenFinished = true;
  a.enabled = true; a.setEffectiveWeight(1);
  if (b.curAct && b.curAct !== a && fade > 0) a.crossFadeFrom(b.curAct, fade, false); else if (b.curAct && b.curAct !== a) b.curAct.stop();
  a.play(); b.curAct = a; b.cur = name; b.then = once ? then : null;
}
const toIdle = b=>()=>anim(b, 'idle', {fade:0.35});
function setBirdTex(b, texKey){ b.tex = texKey; b.mat.map = TEX[texKey]; b.mat.needsUpdate = true; }

/* ---- 歌う：音が耳に届く時刻（Sound.heard の時計）で「歌う間」を覚えておき、その間は sing の動きにする ---- */
function singAt(b, t0, t1){ if (b) b.songs.push([t0, t1]); }
function clearSing(b){ if (b) { b.songs.length = 0; b.holdSing = false; b.singUntil = 0; } }
const SING_LEAD = 0.12, SING_GAP = 0.4;   // 音より少し先に動き出し、音の切れ目が短ければ歌い続ける
const singingAt = (b, th)=>b.holdSing || th < b.singUntil || b.songs.some(w=>th >= w[0] - SING_LEAD && th <= w[1] + SING_GAP);
const singSoon = (b, th, sec)=>b.holdSing || b.songs.some(w=>w[0] - th < sec && w[1] + SING_GAP > th);
const airborne = b=>!!b.flight || b.cur === 'flying' || b.cur === 'landing' || b.cur === 'takeoff';

/* ---- 待っている間のしぐさ（種を決めた乱数で、鳥ごとに順番を決める） ---- */
function loopFor(b, name, sec, out){
  anim(b, name, {fade:0.12});
  b.wait = {t:sec, fn:()=>anim(b, out, {once:true, fade:0.12, then:toIdle(b)})};
}
const BEHAVIORS = [
  ['preen', 3, b=>anim(b, 'preen', {once:true, fade:0.3, then:toIdle(b)})],
  ['stretch', 2, b=>anim(b, 'stretch', {once:true, fade:0.3, then:toIdle(b)})],
  ['peer', 3, b=>anim(b, 'peer_in', {once:true, fade:0.2, then:()=>loopFor(b, 'peer', 1 + b.rnd()*1.2, 'peer_out')})],
  ['hop', 2, b=>anim(b, 'hop', {once:true, fade:0.12, then:()=>anim(b, 'hop', {once:true, fade:0.05, then:toIdle(b)})})],
  ['peck', 2, b=>anim(b, 'peck', {once:true, fade:0.25, then:toIdle(b)})],
  ['alert', 1, b=>anim(b, 'alert_in', {once:true, fade:0.12, then:()=>loopFor(b, 'alert', 0.9 + b.rnd()*0.8, 'alert_out')})],
  ['sit', 1, b=>anim(b, 'sit_in', {once:true, fade:0.25, then:()=>loopFor(b, 'sit', 3 + b.rnd()*3, 'sit_out')})],
];
const BEHAV_W = BEHAVIORS.reduce((s, x)=>s + x[1], 0);
function behave(b){
  let r = b.rnd()*BEHAV_W;
  for (const [, w, fn] of BEHAVIORS){ if ((r -= w) <= 0) { fn(b); return; } }
}
// 喜ぶ・首をかしげるなど（鳴き交わしの節の評価や、結果の画面で）。歌っているとき・飛んでいるときはしない
const REACT = {
  joy:b=>anim(b, 'hop_big', {once:true, fade:0.1, then:toIdle(b)}),
  nod:b=>anim(b, 'hop', {once:true, fade:0.1, then:toIdle(b)}),
  tilt:b=>anim(b, 'peer_in', {once:true, fade:0.15, then:()=>loopFor(b, 'peer', 0.5, 'peer_out')}),
  startle:b=>anim(b, 'alert_in', {once:true, fade:0.1, then:()=>loopFor(b, 'alert', 0.4, 'alert_out')}),
  cheer:b=>anim(b, 'sing_hop', {once:true, fade:0.2, then:toIdle(b)}),
};
const REACT_LEN = {joy:0.6, nod:0.55, tilt:1.6, startle:1.3, cheer:2.0};
function react(b, kind, th){
  if (!b || !b.visible || airborne(b)) return false;
  if (th == null) th = Sound.heard();
  // 歌い終わりの余韻（singUntil）は待たない。これから歌う予定と、押している間だけを見る
  if (singSoon(b, th, REACT_LEN[kind] + 0.2)) return false;
  b.singUntil = 0; b.wait = null; b.idleT = 4 + b.rnd()*4; REACT[kind](b); return true;
}
// 弧を描いて飛ぶ（羽ばたき → 着地）
function flyTo(b, dest, yaw, dur, then){
  b.wait = null;
  b.flight = {t:0, dur:dur || 1.1, from:b.pos.clone(), dest:dest.clone(), yaw0:b.yaw, yaw1:yaw, then};
  anim(b, 'flying', {fade:0.12});
}
function placeBird(b, p, yaw){ b.pos.copy(p); b.yaw = yaw; b.flight = null; b.turn = null; }
// その場で向きを変える。回っている間は walk（足踏み）にする（2026-12-17、N の指示）
function turnTo(b, yaw, dur){
  if (!b) return;
  const from = b.turn ? b.turn.yaw1 : b.yaw;
  if (Math.abs(from - yaw) < 0.01) return;
  b.turn = {t:0, dur:dur || 0.4 + Math.abs(yaw - b.yaw)*0.35, yaw0:b.yaw, yaw1:yaw};
  if (!b.flight && b.visible && b.cur !== 'sing' && b.cur !== 'sing_hop') { b.wait = null; anim(b, 'walk', {fade:0.15}); }
}
const _q = new THREE.Quaternion(), UP = new V3(0, 1, 0);
// th：耳に届いている音の時刻、calm：待っている間のしぐさをしてよいか
function updateBird(b, dt, th, calm){
  b.mixer.update(dt);
  if (b.flight){
    const f = b.flight; f.t += dt; const u = clamp(f.t/f.dur, 0, 1), e = smooth(u);
    b.pos.lerpVectors(f.from, f.dest, e); b.pos.y += Math.sin(u*Math.PI)*Math.min(0.9, f.from.distanceTo(f.dest)*0.25);
    b.yaw = lerp(f.yaw0, f.yaw1, e);
    if (u > 0.78 && b.cur === 'flying') anim(b, 'landing', {once:true, fade:0.15, then:toIdle(b)});
    if (u >= 1) { const fn = f.then; b.flight = null; if (fn) fn(); }
  } else if (b.visible){
    if (b.turn){
      const T = b.turn; T.t += dt; const u = clamp(T.t/T.dur, 0, 1);
      b.yaw = lerp(T.yaw0, T.yaw1, smooth(u));
      if (u >= 1){ b.turn = null; if (b.cur === 'walk') anim(b, 'idle', {fade:0.3}); }
    }
    // 歌う間は sing。歌い終えたら、ふつうの立ち姿へ
    b.songs = b.songs.filter(w=>w[1] + SING_GAP > th - 2);
    const sing = singingAt(b, th);
    if (sing && b.cur !== 'sing' && b.cur !== 'sing_hop' && b.cur !== 'landing'){ b.wait = null; anim(b, 'sing', {fade:0.18}); }
    else if (!sing && b.cur === 'sing') anim(b, 'idle', {fade:0.4});
    if (b.wait && (b.wait.t -= dt) <= 0){ const fn = b.wait.fn; b.wait = null; fn(); }
    // 待っている間のしぐさ
    if (calm && b.cur === 'idle' && !b.wait && !singSoon(b, th, 3.2)){
      if ((b.idleT -= dt) <= 0){ b.idleT = 4.5 + b.rnd()*6; behave(b); }
    }
  }
  b.obj.position.copy(b.pos);
  _q.setFromAxisAngle(UP, b.yaw); b.obj.quaternion.copy(_q);
  b.obj.visible = b.visible;
}

/* ---- 通りすがりの鳥（遠くの空を横切る。鳴き交わしの間は出ない） ---- */
const passer = {b:null, t:0, dur:0, wait:9, dir:1, y:1, z:-3, r:mulberry(29)};
function updatePasser(dt, allow){
  const P = passer;
  if (!P.b){ P.b = makeBird('10_hoshi', false); P.b.visible = false; P.b.obj.visible = false; P.b.obj.scale.setScalar(0.8); }
  const b = P.b;
  if (!b.visible){
    if (!allow) return;
    if ((P.wait -= dt) > 0) return;
    // 枝にとまっている鳥と同じ柄は飛ばさない（同じ鳥が二羽に見える。2026-12-17、N の指摘）
    const perched = new Set(Object.values(stage.birds).filter(x=>x && x.visible).map(x=>x.tex));
    const keys = Object.keys(TEX).filter(k=>k !== 'mecha' && !perched.has(k));
    if (!keys.length) { P.wait = 14; return; }
    setBirdTex(b, keys[Math.floor(P.r()*keys.length)]);
    P.dir = P.r() < 0.5 ? 1 : -1; P.y = 0.75 + P.r()*0.7; P.z = -2.4 - P.r()*1.6; P.dur = 5.5 + P.r()*3; P.t = 0;
    b.visible = true; b.yaw = P.dir > 0 ? FACE_RIGHT : FACE_LEFT; anim(b, 'flying', {fade:0});
  }
  P.t += dt; const u = P.t/P.dur, half = 4.4 - P.z*0.55;
  b.mixer.update(dt);
  b.pos.set(P.dir*lerp(-half, half, u), P.y + Math.sin(u*Math.PI*2.2)*0.12 + u*0.25, P.z);
  // 羽ばたいたり、すべったり
  const glide = Math.sin(u*Math.PI*3.1) > 0.55;
  if (glide && b.cur === 'flying') anim(b, 'glide', {fade:0.3}); else if (!glide && b.cur === 'glide') anim(b, 'flying', {fade:0.3});
  b.obj.position.copy(b.pos); _q.setFromAxisAngle(UP, b.yaw); b.obj.quaternion.copy(_q);
  if (u >= 1){ b.visible = false; P.wait = 14 + P.r()*10; }
  b.obj.visible = b.visible;
}

/* ---- 枝の上の席 ---- */
// 席は N のとまり木（assets/perch/perch.fbx、2026-12-21）のロケータ seat_*。原点が足の裏の位置。
const SEAT_P = ASSETS.perch.data.seats, seatV = n=>new V3(...SEAT_P[n]);
const SEAT = {forest:seatV('seat_forest'), mecha:seatV('seat_mecha')};
// 仲間になった鳥が座る席。seat_flock_01 から順に埋める（01〜04 が前の枝、05〜 がうしろの高い枝）。
// 選んでいる鳥の席は空けておく（選び直しても、ほかの鳥は動かない）。
const FLOCK_SEATS = Object.keys(SEAT_P).filter(n=>/^seat_flock_/.test(n)).sort().map(n=>{ const p = seatV(n); return {p, x:p.x, back:p.z < -0.5}; });
const FACE_RIGHT = Math.PI/2, FACE_LEFT = -Math.PI/2, FACE_FRONT = 0;
// メカバードの向き：相手の鳥と向き合うのは、出会い・工房・鳴き交わしだけ。待っている画面では、ほかの鳥と同じく前（少し内向き）を向く
const MECHA_REST = -0.3;
function faceMecha(toBird){ turnTo(stage.mecha, toBird ? FACE_LEFT : MECHA_REST); }
