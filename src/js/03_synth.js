/* =====================================================================
   3. 音（Web Audio でその場で合成する）
   ボタンで起動、先読み予約、世代番号、発音ごとに切断。乱数は風の音のノイズにだけ使う（種は固定）。
   ===================================================================== */
const WAVE_GAIN = {sine:1, triangle:1.05, square:0.5, sawtooth:0.62};   // 形による音量の差をならす
const Sound = (()=>{
  let ctx = null, master, comp, verbSend, decks = {}, noiseBuf = null;
  let gen = 0, timer = 0, queue = [];
  const AHEAD = 0.2, TICK = 25;

  function init(){
    if (ctx) { if (ctx.state !== 'running') ctx.resume().catch(()=>{}); return true; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.9;   // 全体の元栓はない（2026-12-08、N の指示で SOUND の切り替えを外した）
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10; comp.knee.value = 12; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.2;
    master.connect(comp); comp.connect(ctx.destination);
    // 森の響き：合成した 1.8 秒の残響
    const conv = ctx.createConvolver(); conv.buffer = makeIR(1.8);
    verbSend = ctx.createGain(); verbSend.gain.value = 1; const wet = ctx.createGain(); wet.gain.value = 0.32;
    verbSend.connect(conv); conv.connect(wet); wet.connect(master);
    // 左に森の鳥、右にメカバード。どちらも同じ絞り（FILTER を LFO で動かすときは、音ごとの絞りを別に挟む）
    for (const [k, pan] of [['bird', -0.28], ['mecha', 0.28], ['ui', 0]]){
      const g = ctx.createGain(); g.gain.value = 1;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200; lp.Q.value = 0.6;
      const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      g.connect(lp); if (p) { p.pan.value = pan; lp.connect(p); p.connect(master); p.connect(verbSend); } else { lp.connect(master); lp.connect(verbSend); }
      decks[k] = g;
    }
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate*0.5, ctx.sampleRate);
    { const d = noiseBuf.getChannelData(0), r = mulberry(3); for (let i = 0; i < d.length; i++) d[i] = r()*2 - 1; }
    // iOS：無音を一度鳴らして、音の出口を開ける
    try { const b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0); } catch (e) {}
    ctx.resume().catch(()=>{});
    timer = setInterval(pump, TICK);
    document.addEventListener('visibilitychange', ()=>{ if (!document.hidden && ctx && ctx.state !== 'running') ctx.resume().catch(()=>{}); });
    return true;
  }
  function makeIR(sec){
    const n = Math.floor(ctx.sampleRate*sec), buf = ctx.createBuffer(2, n, ctx.sampleRate), r = mulberry(5);
    for (let c = 0; c < 2; c++){ const d = buf.getChannelData(c); let lp = 0;
      for (let i = 0; i < n; i++){ const t = i/n; const x = (r()*2 - 1)*Math.pow(1 - t, 3); lp += (x - lp)*(0.5 - 0.35*t); d[i] = lp*0.8; } }
    return buf;
  }
  const now = ()=>ctx ? ctx.currentTime : 0;
  // いま耳に届いている音の時刻（出力の遅れを差し引く）。perfT は performance.now() と同じ基準のミリ秒。
  function heard(perfT){
    if (!ctx) return 0;
    if (perfT === undefined) perfT = performance.now();
    if (ctx.getOutputTimestamp){
      const ts = ctx.getOutputTimestamp();
      if (ts && ts.performanceTime > 0 && ts.contextTime > 0) return ts.contextTime + (perfT - ts.performanceTime)/1000;
    }
    const lat = (ctx.outputLatency > 0 ? ctx.outputLatency : 0) + (ctx.baseLatency > 0 ? ctx.baseLatency : 0);
    return ctx.currentTime - lat + (perfT - performance.now())/1000;
  }

  /* ---- 先読み予約 ---- */
  function at(t, fn){ queue.push({t, fn, g:gen}); }
  function pump(){
    if (!ctx || !queue.length) return;
    const lim = ctx.currentTime + AHEAD, keep = [];
    for (const e of queue){ if (e.g !== gen) continue; if (e.t <= lim) { try { e.fn(e.t); } catch (err) { console.error(err); } } else keep.push(e); }
    queue = keep;
  }
  function stopAll(){ gen++; queue = []; for (const v of live.slice()) kill(v); }

  /* ---- 1音：発振器 → カム（ふいご）→ 揺らぎ → デッキ ---- */
  const live = [];
  const peakOf = (voice, vel)=>0.2*Math.pow(clamp(vel, 1, 127)/127, 1.4)*WAVE_GAIN[voice.wave];
  function envAt(v, t){
    const dt = t - v.t0, {a, d, s} = v.voice;
    if (dt <= 0) return 0; if (dt < a) return v.peak*dt/a; if (dt < a + d) return v.peak*(1 + (s - 1)*(dt - a)/d); return v.peak*s;
  }
  function start(deck, voice, midi, t0, vel){
    if (!ctx) return null;
    t0 = Math.max(t0, ctx.currentTime);
    const V = voice, a = Math.max(V.a, 0.002), d = Math.max(V.d, 0.005);
    const o = ctx.createOscillator(); o.type = V.wave; o.frequency.setValueAtTime(mtof(midi), t0);
    // しゃくり：音の頭で、sc[0] セントずれた所から sc[1] 秒で本来の高さへ寄せる（森の鳥だけ。torinokoe の「声の線」から。2026-12-20）
    if (V.sc && V.sc[0] && V.sc[1] > 0){ o.frequency.setValueAtTime(mtof(midi)*Math.pow(2, V.sc[0]/1200), t0); o.frequency.exponentialRampToValueAtTime(mtof(midi), t0 + V.sc[1]); }
    const env = ctx.createGain(); const peak = peakOf(V, vel);
    env.gain.setValueAtTime(0, t0); env.gain.linearRampToValueAtTime(peak, t0 + a); env.gain.linearRampToValueAtTime(peak*V.s, t0 + a + d);
    const trem = ctx.createGain(); trem.gain.value = 1;
    const nodes = [env, trem]; let lfo = null;
    const onLfo = V.lfo && V.lfo.to !== 'none' && V.lfo.depth > 0;
    // FILTER（くちばし）：この音だけの絞りを挟み、LFO で開け閉めする（ワウ）
    let filt = null;
    if (onLfo && V.lfo.to === 'beak'){
      filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = LFO_FILTER_HZ; filt.Q.value = LFO_FILTER_Q;
      o.connect(filt); filt.connect(env); nodes.push(filt);
    } else o.connect(env);
    env.connect(trem); trem.connect(decks[deck]);
    if (onLfo){
      lfo = ctx.createOscillator(); lfo.frequency.value = V.lfo.rate; const lg = ctx.createGain();
      if (V.lfo.to === 'pitch') { lg.gain.value = V.lfo.depth*LFO_PITCH_CENTS; lfo.connect(lg); lg.connect(o.detune); }
      else if (filt) { lg.gain.value = V.lfo.depth*LFO_FILTER_CENTS; lfo.connect(lg); lg.connect(filt.detune); }
      else { const A = V.lfo.depth*LFO_AMP; trem.gain.value = 1 - A/2; lg.gain.value = A/2; lfo.connect(lg); lg.connect(trem.gain); }
      nodes.push(lg); lfo.start(t0);
    }
    o.start(t0);
    const v = {deck, voice:{a, d, s:V.s, r:Math.max(V.r, 0.01)}, o, lfo, env, peak, t0, midi, off:false, dead:false};
    o.addEventListener('ended', ()=>{ v.dead = true; for (const n of nodes) { try { n.disconnect(); } catch (e) {} } try { o.disconnect(); } catch (e) {} if (lfo) { try { lfo.disconnect(); } catch (e) {} } const i = live.indexOf(v); if (i >= 0) live.splice(i, 1); });
    live.push(v);
    return v;
  }
  function glide(v, midi, t){ if (!v || v.off) return; t = Math.max(t, ctx.currentTime); v.o.frequency.setValueAtTime(mtof(midi), t); v.midi = midi; }
  function stop(v, t){
    if (!v || v.off) return; v.off = true;
    t = Math.max(t === undefined ? ctx.currentTime : t, ctx.currentTime);
    const val = envAt(v, t), R = v.voice.r;
    v.env.gain.cancelScheduledValues(t); v.env.gain.setValueAtTime(val, t); v.env.gain.linearRampToValueAtTime(0, t + R);
    const end = t + R + 0.05; try { v.o.stop(end); } catch (e) {} if (v.lfo) { try { v.lfo.stop(end); } catch (e) {} }
  }
  function kill(v){
    if (!v || v.dead) return; v.off = true; const t = ctx.currentTime;
    v.env.gain.cancelScheduledValues(t); v.env.gain.setTargetAtTime(0, t, 0.008);
    try { v.o.stop(t + 0.06); } catch (e) {} if (v.lfo) { try { v.lfo.stop(t + 0.06); } catch (e) {} }
  }
  // 弧やつなぎでまとまった音を、押し直さずに一息で鳴らす：notes＝[{midi, t}]、tEnd で離す
  function phrase(deck, voice, notes, tEnd, vel){
    const v = start(deck, voice, notes[0].midi, notes[0].t, vel);
    for (let i = 1; i < notes.length; i++) glide(v, notes[i].midi, notes[i].t);
    stop(v, tEnd);
    return v;
  }

  /* ---- 効果音 ---- */
  function blip(t, f, len, vol, type){
    if (!ctx) return; const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type || 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g); g.connect(decks.ui); o.start(t); o.stop(t + len + 0.02);
    o.addEventListener('ended', ()=>{ try { g.disconnect(); o.disconnect(); } catch (e) {} });
  }
  function click(t, f, len, vol){   // ぜんまいの「チッ」：ノイズを細い帯で切る
    if (!ctx) return; const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 6;
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(bp); bp.connect(g); g.connect(decks.ui); s.start(t); s.stop(t + len + 0.02);
    s.addEventListener('ended', ()=>{ try { g.disconnect(); bp.disconnect(); s.disconnect(); } catch (e) {} });
  }
  const sfx = {
    tap(){ if (ctx) click(ctx.currentTime, 2600, 0.04, 0.35); },
    ratchet(){ if (!ctx) return; const t = ctx.currentTime; click(t, 1900, 0.03, 0.4); click(t + 0.045, 2300, 0.03, 0.32); },
    tick(t, accent){ click(t, accent ? 3400 : 2600, accent ? 0.05 : 0.035, accent ? 0.42 : 0.26); },
    join(){ if (!ctx) return; const t = ctx.currentTime + 0.05; [72, 76, 79, 84].forEach((m, i)=>blip(t + i*0.11, mtof(m), 0.5, 0.09, 'triangle')); },
    fail(){ if (!ctx) return; const t = ctx.currentTime + 0.05; [67, 63].forEach((m, i)=>blip(t + i*0.16, mtof(m), 0.45, 0.07, 'triangle')); },
    ready(){ if (!ctx) return; const t = ctx.currentTime + 0.02; [79, 83, 86, 91].forEach((m, i)=>blip(t + i*0.055, mtof(m), 0.3, 0.05, 'triangle')); },
  };

  function setOn(on){ save.sound = on; persist(); if (master) master.gain.setTargetAtTime(on ? 0.9 : 0, ctx.currentTime, 0.05); }
  return {init, now, heard, at, stopAll, start, glide, stop, kill, phrase, sfx, setOn, envAt,
    get ctx(){ return ctx; }, get gen(){ return gen; }, get live(){ return live; }, get master(){ return master; }};
})();

