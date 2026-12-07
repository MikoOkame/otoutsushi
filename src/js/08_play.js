/* =====================================================================
   8. 鳴き交わし（リズム）
   鳥が歌った節を、同じ節で返す。高さはメカバードが合わせ、押す時と離す時だけを見る。
   時計はすべて「いま耳に届いている音の時刻」（Sound.heard）。絵も判定もこれに合わせる。
   ===================================================================== */
const Play = {on:false, bird:null, st:null, t0:0, cur:null, voice:null, pointers:new Set(), owner:null, pops:[], done:false, lastHeard:0, endAt:0, keyDown:false};
const lane = $('lane'), laneG = lane.getContext('2d', {alpha:false});
const FONT = '"Zen Kaku Gothic New","Hiragino Sans","Hiragino Kaku Gothic ProN","Yu Gothic","Noto Sans JP",sans-serif';
let LW = 300, LH = 200, LDPR = 1;
function layoutLane(){
  const dock = lane.parentElement, r = dock.getBoundingClientRect();
  LW = Math.max(200, r.width); LH = Math.round(clamp((r.height || 400)*0.6, 160, 300)); LDPR = Math.min(window.devicePixelRatio || 1, 3);
  lane.width = Math.round(LW*LDPR); lane.height = Math.round(LH*LDPR); lane.style.height = LH + 'px';
}
function startPlay(bird){
  Sound.init(); Sound.stopAll();
  const st = buildStage(bird), spb = st.spb;
  Object.assign(Play, {on:true, bird, st, voice:cloneVoice(myVoice(bird)), cur:null, owner:null, pops:[], done:false});
  Play.pointers.clear();
  Play.t0 = Sound.now() + 0.9;
  // 刻み（ぜんまいの音）。1小節目の前の刻みは、いつも鳴らす
  for (let k = 0; k <= st.totalBeats; k++){
    const t = Play.t0 + k*spb, acc = k%st.song.beats === 0;
    if (k < st.countIn || save.tick) Sound.at(t - 0.05, ()=>Sound.sfx.tick(t, acc));
  }
  // 鳥の呼び
  for (const g of st.groups) if (g.role === 'call'){
    Sound.at(Play.t0 + g.b0*spb - 0.08, ()=>Sound.phrase('bird', bird.voice, g.notes.map(n=>({midi:n.midi, t:Play.t0 + n.b*spb})), Play.t0 + g.bEnd*spb, g.vel));
  }
  Play.endAt = Play.t0 + st.totalBeats*spb + 0.4;
  layoutLane();
}
function stopPlay(){ Play.on = false; if (Play.cur && Play.cur.v) Sound.stop(Play.cur.v); Play.cur = null; Sound.stopAll(); $('pad').classList.remove('down'); }
const tOf = b=>Play.t0 + b*Play.st.spb;   // 拍 → 音の時刻

