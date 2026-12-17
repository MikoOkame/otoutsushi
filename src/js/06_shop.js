/* =====================================================================
   6. 声の工房（音作り）
   部品は、断面図の下の札（タブ）か、断面図の部品をたたいて選び、下の板で調整する。
   発振器＝OSCILLATOR、ふいご＝AMP、カム＝ENVELOPE（ADSR）、揺らぎモーター＝LFO と送り先（PITCH・AMP・FILTER）、くちばし＝FILTER。
   画面の名前はシンセのふつうの英語にする（和語の作り訳は意味が伝わらない。2026-12-17、N の指示）。コードの中の呼び名（cam・motor・bellows・beak）はそのまま。
   ===================================================================== */
const PART_NAME = {osc:'OSCILLATOR', cam:'ENVELOPE', motor:'LFO'};
const WAVE_LABEL = {sine:'SINE', square:'SQUARE', sawtooth:'SAW', triangle:'TRIANGLE'};
const WAVES = ['sine', 'square', 'sawtooth', 'triangle'];
const LFO_TO_LABEL = {none:'OFF', pitch:'PITCH', amp:'AMP', beak:'FILTER'};
const fmtSec = s=>s < 0.1 ? (s*1000).toFixed(0) + ' ms' : s.toFixed(2) + ' s';
function wavePath(wave, x, y, w, h, cycles){
  let d = ''; const n = 64*cycles;
  for (let i = 0; i <= n; i++){ const u = i/n, v = waveAt(wave, u*cycles + (wave === 'sine' || wave === 'triangle' ? 0 : 0.0001)); d += (i ? 'L' : 'M') + (x + u*w).toFixed(1) + ' ' + (y - v*h/2).toFixed(1); }
  return d;
}

// お手本の絵（点線・部品の点・似ている度）を見せるか。ボス（blind）と自由に弾く（free）では見せない
const guideOn = ()=>Shop.heard && !Shop.bird.blind && !Shop.bird.free;
const Shop = {bird:null, sel:'osc', voice:null, heard:false, sim:null, cut:{}, playingT:0, camAng:0, motAng:0};