/* ---- 音の形を数で求める（画面の比べ図と「似ている度」に使う。耳で聞く音と同じ式） ---- */
function waveAt(wave, ph){   // ph：0〜1 の位相 → -1〜1
  ph = ph - Math.floor(ph);
  switch (wave){
    case 'sine': return Math.sin(2*Math.PI*ph);
    case 'square': return ph < 0.5 ? 1 : -1;
    case 'sawtooth': return ph < 0.5 ? 2*ph : 2*ph - 2;
    default: return ph < 0.25 ? 4*ph : ph < 0.75 ? 2 - 4*ph : 4*ph - 4;   // 三角
  }
}
function harmonics(wave, n){   // 倍音の大きさ（いちばん大きいものを 1 に）
  const h = [];
  for (let k = 1; k <= n; k++){
    let a = 0;
    if (wave === 'sine') a = k === 1 ? 1 : 0;
    else if (wave === 'square') a = k%2 ? 1/k : 0;
    else if (wave === 'sawtooth') a = 1/k;
    else a = k%2 ? 1/(k*k) : 0;
    h.push(a);
  }
  return h;
}
// 鳴らしたときの大きさの移り変わり（0〜1）：押してから gate 秒で離す
function envShape(v, t, gate){
  const a = Math.max(v.a, 0.002), d = Math.max(v.d, 0.005);
  const at = u=>u <= 0 ? 0 : u < a ? u/a : u < a + d ? 1 + (v.s - 1)*(u - a)/d : v.s;
  if (t <= gate) return at(t);
  const r = Math.max(v.r, 0.01), e = at(gate); return t < gate + r ? e*(1 - (t - gate)/r) : 0;
}

