/* =====================================================================
   9. 画面の流れ：タイトル → 森 → 出会い → 声の工房 → 鳴き交わし → 結果
   ===================================================================== */
const stage = {mecha:null, birds:{}, forest:null, cur:null};
let screen = '';
const SCREENS = ['title', 'forest', 'meet', 'shop', 'play', 'result', 'free'];
function show(id){
  for (const s of SCREENS) $(s).classList.toggle('on', s === id);
  if (screen !== id) { $('toast').classList.remove('on'); clearTimeout(toastT); }
  screen = id;
}
function setBand(band){ $('app').style.setProperty('--band', (band*100).toFixed(1) + '%'); }
// 下の台の高さに合わせて、上の帯にカメラを合わせる
function fitToDock(id, v){
  requestAnimationFrame(()=>{ const d = $(id).querySelector('.dock'); const top = d ? d.getBoundingClientRect().top : innerHeight; setView({...v, band:clamp(top/innerHeight, 0.25, 1)}); });
}
let toastT = 0;
function toast(msg, ms){ const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(()=>t.classList.remove('on'), ms || 1900); }

/* ---- 鳥の配置 ---- */
function birdObj(b){ if (!stage.birds[b.id]) { const o = makeBird(b.tex, false); o.visible = false; stage.birds[b.id] = o; } return stage.birds[b.id]; }
const flockSeatOf = b=>FLOCK_SEATS[Math.max(0, BIRDS.filter(x=>save.joined[x.id]).indexOf(b))%FLOCK_SEATS.length];
function flockSeat(b){ const s = flockSeatOf(b); return s.back ? backSeatAt(s.x) : seatAt(s.x, s.z); }
// 森とタイトルの絵：群れが増えたら、座っている鳥が全部入るように広げる（うしろの枝に座ったら、上にも広げる）
function flockView(v){
  let mx = 0, back = false;
  for (const b of BIRDS) if (save.joined[b.id]){ const s = flockSeatOf(b); mx = Math.max(mx, Math.abs(s.x)); back = back || !!s.back; }
  return {...v, hw:Math.max(v.hw, mx + 0.25), ...(back ? {cy:v.cy + 0.16, hv:v.hv + 0.16} : {})};
}
const OFF_LEFT = new V3(-3.6, 1.1, -0.6);
function settle(cur, onArrive){
  stage.cur = cur;
  for (const b of BIRDS){
    const joined = !!save.joined[b.id], o = stage.birds[b.id];
    if (b === cur){
      const ob = birdObj(b), dest = seatAt(SEAT.forest.x, SEAT.forest.z);
      if (!ob.visible){ ob.visible = true; placeBird(ob, OFF_LEFT, FACE_RIGHT); flyTo(ob, dest, FACE_RIGHT, 1.5, onArrive); }
      else if (ob.pos.distanceTo(dest) > 0.01 || ob.flight){ flyTo(ob, dest, FACE_RIGHT, 1.0, onArrive); }
      else { turnTo(ob, FACE_RIGHT); if (onArrive) setTimeout(onArrive, 200); }
    } else if (joined){
      const ob = birdObj(b), dest = flockSeat(b), face = dest.x > 0 ? -0.5 : 0.5;
      if (!ob.visible){ ob.visible = true; placeBird(ob, dest, face); }
      else if (ob.pos.distanceTo(dest) > 0.01 && !(ob.flight && ob.flight.dest.distanceTo(dest) < 0.01)) flyTo(ob, dest, face, 1.1);
    } else if (o && o.visible){
      flyTo(o, OFF_LEFT, -Math.PI*0.75, 1.3, ()=>{ o.visible = false; });
    }
  }
  stage.forest = cur ? stage.birds[cur.id] : null;
}

/* ---- タイトル ---- */
function goTitle(){
  if (Play.on) stopPlay(); Sound.stopAll();
  show('title'); setBand(1); Music.scene('title');
  setView(flockView({band:1, at:0.64, hw:1.3, hv:0.5, cx:0.1, cy:0.12, sway:0.1}));
  settle(null); faceMecha(false);
}

