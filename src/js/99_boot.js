/* =====================================================================
   99. 起動と毎こまの処理
   ===================================================================== */
function tate(el, lines){
  el.innerHTML = lines.map(l=>'<div>' + [...l].map(ch=>'<span' + (/[、。]/.test(ch) ? ' style="transform:translate(.55em,-.5em)"' : '') + '>' + ch + '</span>').join('') + '</div>').join('');
}
tate($('lead'), ['森の鳥の声を写し、', 'おなじ節で鳴き交わす。']);
$('logoSub').innerHTML = [...'OTOUTSUSHI'].map((c, i)=>'<span style="--i:' + i + '">' + c + '</span>').join('');
// iPhone：音は pointerdown では始められない（pointerup・touchend・click・keydown なら始められる）
['pointerup', 'touchend', 'click', 'keydown'].forEach(ev=>addEventListener(ev, ()=>{ if (Sound.init()) Music.wake(); }, {capture:true, passive:true}));

let lastT = 0, clock = 0;
function frame(now){
  requestAnimationFrame(frame);
  const dt = lastT ? Math.min(0.05, (now - lastT)/1000) : 0.016; lastT = now; clock += dt;
  applyView(dt, clock);
  const th = Sound.ctx ? Sound.heard(now) : 0, calm = screen !== 'play';
  if (stage.mecha) updateBird(stage.mecha, dt, th, calm);
  for (const id in stage.birds) updateBird(stage.birds[id], dt, th, calm);
  updatePasser(dt, calm);
  leaves.update(dt, clock);
  motes.update(clock);
  if (screen === 'title') pulseLogo();
  if (screen === 'shop') animateCut(dt);
  if (screen === 'play') tickPlay();
  renderer.render(scene, camera);
}
function setupStage(){
  stage.mecha = makeBird('mecha', true);
  placeBird(stage.mecha, seatAt(SEAT.mecha.x, SEAT.mecha.z), MECHA_REST);
}
// ロゴは BGM の拍に合わせて、ほんの少しふくらむ
let logoK = -1;
function pulseLogo(){
  const b = Music.beat(), k = b < 0 ? 0 : Math.exp(-(b - Math.floor(b))*5)*(Math.floor(b)%4 === 0 ? 1 : 0.55);
  if (Math.abs(k - logoK) > 0.004) { logoK = k; $('logoMain').style.setProperty('--pulse', (1 + 0.022*k).toFixed(4)); }
}
window.__ou = {BIRDS, SONGS, TEX, makeBird, placeBird, Free, FREE_BIRD, goFree, goFreeShop, freeStart, freeStop, freeDown, freeUp, freeArm, freeTick, freeTrack, freeUse, freeSongs, seatAt, backSeatAt, SEAT, FLOCK_SEATS, FACE_RIGHT, save, Play, Shop, Sound, Music, stage, buildStage, similarity, parsePhrase, groupNotes, goTitle, goForest, goMeet, goShop, goPlay, finishPlay,
  press, release, setView, view, camera, scoreNow, react, singAt, passer, get screen(){ return screen; }};
loadAssets().then(()=>{
  measureBird(); setupStage(); resize(); bindUI(); bindPlayInput();
  addEventListener('resize', ()=>{ resize(); if (screen === 'play') layoutLane(); if (screen === 'shop') refreshPane(); if (screen === 'forest') fitToDock('forest', {}); if (screen === 'result') fitToDock('result', {}); });
  $('loading').style.opacity = 0; setTimeout(()=>$('loading').remove(), 600);
  goTitle(); setView({}, true); applyView();
  requestAnimationFrame(frame);
  setTimeout(()=>$('fade').classList.add('clear'), 80);
}).catch(err=>{ console.error(err); $('loading').innerHTML = '読み込みに失敗しました。<br>' + (err && err.message || err); });
}
