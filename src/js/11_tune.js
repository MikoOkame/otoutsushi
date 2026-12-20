/* =====================================================================
   11. 声の調整台（N が鳥の声の数を耳で直して、Claude に渡すための道具。2026-12-20）
   dist/voice_tune.html だけで開く（build が window.OU_TUNE = true を入れる）。ゲーム本体の dist/otoutsushi.html には出ない。
   直した値はこのブラウザに残る（localStorage の otoutsushi.tune）。「写す」で、01_data.js にそのまま貼れる形の文を写す。
   ===================================================================== */
const TUNE_KEY = 'otoutsushi.tune';
const TUNE_ORIG = {};   // 01_data.js の元の値
const Tune = {b:null};
const TUNE_SL = [   // [キー, 名前, 最小, 最大, 刻み]
  ['a', 'ATTACK', 0.002, 0.3, 0.001], ['d', 'DECAY', 0.02, 1, 0.01], ['s', 'SUSTAIN', 0, 1, 0.01], ['r', 'RELEASE', 0.01, 1, 0.01],
  ['lfo.rate', 'LFO RATE', 0.5, 15, 0.1], ['lfo.depth', 'LFO DEPTH', 0, 1, 0.01],
  ['sc.0', 'SCOOP CENT', -1200, 1200, 10], ['sc.1', 'SCOOP TIME', 0, 0.2, 0.005]];
const tget = (v, k)=>{ const [a, b] = k.split('.'); return b == null ? v[a] : v[a][b]; };
const tset = (v, k, x)=>{ const [a, b] = k.split('.'); if (b == null) v[a] = x; else v[a][b] = x; };
const tsave = ()=>{ const o = {}; for (const b of BIRDS) if (JSON.stringify(b.voice) !== TUNE_ORIG[b.id]) o[b.id] = b.voice; try { localStorage.setItem(TUNE_KEY, JSON.stringify(o)); } catch (e) {} };
function tuneInit(){
  for (const b of BIRDS){ if (!b.voice.sc) b.voice.sc = [0, 0]; TUNE_ORIG[b.id] = JSON.stringify(b.voice); }
  let o = {}; try { o = JSON.parse(localStorage.getItem(TUNE_KEY) || '{}'); } catch (e) {}
  for (const b of BIRDS) if (o[b.id]) b.voice = o[b.id];
  for (const b of BIRDS) save.joined[b.id] = true;   // 調整台では、全部の鳥を枝に座らせる（保存はしない）
}
function goTune(b){
  b = b || Tune.b || BIRDS[0]; Tune.b = b;
  show('tune'); setBand(0.42); Music.scene('meet');
  setView({band:0.42, at:0.58, hw:0.85, hv:0.34, cx:0, cy:0.16, sway:0.02});
  settle(b); faceMecha(true); renderTune();
}
const tfmt = (k, x)=>k === 'sc.0' ? (x > 0 ? '+' : '') + x : (+x).toFixed(k === 'a' ? 3 : k === 'sc.1' ? 3 : k === 'lfo.rate' ? 1 : 2);
function renderTune(){
  const b = Tune.b, v = b.voice;
  const birds = $('tuneBirds'); birds.innerHTML = '';
  for (const x of BIRDS){
    const c = el('button', 'fcard' + (x === b ? ' on' : ''));
    c.style.setProperty('--c', x.color); c.appendChild(el('b', '', x.en));
    c.appendChild(el('span', '', JSON.stringify(x.voice) !== TUNE_ORIG[x.id] ? '変更' : '—'));
    c.addEventListener('click', ()=>{ Sound.sfx.tap(); goTune(x); });
    birds.appendChild(c);
  }
  const box = $('tuneCtl'); box.innerHTML = '';
  const pick = (label, opts, cur, fn)=>{ const r = el('div', 'tpick'); r.appendChild(el('i', '', label));
    for (const [k, t] of opts){ const x = el('button', 'chip' + (k === cur ? ' on' : ''), t); x.addEventListener('click', ()=>{ fn(k); tsave(); renderTune(); tuneHear(); }); r.appendChild(x); }
    box.appendChild(r); };
  pick('WAVE', Object.entries(WAVE_LABEL), v.wave, k=>v.wave = k);
  pick('LFO', [['none', 'OFF'], ['pitch', 'PITCH'], ['amp', 'AMP']], v.lfo.to, k=>v.lfo.to = k);
  for (const [k, name, lo, hi, st] of TUNE_SL){
    const r = el('label', 'tsl'), val = el('b', '', tfmt(k, tget(v, k)));
    const inp = document.createElement('input'); inp.type = 'range'; inp.min = lo; inp.max = hi; inp.step = st; inp.value = tget(v, k);
    inp.addEventListener('input', ()=>{ tset(v, k, +inp.value); val.textContent = tfmt(k, +inp.value); tsave(); });
    inp.addEventListener('change', ()=>{ renderTuneOut(); renderTuneBirds(); });
    r.appendChild(el('i', '', name)); r.appendChild(inp); r.appendChild(val); box.appendChild(r);
  }
  renderTuneOut();
}
function renderTuneBirds(){ [...$('tuneBirds').children].forEach((c, i)=>{ c.lastChild.textContent = JSON.stringify(BIRDS[i].voice) !== TUNE_ORIG[BIRDS[i].id] ? '変更' : '—'; }); }
const tuneLine = b=>{ const v = b.voice, n = x=>+(+x).toFixed(3);
  return `${b.id}: voice:{wave:'${v.wave}', a:${n(v.a)}, d:${n(v.d)}, s:${n(v.s)}, r:${n(v.r)}, sc:[${Math.round(v.sc[0])}, ${n(v.sc[1])}], lfo:{to:'${v.lfo.to}', rate:${n(v.lfo.rate)}, depth:${n(v.lfo.depth)}}}`; };
function renderTuneOut(){
  const ch = BIRDS.filter(b=>JSON.stringify(b.voice) !== TUNE_ORIG[b.id]);
  $('tuneOut').value = ch.length ? '音写し 声の調整\n' + ch.map(tuneLine).join('\n') : '';
  $('tuneOut').placeholder = 'まだ変えていない';
}
// 節の頭の一組を鳴らす（出会いと同じ）。つまみを放したときと、▶ で
function tuneHear(){ const b = Tune.b; playCall('bird', b.voice, b); }
function tuneNote(){ const b = Tune.b, t = Sound.now() + 0.05; Sound.init(); clearSing(stage.forest);
  const v = Sound.start('bird', b.voice, 72, t, 100); Sound.stop(v, t + 0.6); singAt(stage.forest, t, t + 0.6); }
function bindTune(){
  $('btnTuneHear').addEventListener('click', ()=>{ Sound.init(); tuneHear(); });
  $('btnTuneNote').addEventListener('click', ()=>{ Sound.init(); tuneNote(); });
  $('btnTuneReset').addEventListener('click', ()=>{ Sound.sfx.tap(); Tune.b.voice = JSON.parse(TUNE_ORIG[Tune.b.id]); tsave(); renderTune(); });
  $('btnTuneCopy').addEventListener('click', ()=>{ const t = $('tuneOut'); if (!t.value) return; t.select();
    const ok = ()=>toast('写した'); if (navigator.clipboard) navigator.clipboard.writeText(t.value).then(ok, ()=>{ document.execCommand('copy'); ok(); }); else { document.execCommand('copy'); ok(); } });
}