/* ---- 断面図（SVG。左向きのメカバード） ---- */
function buildCut(){
  const B = Shop.bird, open = p=>B.parts.includes(p), beakOpen = !!B.free;   // FILTER（くちばし）はメカバードを自由に弾くときだけ開く（2026-12-17）
  const lockIco = (x, y)=>`<g transform="translate(${x},${y})" stroke="currentColor" fill="none" stroke-width="1.3"><rect x="-4.5" y="-1" width="9" height="7"/><path d="M-2.6 -1v-2.2a2.6 2.6 0 0 1 5.2 0V-1"/></g>`;
  const svg = `
  <defs>
    <linearGradient id="shellG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a2b2f"/><stop offset="1" stop-color="#2a1f22"/></linearGradient>
  </defs>
  <g stroke="#c9a35a" stroke-width="1.6" fill="url(#shellG)" stroke-linejoin="round">
    <path d="M286 70 L346 48 L340 72 L352 80 L288 98 Z"/>
    <ellipse cx="196" cy="80" rx="100" ry="44"/>
    <circle cx="88" cy="62" r="32"/>
    <path d="M60 55 L24 66 L60 74 Z" fill="#3a3324"/>
  </g>
  <g stroke="#c9a35a" stroke-width="1.6" fill="none" stroke-linecap="round"><path d="M178 122 L173 134 M167 134 L179 134 M214 122 L218 134 M212 134 L224 134"/></g>
  <g stroke="rgba(201,163,90,.4)" stroke-width="1" fill="none"><path d="M128 44 Q196 26 268 50"/><path d="M134 118 Q200 132 262 112"/></g>
  <g fill="rgba(201,163,90,.7)"><circle cx="134" cy="43" r="1.5"/><circle cx="166" cy="36" r="1.5"/><circle cx="200" cy="35" r="1.5"/><circle cx="234" cy="39" r="1.5"/><circle cx="150" cy="122" r="1.5"/><circle cx="246" cy="117" r="1.5"/></g>
  <g transform="translate(76,50)"><circle r="6" fill="#d8d2c4" stroke="#6b604c" stroke-width="1"/><path d="M-3.4 0H3.4M0 -3.4V3.4" stroke="#6b604c" stroke-width="1.4"/></g>
  <path id="cutPipe" d="M140 80 Q126 80 114 76" stroke="#8f7a52" stroke-width="5" fill="none" stroke-linecap="round"/>
  <path id="cutRod" d="M220 84 L166 100" stroke="#8f7a52" stroke-width="3" fill="none" stroke-linecap="round"/>
  <g stroke="rgba(246,240,228,.22)" stroke-width="1" stroke-dasharray="2 2" fill="none"><path d="M98 92 V138"/><path d="M156 104 V138"/><path d="M220 114 V138"/><path d="M267 72 L290 138"/></g>

  <g class="part${open('osc') ? '' : ' lock'}" data-part="osc">
    <rect x="70" y="52" width="58" height="104" fill="transparent"/>
    <circle cx="98" cy="74" r="16" fill="#2a1f22" stroke="#ecc97a" stroke-width="1.6"/>
    ${open('osc') ? '<circle class="hot" cx="98" cy="74" r="19"/>' : ''}
    <path id="cutWave" d="" stroke="#ecc97a" stroke-width="1.8" fill="none" stroke-linejoin="round"/>
    <circle id="cutJackPitch" cx="98" cy="55" r="3" fill="#2a1f22" stroke="#ecc97a" stroke-width="1.2"/>
    <circle class="lamp" id="lamp_osc" cx="80" cy="148" r="3.2" fill="#4a3a3c"/>
    <text class="lbl" x="87" y="151.5">OSC</text>
  </g>
  <g class="part${beakOpen ? '' : ' lock'}" data-part="beak"${beakOpen ? '' : ' style="opacity:.55"'}>
    <rect x="20" y="44" width="40" height="34" fill="transparent"/>
    <circle id="cutJackBeak" cx="50" cy="56" r="3" fill="#2a1f22" stroke="${beakOpen ? '#ecc97a' : '#8f7a52'}" stroke-width="1.2"/>
    ${beakOpen ? '<text class="lbl" x="22" y="74">FILTER</text>' : ''}
  </g>
  <g class="part" data-part="bellows">
    <rect x="132" y="50" width="48" height="106" fill="transparent"/>
    <g id="cutBellows">
      <rect x="140" y="58" width="34" height="4" fill="#c9a35a"/>
      <path id="cutBellowsSkin" d="" fill="#3a3324" stroke="#c9a35a" stroke-width="1.2" stroke-linejoin="round"/>
      <rect id="cutBellowsFoot" x="140" y="92" width="34" height="4" fill="#c9a35a"/>
    </g>
    <circle id="cutJackAmp" cx="157" cy="54" r="3" fill="#2a1f22" stroke="#ecc97a" stroke-width="1.2"/>
    <text class="lbl" x="142" y="151.5">AMP</text>
  </g>
  <g class="part${open('cam') ? '' : ' lock'}" data-part="cam">
    <rect x="196" y="76" width="48" height="80" fill="transparent"/>
    <g id="cutCamRot" transform="translate(220,98)"><path id="cutCam" d="" fill="#3a3324" stroke="#ecc97a" stroke-width="1.5"/><circle r="2.6" fill="#ecc97a"/></g>
    ${open('cam') ? '<circle class="hot" cx="220" cy="98" r="19"/>' : ''}
    <circle class="lamp" id="lamp_cam" cx="206" cy="148" r="3.2" fill="#4a3a3c"/>
    <text class="lbl" x="213" y="151.5">ENV</text>
    ${open('cam') ? '' : lockIco(240, 148)}
  </g>
  <g class="part${open('motor') ? '' : ' lock'}" data-part="motor">
    <rect x="246" y="46" width="70" height="110" fill="transparent"/>
    <rect x="252" y="52" width="30" height="20" fill="#2a1f22" stroke="#ecc97a" stroke-width="1.5"/>
    <g id="cutMotRot" transform="translate(267,62)"><circle r="6" fill="none" stroke="#c9a35a" stroke-width="1.2"/><circle cx="3.2" r="2.4" fill="#ecc97a"/></g>
    ${open('motor') ? '<circle class="hot" cx="267" cy="62" r="17"/>' : ''}
    <circle class="lamp" id="lamp_motor" cx="278" cy="148" r="3.2" fill="#4a3a3c"/>
    <text class="lbl" x="285" y="151.5">LFO</text>
    ${open('motor') ? '' : lockIco(324, 148)}
  </g>
  <path id="cutCable" d="" stroke="#e58a74" stroke-width="2.4" fill="none" stroke-linecap="round"/>
  <circle id="cutPlug" r="3.4" fill="#e58a74"/>
  <rect id="cutSel" x="0" y="0" width="0" height="0" fill="none" stroke="#ecc97a" stroke-width="1.4" stroke-dasharray="4 3"/>`;
  const cut = $('cut'); cut.innerHTML = svg;
  if (!open('osc')) cut.querySelector('[data-part="osc"]').style.opacity = 0.5;
  if (!open('cam')) cut.querySelector('[data-part="cam"]').style.opacity = 0.45;
  if (!open('motor')) { cut.querySelector('[data-part="motor"]').style.opacity = 0.45; }
  cut.querySelectorAll('.part').forEach(g=>g.addEventListener('click', ()=>{
    let p = g.dataset.part;
    if (p === 'bellows') { toast('AMP は ENVELOPE と LFO で動く'); return; }
    if (p === 'beak') { if (!beakOpen) { toast('FILTER は「自由に弾く」で使える'); return; } p = 'motor'; }   // FILTER は LFO で動かすので、LFO の板を開く
    if (p !== Shop.sel) selectPart(p);
  }));
  Shop.cut = {wave:$('cutWave'), skin:$('cutBellowsSkin'), foot:$('cutBellowsFoot'), cam:$('cutCam'), camRot:$('cutCamRot'), motRot:$('cutMotRot'), cable:$('cutCable'), plug:$('cutPlug'), sel:$('cutSel')};
  drawCutStatic();
}
const SEL_BOX = {osc:[76, 52, 44, 44], cam:[198, 76, 44, 44], motor:[246, 46, 42, 32]};
/* ---- 部品の札（タブ）：いま開いている部品が一目で分かり、押せば切り替わる ---- */
const PART_ICON = {
  osc:'<svg viewBox="0 0 24 24"><path d="M2.5 12c2.2-6.5 4.3-6.5 6.4 0s4.2 6.5 6.3 0 4.2-6.5 6.3 0"/></svg>',
  cam:'<svg viewBox="0 0 24 24"><path d="M12 3.5c5 0 8.5 3.8 8.5 8.5S17 20.5 12 20.5 4.5 17 5.5 12 8 3.5 12 3.5z"/><circle cx="12" cy="12" r="1.8"/></svg>',
  motor:'<svg viewBox="0 0 24 24"><rect x="3.5" y="7" width="12" height="10"/><path d="M15.5 12h3.5M19 9.5v5"/><circle cx="9.5" cy="12" r="2"/></svg>',
};
const LOCK_ICON = '<svg viewBox="0 0 24 24"><rect x="6" y="11" width="12" height="9"/><path d="M9 11V8.2a3 3 0 0 1 6 0V11"/></svg>';
const TAB_NAME = {osc:'OSC', cam:'ENVELOPE', motor:'LFO'};
function buildTabs(){
  const B = Shop.bird, box = $('partTabs'); box.innerHTML = '';
  for (const p of ['osc', 'cam', 'motor']){
    const open = B.parts.includes(p), t = el('button', 'ptab' + (open ? '' : ' lock'));
    t.dataset.part = p;
    t.innerHTML = `${open ? PART_ICON[p] : LOCK_ICON}<span>${TAB_NAME[p]}</span><i class="lamp" id="tlamp_${p}"></i>`;
    t.addEventListener('click', ()=>{ if (Shop.sel !== p) selectPart(p); });
    box.appendChild(t);
  }
  syncTabs();
}
function syncTabs(){ $('partTabs').querySelectorAll('.ptab').forEach(t=>t.classList.toggle('on', t.dataset.part === Shop.sel)); }
// はじめて工房に来たときだけ出す吹き出し
function coachShop(){
  if (save.coachShop) return;
  const c = $('coach'); c.classList.add('on');
  const off = ()=>{ c.classList.remove('on'); save.coachShop = true; persist(); removeEventListener('pointerdown', off, true); };
  setTimeout(()=>addEventListener('pointerdown', off, true), 400);
  setTimeout(off, 7000);
}
function drawCutStatic(){
  const v = Shop.voice, C = Shop.cut;
  C.wave.setAttribute('d', wavePath(v.wave, 87, 74, 22, 16, 1));
  // カムの輪郭：鳴き方の形を、円盤のまわりに巻いたもの（太いところほど、ふいごを強く押す）
  let d = ''; const n = 72, gate = 0.55, total = gate + Math.max(v.r, 0.01) + 0.05;
  for (let i = 0; i <= n; i++){ const th = i/n*Math.PI*2, e = envShape(v, i/n*total, gate), r = 9 + e*7; d += (i ? 'L' : 'M') + (Math.cos(th - Math.PI/2)*r).toFixed(1) + ' ' + (Math.sin(th - Math.PI/2)*r).toFixed(1); }
  C.cam.setAttribute('d', d + 'Z');
  // ケーブル
  const from = [267, 52], to = v.lfo.to === 'pitch' ? [98, 55] : v.lfo.to === 'amp' ? [157, 54] : v.lfo.to === 'beak' ? [50, 56] : null;
  if (to){ C.cable.setAttribute('d', `M${from[0]} ${from[1]} C ${from[0]} 8, ${to[0] + 26} 6, ${to[0]} ${to[1] - 3}`); C.plug.setAttribute('cx', to[0]); C.plug.setAttribute('cy', to[1] - 3); }
  else { C.cable.setAttribute('d', `M${from[0]} ${from[1]} C ${from[0]} 24, 304 22, 308 40`); C.plug.setAttribute('cx', 308); C.plug.setAttribute('cy', 42); }
  const sb = SEL_BOX[Shop.sel]; C.sel.setAttribute('x', sb[0]); C.sel.setAttribute('y', sb[1]); C.sel.setAttribute('width', sb[2]); C.sel.setAttribute('height', sb[3]);
  $('cut').querySelectorAll('.part').forEach(g=>g.classList.toggle('sel', g.dataset.part === Shop.sel));
}
// ふいごの開き（0〜1）。鳴っている自分の声から読む
function bellowsOpen(){
  const ctx = Sound.ctx; if (!ctx) return 0; let e = 0;
  for (const v of Sound.live){ if (v.deck !== 'mecha' || v.dead) continue; const val = v.off ? Math.max(0, v.env.gain.value) : Sound.envAt(v, ctx.currentTime); e = Math.max(e, clamp(val/v.peak, 0, 1)); }
  return e;
}
function animateCut(dt){
  if (!Shop.bird || !Shop.cut.skin) return;
  const e = bellowsOpen(), v = Shop.voice, C = Shop.cut, sounding = e > 0.01;
  let wob = 0;
  if (sounding && v.lfo.to === 'amp') wob = Math.sin(performance.now()/1000*Math.PI*2*v.lfo.rate)*v.lfo.depth*0.35;
  const h = 8 + 22*clamp(e*(1 + wob), 0, 1), top = 62, foot = top + h, folds = 4; let d = `M142 ${top}`;
  for (let i = 1; i <= folds*2; i++){ const y = top + h*i/(folds*2), x = i%2 ? 137 : 142; d += ` L${x} ${y.toFixed(1)}`; }
  d += ` L172 ${foot.toFixed(1)}`;
  for (let i = folds*2 - 1; i >= 0; i--){ const y = top + h*i/(folds*2), x = i%2 ? 177 : 172; d += ` L${x} ${y.toFixed(1)}`; }
  C.skin.setAttribute('d', d + 'Z'); C.foot.setAttribute('y', foot);
  $('cutRod').setAttribute('d', `M220 84 L166 ${(foot + 4).toFixed(1)}`);
  if (Shop.sel === 'cam' && Shop.pv && $('scCam') && Sound.ctx){ const e2 = Sound.ctx.currentTime - Shop.pv.t0; if (e2 < CAM_HOLD + Shop.pv.r + 0.1) drawCam(); else if (!Shop.pvEnd || Shop.pvEnd !== Shop.pv) { Shop.pvEnd = Shop.pv; drawCam(); } }
  Shop.camAng += dt*(sounding ? 260 : 18); C.camRot.setAttribute('transform', `translate(220,98) rotate(${(Shop.camAng%360).toFixed(1)})`);
  const motorOn = v.lfo.to !== 'none' && Shop.bird.parts.includes('motor');
  Shop.motAng += dt*(motorOn ? 360*Math.min(v.lfo.rate, 8)*0.5 : 0); C.motRot.setAttribute('transform', `translate(267,62) rotate(${(Shop.motAng%360).toFixed(1)})`);
}

