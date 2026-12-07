/* =====================================================================
   99. 起動と毎こまの処理
   ===================================================================== */
function tate(el, lines){
  el.innerHTML = lines.map(l=>'<div>' + [...l].map(ch=>'<span' + (/[、。]/.test(ch) ? ' style="transform:translate(.55em,-.5em)"' : '') + '>' + ch + '</span>').join('') + '</div>').join('');
}
tate($('lead'), ['森の鳥の声を写し、', 'おなじ節で鳴き交わす。']);
$('logoSub').innerHTML = [...'OTOUTSUSHI'].map(c=>'<span>' + c + '</span>').join('');
// iPhone：音は pointerdown では始められない（pointerup・touchend・click・keydown なら始められる）
['pointerup', 'touchend', 'click', 'keydown'].forEach(ev=>addEventListener(ev, ()=>Sound.init(), {capture:true, passive:true}));

let lastT = 0, clock = 0;
function frame(now){
  requestAnimationFrame(frame);
  const dt = lastT ? Math.min(0.05, (now - lastT)/1000) : 0.016; lastT = now; clock += dt;
  applyView(dt);
  if (chirpCues.length && Sound.ctx){
    const th = Sound.heard(now);
    chirpCues = chirpCues.filter(c=>{ if (th >= c.t) { const b = c.who === 'bird' ? stage.forest : stage.mecha; if (b) chirp(b, 1); return false; } return true; });
  }
  if (stage.mecha) updateBird(stage.mecha, dt, clock);
  for (const id in stage.birds) updateBird(stage.birds[id], dt, clock);
  motes.update(clock);
  if (screen === 'shop') animateCut(dt);
  if (screen === 'play') tickPlay();
  renderer.render(scene, camera);
}
function setupStage(){
  stage.mecha = makeBird('mecha', true);
  placeBird(stage.mecha, seatAt(SEAT.mecha.x, SEAT.mecha.z), FACE_LEFT);
}
window.__ou = {BIRDS, SONGS, save, Play, Shop, Sound, stage, buildStage, similarity, parsePhrase, groupNotes, goTitle, goForest, goMeet, goShop, goPlay, finishPlay,
  press, release, setView, view, camera, scoreNow, get screen(){ return screen; }};
loadAssets().then(()=>{
  measureBird(); setupStage(); resize(); bindUI(); bindPlayInput();
  addEventListener('resize', ()=>{ resize(); if (screen === 'play') layoutLane(); if (screen === 'shop') refreshPane(); if (screen === 'forest') fitToDock('forest', {}); if (screen === 'result') fitToDock('result', {}); });
  $('loading').style.opacity = 0; setTimeout(()=>$('loading').remove(), 600);
  goTitle(); setView({}, true); applyView();
  requestAnimationFrame(frame);
  setTimeout(()=>$('fade').classList.add('clear'), 80);
}).catch(err=>{ console.error(err); $('loading').innerHTML = '読み込みに失敗しました。<br>' + (err && err.message || err); });
}