/* ---- 入力 ---- */
function press(perfT){
  if (!Play.on || Play.done) return;
  const th = Sound.heard(perfT), st = Play.st;
  if (Play.cur) release(perfT, true);
  // 押した時刻にいちばん近い、まだ押していない返しの組
  let best = null, bd = 1e9;
  for (const g of st.groups){ if (g.role !== 'resp' || g.press) continue; const d = th - tOf(g.b0); if (Math.abs(d) < Math.abs(bd) && Math.abs(d) <= PRESS_WIN.catch) { best = g; bd = d; } }
  const startT = Sound.now() + 0.004;
  if (best){
    const grade = gradePress(bd); best.press = {dt:bd, grade, at:th};
    const v = Sound.start('mecha', Play.voice, best.notes[0].midi, startT, best.vel);
    for (let i = 1; i < best.notes.length; i++) Sound.glide(v, best.notes[i].midi, Math.max(startT, tOf(best.notes[i].b)));   // 弧の中の音は、拍どおりに高さを変える
    Play.cur = {g:best, v}; best.held = true;
    pop(grade === 'miss' ? (bd < 0 ? 'はやい' : 'おそい') : GRADE_LABEL[grade], grade, best.notes[0].midi);
  } else {
    // どの音にも当たらない空押し：鳴らすだけで、点は動かない
    let near = null, nd = 1e9; for (const g of st.groups){ if (g.role !== 'resp') continue; const d = Math.abs(tOf(g.b0) - th); if (d < nd) { nd = d; near = g; } }
    const v = Sound.start('mecha', Play.voice, near ? near.notes[0].midi : 72, startT, 70);
    Play.cur = {g:null, v};
  }
  chirp(stage.mecha, 1);
  $('pad').classList.add('down');
}
function release(perfT, byNext){
  const c = Play.cur; if (!c) return; Play.cur = null;
  const th = Sound.heard(perfT);
  Sound.stop(c.v);
  if (!byNext) $('pad').classList.remove('down');
  const g = c.g; if (!g || g.release) return;
  g.held = false;
  const lastStart = tOf(g.notes[g.notes.length - 1].b);
  if (g.notes.length > 1 && th < lastStart - 0.05){ g.release = {dt:th - tOf(g.bEnd), grade:'miss', at:th, cut:true}; pop('とぎれた', 'miss', g.notes[0].midi); return; }
  const dt = th - tOf(g.bEnd), grade = gradeRelease(dt, tOf(g.bEnd) - tOf(g.b0));
  g.release = {dt, grade, at:th};
  pop(grade === 'miss' ? (dt < 0 ? 'みじかい' : 'ながい') : GRADE_LABEL[grade], grade, g.notes[g.notes.length - 1].midi);
}
function pop(text, grade, midi){ Play.pops.push({text, grade, midi, t:performance.now()}); }
// 押し忘れ・離し忘れを拾う（frame から毎回呼ぶ）
function sweep(th){
  const st = Play.st;
  for (const g of st.groups){
    if (g.role !== 'resp') continue;
    if (!g.press && th > tOf(g.b0) + PRESS_WIN.catch){ g.press = {dt:null, grade:'miss', at:th, none:true}; g.release = {dt:null, grade:'miss', at:th, none:true}; pop('ぬけた', 'miss', g.notes[0].midi); }
    if (g.press && !g.release && Play.cur && Play.cur.g === g && th > tOf(g.bEnd) + LATE_HOLD){
      g.release = {dt:th - tOf(g.bEnd), grade:'miss', at:th, late:true}; Sound.stop(Play.cur.v); Play.cur = {g:null, v:null};
      pop('ながい', 'miss', g.notes[g.notes.length - 1].midi);
    }
  }
}
function scoreNow(){
  let got = 0, max = 0; const counts = {perfect:0, good:0, ok:0, miss:0};
  for (const g of Play.st.groups){ if (g.role !== 'resp') continue;
    for (const j of [g.press, g.release]){ if (!j) continue; max += 1; got += PTS[j.grade]; counts[j.grade]++; } }
  return {got, max, rate:max ? got/max : 0, counts};
}
// 指・ペン・キーボード
const padEl = $('pad');
function bindPlayInput(){
  const surf = [padEl, lane];
  for (const s of surf){
    s.addEventListener('pointerdown', e=>{ if (!Play.on) return; e.preventDefault(); try { s.setPointerCapture(e.pointerId); } catch (er) {} Play.pointers.add(e.pointerId); Play.owner = e.pointerId; press(e.timeStamp); });
    const up = e=>{ if (!Play.pointers.has(e.pointerId)) return; Play.pointers.delete(e.pointerId); if (Play.owner === e.pointerId) { Play.owner = null; release(e.timeStamp); } };
    s.addEventListener('pointerup', up); s.addEventListener('pointercancel', up);
  }
  addEventListener('keydown', e=>{ if (!Play.on || e.repeat || e.metaKey || e.ctrlKey) return; if (e.key === 'Escape') return; e.preventDefault(); Play.keyDown = true; Play.owner = 'key'; press(e.timeStamp); });
  addEventListener('keyup', e=>{ if (!Play.on || !Play.keyDown) return; Play.keyDown = false; if (Play.owner === 'key') { Play.owner = null; release(e.timeStamp); } });
}

