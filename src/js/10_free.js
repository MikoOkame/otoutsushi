/* =====================================================================
   10. 自由に弾く
   工房で作った声を「声の棚」にしまい、群れの鳥の曲（伴奏と、鳥の呼び）に合わせて自由に弾く。判定も点もない。
   押せる高さは、その曲の旋律に出てくる高さだけ（曲の調の音なので、どこを押しても外れない）。
   弾いたものは MIDI に書き出せる（16分にクオンタイズ。強さは 100 に固定。乱数は使わない）。
   ===================================================================== */
const Free = {on:false, bird:null, voice:null, t0:0, spb:0.5, st:null, live:new Map(), rec:[], keys:[]};
const freeVoice = ()=>myVoice(FREE_BIRD);

/* ---- 声の棚（工房の自由モード） ---- */
function renderShelf(){
  const el0 = $('shelf'); if (!el0) return; save.shelf = save.shelf || [];
  el0.innerHTML = '';
  save.shelf.forEach((v, i)=>{
    const b = el('button', 'chip shelfv', '声' + (i + 1));
    b.addEventListener('click', ()=>{ Object.assign(Shop.voice, cloneVoice(v)); changed(true); });
    b.addEventListener('contextmenu', e=>{ e.preventDefault(); save.shelf.splice(i, 1); persist(); renderShelf(); });
    el0.appendChild(b);
  });
  const add = el('button', 'chip', save.shelf.length >= SHELF_MAX ? '棚がいっぱい' : '＋ 棚にしまう');
  add.disabled = save.shelf.length >= SHELF_MAX;
  add.addEventListener('click', ()=>{ save.shelf.push(cloneVoice(Shop.voice)); persist(); renderShelf(); Sound.sfx.tap(); toast('声' + save.shelf.length + 'としてしまった'); });
  el0.appendChild(add);
}
function goFreeShop(){ goShop(FREE_BIRD); }

