/* =====================================================================
   10. 自由に弾く（重ねる）
   群れの鳥とメカバードが、それぞれ1つずつ旋律を覚えて、輪のように繰り返す。伴奏はない。
   ・曲をえらぶと、調（音階）・テンポ・拍子・輪の長さ（その曲の最初の節。4〜10秒に収まるよう倍・半分にする）が決まる。
   ・押せる音は、その調の音階の7音×2オクターブ。
   ・鳥は自分の声で歌う。声を作れるのはメカバードだけ（工房の自由モード）。
   ・覚えさせる：次の輪の頭から1周ぶんを、16分に寄せて上書きする。強さは FREE_VEL に固定。
   ・呼びかける（森の鳥。2026-12-18、N が選んだ案）：メカバードの声で1周呼ぶと、次の輪から鳥が自分の癖で崩して返す。
     気に入ったら「残す」でその鳥の旋律にする。「別の返事」で崩し直す（ここは乱数を使う。乱数を禁じるのは MIDI の譜面を書き出すときだけ、と N）。
   ===================================================================== */
const FREE_VEL = 96;
const Free = {src:null, playing:false, t0:0, cur:0, sd:0.125, spb:0.5, beats:4, bars:2, steps:32, keys:[], minor:false,
  sel:'free', arm:null, call:false, reply:null, recK:null, rec:[], live:new Map(), forget:0};
const freeVoice = ()=>myVoice(FREE_BIRD);
const KEY_JA = ['ハ', '嬰ハ', 'ニ', '変ホ', 'ホ', 'ヘ', '嬰ヘ', 'ト', '変イ', 'イ', '変ロ', 'ロ'];   // 調の名前

/* ---- 声の棚（工房の自由モード） ----
   棚の声を押すと、その声になり、選んだ印がつく。選んでいるあいだだけ「捨てる」が出て、2回押しで消える（2026-12-17、N の注文）。 */
const shelfState = {sel:-1, del:0};
function shelfDisarm(){ if (shelfState.del) clearTimeout(shelfState.del); shelfState.del = 0; }
function renderShelf(){
  const el0 = $('shelf'); if (!el0) return; save.shelf = save.shelf || [];
  if (shelfState.sel >= save.shelf.length) shelfState.sel = -1;
  el0.innerHTML = '';
  save.shelf.forEach((v, i)=>{
    const b = el('button', 'chip shelfv' + (i === shelfState.sel ? ' on' : ''), '声' + (i + 1));
    b.addEventListener('click', ()=>{ shelfDisarm(); shelfState.sel = i; Object.assign(Shop.voice, cloneVoice(v)); changed(true); renderShelf(); });
    el0.appendChild(b);
  });
  const add = el('button', 'chip', save.shelf.length >= SHELF_MAX ? '棚がいっぱい' : '＋ 棚にしまう');
  add.disabled = save.shelf.length >= SHELF_MAX;
  add.addEventListener('click', ()=>{ shelfDisarm(); save.shelf.push(cloneVoice(Shop.voice)); shelfState.sel = save.shelf.length - 1; persist(); renderShelf(); Sound.sfx.tap(); toast('声' + save.shelf.length + 'としてしまった'); });
  el0.appendChild(add);
  if (shelfState.sel >= 0){
    const del = el('button', 'chip del' + (shelfState.del ? ' armed' : ''), shelfState.del ? 'もう一度で捨てる' : '声' + (shelfState.sel + 1) + 'を捨てる');
    del.addEventListener('click', ()=>{
      Sound.sfx.tap();
      if (!shelfState.del){ shelfState.del = setTimeout(()=>{ shelfState.del = 0; renderShelf(); }, 2500); renderShelf(); return; }
      shelfDisarm(); save.shelf.splice(shelfState.sel, 1); shelfState.sel = -1; persist(); renderShelf();
    });
    el0.appendChild(del);
  }
}
function shelfReset(){ shelfDisarm(); shelfState.sel = -1; }
function goFreeShop(){ shelfReset(); goShop(FREE_BIRD); }

/* ---- 鳥の返事：呼びかけた旋律を、鳥ごとの癖で崩す ----
   音は音階の段（0〜13）で扱う。位置と長さは16分の刻み。 */
