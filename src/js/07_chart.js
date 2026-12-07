/* =====================================================================
   7. 節を読む（譜面にする）
   ===================================================================== */
const TOKEN = /^(\()?([A-G][#b]?-?\d|r):(\d+(?:\.\d+)?)([.\-~)]*)(?:@(\d+))?$/;
function parsePhrase(str, song){
  const notes = []; let beat = 0;
  for (const bar of str.split('|')){
    let sum = 0;
    for (const tok of bar.trim().split(/\s+/).filter(Boolean)){
      const m = TOKEN.exec(tok); if (!m) throw new Error('音符が読めない：' + tok);
      const len = +m[3], marks = m[4] || '';
      if (m[2] !== 'r') notes.push({beat, len, midi:noteNum(m[2]), name:m[2], slurStart:!!m[1], slurEnd:marks.includes(')'),
        stacc:marks.includes('.'), ten:marks.includes('-'), tie:marks.includes('~'), vel:m[5] ? +m[5] : song.vel});
      beat += len; sum += len;
    }
    if (Math.abs(sum - song.beats) > 1e-6) throw new Error('小節の長さが合わない（' + sum + '拍）：' + bar);
  }
  return {notes, beats:beat};
}
// 離すまでの長さの割合（ゲートタイム）：点 50%、横線 100%、ほかは 90%（弧の終わりも 90%）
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
// 1羽ぶんの段取り：はじめに1小節の刻み、そのあと「呼び（鳥）→ 返し（メカバード）」を節の数だけ
function buildStage(bird){
  const song = SONGS[bird.song], spb = 60/song.bpm, countIn = song.beats;
  const sections = [], groups = []; let b = countIn;
  song.phrases.forEach((str, pi)=>{
    const ph = parsePhrase(str, song);
    for (const role of ['call', 'resp']){
      sections.push({role, phrase:pi, b0:b, b1:b + ph.beats});
      for (const g of groupNotes(ph.notes)){
        const notes = g.notes.map(n=>({...n, b:b + n.beat})), last = notes[notes.length - 1], first = notes[0];
        groups.push({role, phrase:pi, notes, slur:g.slur, tie:g.tie, b0:first.b, bEnd:last.b + last.len*gateOf(last), bStepEnd:last.b + last.len,
          gate:gateOf(last), vel:first.vel, press:null, release:null, held:false});
      }
      b += ph.beats;
    }
  });
  const lo = Math.min(...groups.flatMap(g=>g.notes.map(n=>n.midi))), hi = Math.max(...groups.flatMap(g=>g.notes.map(n=>n.midi)));
  return {song, spb, countIn, sections, groups, totalBeats:b, lo, hi, phrases:song.phrases.length};
}

/* ---- 判定 ---- */
const PRESS_WIN = {perfect:0.045, good:0.09, ok:0.15, catch:0.25};
const LATE_HOLD = 0.25;        // 離す時刻をこれだけ過ぎても押していたら、遅すぎとして止める
const PTS = {perfect:1, good:0.7, ok:0.4, miss:0};
function relWin(dur){ return {perfect:Math.max(0.06, dur*0.07), good:Math.max(0.12, dur*0.14)}; }
function gradePress(dt){ const a = Math.abs(dt); return a <= PRESS_WIN.perfect ? 'perfect' : a <= PRESS_WIN.good ? 'good' : a <= PRESS_WIN.ok ? 'ok' : 'miss'; }
function gradeRelease(dt, dur){ const w = relWin(dur), a = Math.abs(dt); return a <= w.perfect ? 'perfect' : a <= w.good ? 'good' : 'miss'; }
const GRADE_LABEL = {perfect:'ぴたり', good:'よし', ok:'おしい', miss:'ずれ'};
// 記録の表示：位置は「小節:拍:刻み」、長さは「拍:刻み」（4分音符＝480）
const pad = (n, k)=>String(n).padStart(k, '0');
function posStr(b, song){ const T = Math.round(b*TICKS), per = song.beats*TICKS, bar = Math.floor(T/per) + 1, r = T - (bar - 1)*per, beat = Math.floor(r/TICKS) + 1, tick = r - (beat - 1)*TICKS; return pad(bar, 3) + ':' + beat + ':' + pad(tick, 3); }
function gateStr(ticks){ ticks = Math.max(0, Math.round(ticks)); return Math.floor(ticks/TICKS) + ':' + pad(ticks%TICKS, 3); }