/* ---- 弾く画面 ---- */
const freeSongs = ()=>BIRDS.filter((b, i)=>i === 0 || save.joined[b.id]);
function goFree(){
  if (Play.on) stopPlay(); freeStop(); Sound.stopAll(); hearGen++;
  Free.voice = cloneVoice(freeVoice());
  if (!Free.bird || !freeSongs().includes(Free.bird)) Free.bird = freeSongs()[0];
  show('free'); setBand(0.42); Music.scene('shop');
  setView({band:0.42, at:0.6, hw:0.9, hv:0.32, cx:0, cy:0.14, sway:0.02});
  renderFree(); settle(Free.bird);
}
function renderFree(){
  const list = $('freeSongs'); list.innerHTML = '';
  for (const b of freeSongs()){
    const c = el('button', 'chip' + (b === Free.bird ? ' on' : ''), SONGS[b.song].title);
    c.style.setProperty('--c', b.color);
    c.addEventListener('click', ()=>{ if (Free.on) return; Free.bird = b; Sound.sfx.tap(); renderFree(); settle(b); });
    list.appendChild(c);
  }
  // 押せる高さ：旋律に出てくる高さ（埋めの音もふくむ）
  const st = buildStage(Free.bird, {callOnly:true});
  Free.keys = [...new Set(st.groups.flatMap(g=>g.notes.concat(g.fills).map(n=>n.midi)))].sort((a, b)=>a - b);
  const pad = $('freeKeys'); pad.innerHTML = '';
  Free.keys.forEach((m, i)=>{ const k = el('div', 'fkey' + (isBlack(m) ? ' blk' : ''), KEY_NAME[m%12]); k.dataset.i = i; pad.appendChild(k); });
  $('btnFreeGo').textContent = Free.on ? '■ とめる' : '▶ 曲を流す';
  $('btnFreeSave').disabled = !Free.rec.length;
  freeRecLine();
}
// 記録の範囲：▶ を押してから、■ か曲の終わりまで。次に ▶ を押すと消える
function freeRecLine(){
  const r = Free.rec, n = r.length, sec = n ? Math.round(Math.max(...r.map(x=>x.b + x.len))*Free.spb) : 0;
  $('freeRec').textContent = Free.on ? '● 記録中　' + n + '音' : n ? '記録 ' + n + '音・' + Math.floor(sec/60) + ':' + String(sec%60).padStart(2, '0') : '';
}
function freeStart(){
  const b = Free.bird, st = buildStage(b, {callOnly:true}); Free.st = st; Free.spb = st.spb; Free.rec = []; Free.on = true;
  Free.t0 = Sound.now() + 0.6;
  const tOfF = x=>Free.t0 + x*st.spb;
  // 鳥の呼びだけを歌う。返しの間は、伴奏の上で自由に
  for (const g of st.groups) if (g.role === 'call'){
    Sound.at(tOfF(g.b0) - 0.08, ()=>{ if (Free.on) Sound.phrase('bird', b.voice, g.notes.map(n=>({midi:n.midi, t:tOfF(n.b)})), tOfF(g.bEnd), g.vel); });
    singAt(stage.forest, tOfF(g.b0), tOfF(g.bEnd));
  }
  Music.playAcc(st, Free.t0);
  const end = (st.totalBeats + st.outroBeats)*st.spb + 0.8;
  clearTimeout(Free.endT); Free.endT = setTimeout(()=>{ if (Free.on) { freeStop(); renderFree(); } }, (Free.t0 - Sound.now() + end)*1000);
  renderFree();
}
function freeStop(){
  if (!Free.on) return; Free.on = false; clearTimeout(Free.endT);
  for (const [k, n] of Free.live) freeUp(k); Free.live.clear();
  Music.stop(0.3); Sound.stopAll(); clearSing(stage.forest);
}
// 押す・離す（指ごとに別の声。和音も鳴らせる）
function freeDown(key, i){
  const m = Free.keys[i]; if (m == null) return;
  if (Free.live.has(key)) freeUp(key);
  const t = Sound.now() + 0.004, v = Sound.start('mecha', Free.voice, m, t, 100);
  Free.live.set(key, {v, m, t, i}); stage.mecha.holdSing = true;
  $('freeKeys').children[i].classList.add('down');
}
function freeUp(key){
  const n = Free.live.get(key); if (!n) return; Free.live.delete(key);
  const t = Sound.now(); Sound.stop(n.v);
  if (Free.on && n.t >= Free.t0) Free.rec.push({b:(n.t - Free.t0)/Free.spb, len:(t - n.t)/Free.spb, m:n.m});
  if (!Free.live.size){ stage.mecha.holdSing = false; stage.mecha.singUntil = Sound.heard() + 0.3; }
  const k = $('freeKeys').children[n.i]; if (k && ![...Free.live.values()].some(x=>x.i === n.i)) k.classList.remove('down');
  $('btnFreeSave').disabled = !Free.rec.length; freeRecLine();
}
function bindFreePad(){
  const pad = $('freeKeys');
  const idx = e=>{ const k = document.elementFromPoint(e.clientX, e.clientY); return k && k.classList.contains('fkey') ? +k.dataset.i : null; };
  pad.addEventListener('pointerdown', e=>{ e.preventDefault(); Sound.init(); const i = idx(e); if (i == null) return; try { pad.setPointerCapture(e.pointerId); } catch (x) {} freeDown('p' + e.pointerId, i); });
  pad.addEventListener('pointermove', e=>{ const n = Free.live.get('p' + e.pointerId); if (!n) return; const i = idx(e); if (i != null && i !== n.i) freeDown('p' + e.pointerId, i); });
  for (const ev of ['pointerup', 'pointercancel']) pad.addEventListener(ev, e=>freeUp('p' + e.pointerId));
  // キーボード：A S D F G H J K L ; の順に低い方から
  const KB = 'asdfghjkl;';
  addEventListener('keydown', e=>{ if (screen !== 'free' || e.repeat) return; const i = KB.indexOf(e.key.toLowerCase()); if (i >= 0 && i < Free.keys.length){ Sound.init(); freeDown('k' + e.key, i); } });
  addEventListener('keyup', e=>{ if (screen === 'free') freeUp('k' + e.key); });
}