const rnd = ()=>Math.random(), chance = p=>Math.random() < p;
const REPLY = {
  hoshi:ns=>ns.map(n=>({...n, s:n.s - n.s%2, len:Math.max(2, n.len + n.len%2)})),                       // 8分にならして、まっすぐ返す
  minato:ns=>ns.map(n=>({...n, s:n.s + Free.beats*2})),                                                   // 輪唱：半小節ぶん（拍子の半分×2拍）遅れて追いかける
  sumire:ns=>ns.flatMap(n=>{ const h = Math.max(1, Math.floor(n.len/2));                                   // かっこう：一音ごとに、3度下のこだま
    return n.len >= 2 ? [{...n, len:h}, {...n, s:n.s + h, len:n.len - h, d:n.d - 2}] : [n, {...n, s:n.s + 1, d:n.d - 2}]; }),
  kinako:ns=>{ const o = [];                                                                               // 跳んだ所を、順に歩いて埋める
    ns.forEach((n, i)=>{ const nx = ns[i + 1]; if (!nx || Math.abs(nx.d - n.d) < 3 || nx.s - n.s < 2){ o.push(n); return; }
      const gap = nx.s - n.s, st = Math.sign(nx.d - n.d), k = Math.min(Math.abs(nx.d - n.d) - 1, gap - 1, 3), w = Math.max(1, Math.floor(gap/(k + 1)));
      o.push({...n, len:w}); for (let j = 1; j <= k; j++) o.push({s:n.s + j*w, len:w, d:n.d + st*j}); });
    return o; },
  ame:ns=>{ const c = ns[0].d; return ns.map(n=>({...n, d:2*c - n.d})); },                                // 上下を裏返す
  kurumi:ns=>ns.flatMap(n=>{ const m = {...n, d:chance(0.3) ? n.d + (n.d < 7 ? 7 : -7) : n.d};             // ときどきオクターブ跳ね、前打音を付ける
    return n.s > 0 && chance(0.5) ? [{s:n.s - 1, len:1, d:m.d + 1}, m] : [m]; }),
  momo:ns=>ns.flatMap(n=>n.len < 3 ? [n] : Array.from({length:n.len}, (_, j)=>({s:n.s + j, len:1, d:n.d + (j%2)}))),   // 長い音をトリルに
  tsuki:ns=>ns.map(n=>({...n, d:n.d + 2})),                                                                // 3度上で重ねる
  sora:ns=>ns.map(n=>({...n, s:Free.steps - n.s - n.len, d:n.d + (chance(0.35) ? (chance(0.5) ? 1 : -1) : 0)})),   // 後ろから歌い、ところどころ変える
};
function makeReply(id, notes){
  const N = Free.steps, top = Free.keys.length - 1;
  let ns = notes.map(n=>({s:n.s, len:n.len, d:Math.max(0, Free.keys.indexOf(n.m))}));
  ns = (REPLY[id] || (x=>x))(ns);
  // どの鳥も少し気まぐれ：ところどころ1段ずらす
  if (id !== 'sora' && id !== 'ame') ns = ns.map(n=>chance(0.18) ? {...n, d:n.d + (rnd() < 0.5 ? 1 : -1)} : n);
  const seen = new Set();
  return ns.map(n=>{ const s = ((n.s%N) + N)%N; let d = n.d; while (d > top) d -= 7; while (d < 0) d += 7;
      return {s, len:clamp(n.len, 1, N - s), m:Free.keys[d]}; })
    .filter(n=>{ const k = n.s + ':' + n.m; if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b)=>a.s - b.s || a.m - b.m);
}

/* ---- 記録：曲ごとに、鳥ごとの旋律 ---- */
function freeData(){ const d = save.free = save.free || {}; d.sets = d.sets || {}; if (d.tick === undefined) d.tick = true; return d; }
function freeTrack(id){ const d = freeData(), k = Free.src.song, set = d.sets[k] = d.sets[k] || {}; return set[id] = set[id] || {notes:[], mute:false}; }
const freeSongs = ()=>BIRDS.filter((b, i)=>i === 0 || save.joined[b.id]);
const freeCast = ()=>[FREE_BIRD, ...BIRDS.filter(b=>save.joined[b.id])];   // 重ねる鳥：群れの鳥と、メカバード
const castVoice = b=>b.free ? freeVoice() : b.voice;
const castDeck = b=>b.free ? 'mecha' : 'bird';
const castObj = b=>b.free ? stage.mecha : birdObj(b);
const castOf = id=>freeCast().find(b=>b.id === id) || FREE_BIRD;