/* ---- 森（鳥をえらぶ） ---- */
const SHORT = {twinkle:'フランス民謡', torisashi:'モーツァルト《魔笛》より',
  kaeru:'ドイツ民謡', kakkou:'ドイツ民謡', yorokobi:'ベートーヴェン 交響曲第9番より', unmei:'ベートーヴェン 交響曲第5番より', haru:'ヴィヴァルディ《四季》より', canon:'パッヘルベル', minuet:'ペツォールト'};
// 一覧の鳥の印：鳥の形の影絵を、その鳥の色で（丸に頭文字はやめた。2026-12-17）
const birdIcon = col=>`<svg viewBox="0 0 40 30" aria-hidden="true"><path d="M3 19.5L11.5 16.5C12 11.5 15.5 8 20.5 8C21.5 4.6 24.5 3 27.5 3.4C30.4 3.8 32 5.8 32.2 8L36 9.2L32 10.6C32.5 16.5 28.5 22 21.5 22.6C17 23 13.5 21.5 11.5 20Z" fill="${col}"/>`
  + `<path d="M14.5 15C17.5 12.5 22 12.5 25.5 15" fill="none" stroke="#3f3134" stroke-width="1.3"/><circle cx="28.3" cy="7.3" r="1" fill="#3f3134"/>`
  + `<path d="M19.5 22.4V26.6M23.5 22V26.6" stroke="${col}" stroke-width="1.2"/></svg>`;
function renderForest(){
  const list = $('birdList'); list.innerHTML = '';
  BIRDS.forEach((b, i)=>{
    const open = isOpen(i), song = SONGS[b.song], best = save.best[b.id] || 0, joined = !!save.joined[b.id];
    const st = joined ? '仲間<br>' + stars(best) : save.matched[b.id] ? '声○' : '';
    const btn = el('button', 'bird');
    btn.disabled = !open; btn.style.animationDelay = (0.06 + i*0.07) + 's'; if (open) btn.style.setProperty('--c', b.color);
    btn.innerHTML = `<div class="ico">${birdIcon(open ? b.color : '#6f5e60')}</div>
      <div class="txt"><div class="nm">${open ? b.en : '？？？'}</div><div class="sg">${open ? song.title + '　' + SHORT[b.song] : '前の鳥が群れに入ると、会える'}</div></div><div class="st">${st}</div>`;
    btn.addEventListener('click', ()=>{ Sound.sfx.tap(); goMeet(b); });
    list.appendChild(btn);
  });
  // 鳥が八羽あるので、一覧は台の中で流れる。まだ群れにいない、会える鳥のうち最初の一羽が見えるところまで送る
  const next = BIRDS.findIndex((b, i)=>isOpen(i) && !save.joined[b.id]), card = list.children[next < 0 ? 0 : next];
  if (card) requestAnimationFrame(()=>{ list.scrollTop = Math.max(0, card.offsetTop - list.offsetTop - (list.clientHeight - card.offsetHeight)/2); });   // 画面が出てから測る
  $('btnBgm').textContent = 'BGM ' + (save.bgm ? 'ON' : 'OFF');
  $('btnBgm').classList.toggle('off', !save.bgm); $('btnTick').classList.toggle('off', !save.tick);
  $('btnTick').textContent = 'METRONOME ' + (save.tick ? 'ON' : 'OFF');
}
const stars = r=>r >= 0.9 ? '★★★' : r >= 0.8 ? '★★☆' : r >= 0.7 ? '★☆☆' : '☆☆☆';
function goForest(){
  if (Play.on) stopPlay(); if (typeof freeStop === 'function') freeStop(); Sound.stopAll();
  renderForest(); show('forest'); Music.scene('forest');
  fitToDock('forest', flockView({at:0.6, hw:1.3, hv:0.42, cx:0.05, cy:0.1, sway:0.06}));
  settle(null); faceMecha(false);
}

