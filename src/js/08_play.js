/* =====================================================================
   8. 鳴き交わし（リズム）
   鳥が歌った節を、同じ節で返す。高さはメカバードが合わせ、押す時と離す時だけを見る。
   時計はすべて「いま耳に届いている音の時刻」（Sound.heard）。絵も判定もこれに合わせる。
   点：判定ごとに ぴたり100・よし70・おしい40。つながり（コンボ）で最大1.5倍、ハモりの節は2倍、そらでの節は1.5倍。
   ハモり：判定でゲージがたまると、次の節で森の鳥が返しに声を重ねる。
   そらで：二羽目からは、最後の節の返しの音符が、線の手前で消える。
   群れに入れるかどうかは、これまでどおり「合った割合」で決める（七割）。点は記録と見せ場のため。
   ===================================================================== */
const SCORE_PTS = {perfect:100, good:70, ok:40, miss:0};
// ゲージ：ぴたりだけで続けると、およそ 1.4 節で満ちる（節の判定の数で割る。曲によって音の数がちがうので）
const GAUGE_K = {perfect:1, good:0.6, ok:0.25, miss:-4}, GAUGE_PHRASES = 1.4;
const JOIN_WIN = 0.12;   // 二本目の指が、今の音を押してからこれより早く、しかも次の音より今の音に近ければ、今の音をいっしょに押さえる
const RATE_NAMES = [[0.9, 'EXCELLENT', 'joy'], [0.75, 'GREAT', 'nod'], [0.5, 'NICE', 'tilt'], [-1, 'POOR', 'startle']];
const GRADE_COL = {perfect:'#ecc97a', good:'#9fd98a', ok:'#f0c062', miss:'#e58a74'};
const Play = {fing:new Map(), keys:[], keyTol:0, on:false, bird:null, st:null, t0:0, cur:null, voice:null, down:new Set(), pops:[], sparks:[], done:false, lastHeard:0, endAt:0,
  score:0, shown:0, combo:0, maxCombo:0, gauge:0, armed:false, lastPerf:0};
const lane = $('lane'), laneG = lane.getContext('2d', {alpha:false});
const FONT = '"OU Shippori","Shippori Mincho B1","Hiragino Mincho ProN","Yu Mincho","YuMincho","Noto Serif JP",serif';   // 画面と同じ明朝（2026-12-17、N の指示）
let LW = 300, LH = 200, LDPR = 1, laneBg = '#2a1f22';
function layoutLane(){
  const dock = lane.parentElement, r = dock.getBoundingClientRect(), hh = $('hud').getBoundingClientRect().height || 30;
  LW = Math.max(200, r.width); LH = Math.round(clamp(((r.height || 400) - hh)*0.62, 150, 300)); LDPR = Math.min(window.devicePixelRatio || 1, 3);
  lane.width = Math.round(LW*LDPR); lane.height = Math.round(LH*LDPR); lane.style.height = LH + 'px';
  const gr = laneG.createLinearGradient(0, 0, 0, LH); gr.addColorStop(0, '#22191c'); gr.addColorStop(1, '#33262a'); laneBg = gr;   // 不透明な色だけ
}
const tOf = b=>Play.t0 + b*Play.st.spb;   // 拍 → 音の時刻

function startPlay(bird){
  Sound.init(); Sound.stopAll();
  const st = buildStage(bird), spb = st.spb, bi = birdIndex(bird.id);
  // そらで：最後の節。ただし埋め（*）のある節は、聞こえる音と音符が一致しないので外し、その前で埋めのない最後の節にする（2026-12-12、N の注文）
  const hasFill = pi=>st.groups.some(g=>g.role === 'resp' && g.phrase === pi && g.fills.length);
  let memP = st.phrases - 1; while (memP >= 0 && hasFill(memP)) memP--;
  for (const s of st.sections){ s.harm = false; s.rated = false; s.memory = bird.blind ? s.role === 'resp' : bi >= 1 && s.role === 'resp' && s.phrase === memP; }
  for (const g of st.groups) g.sec = st.sections.find(s=>s.role === g.role && s.phrase === g.phrase);
  const judgments = st.groups.filter(g=>g.role === 'resp').length*2;
  Object.assign(Play, {on:true, bird, st, voice:cloneVoice(myVoice(bird)), cur:null, pops:[], sparks:[], done:false,
    cam:null, score:0, shown:0, combo:0, maxCombo:0, gauge:0, armed:false, lastPerf:0, told:{}, fing:new Map(), gaugeUnit:1/(GAUGE_PHRASES*judgments/st.phrases)});
  Play.down.clear(); clearSing(stage.forest); clearSing(stage.mecha);
  Play.t0 = Sound.now() + 0.9;
  // 刻み（ぜんまいの音）。1小節目の前の刻みは、いつも鳴らす
  for (let k = 0; k <= st.totalBeats; k++){
    const t = tOf(k), acc = k%st.song.beats === 0;
    if (k < st.countIn || save.tick) Sound.at(t - 0.05, ()=>Sound.sfx.tick(t, acc));
  }
  // 鳥の呼び（鳥は歌う間だけ sing の動きになる）
  for (const g of st.groups) if (g.role === 'call'){
    Sound.at(tOf(g.b0) - 0.08, ()=>Sound.phrase('bird', bird.voice, g.notes.map(n=>({midi:n.midi, t:tOf(n.b)})), tOf(g.bEnd), g.vel));
    singAt(stage.forest, tOf(g.b0), tOf(g.bEnd));
  }
  Music.playAcc(st, Play.t0);   // 伴奏（締めの和音まで）
  Play.endAt = tOf(st.totalBeats + st.outroBeats) + 0.4;
  buildKeys(st); layoutLane(); hudReset();
}
function stopPlay(){
  Play.on = false; if (Play.cur && Play.cur.v) Sound.stop(Play.cur.v); Play.cur = null; Play.down.clear();
  Sound.stopAll(); Music.stop(0.3); clearSing(stage.forest); clearSing(stage.mecha); padState();
}

/* ---- 押す・離す ----
   指・ペン・キーは、どれも「押しているもの」の名前（key）で区別する。メカバードの声は一つなので、
   新しく押すと前の音を切って次の音を鳴らす。前の音を押していた指をあとで離しても、何も起きない（交互押しで重なってもいい）。 */