/* ---- 部品ごとの板 ---- */
function selectPart(p, quiet){
  camLoopStop(); Shop.sel = p; if (!quiet) Sound.sfx.tap(); drawCutStatic(); syncTabs();
  const pane = $('partPane'), B = Shop.bird, open = B.parts.includes(p);
  pane.classList.remove('swap'); void pane.offsetWidth; pane.classList.add('swap');
  if (!open){
    pane.innerHTML = `<div class="pane"><div class="paneT">${PART_NAME[p]}</div><div class="locked">まだ開けられない</div></div>`;
    return;
  }
  if (p === 'osc'){
    pane.innerHTML = `<div class="pane"><div class="paneT">${PART_NAME.osc}<small>WAVEFORM</small></div>
      <canvas class="scope" id="scOsc"></canvas>
      <div class="shapes">${WAVES.map(w=>`<button class="shape" data-w="${w}"><svg viewBox="0 0 34 20"><path d="${wavePath(w, 2, 10, 30, 14, 1)}"/></svg>${WAVE_LABEL[w]}</button>`).join('')}</div></div>`;
    pane.querySelectorAll('.shape').forEach(b=>b.addEventListener('click', ()=>{ Shop.voice.wave = b.dataset.w; changed(true); }));
  }
  if (p === 'cam'){
    pane.innerHTML = `<div class="pane"><div class="paneT">${PART_NAME.cam}<small>ADSR</small></div>
      <canvas class="scope" id="scCam"></canvas>
      <div class="reads"><div id="phA">ATTACK<b id="rdA"></b></div><div id="phD">DECAY<b id="rdD"></b></div><div id="phS">SUSTAIN<b id="rdS"></b></div><div id="phR">RELEASE<b id="rdR"></b></div></div>
      <div class="camBtns"><button class="cbtn" id="btnCamMe">▶ 自分の一音</button><button class="cbtn" id="btnCamModel">▶ お手本の一音</button></div></div>`;
    bindCam($('scCam'));
    $('btnCamMe').addEventListener('click', ()=>{ camLoopStop(); camNote('me'); });
    $('btnCamModel').addEventListener('click', ()=>{ if (!Shop.heard) return; camLoopStop(); camNote('model'); });
  }
  if (p === 'motor'){
    pane.innerHTML = `<div class="pane"><div class="paneT">${PART_NAME.motor}<small>DESTINATION</small></div>
      <div class="jacks">${['none', 'pitch', 'amp', 'beak'].map(k=>`<button class="jack" data-k="${k}"${k === 'beak' && !B.free ? ' disabled' : ''}>${LFO_TO_LABEL[k]}</button>`).join('')}</div>
      <div class="slider"><label>RATE</label><input type="range" id="rgRate" min="0" max="1000"><output id="otRate"></output></div>
      <div class="slider"><label>DEPTH</label><input type="range" id="rgDepth" min="0" max="100"><output id="otDepth"></output></div>
      <canvas class="scope" id="scMot"></canvas></div>`;
    pane.querySelectorAll('.jack').forEach(b=>b.addEventListener('click', ()=>{ Shop.voice.lfo.to = b.dataset.k; changed(true); }));
    const rr = $('rgRate'), rd = $('rgDepth');
    rr.addEventListener('input', ()=>{ Shop.voice.lfo.rate = +(0.5*Math.pow(24, rr.value/1000)).toFixed(2); changed(false); });
    rd.addEventListener('input', ()=>{ Shop.voice.lfo.depth = rd.value/100; changed(false); });
    rr.addEventListener('change', ()=>previewNote()); rd.addEventListener('change', ()=>previewNote());
  }
  layoutScopes(); refreshPane();
}
function changed(play){ persist(); drawCutStatic(); refreshPane(); refreshSim(); if (play) { Sound.sfx.ratchet(); previewNote(); } }
function refreshPane(){
  const v = Shop.voice;
  if (Shop.sel === 'osc' && $('scOsc')) { $('partPane').querySelectorAll('.shape').forEach(b=>b.classList.toggle('on', b.dataset.w === v.wave)); drawOsc(); }
  if (Shop.sel === 'cam' && $('scCam')) { $('btnCamModel').disabled = !Shop.heard; $('rdA').textContent = fmtSec(v.a); $('rdD').textContent = fmtSec(v.d); $('rdS').textContent = pct(v.s) + '%'; $('rdR').textContent = fmtSec(v.r); drawCam(); }
  if (Shop.sel === 'motor' && $('scMot')){
    $('partPane').querySelectorAll('.jack').forEach(b=>b.classList.toggle('on', b.dataset.k === v.lfo.to));
    const rr = $('rgRate'), rd = $('rgDepth'), off = v.lfo.to === 'none';
    rr.value = Math.round(Math.log(v.lfo.rate/0.5)/Math.log(24)*1000); rd.value = Math.round(v.lfo.depth*100); rr.disabled = rd.disabled = off;
    $('otRate').textContent = v.lfo.rate.toFixed(1) + ' Hz'; $('otDepth').textContent = pct(v.lfo.depth) + '%';
    drawMot();
  }
}
function scopeCtx(c){
  const r = c.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 3), w = Math.max(10, r.width), h = +c.dataset.h || 100;
  if (c.width !== Math.round(w*dpr) || c.height !== Math.round(h*dpr)) { c.width = Math.round(w*dpr); c.height = Math.round(h*dpr); c.style.height = h + 'px'; }
  const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#22191c'; g.fillRect(0, 0, w, h);   // 不透明に塗ってから描く
  return {g, w, h};
}
function layoutScopes(){ const o = $('scOsc'), c = $('scCam'), m = $('scMot'); if (o) o.dataset.h = 96; if (c) c.dataset.h = 150; if (m) m.dataset.h = 62; }
const GOLD = '#ecc97a', INK = '#f6f0e4', DIMC = 'rgba(246,240,228,.35)';
function dashed(g, on){ g.setLineDash(on ? [5, 4] : []); }
function drawOsc(){
  const {g, w, h} = scopeCtx($('scOsc')), v = Shop.voice, T = Shop.bird.voice, show = guideOn();
  const ww = w*0.56, cy = h/2, amp = h*0.34;
  g.strokeStyle = 'rgba(246,240,228,.12)'; g.lineWidth = 1; g.beginPath(); g.moveTo(8, cy); g.lineTo(ww - 4, cy); g.stroke();
  const line = (wave, col, dash, lw)=>{ g.strokeStyle = col; g.lineWidth = lw; dashed(g, dash); g.beginPath(); for (let i = 0; i <= 120; i++){ const u = i/120, y = cy - waveAt(wave, u*2 + 0.0001)*amp; if (i) g.lineTo(10 + u*(ww - 20), y); else g.moveTo(10 + u*(ww - 20), y); } g.stroke(); dashed(g, false); };
  if (show) line(T.wave, GOLD, true, 2);
  line(v.wave, INK, false, 2);
  // 倍音の棒
  const x0 = ww + 6, bw = (w - x0 - 10)/8, hm = harmonics(v.wave, 8), ht = harmonics(T.wave, 8), base = h - 16, top = 12;
  g.fillStyle = 'rgba(246,240,228,.1)'; g.fillRect(x0 - 2, top - 4, 1, base - top + 8);
  for (let k = 0; k < 8; k++){
    const x = x0 + k*bw + bw*0.18, bh = Math.sqrt(hm[k])*(base - top);
    g.fillStyle = INK; g.fillRect(x, base - bh, bw*0.64, bh);
    if (show){ const th = Math.sqrt(ht[k])*(base - top); g.fillStyle = GOLD; g.fillRect(x - 2, base - th - 1.5, bw*0.64 + 4, 3); }
    g.fillStyle = 'rgba(246,240,228,.45)'; g.font = '9px ' + FONT; g.textAlign = 'center'; g.fillText(k + 1, x + bw*0.32, h - 4);
  }
  legend(g, w, show);
}
function legend(g, w, show, right){
  return;   // 実線＝自分・点線＝お手本は見れば分かるので書かない（2026-12-12、N の注文）
  g.font = '600 9.5px ' + FONT;
  const a = '━ 自分', b = show ? '┅ お手本' : '┅ お手本（聞くと見える）', wa = g.measureText(a).width, wb = g.measureText(b).width, x = right ? w - 8 - wb - 10 - wa : 8;
  g.textAlign = 'left'; g.fillStyle = INK; g.fillText(a, x, 11);
  g.fillStyle = show ? GOLD : DIMC; g.fillText(b, x + wa + 10, 11);
}
/* カム：点を引っぱって形を作る。横の位置は区間ごとの対数（短い時間を細かく選べるように） */
const CAM_RANGE = {a:[0.002, 1.0], d:[0.01, 1.5], r:[0.01, 1.5]};
const logU = (x, [lo, hi])=>Math.log(clamp(x, lo, hi)/lo)/Math.log(hi/lo);
const logX = (u, [lo, hi])=>lo*Math.pow(hi/lo, clamp(u, 0, 1));
function camGeom(w, h){ const x0 = 14, x1 = w - 12, PW = x1 - x0, top = 26, bot = h - 22; return {x0, PW, top, bot, segA:0.24*PW, segD:0.24*PW, relX:x0 + 0.62*PW, segR:0.38*PW - 2}; }
function camPts(v, G){
  const xa = G.x0 + G.segA*logU(v.a, CAM_RANGE.a), xd = xa + G.segD*logU(v.d, CAM_RANGE.d), ys = G.bot - (G.bot - G.top)*v.s, xr = G.relX + G.segR*logU(v.r, CAM_RANGE.r);
  return {xa, xd, ys, xr};
}
function drawCam(){
  const {g, w, h} = scopeCtx($('scCam')), v = Shop.voice, T = Shop.bird.voice, show = guideOn(), G = camGeom(w, h);
  g.strokeStyle = 'rgba(246,240,228,.12)'; g.lineWidth = 1; g.beginPath(); g.moveTo(G.x0, G.bot); g.lineTo(G.x0 + G.PW, G.bot); g.stroke();
  g.setLineDash([2, 3]); g.beginPath(); g.moveTo(G.relX, G.top - 6); g.lineTo(G.relX, G.bot); g.stroke(); g.setLineDash([]);
  g.fillStyle = 'rgba(246,240,228,.4)'; g.font = '9px ' + FONT; g.textAlign = 'center';
  const shape = (vv, col, dash, fill)=>{
    const P = camPts(vv, G); g.beginPath(); g.moveTo(G.x0, G.bot); g.lineTo(P.xa, G.top); g.lineTo(P.xd, P.ys); g.lineTo(G.relX, P.ys); g.lineTo(P.xr, G.bot);
    if (fill) { g.fillStyle = 'rgba(246,240,228,.09)'; g.fill(); }
    g.strokeStyle = col; g.lineWidth = 2; dashed(g, dash); g.stroke(); dashed(g, false);
    return P;
  };
  if (show) shape(T, GOLD, true, false);
  const P = shape(v, INK, false, true);
  // 棒：立ち上がり・下がり・余韻は縦の棒（左右に動かす）、保ちは横の棒（上下に動かす）。お手本の棒は金の点線
  const vbar = (x, col, dash, lw)=>{ g.strokeStyle = col; g.lineWidth = lw; dashed(g, dash); g.beginPath(); g.moveTo(x, G.top - 8); g.lineTo(x, G.bot + 2); g.stroke(); dashed(g, false); };
  const hbar = (y, col, dash, lw)=>{ g.strokeStyle = col; g.lineWidth = lw; dashed(g, dash); g.beginPath(); g.moveTo(G.x0, y); g.lineTo(G.x0 + G.PW, y); g.stroke(); dashed(g, false); };
  if (show){ const Q = camPts(T, G); vbar(Q.xa, GOLD, true, 1.2); vbar(Q.xd, GOLD, true, 1.2); vbar(Q.xr, GOLD, true, 1.2); hbar(Q.ys, GOLD, true, 1.2); }
  const hot = k=>camDrag === k ? '#fff3cf' : 'rgba(246,240,228,.75)';
  vbar(P.xa, hot('a'), false, camDrag === 'a' ? 3 : 2); vbar(P.xd, hot('d'), false, camDrag === 'd' ? 3 : 2); vbar(P.xr, hot('r'), false, camDrag === 'r' ? 3 : 2); hbar(P.ys, hot('s'), false, camDrag === 's' ? 3 : 2);
  // つまみ（棒の端の札）
  const tab = (x, y, t, k)=>{ g.font = '700 9.5px ' + FONT; const tw = g.measureText(t).width + 10; g.fillStyle = camDrag === k ? GOLD : '#3a2c2f'; rr(g, x - tw/2, y - 8, tw, 15, 4); g.fill(); g.strokeStyle = GOLD; g.lineWidth = 1; g.stroke(); g.fillStyle = camDrag === k ? '#1d1a10' : INK; g.textAlign = 'center'; g.fillText(t, x, y + 3); };
  tab(P.xa, G.bot + 9, 'ATTACK', 'a'); tab(P.xd, G.bot + 9, 'DECAY', 'd'); tab(P.xr, G.bot + 9, 'RELEASE', 'r');
  tab(G.x0 + 24, clamp(P.ys, G.top + 6, G.bot - 8), 'SUSTAIN', 's');
  legend(g, w, show, true);
  // 鳴っている一音が、いまカムのどこにいるか（光の点と縦線）。区間の名前も光らせる
  let ph = '';
  const pv = Shop.pv, e = pv && Sound.ctx ? Sound.ctx.currentTime - pv.t0 : -1;
  if (pv && e >= 0 && e <= CAM_HOLD + pv.r && (pv.who === 'me' || show)){
    const Q = camPts(pv, G), H = CAM_HOLD, lvlAt = t=>t < pv.a ? t/pv.a : t < pv.a + pv.d ? 1 - (1 - pv.s)*(t - pv.a)/pv.d : pv.s;
    let x, lv;
    if (e < H){
      lv = lvlAt(e);
      if (e < pv.a) { x = G.x0 + (Q.xa - G.x0)*e/pv.a; ph = 'A'; }
      else if (e < pv.a + pv.d) { x = Q.xa + (Q.xd - Q.xa)*(e - pv.a)/pv.d; ph = 'D'; }
      else { x = Q.xd + (G.relX - Q.xd)*clamp((e - pv.a - pv.d)/Math.max(0.05, H - pv.a - pv.d), 0, 1); ph = 'S'; }
    } else { const u = (e - H)/pv.r; lv = lvlAt(H)*(1 - u); x = G.relX + (Q.xr - G.relX)*u; ph = 'R'; }
    const y = G.bot - (G.bot - G.top)*lv, col = pv.who === 'me' ? '#fff3cf' : GOLD;
    g.fillStyle = col; g.fillRect(Math.round(x), G.top - 4, 1.5, G.bot - G.top + 4);
    g.beginPath(); g.arc(x, y, 5.5, 0, Math.PI*2); g.fill(); g.strokeStyle = '#22191c'; g.lineWidth = 1.5; g.stroke();
  }
  for (const k of ['A', 'D', 'S', 'R']){ const el2 = $('ph' + k); if (el2) el2.classList.toggle('on', ph === k || false); }
}
let camDrag = null;
function bindCam(c){
  let drag = null, notch = '';
  const pos = e=>{ const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top, r.width, +c.dataset.h || 150]; };
  c.style.touchAction = 'none';
  c.addEventListener('pointerdown', e=>{
    const [x, y, w, h] = pos(e), G = camGeom(w, h), P = camPts(Shop.voice, G);
    // いちばん近い棒をつかむ（縦の棒は横の距離、横の棒は縦の距離。札の上なら確実にその棒）
    const cands = [['a', Math.abs(P.xa - x)], ['d', Math.abs(P.xd - x)], ['r', Math.abs(P.xr - x)], ['s', Math.abs(P.ys - y)]];
    if (y > G.bot) cands[3][1] = 99;
    if (x < G.x0 + 50 && Math.abs(P.ys - y) < 12) cands[3][1] = 0;
    cands.sort((p, q)=>p[1] - q[1]);
    if (cands[0][1] > 22) return;
    drag = cands[0][0]; camDrag = drag; drawCam(); c.setPointerCapture(e.pointerId); e.preventDefault(); notch = '';
  });
  c.addEventListener('pointermove', e=>{
    if (!drag) return; const [x, y, w, h] = pos(e), G = camGeom(w, h), v = Shop.voice;
    if (drag === 'a') v.a = +logX((x - G.x0)/G.segA, CAM_RANGE.a).toFixed(4);
    if (drag === 'd'){ const xa = G.x0 + G.segA*logU(v.a, CAM_RANGE.a); v.d = +logX((x - xa)/G.segD, CAM_RANGE.d).toFixed(3); }
    if (drag === 's') v.s = +clamp((G.bot - y)/(G.bot - G.top), 0, 1).toFixed(2);
    if (drag === 'r') v.r = +logX((x - G.relX)/G.segR, CAM_RANGE.r).toFixed(3);
    // 目盛りをまたぐたびに、カムの歯車の音（つまみを回している手ごたえ）
    const nk = drag === 'a' ? 'a' + Math.round(logU(v.a, CAM_RANGE.a)*14) : drag === 'r' ? 'r' + Math.round(logU(v.r, CAM_RANGE.r)*14) : drag === 'd' ? 'd' + Math.round(logU(v.d, CAM_RANGE.d)*14) : 's' + Math.round(v.s*10);
    if (nk !== notch) { if (notch) Sound.sfx.ratchet(); notch = nk; }
    changed(false);
  });
  const up = ()=>{ if (drag) { drag = null; camDrag = null; drawCam(); } };   // 離しても鳴らさない（▶ で聞ける。2026-12-12、N の注文）   // 離したときに一音だけ鳴らす（つかんでいる間のくり返しは、うるさいので 2026-12-12 にやめた）   // いま鳴っている一音は最後まで鳴らす
  c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
}
function drawMot(){
  const {g, w, h} = scopeCtx($('scMot')), v = Shop.voice, T = Shop.bird.voice, show = guideOn(), cy = h/2 + 5;
  const wav = (L, col, dash)=>{ g.strokeStyle = col; g.lineWidth = 2; dashed(g, dash); g.beginPath();
    for (let i = 0; i <= 160; i++){ const u = i/160, t = u*1.0, on = L.to !== 'none', y = on ? Math.sin(t*Math.PI*2*L.rate)*L.depth*(h*0.36) : 0; if (i) g.lineTo(10 + u*(w - 20), cy - y); else g.moveTo(10 + u*(w - 20), cy - y); }
    g.stroke(); dashed(g, false); };
  g.strokeStyle = 'rgba(246,240,228,.12)'; g.lineWidth = 1; g.beginPath(); g.moveTo(10, cy); g.lineTo(w - 10, cy); g.stroke();
  if (show) wav(T.lfo, GOLD, true);
  wav(v.lfo, INK, false);
  legend(g, w, show);
  g.fillStyle = 'rgba(246,240,228,.4)'; g.font = '9px ' + FONT; g.textAlign = 'right'; g.fillText('1秒', w - 8, h - 4);
  if (show && T.lfo.to !== 'none'){ g.textAlign = 'right'; g.fillStyle = GOLD; g.fillText('お手本：' + LFO_TO_LABEL[T.lfo.to], w - 8, 11); }
}