/* ---- 出会い ---- */
let meetGen = 0;
function goMeet(b){
  Sound.init(); Sound.stopAll();
  const song = SONGS[b.song], my = ++meetGen;
  $('meetName').textContent = b.en; $('meetSong').textContent = song.title + '　／　' + SHORT[b.song];
  $('meetText').textContent = b.meet;
  show('meet'); setBand(0.7); Music.scene('meet');
  setView({band:0.7, at:0.58, hw:0.85, hv:0.34, cx:0, cy:0.16, sway:0.04});
  $('btnMeetGo').disabled = true; $('btnMeetListen').disabled = true;
  faceMecha(true);
  settle(b, ()=>{ if (my !== meetGen || screen !== 'meet') return; setTimeout(()=>{ if (my !== meetGen || screen !== 'meet') return; listenMeet(); }, 350); });
}
function listenMeet(){
  const b = stage.cur; save.heard[b.id] = true; persist();
  $('btnMeetListen').disabled = true;
  playCall('bird', b.voice, b, ()=>{ $('btnMeetListen').disabled = false; $('btnMeetGo').disabled = false; });
  setTimeout(()=>{ $('btnMeetGo').disabled = false; }, 900);
}

/* ---- 声の工房 ---- */
function goShop(bird){
  const b = bird || stage.cur; if (!b) return goForest();
  if (Play.on) stopPlay(); Sound.stopAll(); hearGen++;
  Shop.bird = b; Shop.voice = myVoice(b); Shop.heard = !!save.heard[b.id];
  if (!b.parts.includes(Shop.sel)) Shop.sel = b.parts[0];
  if (Shop.lastBird !== b.id) { Shop.sel = b.parts[b.parts.length - 1]; Shop.lastBird = b.id; }
  $('shopWho').textContent = b.free ? '好きな声を作る' : b.en + ' の声を写す';
  $('shop').classList.toggle('free', !!b.free); $('shop').classList.toggle('blind', !!b.blind); $('btnToPlay').textContent = b.free ? 'この声で弾く' : '鳴き交わしへ';
  if (b.free) renderShelf();
  const band = innerHeight < 760 ? 0.21 : 0.27;   // 背の低い画面では、工房の台を広く取る
  show('shop'); setBand(band); Music.scene('shop');
  setView({band, at:0.62, hw:0.9, hv:0.3, cx:0, cy:0.14, sway:0.025});
  settle(b.free ? null : b); faceMecha(!b.free);
  requestAnimationFrame(()=>{ buildCut(); buildTabs(); selectPart(Shop.sel, true); refreshSim(); coachShop(); });
}
function hearTarget(){ Shop.heard = true; save.heard[Shop.bird.id] = true; persist(); refreshPane(); refreshSim(); playCall('bird', Shop.bird.voice, Shop.bird); }
function hearMine(){ playCall('mecha', Shop.voice, Shop.bird); }

/* ---- 鳴き交わし ---- */
function goPlay(){
  const b = stage.cur; if (!b) return goForest();
  hearGen++;
  $('playName').textContent = b.en + ' と鳴き交わす'; $('playSong').textContent = SONGS[b.song].title;
  show('play'); setBand(0.33); Music.scene('play');
  setView({band:0.33, at:0.6, hw:0.9, hv:0.32, cx:0, cy:0.14, sway:0.008});
  // 鳴き交わしの間は、二羽とも少し客席（カメラ）のほうへ開く。斜めから映すカメラで、顔が前から見える
  turnTo(stage.forest, FACE_RIGHT - PLAY_OPEN); turnTo(stage.mecha, FACE_LEFT + PLAY_OPEN);
  requestAnimationFrame(()=>startPlay(b));
  if (!save.best[b.id]) setTimeout(()=>{ if (screen === 'play') { if (b === BIRDS[0]) toast('棒が線に来たら押し、棒の終わりで離す', 3200); }; }, 400);
}
function finishPlay(){
  const b = Play.bird, sc = scoreNow(); Play.on = false; Play.down.clear(); padState();
  const pass = sc.rate >= 0.7 - 1e-9;
  const prev = save.bestScore[b.id] || 0;
  const ex = {score:Play.score, maxCombo:Play.maxCombo, full:sc.counts.miss === 0 && sc.max > 0, best:prev > 0 && Play.score > prev};
  save.best[b.id] = Math.max(save.best[b.id] || 0, sc.rate);
  save.bestScore[b.id] = Math.max(save.bestScore[b.id] || 0, Play.score);
  save.bestCombo[b.id] = Math.max(save.bestCombo[b.id] || 0, Play.maxCombo);
  const first = pass && !save.joined[b.id];
  if (pass) save.joined[b.id] = true;
  persist();
  goResult(b, sc, pass, first, ex);
}