function candidate(th){
  let best = null, bd = 1e9;
  for (const g of Play.st.groups){ if (g.role !== 'resp' || g.press) continue; const d = th - tOf(g.b0); if (Math.abs(d) < Math.abs(bd) && Math.abs(d) <= PRESS_WIN.catch) { best = g; bd = d; } }
  return best ? {g:best, d:bd} : null;
}
function press(perfT, key, x){
  if (!Play.on || Play.done) return;
  key = key || 'api'; if (perfT == null) perfT = performance.now();
  Play.down.add(key);
  const kx = keyAt(x); if (kx != null) Play.fing.set(key, kx);
  padBurst(kx != null ? kx : null, [255, 236, 190], true);
  const th = Sound.heard(perfT), c = Play.cur; let cand = candidate(th);
  if (c && c.holders.size && th - c.at < JOIN_WIN && (!cand || th - c.at < Math.abs(cand.d))) { c.holders.add(key); padState(); return; }
  if (c){
    // 弧の途中で押し直すと、その組は「とぎれた」。その押し直しを次の組の早押しには数えない（一回の押し直しで二つ落とさない）
    const cg = c.g, cut = cg && cg.notes.length > 1 && !cg.release && th < tOf(cg.notes[cg.notes.length - 1].b) - 0.05;
    finishNote(perfT, true); if (cut) cand = null;
  }
  // 弧の中の2音目以降を押し直した（前の指は離していてもいい）：それが次の組の「早すぎ」にしかならないなら、次の組には数えない
  if (cand && Math.abs(cand.d) > PRESS_WIN.ok && Play.st.groups.some(g=>g.role === 'resp' && g.press && g.notes.length > 1 && g.notes.slice(1).some(n=>Math.abs(th - tOf(n.b)) < 0.1))) cand = null;
  // 高さ：押した鍵が音符の鍵から大きく外れていたら当たりにしない（キーボードは高さを見ない）
  if (cand && kx != null && Math.abs(kx - Play.keys.indexOf(cand.g.notes[0].midi)) > Play.keyTol){
    Play.pops.push({text:'WRONG KEY', grade:'miss', midi:cand.g.notes[0].midi, ms:null, kind:'press', t:performance.now()});
    flashKey(kx); cand = null;
  }
  const startT = Sound.now() + 0.004;
  if (cand){
    const g = cand.g, grade = gradePress(cand.d); g.press = {dt:cand.d, grade, at:th};
    const v = Sound.start('mecha', Play.voice, g.notes[0].midi, startT, g.vel);
    for (let i = 1; i < g.notes.length; i++) Sound.glide(v, g.notes[i].midi, Math.max(startT, tOf(g.notes[i].b)));   // 弧の中の音は、拍どおりに高さを変える
    Play.cur = {g, v, at:th, holders:new Set([key])}; g.held = true;
    if (grade !== 'miss') playFills(g, v);
    judge(g, grade, cand.d, g.notes[0].midi, grade === 'miss' ? (cand.d < 0 ? 'EARLY' : 'LATE') : GRADE_LABEL[grade], 'press');
  } else {
    // どの音にも当たらない空押し：鳴らすだけで、点は動かない
    let near = null, nd = 1e9; for (const g of Play.st.groups){ if (g.role !== 'resp') continue; const d = Math.abs(tOf(g.b0) - th); if (d < nd) { nd = d; near = g; } }
    const v = Sound.start('mecha', Play.voice, kx != null ? Play.keys[kx] : near ? near.notes[0].midi : 72, startT, 70);
    Play.cur = {g:null, v, at:th, holders:new Set([key])};
  }
  stage.mecha.holdSing = true;
  padState();
}
// 埋め（*）の音：押した音のあとに、メカバードが拍どおりに鳴らす。押した音は、最初の埋めが鳴るところで切る（声は一つ）
function playFills(g, v){
  if (!g.fills.length) return;
  const voice = Play.voice, f0 = tOf(g.fills[0].b);
  Sound.stop(v, Math.max(Sound.now(), f0));
  g.fillPlayed = true;
  for (const n of g.fills){
    const t = tOf(n.b), e = t + n.len*Play.st.spb*gateOf(n);
    Sound.at(t - 0.08, ()=>{ if (e < Sound.now() + 0.02) return; const fv = Sound.start('mecha', voice, n.midi, t, n.vel); Sound.stop(fv, e); });   // 遅く押して過ぎてしまった埋めは鳴らさない
  }
}
function release(perfT, key){
  key = key || 'api'; if (perfT == null) perfT = performance.now();
  Play.down.delete(key); Play.fing.delete(key);
  const c = Play.cur;
  if (c && c.holders.has(key)){ c.holders.delete(key); if (!c.holders.size) finishNote(perfT, false); }
  padState();
}
function finishNote(perfT, byNext){
  const c = Play.cur; if (!c) return; Play.cur = null;
  const th = Sound.heard(perfT);
  if (c.v) Sound.stop(c.v);
  if (!byNext){ stage.mecha.holdSing = false; stage.mecha.singUntil = th + 0.3; }
  const g = c.g; if (!g || g.release) return;
  g.held = false;
  const lastStart = tOf(g.notes[g.notes.length - 1].b);
  if (g.notes.length > 1 && th < lastStart - 0.05){ g.release = {dt:th - tOf(g.bEnd), grade:'miss', at:th, cut:true}; judge(g, 'miss', null, g.notes[0].midi, 'SLIDE BREAK'); return; }
  const dt = th - tOf(g.bEnd), grade = gradeRelease(dt, tOf(g.bEnd) - tOf(g.b0));
  g.release = {dt, grade, at:th};
  judge(g, grade, dt, g.notes[g.notes.length - 1].midi, grade === 'miss' ? (dt < 0 ? 'SHORT' : 'LONG') : GRADE_LABEL[grade], 'release');
}
// 判定ひとつぶん：つながり・点・ゲージ・文字・火花
function judge(g, grade, dt, midi, label, kind){
  const sec = g.sec;
  if (grade === 'miss'){ if (Play.combo >= 10) banner('COMBO BREAK', '', 'cut'); Play.combo = 0; }
  else { Play.combo++; Play.maxCombo = Math.max(Play.maxCombo, Play.combo); bump('hudCombo'); if (Play.combo%25 === 0) banner(Play.combo + ' COMBO', '', 'combo'); }
  const mult = (1 + Math.min(Play.combo, 40)*0.0125)*(sec.harm ? 2 : 1)*(sec.memory ? 1.5 : 1);
  Play.score += Math.round(SCORE_PTS[grade]*mult);
  if (!sec.harm && !Play.armed){
    Play.gauge = clamp(Play.gauge + GAUGE_K[grade]*Play.gaugeUnit, 0, 1);
    if (Play.gauge >= 1){ Play.armed = true; Sound.sfx.ready(); }
  }
  Play.pops.push({text:label, grade, midi, ms:dt == null ? null : Math.round(dt*1000), kind, t:performance.now()});
  if (grade !== 'miss') spark(midi, grade);
}
// 押し忘れ・離し忘れを拾う（毎こま）
function sweep(th){
  for (const g of Play.st.groups){
    if (g.role !== 'resp') continue;
    if (!g.press && th > tOf(g.b0) + PRESS_WIN.catch){
      g.press = {dt:null, grade:'miss', at:th, none:true}; g.release = {dt:null, grade:'miss', at:th, none:true};
      judge(g, 'miss', null, g.notes[0].midi, 'MISS');
    }
    const c = Play.cur;
    if (g.press && !g.release && c && c.g === g && th > tOf(g.bEnd) + LATE_HOLD){
      g.release = {dt:th - tOf(g.bEnd), grade:'miss', at:th, late:true}; g.held = false;
      if (c.v) Sound.stop(c.v); c.v = null; c.g = null;   // 指はまだ置いたまま：離したときに何もしないよう、押している名前は残す
      stage.mecha.holdSing = false; stage.mecha.singUntil = th + 0.3;
      judge(g, 'miss', g.release.dt, g.notes[g.notes.length - 1].midi, 'LONG');
    }
  }
}
function scoreNow(){
  let got = 0, max = 0; const counts = {perfect:0, good:0, ok:0, miss:0};
  for (const g of Play.st.groups){ if (g.role !== 'resp') continue;
    for (const j of [g.press, g.release]){ if (!j) continue; max += 1; got += PTS[j.grade]; counts[j.grade]++; } }
  return {got, max, rate:max ? got/max : 0, counts};
}