/* ---- MIDI に書き出す（SMF 形式0、4分音符＝480、16分にクオンタイズ） ---- */
function freeMidi(){
  const PPQ = 480, Q = PPQ/4, song = Free.st.song, vlq = n=>{ const b = [n & 127]; while ((n >>= 7)) b.unshift((n & 127) | 128); return b; };
  const ev = [];
  for (const r of Free.rec){
    const on = Math.max(0, Math.round(r.b*PPQ/Q)*Q), len = Math.max(Q, Math.round(r.len*PPQ/Q)*Q);
    ev.push([on, 1, 0x90, r.m, 100], [on + len, 0, 0x80, r.m, 0]);
  }
  ev.sort((a, b)=>a[0] - b[0] || a[1] - b[1]);
  const tempo = Math.round(60e6/song.bpm), den = 2;   // 4分音符を1拍とする拍子（2/4・3/4・4/4）
  const tr = [0, 0xFF, 0x51, 3, tempo >> 16 & 255, tempo >> 8 & 255, tempo & 255, 0, 0xFF, 0x58, 4, song.beats, den, 24, 8];
  const name = [...new TextEncoder().encode('MechaBird ' + Free.bird.song)];
  tr.push(0, 0xFF, 0x03, ...vlq(name.length), ...name);
  let last = 0; for (const [t, , st, m, v] of ev){ tr.push(...vlq(t - last), st, m, v); last = t; }
  tr.push(0, 0xFF, 0x2F, 0);
  const u32 = n=>[n >>> 24 & 255, n >>> 16 & 255, n >>> 8 & 255, n & 255];
  return new Uint8Array([0x4D, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, PPQ >> 8, PPQ & 255, 0x4D, 0x54, 0x72, 0x6B, ...u32(tr.length), ...tr]);
}
// 無圧縮の zip に1ファイルだけ入れる（アーティファクトの中では .mid を直に渡せないため）
function zipOne(name, data){
  let c, crc = ~0; for (const b of data){ c = (crc ^ b) & 255; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; } crc = ~crc >>> 0;
  const nm = new TextEncoder().encode(name), u16 = n=>[n & 255, n >> 8 & 255], u32 = n=>[n & 255, n >>> 8 & 255, n >>> 16 & 255, n >>> 24 & 255];
  const com = [...u16(20), 0, 0, 0, 0, 0, 0, 0x21, 0, ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(nm.length), 0, 0];
  const loc = [0x50, 0x4B, 3, 4, ...com, ...nm], cen = [0x50, 0x4B, 1, 2, ...u16(20), ...com, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...nm];
  const end = [0x50, 0x4B, 5, 6, 0, 0, 0, 0, 1, 0, 1, 0, ...u32(cen.length), ...u32(loc.length + data.length), 0, 0];
  return new Uint8Array([...loc, ...data, ...cen, ...end]);
}
async function freeSave(){
  if (!Free.rec.length) return;
  const name = 'otoutsushi_' + Free.bird.song, mid = freeMidi();
  const dl = window.claude && window.claude.use ? await window.claude.use('downloads').catch(()=>null) : null;
  if (dl){
    try { await dl.save({filename:name + '.zip', data:new Blob([zipOne(name + '.mid', mid)], {type:'application/zip'})}); }
    catch (e) { if (e && e.code !== 'declined') toast('書き出せなかった'); }
    return;
  }
  const url = URL.createObjectURL(new Blob([mid], {type:'audio/midi'})), a = document.createElement('a');
  a.href = url; a.download = name + '.mid'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url), 4000);
}