/* ---- 似ている度 ---- */
function refreshSim(){
  const s = similarity(Shop.bird, Shop.voice); Shop.sim = s;
  if (Shop.bird.free){ $('btnToPlay').disabled = false; return; }
  const show = guideOn(), ok = s.total >= 0.8 - 1e-9;
  const num = show || (Shop.bird.blind && Shop.heard);   // ボス：数字（%）だけ出す。帯・部品の点・合格の色は出さない（2026-12-13、N の注文）
  $('simPct').textContent = num ? pct(s.total) + '%' : '？'; $('simPct').classList.toggle('ok', show && ok);
  $('simFill').style.width = show ? pct(s.total) + '%' : '0%';
  for (const x of s.parts){
    const col = !show ? '#4a3a3c' : x.v >= 0.95 ? '#9fd98a' : x.v >= 0.7 ? '#f0c062' : '#e58a74';
    const l = $('lamp_' + x.p); if (l) l.setAttribute('fill', col);
    const tl = $('tlamp_' + x.p); if (tl) tl.style.background = col;
  }
  $('btnToPlay').disabled = Shop.bird.blind ? !Shop.heard : !(show && ok);
  if (show && ok && !save.matched[Shop.bird.id]) { save.matched[Shop.bird.id] = true; persist(); toast('声が似てきた。鳴き交わしに進める'); }
}