/* ---- 結果 ---- */
// 数を 0 から数え上げる
function countUp(e, to, ms, fmt){
  const t0 = performance.now(), my = (e._cu = (e._cu || 0) + 1);
  const step = ()=>{ if (e._cu !== my) return; const u = Math.min(1, (performance.now() - t0)/ms); e.textContent = fmt(Math.round(to*easeOut(u))); if (u < 1) requestAnimationFrame(step); };
  e.textContent = fmt(0); requestAnimationFrame(step);
}
function goResult(b, sc, pass, first, ex){
  $('resTitle').textContent = b.en + ' との鳴き交わし';
  faceMecha(false);
  countUp($('resPct'), pct(sc.rate), 900, v=>v + '%');
  countUp($('resScore'), ex.score, 1200, v=>v.toLocaleString('ja-JP'));
  $('resStars').innerHTML = [...stars(sc.rate)].map((c, i)=>`<i class="${c === '★' ? 'on' : ''}" style="animation-delay:${(0.55 + i*0.16).toFixed(2)}s">${c}</i>`).join('');
  $('resBadges').innerHTML = `<span class="badge">MAX COMBO <b>${ex.maxCombo}</b></span>` + (ex.full ? '<span class="badge fc">FULL COMBO</span>' : '') + (ex.best ? '<span class="badge nb">NEW RECORD</span>' : '');
  $('resCounts').innerHTML = ['perfect', 'good', 'ok', 'miss'].map(k=>`<div>${GRADE_LABEL[k]}<b>${sc.counts[k]}</b></div>`).join('');
  const n = BIRDS.filter(x=>save.joined[x.id]).length;
  $('resText').textContent = pass ? (first ? b.joined + '\n群れ：' + n + '羽' : '息の合った鳴き交わしだった。') : 'あと少し。';
  $('resTable').innerHTML = eventTable();
  $('resLog').open = false;
  const btns = $('resBtns'); btns.innerHTML = '';
  const add = (label, cls, fn)=>{ const x = el('button', 'pill ' + cls, label); x.addEventListener('click', ()=>{ Sound.sfx.tap(); fn(); }); btns.appendChild(x); };
  if (pass){ add('森へ', 'main', goForest); add('もう一度', 'sm', goPlay); }
  else { add('もう一度', 'main', goPlay); add('工房へ', 'sm', goShop); add('森へ', 'sm', goForest); }
  show('result'); Music.scene('result');
  fitToDock('result', {at:0.55, hw:0.95, hv:0.34, cx:0, cy:0.14, sway:0.05});
  if (pass){ Sound.sfx.join(); setTimeout(()=>{ react(stage.forest, 'cheer'); react(stage.mecha, 'cheer'); }, 250); }
  else { Sound.sfx.fail(); setTimeout(()=>{ react(stage.forest, 'tilt'); react(stage.mecha, 'startle'); }, 250); }
}
// メカバードの記録（イベントリストの形）：位置＝小節:拍:刻み、長さ＝拍:刻み（4分音符＝480）
function eventTable(){
  const st = Play.st, spb = st.spb, rows = [];
  const rel = b=>b - st.countIn, cls = gr=>gr === 'perfect' ? 'g' : gr === 'good' || gr === 'ok' ? 'w' : 'b';
  for (const g of st.groups){
    if (g.role !== 'resp') continue;
    g.notes.forEach((n, i)=>{
      const last = i === g.notes.length - 1, tgtGate = last ? g.bEnd - n.b : n.len;
      let pos = '—', gate = '—', pc = '', gc = '';
      if (g.press && !g.press.none){
        if (i === 0){ pos = posStr(rel((g.press.at - Play.t0)/spb), st.song); pc = cls(g.press.grade); }
        else { pos = posStr(rel(n.b), st.song); }
        if (g.release && g.release.at != null){
          const startB = i === 0 ? (g.press.at - Play.t0)/spb : n.b, endB = last ? (g.release.at - Play.t0)/spb : Math.min(g.notes[i + 1].b, (g.release.at - Play.t0)/spb);
          gate = endB > startB ? gateStr((endB - startB)*TICKS) : '0:000';
          if (last) gc = cls(g.release.grade);
        }
      }
      rows.push(`<tr><td>${posStr(rel(n.b), st.song)}</td><td>${n.name}・${n.midi}</td><td>${n.vel}</td><td>${gateStr(tgtGate*TICKS)}</td><td class="${pc}">${pos}</td><td class="${gc}">${gate}</td></tr>`);
    });
  }
  return `<table class="evl"><tr><th>位置</th><th>音</th><th>強さ</th><th>長さ</th><th>写した位置</th><th>写した長さ</th></tr>${rows.join('')}</table>
    <div class="tiny" style="text-align:left">位置は 小節:拍:刻み、長さは 拍:刻み（4分音符＝480 刻み）。左の四列が鳥の呼び、右の二列がメカバードの返し。</div>`;
}

