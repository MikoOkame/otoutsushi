/* =====================================================================
   7. 節を読む（譜面にする）
   ===================================================================== */
const TOKEN = /^(\()?([A-G][#b]?-?\d|r):(\d+(?:\.\d+)?)([.\-~)*]*)(?:@(\d+))?$/;
function parsePhrase(str, song){
  const notes = []; let beat = 0;
  for (const bar of str.split('|')){
    let sum = 0;
    for (const tok of bar.trim().split(/\s+/).filter(Boolean)){
      const m = TOKEN.exec(tok); if (!m) throw new Error('音符が読めない：' + tok);
      const len = +m[3], marks = m[4] || '';
      if (m[2] !== 'r') notes.push({beat, len, midi:noteNum(m[2]), name:m[2], slurStart:!!m[1], slurEnd:marks.includes(')'),
        stacc:marks.includes('.'), ten:marks.includes('-'), tie:marks.includes('~'), fill:marks.includes('*'), vel:m[5] ? +m[5] : song.vel});
      beat += len; sum += len;
    }
    if (Math.abs(sum - song.beats) > 1e-6) throw new Error('小節の長さが合わない（' + sum + '拍）：' + bar);
  }
  return {notes, beats:beat};
}
// 離すまでの長さの割合（ゲートタイム）：点 50%、横線 100%、ほかは 90%（弧の終わりも 90%）
// 埋め（*）：鳥の呼びではふつうに鳴り、返しでは押さない（直前の音を押せたら、メカバードが自動で鳴らす）
function gateOf(n){ return n.stacc ? 0.5 : n.ten ? 1.0 : 0.9; }
// 弧（スラー）とつなぎ（タイ）でまとまった音を、一息の「組」にする
function groupNotes(notes){
  const groups = []; let cur = null, inSlur = false;
  for (let i = 0; i < notes.length; i++){
    const n = notes[i];
    if (n.slurStart) inSlur = true;
    if (!cur) cur = {notes:[], slur:false, tie:false};
    cur.notes.push(n);
    if (inSlur && cur.notes.length > 1) cur.slur = true;
    const cont = (inSlur && !n.slurEnd) || n.tie;
    if (n.slurEnd) inSlur = false;
    if (cont){
      const nx = notes[i + 1];
      if (!nx || Math.abs(nx.beat - (n.beat + n.len)) > 1e-6) throw new Error('弧やつなぎの先に、すぐ次の音がない');
      if (n.tie && nx.midi !== n.midi) throw new Error('つなぎ（~）の先が同じ高さでない');
      if (n.tie) cur.tie = true;
    } else { groups.push(cur); cur = null; }
  }
  if (cur) groups.push(cur);
  return groups;
}
// 1羽ぶんの段取り：はじめに1小節の刻み、そのあと「呼び（鳥）→ 返し（メカバード）」を節の数だけ、最後に1小節の締め
function buildStage(bird, opt){
  const song = SONGS[bird.song], spb = 60/song.bpm, countIn = song.beats;
  const sections = [], groups = []; let b = countIn;
  const mkGroup = (g, role, phrase, b0)=>{
    const notes = g.notes.map(n=>({...n, b:b0 + n.beat})), last = notes[notes.length - 1], first = notes[0];
    const gr = {role, phrase, notes, fills:[], slur:g.slur, tie:g.tie, b0:first.b, bEnd:last.b + last.len*gateOf(last), bStepEnd:last.b + last.len,
      gate:gateOf(last), vel:first.vel, press:null, release:null, held:false};
    groups.push(gr); return gr;
  };
  // 弱起（lead）：刻みの小節の終わりに、鳥が最初の節の頭の音を歌う（春）。1小節ぶんを書く。押す音にはならない
  if (song.lead){
    const ph = parsePhrase(song.lead, song);
    if (Math.abs(ph.beats - countIn) > 1e-6) throw new Error('弱起（lead）は1小節で書く');
    for (const g of groupNotes(ph.notes)) mkGroup(g, 'call', 0, 0);
  }
  song.phrases.forEach((str, pi)=>{
    const ph = parsePhrase(str, song);
    // ハモりの声（音の数を節と合わせる）
    const hn = song.harm && song.harm[pi] ? song.harm[pi].trim().split(/\s+/) : null;
    if (hn && hn.length !== ph.notes.length) throw new Error('ハモりの音の数が節と合わない（第' + (pi + 1) + '節：' + hn.length + '／' + ph.notes.length + '）');
    ph.notes.forEach((n, i)=>{ n.harm = hn ? noteNum(hn[i]) : null; });
    for (const role of opt && opt.callOnly ? ['call'] : ['call', 'resp']){
      sections.push({role, phrase:pi, b0:b, b1:b + ph.beats});
      // 返しでは「*」の音（埋め）を押さない。直前の押す音の組に付け、押せたら自動で鳴らす（細かい音の多い曲で、骨組みだけを押す）
      const src = role === 'resp' ? ph.notes.filter(n=>!n.fill) : ph.notes;
      if (role === 'resp' && ph.notes.length && ph.notes[0].fill) throw new Error('節の最初の音が埋め（*）になっている（第' + (pi + 1) + '節）');
      const made = [];
      for (const g of groupNotes(src)) made.push(mkGroup(g, role, pi, b));
      if (role === 'resp') for (const n of ph.notes){ if (!n.fill) continue;
        const nb = b + n.beat, owner = made.filter(g=>g.b0 < nb - 1e-9).pop(); owner.fills.push({...n, b:nb}); }
      b += ph.beats;
    }
  });
  const lo = Math.min(...groups.flatMap(g=>g.notes.map(n=>n.midi))), hi = Math.max(...groups.flatMap(g=>g.notes.map(n=>n.midi)));
  const st = {song, spb, countIn, sections, groups, totalBeats:b, outroBeats:song.beats, lo, hi, phrases:song.phrases.length};
  st.acc = accEvents(song, st);
  return st;
}

/* ---- 伴奏（和音の記号 → 音符）。強さは ACC_STYLE の手書きの表から取る ---- */
const CHORD_RE = /^([A-G][#b]?)(maj7|m7|m|7|dim)?(?:\/([A-G][#b]?)(\d)?)?$/;   // 例 D/D2：低音をレ2にする（数字がなければ VOICING の高さ）
const PC = {C:0, D:2, E:4, F:5, G:7, A:9, B:11};
const pcOf = s=>(PC[s[0]] + (s[1] === '#' ? 1 : s[1] === 'b' ? -1 : 0) + 12)%12;
const QUAL = {'':[0, 4, 7], m:[0, 3, 7], '7':[0, 4, 7, 10], maj7:[0, 4, 7, 11], m7:[0, 3, 7, 10], dim:[0, 3, 6]};
function parseChord(sym){
  const m = CHORD_RE.exec(sym); if (!m) throw new Error('和音が読めない：' + sym);
  const root = pcOf(m[1]), iv = QUAL[m[2] || ''];
  return {sym, root, pcs:iv.map(i=>(root + i)%12), bass:m[3] ? pcOf(m[3]) : root, bassMidi:m[4] ? noteNum(m[3] + m[4]) : null, seventh:iv.length > 3};
}
const inRange = (pc, lo)=>lo + ((pc - lo)%12 + 12)%12;          // lo 以上で、いちばん低いその音
const VOICING = {alberti:{bass:41, upper:58}, waltz:{bass:41, upper:55}, oompah:{bass:40, upper:54}, march:{bass:38, upper:57}, hold:{bass:36, upper:55}, pulse:{bass:40, upper:56}, ground:{bass:40, upper:52}};
function upperOf(ch, lo){ const pcs = ch.seventh ? ch.pcs.filter(p=>p !== ch.root) : ch.pcs; return pcs.map(p=>inRange(p, lo)).sort((a, b)=>a - b); }
// 「C . | F C」→ 小節ごとの和音の並び。「.」は前と同じ（cont の印が付く）、「_」は鳴らさない
function chordBars(str, slots){
  let prev, first = true;
  return str.split('|').map(bar=>{
    const xs = bar.trim().split(/\s+/).filter(Boolean);
    if (xs.length !== slots) throw new Error('伴奏の和音の数が合わない：' + bar);
    return xs.map(x=>{
      if (x === '.'){ if (first) throw new Error('最初の和音が「.」になっている'); return prev ? {...prev, cont:true} : null; }
      first = false; prev = x === '_' ? null : parseChord(x); return prev;
    });
  });
}
function accEvents(song, st){
  const A = song.acc; if (!A) return [];
  const S = ACC_STYLE[A.style], V = VOICING[A.style], beats = song.beats, grid = S.grid, steps = Math.round(beats/grid), slotLen = beats/A.slots, ev = [];
  const add = (b, dur, midi, vel, inst)=>{ if (!(vel > 0)) return null; const e = {b, dur, midi, vel, inst}; ev.push(e); return e; };
  const bassOf = ch=>ch.bassMidi != null ? ch.bassMidi : inRange(ch.bass, V.bass);
  for (const sec of st.sections){
    const bars = chordBars(A.chords[sec.phrase], A.slots);
    const nb = Math.round((sec.b1 - sec.b0)/beats);
    if (bars.length !== nb) throw new Error('伴奏の小節の数が節と合わない（第' + (sec.phrase + 1) + '節）');
    let held = {bass:null, chord:[]};   // sustain の型：「.」なら鳴らし直さずに、前の音をのばす
    bars.forEach((slots, bi)=>{
      const b0 = sec.b0 + bi*beats, P = S.head && bi === 0 ? S.head : S;
      for (let k = 0; k < steps; k++){
        const b = b0 + k*grid, ch = slots[Math.min(slots.length - 1, Math.floor(k*grid/slotLen + 1e-9))];
        if (!ch){ held = {bass:null, chord:[]}; continue; }
        const cont = S.sustain && ch.cont;
        if (P.bass && P.bass[k]){ if (cont && held.bass) held.bass.dur += grid; else held.bass = add(b, P.bass[k][1], bassOf(ch), P.bass[k][0], A.inst.bass); }
        if (P.chord && P.chord[k]){ if (cont && held.chord.length) held.chord.forEach(e=>{ e.dur += grid; });
          else held.chord = upperOf(ch, V.upper).map(m=>add(b, P.chord[k][1], m, P.chord[k][0], A.inst.chord)).filter(Boolean); }
        if (S.arp){ const up = upperOf(ch, V.upper); add(b, S.arp.len, up[S.arp.order[k%S.arp.order.length]%up.length], S.arp.vel[k], A.inst.chord); }
        if (S.perc && A.inst.perc && P === S) add(b, 0.1, 0, S.perc.vel[k], A.inst.perc);
      }
    });
    // パンフルートの合いの手：節の最後の8分から、次の小節の頭へ
    if (A.fills && A.fills.includes(sec.phrase)) for (const [o, d, m, v] of PANPIPE) add(sec.b1 - 0.5 + o, d, m, v, A.inst.fill);
  }
  // 締め：主和音を1小節
  const end = parseChord(A.end), bE = st.totalBeats;
  add(bE, beats*0.9, bassOf(end), 60, A.inst.bass);
  for (const m of upperOf(end, V.upper)) add(bE, beats*0.9, m, 46, A.inst.chord);
  return ev.sort((a, b)=>a.b - b.b);
}

/* ---- 判定 ---- */
const PRESS_WIN = {perfect:0.06, good:0.11, ok:0.18, catch:0.27};   // 2026-12-12、N の注文で約1.3倍に緩めた（元 45・90・150・250ms）
const LATE_HOLD = 0.3;        // 離す時刻をこれだけ過ぎても押していたら、遅すぎとして止める
const PTS = {perfect:1, good:0.7, ok:0.4, miss:0};
function relWin(dur){ return {perfect:Math.max(0.08, dur*0.09), good:Math.max(0.16, dur*0.18)}; }   // 元 60ms・7%／120ms・14%
function gradePress(dt){ const a = Math.abs(dt); return a <= PRESS_WIN.perfect ? 'perfect' : a <= PRESS_WIN.good ? 'good' : a <= PRESS_WIN.ok ? 'ok' : 'miss'; }
function gradeRelease(dt, dur){ const w = relWin(dur), a = Math.abs(dt); return a <= w.perfect ? 'perfect' : a <= w.good ? 'good' : 'miss'; }
const GRADE_LABEL = {perfect:'PERFECT', good:'GOOD', ok:'OK', miss:'MISS'};
// 記録の表示：位置は「小節:拍:刻み」、長さは「拍:刻み」（4分音符＝480）
const pad = (n, k)=>String(n).padStart(k, '0');
function posStr(b, song){ const T = Math.round(b*TICKS), per = song.beats*TICKS, bar = Math.floor(T/per) + 1, r = T - (bar - 1)*per, beat = Math.floor(r/TICKS) + 1, tick = r - (beat - 1)*TICKS; return pad(bar, 3) + ':' + beat + ':' + pad(tick, 3); }
function gateStr(ticks){ ticks = Math.max(0, Math.round(ticks)); return Math.floor(ticks/TICKS) + ':' + pad(ticks%TICKS, 3); }