/* ---- 譜面の絵（ピアノロール。不透明に塗ってから描く） ---- */
function drawLane(th){
  const g = laneG, st = Play.st, B = Play.bird, W = LW, H = LH;
  g.setTransform(LDPR, 0, 0, LDPR, 0, 0);
  g.fillStyle = '#101816'; g.fillRect(0, 0, W, H);
  const top = 26, bot = H - 6, KEYW = 30, xHit = Math.round(W*0.22);
  const lo = st.lo - 1, hi = st.hi + 1, rows = hi - lo + 1, rh = (bot - top)/rows;
  const rowY = m=>bot - (m - lo + 1)*rh;                     // 行の上端
  const pps = clamp(W*0.78/2.6, 110, 230);                     // 1秒あたりの画素
  const X = t=>xHit + (t - th)*pps;
  // 呼びと返しの区切り
  for (const s of st.sections){
    const x0 = X(tOf(s.b0)), x1 = X(tOf(s.b1)); if (x1 < KEYW || x0 > W) continue;
    g.fillStyle = s.role === 'call' ? hexA(B.color, 0.07) : 'rgba(236,201,122,.06)';
    g.fillRect(Math.max(KEYW, x0), top, Math.min(W, x1) - Math.max(KEYW, x0), bot - top);
    const label = s.role === 'call' ? B.name + 'の番' : 'まねる番';
    g.font = '700 11px ' + FONT; g.textAlign = 'left'; const tw = g.measureText(label).width;
    const lx = Math.min(Math.max(KEYW + 4, x0 + 6), x1 - tw - 6);   // 左端に貼りつき、区切りの終わりといっしょに去る
    if (lx >= KEYW + 4){ g.fillStyle = s.role === 'call' ? B.color : '#ecc97a'; g.fillText(label, lx, 16); }
  }
  // 行（黒鍵の行は暗く）
  for (let m = lo; m <= hi; m++){ if (isBlack(m)) { g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(KEYW, rowY(m), W - KEYW, rh); } }
  // 拍と小節の線
  const bFrom = Math.floor((th - Play.t0)/st.spb - xHit/pps/st.spb) - 1, bTo = Math.ceil((th - Play.t0)/st.spb + (W - xHit)/pps/st.spb) + 1;
  for (let k = Math.max(0, bFrom); k <= Math.min(st.totalBeats, bTo); k++){
    const x = X(tOf(k)); if (x < KEYW) continue; const bar = k%st.song.beats === 0;
    g.fillStyle = bar ? 'rgba(246,240,228,.16)' : 'rgba(246,240,228,.055)'; g.fillRect(Math.round(x), top, 1, bot - top);
  }
  // 音符
  const nh = Math.max(6, rh*0.74);
  for (const gr of st.groups){
    const xs = X(tOf(gr.b0)), xe = X(tOf(gr.bStepEnd)); if (xe < KEYW - 10 || xs > W + 10) continue;
    const call = gr.role === 'call', judged = gr.release, missed = judged && (gr.press.grade === 'miss' || gr.release.grade === 'miss');
    const base = call ? B.color : '#d9c08a';
    gr.notes.forEach((n, i)=>{
      const nx0 = X(tOf(n.b)), nEnd = i < gr.notes.length - 1 ? X(tOf(gr.notes[i + 1].b)) : X(tOf(gr.bEnd)), stepEnd = X(tOf(n.b + n.len)), y = rowY(n.midi) + (rh - nh)/2;
      // 歩幅の残り（離したあとの間）
      if (stepEnd > nEnd + 1){ g.fillStyle = call ? hexA(B.color, 0.35) : 'rgba(217,192,138,.35)'; g.fillRect(nEnd, y + nh/2 - 1, stepEnd - nEnd, 2); }
      g.fillStyle = call ? hexA(base, 0.32) : missed ? '#5c5a52' : judged ? '#ecc97a' : base;
      rr(g, nx0, y, Math.max(3, nEnd - nx0), nh, Math.min(4, nh/2)); g.fill();
      if (call){ g.strokeStyle = base; g.lineWidth = 1.5; g.stroke(); }
      // 押している間の満ち
      if (!call && gr.held && Play.cur && Play.cur.g === gr){ const fx = Math.min(X(th), nEnd); if (fx > nx0) { g.fillStyle = '#fff6dc'; rr(g, nx0, y, fx - nx0, nh, Math.min(4, nh/2)); g.fill(); } }
      // 印：点・横線
      const my = y - 5;
      if (n.stacc){ g.fillStyle = call ? base : INK; g.beginPath(); g.arc(nx0 + 5, my, 2.4, 0, Math.PI*2); g.fill(); }
      if (n.ten){ g.fillStyle = call ? base : INK; g.fillRect(nx0 + 1, my - 1, 11, 2.4); }
    });
    // 弧（スラー）・つなぎ（タイ）
    if (gr.notes.length > 1){
      const a = gr.notes[0], z = gr.notes[gr.notes.length - 1], ax = X(tOf(a.b)) + 4, zx = X(tOf(z.b)) + 8, ay = rowY(Math.max(...gr.notes.map(n=>n.midi))) - 4;
      g.strokeStyle = call ? base : INK; g.lineWidth = 1.6; g.beginPath(); g.moveTo(ax, ay); g.quadraticCurveTo((ax + zx)/2, ay - 12, zx, ay); g.stroke();
    }
  }
  // 当たりの線
  g.fillStyle = '#ecc97a'; g.fillRect(xHit - 1, top - 6, 2, bot - top + 8);
  // 鍵盤
  for (let m = lo; m <= hi; m++){
    const y = rowY(m), bl = isBlack(m);
    g.fillStyle = bl ? '#1f2724' : '#d8d2c4'; g.fillRect(0, y + 0.5, KEYW - 2, rh - 1);
  }
  const lit = (m, col)=>{ if (m < lo || m > hi) return; g.fillStyle = col; g.fillRect(0, rowY(m) + 0.5, KEYW - 2, rh - 1); };
  for (const v of Sound.live){ if (v.dead || v.off) continue; lit(v.midi, v.deck === 'bird' ? B.color : '#ecc97a'); }
  // 判定の文字
  const now = performance.now();
  Play.pops = Play.pops.filter(p=>now - p.t < 650);
  for (const p of Play.pops){
    const u = (now - p.t)/650, y = clamp(rowY(p.midi) - 8, top + 12, bot) - u*14;
    g.globalAlpha = 1 - u*u; g.font = '700 13px ' + FONT; g.textAlign = 'center';
    g.fillStyle = p.grade === 'perfect' ? '#ecc97a' : p.grade === 'good' ? '#9fd98a' : p.grade === 'ok' ? '#f0c062' : '#e58a74';
    g.fillText(p.text, xHit + 36, y); g.globalAlpha = 1;
  }
  // はじめの刻みの数
  const cb = (th - Play.t0)/st.spb;
  if (cb < st.countIn && cb > -1){ g.fillStyle = INK; g.font = '800 26px sans-serif'; g.textAlign = 'center'; g.fillText(String(Math.max(1, st.countIn - Math.floor(Math.max(0, cb)))), W/2, (top + bot)/2 + 9); }
}
function rr(g, x, y, w, h, r){ g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r); g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h); g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r); g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath(); }
function hexA(hex, a){ const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${a})`; }

function tickPlay(){
  if (!Play.on) return;
  const th = Sound.heard(performance.now()); Play.lastHeard = th;
  sweep(th);
  drawLane(th);
  // 鳥の身ぶり：呼びの音が耳に届いたときに胸をふくらませる
  for (const g of Play.st.groups){ if (g.role !== 'call') continue; for (const n of g.notes){ const t = tOf(n.b); if (!n._c && th >= t) { n._c = true; chirp(stage.forest, 1); } } }
  const sc = scoreNow(), ph = Play.st.sections.filter(s=>s.role === 'resp' && tOf(s.b0) <= th).length;
  $('playScore').innerHTML = (sc.max ? pct(sc.rate) + '%' : '—') + `<small>節 ${Math.max(1, ph)}／${Play.st.phrases}</small>`;
  if (th > Play.endAt && !Play.done){ Play.done = true; if (Play.cur) release(performance.now()); finishPlay(); }
}