/* ---- ボタン ---- */
function bindUI(){
  // ボタンを押したところから、波紋が広がる
  document.addEventListener('pointerdown', e=>{
    const b = e.target.closest && e.target.closest('.pill,.chip,.bird,.ptab,.shape,.jack'); if (!b || b.disabled) return;
    const r = b.getBoundingClientRect(), d = Math.max(r.width, r.height)*2.2, s = el('span', 'rip');
    s.style.width = s.style.height = d + 'px'; s.style.left = (e.clientX - r.left) + 'px'; s.style.top = (e.clientY - r.top) + 'px';
    b.appendChild(s); setTimeout(()=>s.remove(), 600);
  }, {passive:true});
  const on = (id, fn)=>$(id).addEventListener('click', e=>{ Sound.init(); fn(e); });
  on('btnStart', ()=>{ Sound.sfx.tap(); goForest(); });
  on('btnHow', ()=>{ Sound.sfx.tap(); $('sheetHow').classList.add('on'); });
  on('btnCloseHow', ()=>$('sheetHow').classList.remove('on'));
  $('sheetHow').addEventListener('click', e=>{ if (e.target === $('sheetHow')) $('sheetHow').classList.remove('on'); });
  on('btnForestTitle', ()=>{ Sound.sfx.tap(); goTitle(); });
  on('btnBgm', ()=>{ Music.setOn(!save.bgm); renderForest(); Sound.sfx.tap(); });
  on('btnTick', ()=>{ save.tick = !save.tick; persist(); renderForest(); Sound.sfx.tap(); });
  on('btnOpenAll', ()=>{ save.openAll = true; persist(); renderForest(); Sound.sfx.tap(); });
  on('btnMeetBack', ()=>{ Sound.sfx.tap(); goForest(); });
  on('btnMeetListen', ()=>listenMeet());
  on('btnMeetGo', ()=>{ Sound.sfx.tap(); goShop(); });
  on('btnShopBack', ()=>{ Sound.sfx.tap(); if (Shop.bird && Shop.bird.free) return goFree(); goForest(); });
  on('btnFree', ()=>{ Sound.sfx.tap(); goFree(); });
  on('btnFreeBack', ()=>{ Sound.sfx.tap(); freeStop(); goForest(); });
  on('btnFreeGo', ()=>{ Sound.sfx.tap(); if (Free.playing) freeStop(); else freeStart(true); });
  on('btnFreeTick', ()=>{ Sound.sfx.tap(); const d = freeData(); d.tick = !d.tick; persist(); renderTransport(); });
  bindFreePad();
  on('btnHearT', ()=>hearTarget());
  on('btnHearM', ()=>hearMine());
  on('btnToPlay', ()=>{ Sound.sfx.tap();
    if (Shop.bird.free) return goFree();
    if (Shop.bird.blind && Shop.sim.total < 0.8 - 1e-9) return toast('まだ声が違う');   // ボス：似ている度は見せず、足りなければ止めるだけ
    goPlay(); });
  on('btnPlayStop', ()=>{ stopPlay(); goShop(); });
  $('resLog').addEventListener('toggle', ()=>{ if (screen === 'result') fitToDock('result', {}); });
}