/* ---- ハモり・そらで・節の評価（毎こま） ---- */
function applyHarm(sec){
  sec.harm = true; Play.armed = false; Play.gauge = 1;
  const B = Play.bird;
  for (const g of Play.st.groups){
    if (g.sec !== sec || g.notes.some(n=>n.harm == null)) continue;
    Sound.at(tOf(g.b0) - 0.08, ()=>Sound.phrase('bird', B.voice, g.notes.map(n=>({midi:n.harm, t:tOf(n.b)})), tOf(g.bEnd), Math.max(30, g.vel - 12)));
    for (const n of g.fills){ if (n.harm == null) continue; const t = tOf(n.b); Sound.at(t - 0.08, ()=>{ const fv = Sound.start('bird', B.voice, n.harm, t, Math.max(30, n.vel - 12)); Sound.stop(fv, t + n.len*Play.st.spb*gateOf(n)); }); }
    singAt(stage.forest, tOf(g.b0), tOf(g.fills.length ? g.fills[g.fills.length - 1].b + g.fills[g.fills.length - 1].len : g.bEnd));
  }
}
function ratePhrase(sec){
  sec.rated = true;
  let got = 0, max = 0;
  for (const g of Play.st.groups){ if (g.sec !== sec) continue; for (const j of [g.press, g.release]){ max++; if (j) got += PTS[j.grade]; } }
  const r = max ? got/max : 0, [, name, kind] = RATE_NAMES.find(x=>r >= x[0]);
  stamp(name, kind);
  react(stage.mecha, kind);
  if (kind === 'joy') react(stage.forest, 'nod');
}
// 歌っている鳥を、斜め前から映す（2026-12-17、N の注文）。呼びは森の鳥、返しはメカバード、ハモる返しは二羽とも
const PLAY_VIEW = {
  call:{cx:SEAT.forest.x, cy:0.1, hw:0.34, hv:0.18, yaw:0.8},
  resp:{cx:SEAT.mecha.x, cy:0.1, hw:0.34, hv:0.18, yaw:-0.8},
  both:{cx:0, cy:0.14, hw:0.9, hv:0.32, yaw:0},
};
const PLAY_OPEN = 0.45;   // 鳴き交わしの間、二羽が客席のほうへ開く角度
const CAM_LEAD = 0.55;   // 歌い出しより少し先に、カメラを回し始める
function playCam(th){
  const st = Play.st; let cur = null;
  for (const s of st.sections) if (tOf(s.b0) - CAM_LEAD <= th) cur = s;
  const k = !cur ? 'both' : cur.role === 'call' ? 'call' : cur.harm ? 'both' : 'resp';
  if (Play.cam !== k){ Play.cam = k; setView(PLAY_VIEW[k]); }
}
function flow(th){
  const st = Play.st;
  playCam(th);
  // ハモり：ゲージがたまったら、次の呼びが始まったところで、その次の返しに声を重ねる
  if (Play.armed){
    const next = st.sections.find(s=>s.role === 'resp' && tOf(s.b0) > th + 0.5);
    if (next){ const call = st.sections.find(s=>s.role === 'call' && s.phrase === next.phrase); if (th >= tOf(call.b0) - 0.05) applyHarm(next); }
  }
  for (const s of st.sections){
    if (s.role !== 'resp') continue;
    // ハモりの間はゲージが減っていき、終わると空になる
    if (s.harm && th >= tOf(s.b0) - 0.05 && th <= tOf(s.b1) + 0.3) Play.gauge = clamp(1 - (th - tOf(s.b0))/(tOf(s.b1) - tOf(s.b0)), 0, 1);
    if (!s.rated && th >= tOf(s.b0)){
      const gs = st.groups.filter(g=>g.sec === s);
      if (gs.every(g=>g.release) || th > tOf(s.b1) + LATE_HOLD + 0.05) ratePhrase(s);
    }
  }
}

/* ---- 指・ペン・キーボード ----
   鳴き交わしの画面は、どこを押してもいい（左上の「やめる」だけは別）。
   指は touch の事件で受ける（iPhone で二本目の指が「ジェスチャー」として取られないように、押したところで既定の動きを止める）。
   マウスとペンは pointer の事件。キーは e.code ごと。 */
