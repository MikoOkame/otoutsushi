/* =====================================================================
   3b. 曲：BGM「ぜんまいじかけの鳥 〜自分だけの声を探して〜」（元は返信不要の「検収」）と、鳴き交わしの伴奏
   楽器の合成は 返信不要（prototypes/henshin-fuyou.html）の音源を写したもの。
   足した楽器は pizz（弦のはじき）・horn・panpipe（パンフルート）・shaker・wood（木魚のような打ち物）。
   BGM の音符は MIDI（midi/01_kenshu.mid（claude-sandbox の henshin-fuyou/midi/ から写したもの））をビルドのときに読んだもの（KENSHU）。強さもタイミングも MIDI のまま。
   残響と雑音は、種を決めた xorshift で作る（毎回同じ）。
   ===================================================================== */
// 伴奏の楽器ごとの音量（返信不要の曲データの gain と同じ役目）
const ACC_GAIN = {bass:0.8, piano:0.55, epiano:0.55, pizz:0.85, horn:0.5, panpipe:0.5, shaker:0.5, wood:0.45};
// 画面ごとの曲の大きさ（工房では音色を聞き比べるので小さく）。鳴き交わしの伴奏は、鳥の呼びより十分小さく
// （ヘッドレスの Chromium でマスターの RMS を測って決めた：伴奏だけの間がおよそ -40 dBFS、呼びは -28〜-35 dBFS）
const MUSIC_LEVEL = {title:0.5, forest:0.42, meet:0.3, shop:0.2, result:0.4, play:0.34};
const DUCK = 0.16;   // 鳥が鳴く間の BGM の下げ幅（およそ -16 dB）
const KEN_EVS = (()=>{
  const evs = [];
  for (const tr of KENSHU.tracks) for (const n of tr.notes) evs.push({t:n[0], d:n[1], m:n[2], v:n[3], inst:tr.inst, g:tr.gain});
  return evs.sort((a, b)=>a.t - b.t);
})();
const Music = (()=>{
  let c = null, out = null, verb = null, noise = null, piece = null, timer = 0, want = '', level = 0, duckUntil = 0;

  function init(){
    if (c) return true;
    if (!Sound.ctx) return false;
    c = Sound.ctx;
    out = c.createGain(); out.gain.value = 0; out.connect(Sound.master);
    const len = Math.floor(c.sampleRate*2.2), ir = c.createBuffer(2, len, c.sampleRate); let x = 2463534242;
    for (let ch = 0; ch < 2; ch++){ const d = ir.getChannelData(ch); for (let i = 0; i < len; i++){ x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; d[i] = ((x/4294967296)*2 - 1)*Math.pow(1 - i/len, 3.2); } }
    verb = c.createConvolver(); verb.buffer = ir;
    const vg = c.createGain(); vg.gain.value = 0.55; verb.connect(vg); vg.connect(out);
    const nb = c.createBuffer(1, c.sampleRate, c.sampleRate), nd = nb.getChannelData(0); let y = 88172645;
    for (let i = 0; i < nd.length; i++){ y ^= y << 13; y >>>= 0; y ^= y >>> 17; y ^= y << 5; y >>>= 0; nd[i] = (y/4294967296)*2 - 1; }
    noise = nb;
    return true;
  }

  /* ---- 大きさ：画面ごとの大きさ × 鳥が鳴く間は下げる ---- */
  const ducked = ()=>performance.now() < duckUntil;
  function apply(tc){
    if (!out) return; const n = c.currentTime, v = save.bgm ? level*(ducked() ? DUCK : 1) : 0;
    out.gain.cancelScheduledValues(n); out.gain.setTargetAtTime(v, n, tc || 0.25);
  }
  function duck(sec){
    if (!out) return; const until = performance.now() + sec*1000;
    if (until <= duckUntil) return;
    const was = ducked(); duckUntil = until; if (!was) apply(0.05);
    setTimeout(()=>{ if (!ducked()) apply(0.45); }, sec*1000 + 20);
  }

  /* ---- 曲を流す（先読みで予約。40ミリ秒ごとに 0.28 秒先まで） ---- */
  // evs：[{t 拍, d 拍, m, v, inst, g}]、t0：拍 0 の音の時刻、loop：輪の長さ（拍。0 なら1回だけ）
  function start(evs, spb, t0, loop, fadeIn, tag){
    stopNow(0.6);
    const st = {evs, spb, t0, loop, i:0, tag, end:evs.length ? Math.max(...evs.map(e=>e.t + e.d)) : 0, bus:c.createGain(), wet:c.createGain()};
    st.bus.connect(out); st.wet.connect(verb);
    if (fadeIn){ const n = c.currentTime; for (const g of [st.bus.gain, st.wet.gain]){ g.value = 0; g.setTargetAtTime(1, n, fadeIn); } }
    piece = st; clearInterval(timer); timer = setInterval(tick, 40); tick();
    return st;
  }
  function tick(){
    const st = piece; if (!st) return;
    const horizon = c.currentTime + 0.28;
    for (;;){
      if (st.i >= st.evs.length){
        if (!st.loop){ if (c.currentTime > st.t0 + st.end*st.spb + 3) { clearInterval(timer); piece = null; } return; }
        st.i = 0; st.t0 += st.loop*st.spb;
      }
      const e = st.evs[st.i], when = st.t0 + e.t*st.spb;
      if (when > horizon) return;
      if (when > c.currentTime - 0.05) voice(e.inst, e.m, Math.max(when, c.currentTime), e.d*st.spb, e.v, e.g, st);
      st.i++;
    }
  }
  function stopNow(fade){
    const st = piece; piece = null; clearInterval(timer);
    if (st && c){
      const n = c.currentTime;
      for (const g of [st.bus.gain, st.wet.gain]){ g.cancelScheduledValues(n); g.setValueAtTime(g.value, n); g.linearRampToValueAtTime(0, n + fade); }
      setTimeout(()=>{ try { st.bus.disconnect(); st.wet.disconnect(); } catch (e) {} }, (fade + 3)*1000);
    }
  }

  /* ---- 画面に合わせる ---- */
  function startBgm(delay){ start(KEN_EVS, 60/KENSHU.bpm, c.currentTime + 0.12 + (delay || 0), KENSHU.beats, 0.6, 'bgm'); }
  function scene(name){
    want = name;
    if (!init()) return;                 // 音がまだ起きていない（最初のタップで wake から鳴らす）
    level = MUSIC_LEVEL[name] || 0.4; apply();
    if (name === 'play') { if (piece && piece.tag === 'bgm') stopNow(0.7); return; }   // 伴奏は startPlay が鳴らす
    if (!save.bgm) { if (piece) stopNow(0.3); return; }
    if (!piece || piece.tag !== 'bgm') startBgm(name === 'result' ? 1.3 : 0);
  }
  function wake(){ if (want && !c && init()) scene(want); }
  function setOn(on){ save.bgm = on; persist(); if (!init()) return; apply(0.15); if (on) scene(want); else setTimeout(()=>{ if (!save.bgm && piece && piece.tag === 'bgm') stopNow(0.2); }, 500); }
  // 鳴き交わしの伴奏：st.acc（拍・長さ・ノート番号・強さ・楽器）を t0 から鳴らす
  function playAcc(stg, t0){
    if (!init()) return;
    level = MUSIC_LEVEL.play; apply(0.05);
    const evs = stg.acc.map(e=>({t:e.b, d:e.dur, m:e.midi, v:e.vel, inst:e.inst, g:ACC_GAIN[e.inst] || 0.5}));
    start(evs, stg.spb, t0, 0, 0, 'acc');
  }
  // BGM の何拍目か（耳に届いている時刻で。鳴っていなければ -1）
  function beat(){ const st = piece; if (!st || st.tag !== 'bgm' || !save.bgm) return -1; const b = (Sound.heard() - st.t0)/st.spb; return b < 0 ? -1 : b; }

  /* ---- 楽器（返信不要の voice() と drum() を写したもの。下の5つは足したもの） ---- */
  const hz = m=>440*Math.pow(2, (m - 69)/12);
  function env(g, when, peak, a, dec, sus, end, rel){
    g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(peak, when + a);
    if (dec) g.gain.setTargetAtTime(peak*sus, when + a, dec);
    g.gain.setTargetAtTime(0, Math.max(when + a, end), rel);
  }
  function osc(type, f, when, stop, dest, detune){
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, when); if (detune) o.detune.value = detune;
    o.connect(dest); o.start(when); o.stop(stop); return o;
  }
  function voice(inst, m, when, dur, vel, tg, st){
    const f = hz(m), amp = Math.pow(vel/127, 1.6)*tg, end = when + dur;
    const o = c.createGain(); o.connect(st.bus);
    const send = c.createGain(); send.gain.value = 0.1; send.connect(st.wet); o.connect(send);
    const done = s=>setTimeout(()=>{ try { o.disconnect(); send.disconnect(); } catch (e) {} }, (s - c.currentTime + 0.5)*1000);
    if (inst === 'drums') return drum(m, when, amp, o, send, done);
    if (inst === 'shaker' || inst === 'wood') return perc(inst, when, amp, o, send, done);
    let stop;
    switch (inst){
      case 'epiano': {
        send.gain.value = 0.18;
        const g = c.createGain(); g.connect(o);
        const mod = c.createOscillator(), mg = c.createGain(); mod.frequency.value = f; mod.connect(mg);
        mg.gain.setValueAtTime(f*1.4, when); mg.gain.setTargetAtTime(f*0.25, when, 0.18);
        const car = c.createOscillator(); car.frequency.value = f; mg.connect(car.frequency); car.connect(g);
        stop = end + 1.2; mod.start(when); car.start(when); mod.stop(stop); car.stop(stop);
        env(g, when, amp*0.5, 0.004, 0.9, 0.25, end, 0.25); break; }
      case 'marimba': {
        send.gain.value = 0.14;
        const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200; lp.connect(o);
        const g = c.createGain(); g.connect(lp); stop = when + 0.9;
        osc('sine', f, when, stop, g); const g2 = c.createGain(); g2.connect(lp); osc('sine', f*4, when, when + 0.15, g2);
        g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(amp*0.55, when + 0.002); g.gain.setTargetAtTime(0, when + 0.002, 0.16);
        g2.gain.setValueAtTime(amp*0.12, when); g2.gain.setTargetAtTime(0, when, 0.02); break; }
      case 'bass': {
        send.gain.value = 0.04;
        const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.connect(o);
        const g = c.createGain(); g.connect(lp); stop = end + 0.3;
        osc('triangle', f, when, stop, g); osc('sine', f, when, stop, g);
        env(g, when, amp*0.55, 0.006, 0.35, 0.55, end, 0.07); break; }
      case 'vibes': {
        send.gain.value = 0.3;
        const tr = c.createGain(); tr.gain.value = 1; tr.connect(o);
        const g = c.createGain(); g.connect(tr); stop = end + 2.4;
        osc('sine', f, when, stop, g); const g2 = c.createGain(); g2.gain.value = 0.08; g2.connect(g); osc('sine', f*4, when, stop, g2);
        const trem = c.createOscillator(), tg2 = c.createGain(); trem.frequency.value = 5.2; tg2.gain.value = 0.16; trem.connect(tg2); tg2.connect(tr.gain); trem.start(when); trem.stop(stop);
        env(g, when, amp*0.42, 0.003, 1.1, 0, end, 0.6); break; }
      case 'whistle': {
        send.gain.value = 0.3;
        const g = c.createGain(); g.connect(o); stop = end + 0.3;
        const w = c.createOscillator(); w.type = 'sine'; w.frequency.setValueAtTime(f*0.93, when); w.frequency.exponentialRampToValueAtTime(f, when + 0.03);
        const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 6.5; lg.gain.value = f*0.006; lfo.connect(lg); lg.connect(w.frequency);
        w.connect(g); w.start(when); w.stop(stop); lfo.start(when); lfo.stop(stop);
        env(g, when, amp*0.38, 0.008, 0, 1, end, 0.04); break; }
      case 'piano': {
        send.gain.value = 0.26;
        const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(5200, when); lp.frequency.setTargetAtTime(1600, when, 0.5); lp.connect(o);
        const g = c.createGain(); g.connect(lp);
        const decay = Math.max(0.7, Math.min(3, 2.6 - (m - 52)*0.03)); stop = end + 1.4;
        osc('triangle', f, when, stop, g); const g2 = c.createGain(); g2.gain.value = 0.32; g2.connect(g); osc('sine', f*2, when, stop, g2);
        const g3 = c.createGain(); g3.gain.value = 0.07; g3.connect(g); osc('sine', f*3, when, stop, g3);
        g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(amp*0.5, when + 0.003); g.gain.setTargetAtTime(0, when + 0.003, decay*0.45);
        g.gain.setTargetAtTime(0, end, 0.18); break; }
      // ここから足した楽器
      case 'pizz': {   // 弦のはじき：明るい頭からすぐ暗くなる
        send.gain.value = 0.12;
        const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(2600, when); lp.frequency.setTargetAtTime(650, when, 0.05); lp.connect(o);
        const g = c.createGain(); g.connect(lp); stop = when + 0.9;
        osc('triangle', f, when, stop, g); const g2 = c.createGain(); g2.gain.value = 0.45; g2.connect(g); osc('sawtooth', f, when, stop, g2);
        g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(amp*0.62, when + 0.003); g.gain.setTargetAtTime(0, when + 0.003, 0.14); break; }
      case 'horn': {   // やわらかい金管：少し遅れて開く
        send.gain.value = 0.22;
        const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.6; lp.frequency.setValueAtTime(600, when); lp.frequency.linearRampToValueAtTime(1500, when + 0.04); lp.frequency.setTargetAtTime(950, when + 0.04, 0.15); lp.connect(o);
        const g = c.createGain(); g.connect(lp); stop = end + 0.4;
        osc('sawtooth', f, when, stop, g, -5); osc('triangle', f, when, stop, g, 4);
        env(g, when, amp*0.22, 0.025, 0.12, 0.7, end, 0.07); break; }
      case 'panpipe': {   // パンフルート：まるい音に、同じ高さの細い帯で切った息の音を混ぜる
        send.gain.value = 0.35;
        const g = c.createGain(); g.connect(o); stop = end + 0.25;
        osc('sine', f, when, stop, g); const g2 = c.createGain(); g2.gain.value = 0.12; g2.connect(g); osc('sine', f*2, when, stop, g2);
        const s = c.createBufferSource(); s.buffer = noise; s.loop = true; const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 6;
        const ng = c.createGain(); ng.gain.value = 1.1; s.connect(bp); bp.connect(ng); ng.connect(g); s.start(when); s.stop(stop);
        env(g, when, amp*0.4, 0.012, 0.08, 0.75, end, 0.05); break; }
      default: stop = end;
    }
    done(stop);
  }
  function drum(m, when, amp, o, send, done){
    send.gain.value = 0.08;
    const nz = (f1, type, len, peak, q)=>{ const s = c.createBufferSource(); s.buffer = noise; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f1; if (q) fl.Q.value = q; const g = c.createGain(); s.connect(fl); fl.connect(g); g.connect(o); g.gain.setValueAtTime(peak, when); g.gain.exponentialRampToValueAtTime(0.0008, when + len); s.start(when); s.stop(when + len + 0.02); };
    const tone = (f0, f1, len, peak, type)=>{ const w = c.createOscillator(); w.type = type || 'sine'; w.frequency.setValueAtTime(f0, when); w.frequency.exponentialRampToValueAtTime(f1, when + len); const g = c.createGain(); w.connect(g); g.connect(o); g.gain.setValueAtTime(peak, when); g.gain.exponentialRampToValueAtTime(0.0008, when + len); w.start(when); w.stop(when + len + 0.02); };
    switch (m){
      case 36: tone(130, 42, 0.32, amp*0.9); break;
      case 38: tone(190, 150, 0.12, amp*0.3, 'triangle'); nz(1900, 'bandpass', 0.16, amp*0.5, 0.8); break;
      case 42: nz(8000, 'highpass', 0.045, amp*0.25); break;
      case 49: nz(6000, 'highpass', 1.1, amp*0.22); break;
      case 37: tone(1700, 1500, 0.03, amp*0.25, 'triangle'); nz(2500, 'bandpass', 0.03, amp*0.3, 4); break;
      case 76: tone(1050, 980, 0.06, amp*0.35); nz(2600, 'bandpass', 0.02, amp*0.2, 6); break;
      case 77: tone(720, 680, 0.07, amp*0.42); nz(1800, 'bandpass', 0.02, amp*0.2, 6); break;
      case 50: case 47: case 45: case 43: { const f0 = {50:230, 47:185, 45:150, 43:118}[m]; tone(f0, f0*0.7, 0.22, amp*0.55); break; }
      default: nz(3000, 'bandpass', 0.05, amp*0.2);
    }
    done(when + 1.2);
  }
  function perc(inst, when, amp, o, send, done){
    send.gain.value = 0.06;
    if (inst === 'shaker'){   // 振り物：雑音を高い帯で、少しふくらませてから切る
      const s = c.createBufferSource(); s.buffer = noise; const fl = c.createBiquadFilter(); fl.type = 'bandpass'; fl.frequency.value = 7200; fl.Q.value = 0.9;
      const g = c.createGain(); s.connect(fl); fl.connect(g); g.connect(o);
      g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(amp*0.3, when + 0.012); g.gain.exponentialRampToValueAtTime(0.0008, when + 0.09);
      s.start(when); s.stop(when + 0.12);
    } else drum(77, when, amp, o, send, ()=>{});
    done(when + 0.6);
  }

  return {init, scene, wake, setOn, playAcc, duck, beat, stop:f=>stopNow(f == null ? 0.4 : f), get tag(){ return piece ? piece.tag : ''; }};
})();
