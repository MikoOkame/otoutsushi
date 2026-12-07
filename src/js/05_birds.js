/* =====================================================================
   5. 鳥（羽結びのモデル。森の鳥はテクスチャを替えるだけ、メカバードは金属の材質）
   ===================================================================== */
let GLTF = null; const TEX = {};
const b64buf = s=>{ const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; };
function birdTex(image){ const t = new THREE.Texture(image); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true; return t; }
function loadAssets(){
  const jobs = [new Promise((res, rej)=>new GLTFLoader().parse(b64buf(ASSETS.glb), '', g=>{ GLTF = g; res(); }, rej))];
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
let mechaMat = null;
function makeBird(texKey, mecha){
  const root = cloneSkinned(GLTF.scene);
  const mat = mecha
    ? new THREE.MeshStandardMaterial({map:TEX[texKey], metalness:0.75, roughness:1, roughnessMap:roughTex, envMap, envMapIntensity:1.2})
    : new THREE.MeshLambertMaterial({map:TEX[texKey], emissive:0x221c14});
  if (mecha) mechaMat = mat;
  root.traverse(o=>{ if (o.isMesh) { o.material = mat; o.frustumCulled = false; } });
  const obj = new THREE.Group(), inner = new THREE.Group(); inner.add(root); obj.add(inner);
  inner.scale.setScalar(BIRD_K); inner.position.y = BIRD_FOOT;
  const b = {obj, inner, mat, tex:texKey, mixer:new THREE.AnimationMixer(root), acts:{}, cur:'', curAct:null, then:null,
    pos:new V3(), yaw:0, sing:0, singDir:0, flight:null, home:null, visible:true, bob:Math.random()*6};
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
function setBirdTex(b, texKey){ b.tex = texKey; b.mat.map = TEX[texKey]; b.mat.needsUpdate = true; }
// 鳴くときの身ぶり：胸をふくらませ、くちばしを少し上げる
function chirp(b, strength){ b.sing = Math.max(b.sing, strength == null ? 1 : strength); }
// 弧を描いて飛ぶ（羽ばたき → 着地）
function flyTo(b, dest, yaw, dur, then){
  b.flight = {t:0, dur:dur || 1.1, from:b.pos.clone(), dest:dest.clone(), yaw0:b.yaw, yaw1:yaw, then};
  anim(b, 'flying', {fade:0.12});
}
function placeBird(b, p, yaw){ b.pos.copy(p); b.yaw = yaw; b.flight = null; }
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), UP = new V3(0, 1, 0), XAX = new V3(1, 0, 0);
function updateBird(b, dt, t){
  b.mixer.update(dt);
  if (b.flight){
    const f = b.flight; f.t += dt; const u = clamp(f.t/f.dur, 0, 1), e = smooth(u);
    b.pos.lerpVectors(f.from, f.dest, e); b.pos.y += Math.sin(u*Math.PI)*Math.min(0.9, f.from.distanceTo(f.dest)*0.25);
    b.yaw = lerp(f.yaw0, f.yaw1, e);
    if (u > 0.78 && b.cur === 'flying') anim(b, 'landing', {once:true, fade:0.15, then:()=>anim(b, 'idle', {fade:0.3})});
    if (u >= 1) { const fn = f.then; b.flight = null; if (fn) fn(); }
  }
  b.sing = Math.max(0, b.sing - dt*5.5);
  const s = smooth(Math.min(1, b.sing));
  b.obj.position.copy(b.pos); b.obj.position.y += s*0.012;
  _q.setFromAxisAngle(UP, b.yaw); _q2.setFromAxisAngle(XAX, -s*0.16);
  b.obj.quaternion.copy(_q).multiply(_q2);
  b.inner.scale.set(BIRD_K*(1 + s*0.05), BIRD_K*(1 + s*0.07), BIRD_K*(1 + s*0.05));
  b.obj.visible = b.visible;
}

/* ---- 枝の上の席 ---- */
const SEAT = {forest:new V3(-0.5, 0, 0), mecha:new V3(0.5, 0, 0)};
// 仲間になった鳥が座る席（メカバードの右と、左の奥）
const FLOCK_SEATS = [new V3(1.08, -0.03, -0.05), new V3(-1.1, -0.04, -0.07), new V3(1.62, -0.02, -0.12), new V3(-1.66, -0.07, -0.13)];
const FACE_RIGHT = Math.PI/2, FACE_LEFT = -Math.PI/2, FACE_FRONT = 0;
// 枝の高さ（x に合わせて、枝の芯の少し上）
function perchY(x){ return -0.035 - 0.0068*x*x + 0.055; }
const seatAt = (x, z)=>new V3(x, perchY(x), z || 0);