/* ---- カムの試し鳴らし ----
   一音を CAM_HOLD 秒押して離す。点をつかんでいるあいだは、これをくり返す（つまみを回しながら聞くように）。
   声の設定は鳴らし始めに読むので、動かした分は次の一音から聞こえる。 */
const CAM_HOLD = 0.7;
function camNote(who){
  const song = SONGS[Shop.bird.song], n = parsePhrase(song.phrases[0], song).notes[0], model = who === 'model', V = model ? Shop.bird.voice : Shop.voice;
  Sound.init(); const t = Sound.now() + 0.03, v = Sound.start(model ? 'bird' : 'mecha', V, n.midi, t, n.vel); Sound.stop(v, t + CAM_HOLD);
  Shop.pv = {who, t0:t, a:Math.max(V.a, 0.002), d:Math.max(V.d, 0.005), s:V.s, r:Math.max(V.r, 0.01)};
  singAt(model ? stage.forest : stage.mecha, t, t + CAM_HOLD); Music.duck(CAM_HOLD + Shop.pv.r + 0.4);
  return CAM_HOLD + Shop.pv.r;
}
function camLoopStart(){ camLoopStop(); const cyc = ()=>{ const len = camNote('me'); Shop.loopT = setTimeout(cyc, (len + 0.25)*1000); }; cyc(); }
function camLoopStop(){ clearTimeout(Shop.loopT); Shop.loopT = null; }

