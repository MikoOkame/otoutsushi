/* =====================================================================
   4. 3D の場面（夜明けの森の枝。左に森の鳥、右にメカバード）
   ===================================================================== */
const canvas = $('gl');
let renderer;
try { renderer = new THREE.WebGLRenderer({canvas, antialias:true, alpha:false, powerPreference:'high-performance'}); }
catch (e) { $('loading').innerHTML = '3D 表示（WebGL）が使えない環境です。'; return; }
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
const DPR = Math.min(window.devicePixelRatio || 1, 2);
renderer.setPixelRatio(DPR);
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xd9dcc0, 6, 22);
const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 80);

scene.add(new THREE.HemisphereLight(0xfff3dc, 0x4f5f3c, 1.5));
const sun = new THREE.DirectionalLight(0xffe6c2, 2.3); sun.position.set(-2, 3, 4); scene.add(sun);
const rim = new THREE.DirectionalLight(0xbfe0ff, 0.9); rim.position.set(3, 2, -4); scene.add(rim);

/* ---- 手続きで作るテクスチャ（canvas の描画は通さず、画素を直接書く） ---- */
function dataTex(n, fill, wrap){
  const px = new Uint8Array(n*n*4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++){ const c = fill((x + 0.5)/n, (y + 0.5)/n), i = (y*n + x)*4; px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; px[i + 3] = c[3]; }
  const t = new THREE.DataTexture(px, n, n, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.LinearFilter;
  if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t;
}
// 光の粒：RGB は白に固定し、アルファだけ変える（iPhone で半透明が虹色の点々にならないように）
const softTex = dataTex(64, (u, v)=>{ const r = Math.min(1, Math.hypot(u - 0.5, v - 0.5)*2); return [255, 255, 255, Math.round(255*Math.pow(1 - r, 2.4))]; });
// 値ノイズ（繰り返せる）。メカバードの粗さと、枝の皮に使う
function valueNoise(N, seed, octaves){
  const rnd = mulberry(seed), g = new Float32Array(N*N);
  for (const [cell, amp] of octaves){
    const c = Math.max(1, Math.round(cell)), M = Math.ceil(N/c), v = Array.from({length:M*M}, rnd);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++){
      const fx = x/c, fy = y/c, ix = Math.floor(fx), iy = Math.floor(fy), tx = smooth(fx - ix), ty = smooth(fy - iy), W = (i, j)=>v[((iy + j)%M)*M + ((ix + i)%M)];
      g[y*N + x] += amp*lerp(lerp(W(0, 0), W(1, 0), tx), lerp(W(0, 1), W(1, 1), tx), ty);
    }
  }
  return g;
}
// メカバードのつや消し：128px の灰色のノイズ（粗さ 0.18〜0.55）を 4×4 で繰り返す（N の指定、2026-12-07）
const roughTex = (()=>{
  const N = 128, g = valueNoise(N, 7, [[N/4, 0.5], [N/16, 0.3], [1, 0.2]]), px = new Uint8Array(N*N*4);
  for (let i = 0; i < N*N; i++){ const r = Math.round(255*(0.18 + (0.55 - 0.18)*g[i])); px[i*4] = px[i*4 + 1] = px[i*4 + 2] = r; px[i*4 + 3] = 255; }
  const t = new THREE.DataTexture(px, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.repeat.set(4, 4); t.needsUpdate = true; return t;
})();
const barkTex = (()=>{
  const N = 128, g = valueNoise(N, 21, [[N/16, 0.45], [N/64, 0.35], [1, 0.2]]), px = new Uint8Array(N*N*4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++){
    const i = y*N + x, streak = 0.5 + 0.5*Math.sin(x/N*Math.PI*2*9 + g[i]*5), k = 0.62 + 0.38*(g[i]*0.7 + streak*0.3);
    px[i*4] = 118*k; px[i*4 + 1] = 86*k; px[i*4 + 2] = 62*k; px[i*4 + 3] = 255;
  }
  const t = new THREE.DataTexture(px, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter;
  t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(10, 1); t.needsUpdate = true; return t;
})();

/* ---- メカバードに映り込む部屋（three.js の RoomEnvironment を写したもの。MIT ライセンス。
        元は google/model-viewer の EnvironmentScene）。羽休めの three の束には入っていないので、ここで組む ---- */
function roomScene(){
  const s = new THREE.Scene(), geo = new THREE.BoxGeometry(); geo.deleteAttribute('uv');
  const roomMat = new THREE.MeshStandardMaterial({side:THREE.BackSide}), boxMat = new THREE.MeshStandardMaterial();
  const main = new THREE.PointLight(0xffffff, 5, 28, 2); main.position.set(0.418, 16.199, 0.300); s.add(main);
  const add = (mat, p, r, sc)=>{ const m = new THREE.Mesh(geo, mat); m.position.set(...p); if (r) m.rotation.set(0, r, 0); m.scale.set(...sc); s.add(m); };
  add(roomMat, [-0.757, 13.219, 0.717], 0, [31.713, 28.305, 28.591]);
  add(boxMat, [-10.906, 2.009, 1.846], -0.195, [2.328, 7.905, 4.651]);
  add(boxMat, [-5.607, -0.754, -0.758], 0.994, [1.970, 1.534, 3.955]);
  add(boxMat, [6.167, 0.857, 7.803], 0.561, [3.927, 6.285, 3.687]);
  add(boxMat, [-2.017, 0.018, 6.124], 0.333, [2.002, 4.566, 2.064]);
  add(boxMat, [2.291, -0.756, -2.621], -0.286, [1.546, 1.552, 1.496]);
  add(boxMat, [-2.193, -0.369, -5.547], 0.516, [3.875, 3.487, 2.986]);
  const lightMat = k=>{ const m = new THREE.MeshBasicMaterial(); m.color.setScalar(k); return m; };
  add(lightMat(50), [-16.116, 14.37, 8.208], 0, [0.1, 2.428, 2.739]);
  add(lightMat(50), [-16.109, 18.021, -8.207], 0, [0.1, 2.425, 2.751]);
  add(lightMat(17), [14.904, 12.198, -1.832], 0, [0.15, 4.265, 6.331]);
  add(lightMat(43), [-0.462, 8.89, 14.520], 0, [4.38, 5.441, 0.088]);
  add(lightMat(20), [3.235, 11.486, -12.541], 0, [2.5, 2.0, 0.1]);
  add(lightMat(100), [0.0, 20.0, 0.0], 0, [1.0, 0.1, 1.0]);
  return s;
}
const envMap = (()=>{ const pm = new THREE.PMREMGenerator(renderer); const rt = pm.fromScene(roomScene(), 0.04); pm.dispose(); return rt.texture; })();

/* ---- 空と遠くの森（世界の奥に置いた一枚の板に、シェーダーで描く。不透明） ---- */
const skyU = {uTime:{value:0}, uDawn:{value:0.75}};
const sky = new THREE.Mesh(new THREE.PlaneGeometry(160, 30), new THREE.ShaderMaterial({uniforms:skyU, depthWrite:false, fog:false,
  vertexShader:'varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
  fragmentShader:`
    precision highp float; varying vec3 vW; uniform float uTime, uDawn;
    float h1(float x){ return fract(sin(x*127.1)*43758.5453); }
    float vn(float x){ float i = floor(x), f = fract(x); return mix(h1(i), h1(i+1.0), f*f*(3.0-2.0*f)); }
    float trees(float x, float base, float w, float amp, float seed){
      float i = floor(x/w), f = fract(x/w), hh = 0.55 + 0.45*h1(i*1.37 + seed);
      float cone = hh*(1.0 - abs(f*2.0 - 1.0)*1.25);
      return base + amp*max(cone, 0.0) + 0.06*vn(x*3.0 + seed);
    }
    void main(){
      float y = vW.y, x = vW.x;
      vec3 top = mix(vec3(0.20,0.33,0.42), vec3(0.42,0.60,0.66), uDawn);
      vec3 mid = mix(vec3(0.55,0.58,0.62), vec3(0.86,0.88,0.74), uDawn);
      vec3 low = mix(vec3(0.78,0.66,0.62), vec3(0.99,0.90,0.70), uDawn);
      vec3 col = mix(low, mid, smoothstep(-1.0, 2.2, y));
      col = mix(col, top, smoothstep(2.0, 7.5, y));
      // 低い朝日のにじみ
      float d = length(vec2(x + 3.5, y - 0.4)*vec2(0.55, 1.0));
      col += vec3(1.0,0.86,0.6)*(exp(-d*d*0.35)*0.28)*uDawn;
      // 三列の木立。遠いほど空の色に溶ける
      float t3 = trees(x + 40.0, 0.2, 0.9, 1.6, 3.0), t2 = trees(x + 13.0, -0.6, 1.25, 2.2, 7.0), t1 = trees(x - 5.0, -1.6, 1.9, 2.9, 11.0);
      vec3 c3 = mix(col, vec3(0.50,0.62,0.55), 0.55), c2 = mix(col, vec3(0.30,0.45,0.38), 0.72), c1 = mix(col, vec3(0.17,0.29,0.24), 0.85);
      col = mix(col, c3, smoothstep(0.02, -0.02, y - t3));
      col = mix(col, c2, smoothstep(0.02, -0.02, y - t2));
      col = mix(col, c1, smoothstep(0.02, -0.02, y - t1));
      // 下のほうの霧
      col = mix(col, vec3(0.88,0.88,0.76), smoothstep(-0.6, -2.4, y)*0.65);
      gl_FragColor = vec4(col, 1.0);
    }`}));
sky.position.set(0, 1.5, -9); sky.renderOrder = -1; scene.add(sky);

/* ---- 枝（先へ行くほど細くなる管）と葉 ---- */
const branch = new THREE.Group(); scene.add(branch);
function taperedTube(points, r0, r1, seg){
  const path = new THREE.CatmullRomCurve3(points), geo = new THREE.TubeGeometry(path, seg, 1, 10, false), pos = geo.attributes.position, c = new V3(), p = new V3();
  for (let j = 0; j <= seg; j++){
    path.getPointAt(j/seg, c); const r = lerp(r0, r1, j/seg);
    for (let k = 0; k <= 10; k++){ const i = j*11 + k; p.fromBufferAttribute(pos, i).sub(c).multiplyScalar(r).add(c); pos.setXYZ(i, p.x, p.y, p.z); }
  }
  geo.computeVertexNormals(); return geo;
}
const barkMat = new THREE.MeshLambertMaterial({map:barkTex});
branch.add(new THREE.Mesh(taperedTube([new V3(-4.2, -0.22, -0.35), new V3(-2, -0.06, -0.12), new V3(0, -0.035, -0.02), new V3(2, -0.06, -0.08), new V3(3.4, 0.08, -0.3)], 0.085, 0.035, 60), barkMat));
branch.add(new THREE.Mesh(taperedTube([new V3(1.55, -0.06, -0.08), new V3(2.1, 0.28, -0.25), new V3(2.6, 0.62, -0.5)], 0.03, 0.012, 16), barkMat));
branch.add(new THREE.Mesh(taperedTube([new V3(-1.65, -0.08, -0.1), new V3(-2.1, 0.22, -0.3), new V3(-2.5, 0.42, -0.55)], 0.03, 0.012, 16), barkMat));
// うしろの高い枝（群れの二列目が座る）。05_birds.js の backY・backZ と同じ形
const backBranch = (()=>{ const pts = []; for (let x = -3.6; x <= 3.41; x += 0.6) pts.push(new V3(x, 0.40 - 0.02*x*x, -0.85 - 0.02*x*x)); return pts; })();
branch.add(new THREE.Mesh(taperedTube(backBranch, 0.05, 0.026, 48), barkMat));
const leafGeo = new THREE.SphereGeometry(1, 10, 6); leafGeo.scale(1, 0.12, 0.45); leafGeo.translate(1, 0, 0);
const leafMats = [0x6f9a55, 0x87ae62, 0x5b8a4c, 0x9cbc6d].map(c=>new THREE.MeshLambertMaterial({color:c}));
{ const r = mulberry(41), spots = [[2.6, 0.62, -0.5], [2.35, 0.45, -0.38], [-2.5, 0.42, -0.55], [-2.25, 0.3, -0.42], [3.3, 0.08, -0.3], [-3.6, -0.18, -0.32], [2.9, 0.0, -0.22],
    [3.2, 0.2, -1.05], [-3.3, 0.18, -1.07], [2.7, 0.27, -1.0]];
  for (const [x, y, z] of spots) for (let i = 0; i < 5; i++){
    const m = new THREE.Mesh(leafGeo, leafMats[Math.floor(r()*4)]); m.position.set(x, y, z); m.scale.setScalar(0.11 + r()*0.06);
    m.rotation.set(r()*0.8 - 0.4, r()*Math.PI*2, (r() - 0.3)*1.2); branch.add(m);
  } }

/* ---- 落ち葉（ゆっくり舞い落ちる。不透明な葉の形。種を決めた乱数） ---- */
const leaves = (()=>{
  const r = mulberry(53), list = [];
  const reset = (L, first)=>{ L.x = (r()*2 - 1)*2.3; L.y = first ? r()*2.6 - 0.8 : 2.3 + r()*0.5; L.z = -0.5 - r()*2.4; L.vy = 0.11 + r()*0.09; L.wait = first ? r()*4 : 3 + r()*10; };
  for (let i = 0; i < 6; i++){
    const m = new THREE.Mesh(leafGeo, leafMats[i%4]); m.scale.setScalar(0.065 + r()*0.03); m.visible = false; scene.add(m);
    const L = {m, ph:r()*6.28, sp:0.55 + r()*0.7, spin:(r() - 0.5)*2.2}; reset(L, true); list.push(L);
  }
  return {update(dt, t){
    for (const L of list){
      if (L.wait > 0){ L.wait -= dt; L.m.visible = false; continue; }
      L.m.visible = true; L.y -= L.vy*dt;
      const sw = Math.sin(t*L.sp + L.ph);
      L.m.position.set(L.x + sw*0.32, L.y + Math.abs(sw)*0.04, L.z);
      L.m.rotation.set(sw*0.9, t*L.spin + L.ph, Math.cos(t*L.sp*1.3 + L.ph)*0.7);
      if (L.y < -1.7) reset(L, false);
    }
  }};
})();

/* ---- 光の粒 ---- */
const motes = (()=>{
  const n = 36, r = mulberry(17), pos = new Float32Array(n*3), seeds = [];
  for (let i = 0; i < n; i++){ seeds.push([r()*8 - 4, r()*2.6 - 0.6, -r()*4 - 0.3, r()*6.28, 0.3 + r()*0.6]); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({map:softTex, color:0xfff2c8, size:0.09, transparent:true, opacity:0.8, depthWrite:false, blending:THREE.AdditiveBlending, fog:false});
  mat.map.premultiplyAlpha = false;
  const pts = new THREE.Points(geo, mat); scene.add(pts);
  return {update(t){ for (let i = 0; i < n; i++){ const s = seeds[i]; pos[i*3] = s[0] + Math.sin(t*0.13*s[4] + s[3])*0.6; pos[i*3 + 1] = s[1] + Math.sin(t*0.21*s[4] + s[3]*2)*0.25; pos[i*3 + 2] = s[2]; } geo.attributes.position.needsUpdate = true; }};
})();

/* ---- カメラ：画面の上の帯（band）に、世界の範囲（中心 cx,cy、半幅 hw、半高 hv）を収める ---- */
// sway：カメラがゆっくり漂う大きさ（タイトルは大きく、鳴き交わしの間はほとんど動かさない）
// cap：1 単位の大きさの上限（画面の短い辺に対する割合）。ふだんは 0.6
// yaw：カメラを、見る先のまわりに回す角度（0＝真正面、＋で右から）。鳴き交わしで、歌っている鳥を前から映すのに使う。指定がなければ 0 に戻す
const view = {cx:0, cy:0.2, hw:1.35, hv:0.55, band:1, at:0.5, D:7, sway:0.04, yaw:0, cap:0.6};
const viewGoal = {...view};
function setView(v, instant){ Object.assign(viewGoal, {yaw:0, cap:0.6}, v); if (instant) Object.assign(view, viewGoal); }
let VW = 1, VH = 1;
let viewT = 0;
function applyView(dt, t){
  for (const k of ['cx', 'cy', 'hw', 'hv', 'band', 'at', 'cap']) view[k] = dt == null ? viewGoal[k] : damp(view[k], viewGoal[k], 4, dt);
  view.sway = dt == null ? viewGoal.sway : damp(view.sway, viewGoal.sway, 1.2, dt);
  view.yaw = dt == null ? viewGoal.yaw : damp(view.yaw, viewGoal.yaw, 2.6, dt);
  if (t != null) viewT = t;
  const W = VW, H = VH, Hb = H*view.band;
  const s = Math.min(W/(2*view.hw), Hb/(2*view.hv), view.cap*Math.min(W, H));   // 1 単位あたりの画素（大きい画面で鳥が大きくなりすぎないように。鳥をのぞくときは cap を上げて寄る）
  const c = clamp(Hb*view.at/H, 0.05, 0.95);               // 帯の中で、中心を置く高さ（画面の上からの割合）
  const k = 2*Math.max(c, 1 - c), fullH = k*H, offY = fullH/2 - c*H;
  const halfTanFull = (H/2)/(s*view.D)*k;
  camera.fov = 2*Math.atan(halfTanFull)*180/Math.PI; camera.aspect = W/fullH;
  camera.setViewOffset(W, fullH, 0, offY, W, H); camera.updateProjectionMatrix();
  // ゆっくり漂う（カメラが動く量より、見る先が動く量を小さくして、手前の枝と奥の空をずらして見せる）
  const T = viewT, A = view.sway;
  const sx = (Math.sin(T*0.13) + 0.5*Math.sin(T*0.31 + 1.7))*A, sy = (Math.sin(T*0.097 + 0.6) + 0.4*Math.sin(T*0.23))*A*0.45, sz = Math.sin(T*0.071 + 2.1)*A*2;
  const Dz = view.D + sz, sn = Math.sin(view.yaw), cs = Math.cos(view.yaw);
  camera.position.set(view.cx + sx*cs + sn*Dz, view.cy + 0.25 + sy, cs*Dz - sx*sn); camera.lookAt(view.cx + sx*0.35, view.cy + 0.25 - 0.03*view.D + sy*0.35, 0);
}
function resize(){
  VW = innerWidth; VH = innerHeight; renderer.setSize(VW, VH, false); applyView();
}