const padEl = $('pad'), playEl = $('play');
const offPlay = e=>!Play.on || screen !== 'play' || (e.target && e.target.closest && e.target.closest('.ib'));
// 事件の時刻を performance.now() の時計で（古い Safari の、1970年からのミリ秒には頼らない）
function evT(e){ const n = performance.now(), t = e.timeStamp; return t > 0 && t <= n + 5 && n - t < 1000 ? t : n; }
function bindPlayInput(){
  playEl.addEventListener('touchstart', e=>{
    if (offPlay(e)) return;
    e.preventDefault(); const t = evT(e);
    for (const tc of e.changedTouches){ ripple(tc.clientX, tc.clientY); press(t, 't' + tc.identifier, tc.clientX); }
  }, {passive:false});
  const tEnd = e=>{
    let hit = false; const t = evT(e);
    for (const tc of e.changedTouches){ if (Play.down.has('t' + tc.identifier)) { hit = true; release(t, 't' + tc.identifier); } }
    if (hit && e.cancelable) e.preventDefault();
  };
  addEventListener('touchend', tEnd, {passive:false}); addEventListener('touchcancel', tEnd, {passive:false});
  playEl.addEventListener('touchmove', e=>{
    if (!Play.on || screen !== 'play') return; if (e.cancelable) e.preventDefault();
    for (const tc of e.changedTouches){ const k = 't' + tc.identifier; if (Play.down.has(k)) { const i = keyAt(tc.clientX); if (i != null) Play.fing.set(k, i); } }   // 滑らせた指の鍵を光らせる（判定には使わない）
  }, {passive:false});
  playEl.addEventListener('pointerdown', e=>{
    if (e.pointerType === 'touch' || offPlay(e) || e.button > 0) return;
    e.preventDefault(); ripple(e.clientX, e.clientY); press(evT(e), 'p' + e.pointerId, e.clientX);
  });
  addEventListener('pointermove', e=>{ const k = 'p' + e.pointerId; if (e.pointerType !== 'touch' && Play.down.has(k)) { const i = keyAt(e.clientX); if (i != null) Play.fing.set(k, i); } });
  const pEnd = e=>{ if (e.pointerType === 'touch') return; const k = 'p' + e.pointerId; if (Play.down.has(k)) release(evT(e), k); };
  addEventListener('pointerup', pEnd); addEventListener('pointercancel', pEnd);
  addEventListener('keydown', e=>{
    if (!Play.on || screen !== 'play' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape' || e.key === 'Tab') return;
    e.preventDefault(); const k = 'k' + (e.code || e.key); if (Play.down.has(k)) return;
    const r = padEl.getBoundingClientRect(); ripple(r.left + r.width/2, r.top + r.height/2);
    press(evT(e), k);
  });
  addEventListener('keyup', e=>{ const k = 'k' + (e.code || e.key); if (Play.down.has(k)) release(evT(e), k); });
  // ほかのタブへ移ったら、押しているものを全部離す
  addEventListener('blur', ()=>{ for (const k of [...Play.down]) release(performance.now(), k); });
  document.addEventListener('gesturestart', e=>{ if (screen === 'play') e.preventDefault(); });
}
function padState(){ padEl.classList.toggle('down', Play.down.size > 0); }
function ripple(x, y){
  const box = $('ripples'); if (!box) return;
  const r = el('i'); r.style.left = x + 'px'; r.style.top = y + 'px'; box.appendChild(r);
  setTimeout(()=>r.remove(), 650);
  while (box.children.length > 8) box.firstChild.remove();
}

/* ---- 見せ場（DOM。半透明は CSS で作る） ---- */
function bump(id){ const e = $(id); if (e && e.animate) e.animate([{transform:'scale(1.32)'}, {transform:'scale(1)'}], {duration:200, easing:'cubic-bezier(.2,.8,.3,1)'}); }
function banner(title, sub, kind){
  const b = $('banner'); b.className = 'k-' + kind; b.innerHTML = '<b>' + title + '</b>' + (sub ? '<span>' + sub + '</span>' : '');
  if (b.animate) b.animate([{opacity:0, transform:'translate(-50%,8px) scale(.94)'}, {opacity:1, transform:'translate(-50%,0) scale(1)', offset:0.12}, {opacity:1, transform:'translate(-50%,0) scale(1)', offset:0.8}, {opacity:0, transform:'translate(-50%,-6px) scale(1)'}], {duration:2300, easing:'ease-out', fill:'forwards'});
}
function stamp(text, kind){
  const s = $('stamp'); s.className = 'k-' + kind; s.textContent = text;
  if (s.animate) s.animate([{opacity:0, transform:'translate(-50%,-50%) scale(1.8) rotate(-8deg)'}, {opacity:1, transform:'translate(-50%,-50%) scale(.95) rotate(-5deg)', offset:0.12}, {opacity:1, transform:'translate(-50%,-50%) scale(1) rotate(-5deg)', offset:0.22}, {opacity:1, transform:'translate(-50%,-50%) scale(1) rotate(-5deg)', offset:0.78}, {opacity:0, transform:'translate(-50%,-60%) scale(1) rotate(-5deg)'}], {duration:1500, easing:'ease-out', fill:'forwards'});
}
const hudCache = {};
function setHud(id, v, prop){
  const k = id + (prop || ''); if (hudCache[k] === v) return; hudCache[k] = v; const e = $(id);
  if (!prop) e.textContent = v; else if (prop === 'html') e.innerHTML = v; else if (prop === 'class') e.className = v; else e.style.setProperty(prop, v);
}
function hudReset(){ for (const k in hudCache) delete hudCache[k]; $('gauge').className = ''; $('banner').className = ''; $('stamp').className = ''; updateHud(Sound.heard()); }
function updateHud(th){
  const st = Play.st, sc = scoreNow(), ph = st.sections.filter(s=>s.role === 'resp' && tOf(s.b0) <= th + 0.01).length;
  Play.shown = Play.score - Play.shown < 1 ? Play.score : Play.shown + (Play.score - Play.shown)*0.22;
  setHud('playScore', `<b>${Math.round(Play.shown).toLocaleString('ja-JP')}</b><small>${sc.max ? pct(sc.rate) + '%' : '—'}</small>`, 'html');
  setHud('hudPhrase', `節 <b>${Math.max(1, ph)}</b>／${st.phrases}`, 'html');
  setHud('hudCombo', Play.combo >= 2 ? Play.combo : '');
  $('hudComboWrap').classList.toggle('on', Play.combo >= 2);
  setHud('gaugeFill', Play.gauge.toFixed(3), '--g');
  const harmNow = st.sections.some(s=>s.harm && th >= tOf(s.b0) - 0.05 && th <= tOf(s.b1));
  // 先の知らせ（ハモりが来る・音符が消える）は出さない（N の注文、2026-12-12）
  setHud('gauge', harmNow ? 'harm' : '', 'class');
  setHud('gaugeLabel', harmNow ? 'HARMONY ×2' : 'HARMONY');
}

/* ---- 譜面の絵（ピアノロール。不透明な地に描く） ---- */
const sparkRnd = mulberry(77);
function spark(midi, grade){
  const n = grade === 'perfect' ? 14 : grade === 'good' ? 10 : 6, t = performance.now();
  for (let i = 0; i < n; i++) Play.sparks.push({midi, t, ang:(i/n)*Math.PI*2 + sparkRnd()*0.5, sp:22 + sparkRnd()*(grade === 'perfect' ? 34 : 22), col:GRADE_COL[grade], sz:1.6 + sparkRnd()*2.2});
  Play.sparks.push({midi, t, ring:true, col:GRADE_COL[grade], big:grade === 'perfect'});
}
function drawLane(th){
  const g = laneG, st = Play.st, B = Play.bird, W = LW, H = LH, nowP = performance.now();
  g.setTransform(LDPR, 0, 0, LDPR, 0, 0); g.globalAlpha = 1;
  g.fillStyle = laneBg; g.fillRect(0, 0, W, H);
  const top = 24, bot = H - 8, KEYW = 26, xHit = Math.round(W*0.22);
  const lo = st.lo - 1, hi = st.hi + 1, rows = hi - lo + 1, rh = (bot - top)/rows;
  const rowY = m=>bot - (m - lo + 1)*rh;                     // 行の上端
  const pps = clamp(W*0.78/2.6, 110, 230);                     // 1秒あたりの画素
  const X = t=>xHit + (t - th)*pps;
  const beatF = (th - Play.t0)/st.spb, pulse = beatF >= 0 && beatF <= st.totalBeats + st.outroBeats ? Math.exp(-(beatF - Math.floor(beatF))*6) : 0;
  // 呼びと返しの区切り
  for (const s of st.sections){
    const x0 = X(tOf(s.b0)), x1 = X(tOf(s.b1)); if (x1 < KEYW || x0 > W) continue;
    const call = s.role === 'call', L = Math.max(KEYW, x0), R = Math.min(W, x1);
    g.fillStyle = call ? hexA(B.color, 0.075) : s.harm ? 'rgba(236,201,122,.14)' : s.memory ? 'rgba(140,170,220,.1)' : 'rgba(236,201,122,.05)';
    g.fillRect(L, top, R - L, bot - top);
    if (x0 > KEYW){ g.fillStyle = call ? hexA(B.color, 0.45) : 'rgba(236,201,122,.45)'; g.fillRect(Math.round(x0), top - 6, 1, bot - top + 6); }
    let label = call ? B.en + ' の番' : 'まねる番';
    g.font = '700 11px ' + FONT; g.textAlign = 'left'; const tw = g.measureText(label).width;
    const lx = Math.min(Math.max(KEYW + 6, x0 + 6), x1 - tw - 6);   // 左端に貼りつき、区切りの終わりといっしょに去る
    if (lx >= KEYW + 4){ g.fillStyle = call ? B.color : s.memory ? '#a9c4ee' : '#ecc97a'; g.fillText(label, lx, 15); }
  }
  // 行（黒鍵の行は暗く）
  for (let m = lo; m <= hi; m++){ if (isBlack(m)) { g.fillStyle = 'rgba(0,0,0,.26)'; g.fillRect(KEYW, rowY(m), W - KEYW, rh); } }
  // 拍と小節の線
  const bFrom = Math.floor((th - Play.t0)/st.spb - xHit/pps/st.spb) - 1, bTo = Math.ceil((th - Play.t0)/st.spb + (W - xHit)/pps/st.spb) + 1;
  for (let k = Math.max(0, bFrom); k <= Math.min(st.totalBeats + st.outroBeats, bTo); k++){
    const x = X(tOf(k)); if (x < KEYW) continue; const bar = k%st.song.beats === 0;
    g.fillStyle = bar ? 'rgba(246,240,228,.15)' : 'rgba(246,240,228,.05)'; g.fillRect(Math.round(x), top, 1, bot - top);
  }
  // 当たりの線の光（拍に合わせて明るくなる。押している間はもっと明るい）
  const glow = 0.05 + 0.08*pulse + (Play.down.size ? 0.1 : 0);
  for (let i = 4; i >= 1; i--){ g.fillStyle = `rgba(236,201,122,${(glow*(5 - i)/4).toFixed(3)})`; g.fillRect(xHit - i*4, top - 6, i*8, bot - top + 8); }
  // 音符
  const nh = Math.max(6, rh*0.74), rad = Math.min(4, nh/2);
  for (const gr of st.groups){
    const lf = gr.fills.length ? gr.fills[gr.fills.length - 1] : null, xs = X(tOf(gr.b0)), xe = X(tOf(lf ? Math.max(gr.bStepEnd, lf.b + lf.len) : gr.bStepEnd)); if (xe < KEYW - 10 || xs > W + 10) continue;
    const call = gr.role === 'call', sec = gr.sec, judged = gr.release, missed = judged && (gr.press.grade === 'miss' || gr.release.grade === 'miss');
    const endX = i=>i < gr.notes.length - 1 ? X(tOf(gr.notes[i + 1].b)) : X(tOf(gr.bEnd));
    // ハモりの声（森の鳥が重ねる音）は点線で
    if (!call && sec.harm){
      g.strokeStyle = hexA(B.color, 0.85); g.lineWidth = 1.3; g.setLineDash([3, 3]);
      gr.notes.forEach((n, i)=>{ if (n.harm == null) return; const nx0 = X(tOf(n.b)); rr(g, nx0, rowY(n.harm) + (rh - nh)/2, Math.max(3, endX(i) - nx0), nh, rad); g.stroke(); });
      g.setLineDash([]);
    }
    // そらで：押す前の音符は、線に近づくと消える
    // ボス（blind）：呼びの音符も、押す前の返しの音符も出さない
    const vis = B.blind ? (call || !gr.press ? 0 : 1) : !call && sec.memory && !gr.press ? clamp((tOf(gr.b0) - th - 0.55)/0.7, 0, 1) : 1;
    if (vis <= 0) continue;
    g.globalAlpha = vis;
    const base = call ? B.color : '#d9c08a';
    gr.notes.forEach((n, i)=>{
      const nx0 = X(tOf(n.b)), nEnd = endX(i), stepEnd = X(tOf(n.b + n.len)), y = rowY(n.midi) + (rh - nh)/2, w = Math.max(3, nEnd - nx0);
      // 歩幅の残り（離したあとの間）
      if (stepEnd > nEnd + 1){ g.fillStyle = call ? hexA(B.color, 0.35) : 'rgba(217,192,138,.35)'; g.fillRect(nEnd, y + nh/2 - 1, stepEnd - nEnd, 2); }
      if (call){ g.fillStyle = hexA(base, 0.3); rr(g, nx0, y, w, nh, rad); g.fill(); g.strokeStyle = base; g.lineWidth = 1.5; g.stroke(); }
      else {
        g.fillStyle = missed ? '#58564e' : judged ? '#f3d58e' : base; rr(g, nx0, y, w, nh, rad); g.fill();
        if (!missed){ g.fillStyle = judged ? '#fff3cf' : '#ecd9ab'; g.fillRect(nx0 + rad*0.6, y + 1, Math.max(0, w - rad*1.2), Math.max(1, nh*0.22)); }   // 上の照り
        if (judged && !missed){ g.strokeStyle = 'rgba(255,240,200,.55)'; g.lineWidth = 2; rr(g, nx0 - 1, y - 1, w + 2, nh + 2, rad + 1); g.stroke(); }
      }
      // 押している間の満ち
      if (!call && gr.held && Play.cur && Play.cur.g === gr){ const fx = Math.min(X(th), nEnd); if (fx > nx0) { g.fillStyle = '#fffaf0'; rr(g, nx0, y, fx - nx0, nh, rad); g.fill(); } }
      // 印：点・横線
      const my = y - 5;
      if (n.stacc){ g.fillStyle = call ? base : INK; g.beginPath(); g.arc(nx0 + 5, my, 2.4, 0, Math.PI*2); g.fill(); }
      if (n.ten){ g.fillStyle = call ? base : INK; g.fillRect(nx0 + 1, my - 1, 11, 2.4); }
    });
    // 埋め（*）：押さない音。細い帯で、押した音のあとに続く形だけを見せる
    if (gr.fills.length){
      const fh = Math.max(3, nh*0.34);
      for (const n of gr.fills){
        const fx = X(tOf(n.b)), fw = Math.max(2, n.len*st.spb*pps*0.9), fy = rowY(n.midi) + (rh - fh)/2;
        g.fillStyle = missed || (gr.press && gr.press.grade === 'miss') ? '#4a4942' : gr.fillPlayed ? '#f3d58e' : '#8f7f5c';
        g.fillRect(fx, fy, fw, fh);
      }
    }
    // 弧（スラー）・つなぎ（タイ）
    if (gr.notes.length > 1){
      const a = gr.notes[0], z = gr.notes[gr.notes.length - 1], ax = X(tOf(a.b)) + 4, zx = X(tOf(z.b)) + 8, ay = rowY(Math.max(...gr.notes.map(n=>n.midi))) - 4;
      g.strokeStyle = call ? base : INK; g.lineWidth = 1.6; g.beginPath(); g.moveTo(ax, ay); g.quadraticCurveTo((ax + zx)/2, ay - 12, zx, ay); g.stroke();
      // 滑らせる：高さの変わる弧は、音符どうしを帯でつなぎ、向きの矢じりと SLIDE の字を付ける（離さずに次の鍵へ）
      if (!call && gr.slur && gr.notes.some(n=>n.midi !== a.midi)){
        g.strokeStyle = missed ? '#58564e' : judged ? '#f3d58e' : '#ecd9ab'; g.fillStyle = g.strokeStyle; g.lineWidth = Math.max(2.5, nh*0.38); g.lineCap = 'butt';
        for (let i = 0; i < gr.notes.length - 1; i++){
          const p = gr.notes[i], q = gr.notes[i + 1]; if (p.midi === q.midi) continue;
          const x1 = X(tOf(q.b)) - 5, y1 = rowY(p.midi) + rh/2, x2 = X(tOf(q.b)) + 5, y2 = rowY(q.midi) + rh/2;
          g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
          const up = q.midi > p.midi, cx = X(tOf(q.b)), cy = (y1 + y2)/2;   // 矢じり（上へ／下へ）
          g.beginPath(); g.moveTo(cx - 4, cy + (up ? 3 : -3)); g.lineTo(cx, cy + (up ? -3 : 3)); g.lineTo(cx + 4, cy + (up ? 3 : -3)); g.lineWidth = 1.6; g.strokeStyle = INK; g.stroke();
          g.lineWidth = Math.max(2.5, nh*0.38); g.strokeStyle = g.fillStyle;
        }
        g.lineCap = 'butt';
        g.font = '800 9px ' + FONT; g.textAlign = 'left'; g.fillStyle = '#ecc97a'; g.fillText('SLIDE', ax - 2, ay - 9);
      }
    }
    g.globalAlpha = 1;
  }
  // 当たりの線
  g.fillStyle = Play.down.size ? '#fff3cf' : '#ecc97a'; g.fillRect(xHit - 1, top - 6, 2, bot - top + 8);
  // 鍵盤
  for (let m = lo; m <= hi; m++){ const y = rowY(m); g.fillStyle = isBlack(m) ? '#2a1f22' : '#e4d8c3'; g.fillRect(0, y + 0.5, KEYW - 2, rh - 1); }
  const lit = (m, col)=>{ if (m < lo || m > hi) return; g.fillStyle = col; g.fillRect(0, rowY(m) + 0.5, KEYW - 2, rh - 1); };
  for (const v of Sound.live){ if (v.dead || v.off) continue; lit(v.midi, v.deck === 'bird' ? B.color : '#ecc97a'); }
  // 火花
  Play.sparks = Play.sparks.filter(p=>nowP - p.t < (p.ring ? 380 : 480));
  for (const p of Play.sparks){
    const yc = rowY(p.midi) + rh/2;
    if (p.ring){ const u = (nowP - p.t)/380; g.globalAlpha = 1 - u; g.strokeStyle = p.col; g.lineWidth = p.big ? 2.4 : 1.6; g.beginPath(); g.arc(xHit, yc, 6 + easeOut(u)*(p.big ? 26 : 18), 0, Math.PI*2); g.stroke(); continue; }
    const u = (nowP - p.t)/480, d = easeOut(u)*p.sp, s = p.sz*(1 - u*0.6);
    g.globalAlpha = 1 - u*u; g.fillStyle = p.col; g.fillRect(xHit + Math.cos(p.ang)*d - s/2, yc + Math.sin(p.ang)*d - s/2, s, s);
  }
  g.globalAlpha = 1;
  // 判定の文字と、ずれのミリ秒
  Play.pops = Play.pops.filter(p=>nowP - p.t < 720);
  for (const p of Play.pops){
    const u = (nowP - p.t)/720, y = clamp(rowY(p.midi) - 6, top + 14, bot - 14) - easeOut(Math.min(1, u*1.6))*12;
    const sc = u < 0.1 ? 0.7 + u/0.1*0.45 : u < 0.2 ? 1.15 - (u - 0.1)/0.1*0.15 : 1;
    g.globalAlpha = u > 0.72 ? 1 - (u - 0.72)/0.28 : 1;
    g.save(); g.translate(xHit + 14, y); g.scale(sc, sc);
    g.font = '800 14px ' + FONT; g.textAlign = 'left'; g.fillStyle = GRADE_COL[p.grade]; g.fillText(p.text, 0, 0);
    if (p.ms != null && p.grade !== 'miss'){
      const a = Math.abs(p.ms), word = a < 10 ? 'JUST' : p.kind === 'release' ? (p.ms < 0 ? 'SHORT ' : 'LONG ') + a + 'ms' : (p.ms < 0 ? 'EARLY ' : 'LATE ') + a + 'ms';
      g.font = '600 10px ' + FONT; g.fillStyle = 'rgba(246,240,228,.72)'; g.fillText(word, 0, 12);
    }
    g.restore();
  }
  g.globalAlpha = 1;
  // はじめの刻みの数
  const cb = (th - Play.t0)/st.spb;
  if (cb < st.countIn && cb > -1){
    const n = Math.max(1, st.countIn - Math.floor(Math.max(0, cb))), ph = Math.max(0, cb - Math.floor(Math.max(0, cb))), k = 1 + 0.3*Math.exp(-ph*7), cx = W/2, cy = (top + bot)/2;
    g.fillStyle = '#2c2124'; g.beginPath(); g.arc(cx, cy, 24*k, 0, Math.PI*2); g.fill(); g.strokeStyle = '#ecc97a'; g.lineWidth = 2; g.stroke();
    g.fillStyle = INK; g.font = '800 ' + Math.round(24*k) + 'px ' + FONT; g.textAlign = 'center'; g.fillText(String(n), cx, cy + 8*k);
  }
}
function rr(g, x, y, w, h){ g.beginPath(); g.rect(x, y, w, h); }   // 角は丸めない（2026-12-17、N の指示）。r を渡す呼び方は残してある
function hexA(hex, a){ const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${a})`; }

/* ---- 押す線（音の高さを左から右へ並べた1本の横線。低い音が左） ----
   箱の鍵にすると「ぴったりの箱を押す」ように見えるので、線にして、押した高さに光の粒を出す（2026-12-12、N の注文）。
   高さの判定はゆるい：高さの数の 1/4（切り捨て）までのずれは当たりにする。2つしかない曲は、左右を取り違えたときだけ外れ。
   絵は不透明に塗った canvas に描く。粒の薄れは、色を地の色へ寄せて出す（半透明は使わない。iPhone の決まり）。 */
const KEY_NAME = ['ド', 'ド♯', 'レ', 'レ♯', 'ミ', 'ファ', 'ファ♯', 'ソ', 'ソ♯', 'ラ', 'ラ♯', 'シ'];
const keysEl = $('keys');
const PAD_BG = [42, 31, 34];
let padCv = null, padG = null, PW = 0, PH = 0, PDPR = 1;
const padRnd = mulberry(91);
function buildKeys(st){
  Play.keys = [...new Set(st.groups.filter(g=>g.role === 'resp').flatMap(g=>g.notes.map(n=>n.midi)))].sort((a, b)=>a - b);
  Play.keyTol = Math.floor(Play.keys.length/4);
  Play.padFx = []; Play.glows = new Map(); Play.glowT = 0;
  keysEl.innerHTML = '<canvas id="padCv"></canvas>'; padCv = $('padCv'); padG = padCv.getContext('2d', {alpha:false});
}
function keyAt(x){
  if (x == null || !Play.keys.length) return null;
  const r = keysEl.getBoundingClientRect(); if (r.width <= 0) return null;
  return clamp(Math.floor((x - r.left)/r.width*Play.keys.length), 0, Play.keys.length - 1);
}
const keyX = i=>(i + 0.5)/Play.keys.length*PW;
const mix = (c, k)=>`rgb(${Math.round(PAD_BG[0] + (c[0] - PAD_BG[0])*k)},${Math.round(PAD_BG[1] + (c[1] - PAD_BG[1])*k)},${Math.round(PAD_BG[2] + (c[2] - PAD_BG[2])*k)})`;
const rgbOf = hex=>{ const n = parseInt(hex.slice(1), 16); return [n >> 16, n >> 8 & 255, n & 255]; };
// 押した高さに光の粒
function padBurst(i, col, big){
  if (i == null || !Play.padFx) return; const t = performance.now(), n = big ? 16 : 10;
  for (let k = 0; k < n; k++) Play.padFx.push({i, t, ang:-Math.PI*padRnd(), sp:18 + padRnd()*(big ? 44 : 26), col, sz:2 + padRnd()*2.4});
  Play.padFx.push({i, t, ring:true, col});
}
function flashKey(i){ padBurst(i, [229, 138, 116], false); }
// 光は ImageData に画素で書く（不透明。RGB を地の色に足すだけで、アルファは常に 255）。
// 縁が出ないよう、明るさは中心からの距離のガウスで、ほぼ 0 になるところまで描く。正円。
// 粗い格子（4px）で計算して、なめらかに引き伸ばして貼る
let glowCv = null, glowG = null, glowImg = null;
function drawGlows(g, y){
  if (!Play.glows.size) return;
  const S = 4, w = Math.ceil(PW/S) + 1, h = Math.ceil(PH/S) + 1;
  if (!glowCv){ glowCv = document.createElement('canvas'); glowG = glowCv.getContext('2d', {alpha:false}); }
  if (glowCv.width !== w || glowCv.height !== h){ glowCv.width = w; glowCv.height = h; glowImg = glowG.createImageData(w, h); }
  const d = glowImg.data, L = [...Play.glows.values()].map(q=>({x:keyX(q.i)/S, s:q.rad*1.35/S, a:q.peak*q.lv*q.lv*(3 - 2*q.lv), c:q.col}));
  for (let py = 0; py < h; py++) for (let px = 0; px < w; px++){
    let r = PAD_BG[0], gg = PAD_BG[1], b = PAD_BG[2];
    for (const q of L){ const dx = px - q.x, dy = py - y/S, e = q.a*Math.exp(-(dx*dx + dy*dy)/(q.s*q.s)); if (e < 0.001) continue;
      r += (q.c[0] - PAD_BG[0])*e; gg += (q.c[1] - PAD_BG[1])*e; b += (q.c[2] - PAD_BG[2])*e; }
    const o = (py*w + px)*4; d[o] = r; d[o + 1] = gg; d[o + 2] = b; d[o + 3] = 255;
  }
  glowG.putImageData(glowImg, 0, 0);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(glowCv, 0, 0, w*S, h*S);
}
function updateKeys(th){
  if (!padCv) return;
  const r = keysEl.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 3);
  if (Math.round(r.width*dpr) !== padCv.width || Math.round(r.height*dpr) !== padCv.height){ padCv.width = Math.round(r.width*dpr); padCv.height = Math.round(r.height*dpr); }
  PW = r.width; PH = r.height; PDPR = dpr;
  const g = padG, n = Play.keys.length, st = Play.st, idx = m=>Play.keys.indexOf(m), y = PH*0.5, nowP = performance.now();
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = mix([0, 0, 0], 0); g.fillRect(0, 0, PW, PH);
  // やわらかい光：光ごとに明るさを持ち、ふわっと点いてゆっくり消える（点くのに約0.1秒、消えるのに約0.35秒）
  if (!Play.glows) Play.glows = new Map();
  for (const q of Play.glows.values()) q.on = false;
  const glow = (i, col, rad, peak, key)=>{ if (i < 0) return; const id = key + i; let q = Play.glows.get(id);
    if (!q){ q = {i, col, rad, peak, lv:0}; Play.glows.set(id, q); } q.on = true; q.col = col; q.rad = rad; q.peak = peak; };
  // 次に押す高さ（金）。そらでの節は出さない
  const c = Play.cur;
  if (!(c && c.g && c.g.held)){
    const ng = st.groups.find(q=>q.role === 'resp' && !q.press && tOf(q.b0) > th - PRESS_WIN.catch);
    if (ng && tOf(ng.b0) - th < 1.4 && !ng.sec.memory){ const u = 1 - clamp((tOf(ng.b0) - th)/1.4, 0, 1); glow(idx(ng.notes[0].midi), [236, 201, 122], 10 + 10*u, 0.25 + 0.35*u, 'n'); }
  }
  // お手本の番：鳥がいま鳴らしている高さを、鳥の色で
  const cg = st.groups.find(q=>q.role === 'call' && th >= tOf(q.b0) && th < tOf(q.bEnd));
  if (cg && !Play.bird.blind){ let i = 0; while (i < cg.notes.length - 1 && th >= tOf(cg.notes[i + 1].b)) i++; glow(idx(cg.notes[i].midi), rgbOf(Play.bird.color), 18, 0.6, 'c'); }
  // 押している指
  for (const i of Play.fing.values()) glow(i, [255, 243, 207], 16, 0.5, 'f');
  const dt = Math.min(0.1, Play.glowT ? (nowP - Play.glowT)/1000 : 0); Play.glowT = nowP;
  for (const [id, q] of Play.glows){ q.lv += ((q.on ? 1 : 0) - q.lv)*(1 - Math.exp(-dt/(q.on ? 0.07 : 0.22))); if (!q.on && q.lv < 0.004) Play.glows.delete(id); }
  drawGlows(g, y);
  // 線と、高さの名前（目安。区切りの箱は描かない）。光の上に描く
  g.fillStyle = '#8a6f52'; g.fillRect(8, y - 1, PW - 16, 2);
  g.font = '600 10px ' + FONT; g.textAlign = 'center';
  for (let i = 0; i < n; i++){ const x = keyX(i); g.fillStyle = '#6e5848'; g.fillRect(Math.round(x), y - 4, 1, 8); g.fillStyle = '#a48a6c'; g.fillText(KEY_NAME[Play.keys[i]%12], x, PH - 8); }
  // 光の粒
  Play.padFx = Play.padFx.filter(p=>nowP - p.t < 560);
  for (const p of Play.padFx){
    const x = keyX(p.i), u = (nowP - p.t)/560;
    if (p.ring){ g.strokeStyle = mix(p.col, 1 - u); g.lineWidth = 2; g.beginPath(); g.arc(x, y, 6 + easeOut(u)*26, 0, Math.PI*2); g.stroke(); continue; }
    const d = easeOut(u)*p.sp, s = p.sz*(1 - u*0.5);
    g.fillStyle = mix(p.col, 1 - u*u); g.fillRect(x + Math.cos(p.ang)*d - s/2, y + Math.sin(p.ang)*d - s/2, s, s);
  }
}

function tickPlay(){
  if (!Play.on) return;
  const th = Sound.heard(performance.now()); Play.lastHeard = th;
  sweep(th); flow(th);
  drawLane(th); updateHud(th); updateKeys(th);
  if (th > Play.endAt && !Play.done){ Play.done = true; if (Play.cur) finishNote(performance.now(), false); finishPlay(); }
}