/* ---- 曲から：音階・テンポ・拍子・輪の長さ ---- */
function freeUse(b){
  const song = SONGS[b.song], spb = 60/song.bpm, ch = parseChord(song.acc.end);
  const minor = ch.pcs.includes((ch.root + 3)%12) && !ch.pcs.includes((ch.root + 4)%12);
  const iv = minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11], lo = 60 + ch.root;
  let bars = Math.max(1, Math.round(parsePhrase(song.phrases[0], song).beats/song.beats));
  while (bars*song.beats*spb < 4) bars *= 2;
  while (bars > 1 && bars*song.beats*spb > 10) bars = Math.ceil(bars/2);
  Object.assign(Free, {src:b, spb, sd:spb/4, beats:song.beats, bars, steps:bars*song.beats*4, minor,
    keys:[0, 1].flatMap(o=>iv.map(i=>lo + o*12 + i))});
  Free.reply = null; freeData().src = b.song; persist();
}

/* ---- 画面 ---- */
function goFree(){
  if (Play.on) stopPlay(); freeStop(); Sound.stopAll(); hearGen++;
  const list = freeSongs(), d = freeData();
  freeUse(list.find(b=>b.song === d.src) || list[0]);
  if (!freeCast().some(b=>b.id === Free.sel)) Free.sel = 'free';
  show('free'); Music.scene('play');   // BGM は止める（重ねた歌と混ざるので）
  renderFree(); settle(null); faceMecha(false);
  fitToDock('free', flockView({at:0.6, hw:1.3, hv:0.42, cx:0.05, cy:0.1, sway:0.04}));
}
function renderFree(){
  const song = SONGS[Free.src.song];
  $('freeSub').textContent = KEY_JA[Free.keys[0]%12] + (Free.minor ? '短調' : '長調') + '・' + song.beats + '拍子・♩=' + song.bpm + '・' + Free.bars + '小節';
  const list = $('freeSongs'); list.innerHTML = '';
  for (const b of freeSongs()){
    const c = el('button', 'chip' + (b === Free.src ? ' on' : ''), SONGS[b.song].title);
    c.style.setProperty('--c', b.color);
    c.addEventListener('click', ()=>{ if (b === Free.src) return; Sound.sfx.tap(); freeStop(); freeUse(b); renderFree(); });
    list.appendChild(c);
  }
  const pad = $('freeKeys'); pad.innerHTML = '';
  for (const i of [7, 8, 9, 10, 11, 12, 13, 0, 1, 2, 3, 4, 5, 6]){   // 上の段が高いオクターブ
    const m = Free.keys[i], k = el('div', 'fkey' + (i >= 7 ? ' hi' : ''), KEY_NAME[m%12]); k.dataset.i = i; pad.appendChild(k);
  }
  const bar = $('freeBeats'); bar.innerHTML = '';
  for (let j = 0; j < Free.bars*Free.beats; j++) bar.appendChild(el('i', j%Free.beats ? '' : 'bar'));
  renderCast(); renderTransport();
}
function renderTransport(){
  $('btnFreeGo').textContent = Free.playing ? '■ とめる' : '▶ 流す';
  const on = freeData().tick; $('btnFreeTick').textContent = 'METRONOME ' + (on ? 'ON' : 'OFF'); $('btnFreeTick').classList.toggle('off', !on);
}
function renderCast(){
  const box = $('freeCast'); box.innerHTML = '';
  for (const b of freeCast()){
    const tr = freeTrack(b.id), c = el('button', 'fcard' + (b.id === Free.sel ? ' on' : '') + (tr.mute ? ' mute' : '') + (Free.arm === b.id ? ' arm' : ''));
    c.style.setProperty('--c', b.color);
    c.appendChild(el('b', '', b.en || b.name));
    c.appendChild(el('span', '', Free.arm === b.id ? '●' : Free.reply && Free.reply.id === b.id ? '返事' : tr.mute ? '休み' : tr.notes.length ? tr.notes.length + '音' : '—'));
    c.addEventListener('click', ()=>{ if (Free.sel === b.id) return; Sound.sfx.tap(); if (Free.arm) freeDisarm(); Free.reply = null; Free.sel = b.id; Free.forget = 0; renderCast(); });
    box.appendChild(c);
  }
  const b = castOf(Free.sel), tr = freeTrack(b.id), acts = $('freeActs'); acts.innerHTML = '';
  const act = (label, fn, cls)=>{ const x = el('button', 'pill sm' + (cls ? ' ' + cls : ''), label); x.addEventListener('click', ()=>{ Sound.sfx.tap(); fn(); }); acts.appendChild(x); return x; };
  const rp = Free.reply && Free.reply.id === b.id ? Free.reply : null;
  if (Free.arm) act('やめる', ()=>freeDisarm(), 'rec');
  else if (b.free) act('● 覚えさせる', ()=>freeArm(b.id), 'rec');
  else if (!rp) act('● 呼びかける', ()=>freeArm(b.id, true), 'rec');
  else {
    act('残す', ()=>{ tr.notes = rp.notes; tr.mute = false; Free.reply = null; persist(); renderCast(); }, 'main');
    act('別の返事', ()=>{ rp.notes = makeReply(b.id, rp.src); renderRoll(); });
    act('やめる', ()=>{ Free.reply = null; renderCast(); });
  }
  act(tr.mute ? '鳴かせる' : '休ませる', ()=>{ tr.mute = !tr.mute; persist(); renderCast(); });
  const fg = act(Free.forget ? 'もう一度で忘れる' : '忘れさせる', ()=>{
    if (!Free.forget){ Free.forget = setTimeout(()=>{ Free.forget = 0; renderCast(); }, 2500); renderCast(); return; }
    clearTimeout(Free.forget); Free.forget = 0; tr.notes = []; persist(); renderCast();
  });
  fg.disabled = !tr.notes.length;
  if (b.free) act('声を作る', ()=>{ freeStop(); goFreeShop(); });
  if (rp) for (const x of acts.querySelectorAll('.pill')) if (['休ませる', '鳴かせる', '忘れさせる', 'もう一度で忘れる'].includes(x.textContent)) x.remove();
  renderRoll();
}
// 選んだ鳥が覚えている旋律（輪の中の位置と高さ）
function renderRoll(){
  const roll = $('freeRoll'), b = castOf(Free.sel); roll.innerHTML = ''; roll.style.setProperty('--c', b.color);
  const rp = Free.reply && Free.reply.id === b.id ? Free.reply : null;
  for (const n of rp ? rp.notes : freeTrack(b.id).notes){
    const i = Free.keys.indexOf(n.m), d = el('i');
    d.style.left = (n.s/Free.steps*100) + '%'; d.style.width = (n.len/Free.steps*100) + '%';
    d.style.bottom = (Math.max(0, i)/13*82) + '%'; roll.appendChild(d);
  }
}
// 輪のどこにいるか
function drawHead(){
  const h = $('freeHead'), box = $('freeLoop');
  if (!Free.playing){ h.style.opacity = 0; box.classList.remove('rec', 'wait'); return; }
  const c = (Sound.heard() - Free.t0)/Free.sd, k = Math.floor(c/Free.steps), x = c < 0 ? 0 : (c/Free.steps - k);
  h.style.opacity = 1; h.style.left = (x*100) + '%';
  box.classList.toggle('rec', Free.arm != null && k === Free.recK); box.classList.toggle('wait', Free.arm != null && k < Free.recK);
}