/* ---- 聞く ---- */
let hearGen = 0;
function playCall(deck, voice, bird, onDone){
  // 節の最初の一組を鳴らす（頭の休みは詰める）。鳴らす鳥は、歌う間だけ sing の動きになる。BGM はその間だけ下げる
  Sound.init(); Sound.stopAll(); const my = ++hearGen;
  clearSing(stage.forest); clearSing(stage.mecha);
  const song = SONGS[bird.song], spb = 60/song.bpm, ph = parsePhrase(song.phrases[0], song), lead = ph.notes[0].beat, t0 = Sound.now() + 0.12 - lead*spb;
  const who = deck === 'bird' ? stage.forest : stage.mecha;
  for (const g of groupNotes(ph.notes)){
    const first = g.notes[0], last = g.notes[g.notes.length - 1], end = t0 + (last.beat + last.len*gateOf(last))*spb;
    Sound.phrase(deck, voice, g.notes.map(n=>({midi:n.midi, t:t0 + n.beat*spb})), end, first.vel);
    singAt(who, t0 + first.beat*spb, end);
  }
  const dur = (ph.beats - lead)*spb + 0.5;
  Music.duck(dur + 0.2);
  setTimeout(()=>{ if (my === hearGen && onDone) onDone(); }, dur*1000);
  return dur;
}
function previewNote(){
  const song = SONGS[Shop.bird.song], ph = parsePhrase(song.phrases[0], song), n = ph.notes[0];
  Sound.init(); const t = Sound.now() + 0.03, v = Sound.start('mecha', Shop.voice, n.midi, t, n.vel); Sound.stop(v, t + 0.55);
  singAt(stage.mecha, t, t + 0.55); Music.duck(0.9);
}