/* ---- 似ている度（部品ごと 0〜1） ---- */
const WAVE_SIM = {
  'sine|triangle':0.6, 'square|triangle':0.5, 'sawtooth|square':0.45, 'sawtooth|triangle':0.3, 'sine|square':0.2, 'sawtooth|sine':0.15,
};
const timeSim = (x, y, span)=>Math.max(0, 1 - Math.abs(Math.log2(Math.max(x, 0.001)/Math.max(y, 0.001)))/span);
function partSim(part, mine, target){
  if (part === 'osc') return mine.wave === target.wave ? 1 : WAVE_SIM[[mine.wave, target.wave].sort().join('|')] || 0;
  if (part === 'cam'){
    const A = timeSim(mine.a, target.a, 2.5), D = timeSim(mine.d, target.d, 2), R = timeSim(mine.r, target.r, 2), S = Math.max(0, 1 - Math.abs(mine.s - target.s)/0.5);
    return A*0.3 + D*0.2 + S*0.3 + R*0.2;
  }
  if (part === 'motor'){
    const m = mine.lfo, t = target.lfo, mOn = m.to !== 'none' && m.depth > 0.02, tOn = t.to !== 'none' && t.depth > 0.02;
    if (!mOn && !tOn) return 1;
    if (mOn !== tOn) return 0.2;
    if (m.to !== t.to) return 0.25;
    return 0.35 + 0.65*(timeSim(m.rate, t.rate, 1.4)*0.5 + Math.max(0, 1 - Math.abs(m.depth - t.depth)/0.4)*0.5);
  }
  return 1;
}
function similarity(bird, mine){
  const parts = bird.parts.map(p=>({p, v:partSim(p, mine, bird.voice)}));
  return {total:parts.reduce((s, x)=>s + x.v, 0)/parts.length, parts};
}