/* ---- 流す（16分ずつ先読みして鳴らす） ---- */
function freeStart(countIn){
  if (Free.playing) return; Sound.init();
  const pre = countIn ? Free.beats*4 : 0;
  Free.playing = true; Free.cur = -pre; Free.t0 = Sound.now() + 0.12 + pre*Free.sd;
  renderTransport();
}
function freeTick(){
  if (!Free.playing) return;
  const now = Sound.now(), lim = now + 0.25, tick = freeData().tick, cast = freeCast();
  while (Free.t0 + Free.cur*Free.sd < lim){
    const c = Free.cur, t = Free.t0 + c*Free.sd, s = ((c%Free.steps) + Free.steps)%Free.steps, k = Math.floor(c/Free.steps);
    if (s%4 === 0 && (tick || c < 0)) Sound.sfx.tick(t, (s/4)%Free.beats === 0);
    if (c >= 0) for (const b of cast){
      const tr = freeTrack(b.id), rp = Free.reply && Free.reply.id === b.id ? Free.reply : null;
      if ((tr.mute && !rp) || (Free.arm === b.id && k === Free.recK)) continue;
      for (const n of rp ? rp.notes : tr.notes) if (n.s === s){
        const e = t + n.len*Free.sd*0.92, v = Sound.start(castDeck(b), castVoice(b), n.m, t, FREE_VEL);
        Sound.stop(v, e); singAt(castObj(b), t, e);
      }
    }
    Free.cur++;
  }
  if (Free.arm && Free.recK != null && now >= Free.t0 + (Free.recK + 1)*Free.steps*Free.sd) freeCommit();
}
function freeStop(){
  for (const k of [...Free.live.keys()]) freeUp(k);
  freeDisarm(true);
  if (!Free.playing) return;
  Free.playing = false; Sound.stopAll();
  for (const b of freeCast()) clearSing(castObj(b));
  if (screen === 'free') renderTransport();
}

