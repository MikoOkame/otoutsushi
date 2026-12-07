/* =====================================================================
   9. 画面の流れ：タイトル → 森 → 出会い → 声の工房 → 鳴き交わし → 結果
   ===================================================================== */
const stage = {mecha:null, birds:{}, forest:null, cur:null};
let screen = '';
const SCREENS = ['title', 'forest', 'meet', 'shop', 'play', 'result'];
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
function flockSeat(b){ const i = BIRDS.filter(x=>save.joined[x.id]).indexOf(b); const s = FLOCK_SEATS[Math.max(0, i)%FLOCK_SEATS.length]; return seatAt(s.x, s.z); }
const OFF_LEFT = new V3(-3.6, 1.1, -0.6);
function settle(cur, onArrive){
  stage.cur = cur;
  for (const b of BIRDS){
    const joined = !!save.joined[b.id], o = stage.birds[b.id];
    if (b === cur){
      const ob = birdObj(b), dest = seatAt(SEAT.forest.x, SEAT.forest.z);
      if (!ob.visible){ ob.visible = true; placeBird(ob, OFF_LEFT, FACE_RIGHT); flyTo(ob, dest, FACE_RIGHT, 1.5, onArrive); }
      else if (ob.pos.distanceTo(dest) > 0.01 || ob.flight){ flyTo(ob, dest, FACE_RIGHT, 1.0, onArrive); }
      else { ob.yaw = FACE_RIGHT; if (onArrive) setTimeout(onArrive, 200); }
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
  show('title'); setBand(1);
  setView({band:1, at:0.64, hw:1.3, hv:0.5, cx:0.1, cy:0.12});
  settle(null);
}

/* ---- 森（鳥をえらぶ） ---- */
const SHORT = {twinkle:'フランス民謡', cuckoo:'サン＝サーンスのカッコウの声より', torisashi:'仮の節（モーツァルト《魔笛》に差し替える予定）'};
function renderForest(){
  const list = $('birdList'); list.innerHTML = '';
  BIRDS.forEach((b, i)=>{
    const open = isOpen(i), song = SONGS[b.song], best = save.best[b.id] || 0, joined = !!save.joined[b.id];
    const st = joined ? '仲間<br>' + stars(best) : save.matched[b.id] ? '声○' : '';
    const btn = el('button', 'bird');
    btn.disabled = !open;
    btn.innerHTML = `<div class="dot" style="background:${open ? b.color : '#55605a'}">${open ? b.name[0] : '？'}</div>
      <div class="txt"><div class="nm">${open ? b.name : '？？？'}</div><div class="sg">${open ? song.title + '　' + SHORT[b.song] : '前の鳥が群れに入ると、会える'}</div></div><div class="st">${st}</div>`;
    btn.addEventListener('click', ()=>{ Sound.sfx.tap(); goMeet(b); });
    list.appendChild(btn);
  });
  $('btnSound').textContent = '音　' + (save.sound ? '入' : '切');
  $('btnTick').textContent = '刻み　' + (save.tick ? '入' : '切');
}
const stars = r=>r >= 0.9 ? '★★★' : r >= 0.8 ? '★★☆' : r >= 0.7 ? '★☆☆' : '☆☆☆';
function goForest(){
  if (Play.on) stopPlay(); Sound.stopAll();
  renderForest(); show('forest');
  fitToDock('forest', {at:0.6, hw:1.3, hv:0.42, cx:0.05, cy:0.1});
  settle(null);
}

/* ---- 出会い ---- */
let meetGen = 0;
function goMeet(b){
  Sound.init(); Sound.stopAll();
  const song = SONGS[b.song], my = ++meetGen;
  $('meetName').textContent = b.name; $('meetSong').textContent = song.title + '　／　' + SHORT[b.song];
  $('meetText').textContent = b.meet; $('meetNote').textContent = song.note;
  show('meet'); setBand(0.7);
  setView({band:0.7, at:0.58, hw:0.85, hv:0.34, cx:0, cy:0.16});
  $('btnMeetGo').disabled = true; $('btnMeetListen').disabled = true;
  settle(b, ()=>{ if (my !== meetGen || screen !== 'meet') return; setTimeout(()=>{ if (my !== meetGen || screen !== 'meet') return; listenMeet(); }, 350); });
}
function listenMeet(){
  const b = stage.cur; save.heard[b.id] = true; persist();
  $('btnMeetListen').disabled = true;
  playCall('bird', b.voice, b, ()=>{ $('btnMeetListen').disabled = false; $('btnMeetGo').disabled = false; });
  setTimeout(()=>{ $('btnMeetGo').disabled = false; }, 900);
}

/* ---- 声の工房 ---- */
function goShop(){
  const b = stage.cur; if (!b) return goForest();
  if (Play.on) stopPlay(); Sound.stopAll(); hearGen++;
  Shop.bird = b; Shop.voice = myVoice(b); Shop.heard = !!save.heard[b.id];
  if (!b.parts.includes(Shop.sel)) Shop.sel = b.parts[0];
  if (Shop.lastBird !== b.id) { Shop.sel = b.parts[b.parts.length - 1]; Shop.lastBird = b.id; }
  $('shopWho').textContent = b.name + 'の声を写す';
  $('shopHint').textContent = b.hint;
  const band = innerHeight < 760 ? 0.21 : 0.27;   // 背の低い画面では、工房の台を広く取る
  show('shop'); setBand(band);
  setView({band, at:0.62, hw:0.9, hv:0.3, cx:0, cy:0.14});
  settle(b);
  requestAnimationFrame(()=>{ buildCut(); selectPart(Shop.sel); refreshSim(); });
}
function hearTarget(){ Shop.heard = true; save.heard[Shop.bird.id] = true; persist(); refreshPane(); refreshSim(); playCall('bird', Shop.bird.voice, Shop.bird); }
function hearMine(){ playCall('mecha', Shop.voice, Shop.bird); }

/* ---- 鳴き交わし ---- */
function goPlay(){
  const b = stage.cur; if (!b) return goForest();
  hearGen++;
  $('playName').textContent = b.name + 'と鳴き交わす'; $('playSong').textContent = SONGS[b.song].title;
  show('play'); setBand(0.33);
  setView({band:0.33, at:0.6, hw:0.9, hv:0.32, cx:0, cy:0.14});
  requestAnimationFrame(()=>startPlay(b));
  if (!save.best[b.id]) setTimeout(()=>{ if (screen === 'play') toast(b === BIRDS[0] ? '棒が線に来たら押し、棒の終わりで離す' : '印のちがいで、離す時がかわる', 3200); }, 400);
}
function finishPlay(){
  const b = Play.bird, sc = scoreNow(); Play.on = false; $('pad').classList.remove('down');
  const pass = sc.rate >= 0.7 - 1e-9;
  save.best[b.id] = Math.max(save.best[b.id] || 0, sc.rate);
  const first = pass && !save.joined[b.id];
  if (pass) save.joined[b.id] = true;
  persist();
  goResult(b, sc, pass, first);
}

/* ---- 結果 ---- */
function goResult(b, sc, pass, first){
  $('resTitle').textContent = b.name + 'との鳴き交わし';
  $('resPct').textContent = pct(sc.rate) + '%';
  $('resStars').textContent = stars(sc.rate);
  $('resCounts').innerHTML = ['perfect', 'good', 'ok', 'miss'].map(k=>`<div>${GRADE_LABEL[k]}<b>${sc.counts[k]}</b></div>`).join('');
  const n = BIRDS.filter(x=>save.joined[x.id]).length;
  $('resText').textContent = pass ? (first ? b.joined + '\n群れ：' + n + '羽' : '息の合った鳴き交わしだった。') : 'あと少し。七割合えば、' + b.name + 'は群れに加わる。';
  $('resTable').innerHTML = eventTable();
  $('resLog').open = false;
  const btns = $('resBtns'); btns.innerHTML = '';
  const add = (label, cls, fn)=>{ const x = el('button', 'pill ' + cls, label); x.addEventListener('click', ()=>{ Sound.sfx.tap(); fn(); }); btns.appendChild(x); };
  if (pass){ add('森へ', 'main', goForest); add('もう一度', 'sm', goPlay); }
  else { add('もう一度', 'main', goPlay); add('工房へ', 'sm', goShop); add('森へ', 'sm', goForest); }
  show('result');
  fitToDock('result', {at:0.55, hw:0.95, hv:0.34, cx:0, cy:0.14});
  if (pass){ Sound.sfx.join(); chirp(stage.forest, 1); chirp(stage.mecha, 1); }
  else Sound.sfx.fail();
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
  const on = (id, fn)=>$(id).addEventListener('click', e=>{ Sound.init(); fn(e); });
  on('btnStart', ()=>{ Sound.sfx.tap(); goForest(); });
  on('btnHow', ()=>{ Sound.sfx.tap(); $('sheetHow').classList.add('on'); });
  on('btnCloseHow', ()=>$('sheetHow').classList.remove('on'));
  $('sheetHow').addEventListener('click', e=>{ if (e.target === $('sheetHow')) $('sheetHow').classList.remove('on'); });
  on('btnForestTitle', ()=>{ Sound.sfx.tap(); goTitle(); });
  on('btnSound', ()=>{ Sound.setOn(!save.sound); renderForest(); });
  on('btnTick', ()=>{ save.tick = !save.tick; persist(); renderForest(); Sound.sfx.tap(); });
  on('btnOpenAll', ()=>{ save.openAll = true; persist(); renderForest(); Sound.sfx.tap(); });
  on('btnMeetBack', ()=>{ Sound.sfx.tap(); goForest(); });
  on('btnMeetListen', ()=>listenMeet());
  on('btnMeetGo', ()=>{ Sound.sfx.tap(); goShop(); });
  on('btnShopBack', ()=>{ Sound.sfx.tap(); goForest(); });
  on('btnHearT', ()=>hearTarget());
  on('btnHearM', ()=>hearMine());
  on('btnToPlay', ()=>{ Sound.sfx.tap(); goPlay(); });
  on('btnPlayStop', ()=>{ stopPlay(); goShop(); });
  $('resLog').addEventListener('toggle', ()=>{ if (screen === 'result') fitToDock('result', {}); });
}