/* ---- 覚えさせる：次の輪の頭から1周 ---- */
function freeArm(id, call){
  Free.arm = id; Free.call = !!call; Free.reply = null; Free.rec = [];
  if (!Free.playing){ freeStart(true); Free.recK = 0; }
  else Free.recK = Math.floor((Sound.now() - Free.t0)/Free.sd/Free.steps) + 1;
  renderCast();
}
function freeDisarm(quiet){ if (!Free.arm) return; Free.arm = null; Free.call = false; Free.recK = null; Free.rec = []; if (!quiet) renderCast(); }
function freeRecNote(n, tEnd){
  if (!Free.arm || Free.recK == null || n.sel !== Free.arm) return;
  const r0 = Free.t0 + Free.recK*Free.steps*Free.sd, rel = (n.t - r0)/Free.sd;
  if (rel < -0.5 || rel >= Free.steps - 0.5) return;
  const s = Math.max(0, Math.round(rel));
  Free.rec.push({s, len:clamp(Math.round((tEnd - n.t)/Free.sd), 1, Free.steps - s), m:n.m});
}
function freeCommit(){
  const id = Free.arm, end = Free.t0 + (Free.recK + 1)*Free.steps*Free.sd;
  for (const n of Free.live.values()) { freeRecNote(n, Math.min(Sound.now(), end)); n.done = true; }   // 押したままの音は、輪の終わりまでで入れる
  const seen = new Set(), notes = Free.rec.filter(n=>{ const k = n.s + ':' + n.m; if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b)=>a.s - b.s || a.m - b.m);
  const call = Free.call; Free.arm = null; Free.call = false; Free.recK = null; Free.rec = [];
  if (call){ if (notes.length) Free.reply = {id, src:notes, notes:makeReply(id, notes)}; }   // 呼びかけ：次の輪から鳥が返す
  else if (notes.length){ freeTrack(id).notes = notes; persist(); }   // 何も弾かなかったら、前の旋律のまま
  renderCast();
}

/* ---- 押す・離す（選んだ鳥の声で鳴る。指ごとに別の音） ---- */
function freeDown(key, i){
  const m = Free.keys[i]; if (m == null) return;
  if (Free.live.has(key)) freeUp(key);
  const b = Free.arm && Free.call ? FREE_BIRD : castOf(Free.sel), ob = castObj(b), t = Sound.now() + 0.004;   // 呼びかけはメカバードの声
  const v = Sound.start(castDeck(b), castVoice(b), m, t, FREE_VEL);
  Free.live.set(key, {v, m, t, i, b, ob, sel:Free.sel}); if (ob) ob.holdSing = true;
  const k = $('freeKeys').querySelector('[data-i="' + i + '"]'); if (k) k.classList.add('down');
}
function freeUp(key){
  const n = Free.live.get(key); if (!n) return; Free.live.delete(key);
  const t = Sound.now(); Sound.stop(n.v);
  if (!n.done) freeRecNote(n, t);
  if (n.ob && ![...Free.live.values()].some(x=>x.ob === n.ob)){ n.ob.holdSing = false; n.ob.singUntil = Sound.heard() + 0.3; }
  if (![...Free.live.values()].some(x=>x.i === n.i)){ const k = $('freeKeys').querySelector('[data-i="' + n.i + '"]'); if (k) k.classList.remove('down'); }
}
function bindFreePad(){
  const pad = $('freeKeys');
  const idx = e=>{ const k = document.elementFromPoint(e.clientX, e.clientY); return k && k.classList.contains('fkey') ? +k.dataset.i : null; };
  pad.addEventListener('pointerdown', e=>{ e.preventDefault(); Sound.init(); const i = idx(e); if (i == null) return; try { pad.setPointerCapture(e.pointerId); } catch (x) {} freeDown('p' + e.pointerId, i); });
  pad.addEventListener('pointermove', e=>{ const n = Free.live.get('p' + e.pointerId); if (!n) return; const i = idx(e); if (i != null && i !== n.i) freeDown('p' + e.pointerId, i); });
  for (const ev of ['pointerup', 'pointercancel']) pad.addEventListener(ev, e=>freeUp('p' + e.pointerId));
  // キーボード：下の段 A S D F G H J、上の段 Q W E R T Y U
  const KB = 'asdfghjqwertyu';
  addEventListener('keydown', e=>{ if (screen !== 'free' || e.repeat) return; const i = KB.indexOf(e.key.toLowerCase()); if (i >= 0){ Sound.init(); freeDown('k' + e.key.toLowerCase(), i); } });
  addEventListener('keyup', e=>{ if (screen === 'free') freeUp('k' + e.key.toLowerCase()); });
  setInterval(freeTick, 40);
  (function loop(){ if (screen === 'free') drawHead(); requestAnimationFrame(loop); })();
}
