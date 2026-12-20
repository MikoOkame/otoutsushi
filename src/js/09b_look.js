/* =====================================================================
   9b. 鳥をのぞく：タイトル（待機の画面）で枝の鳥に触れると、その鳥に寄って、メカバードが読み取った値と所見を出す
   （2026-12-20、N の注文「メカバード視点のステータス。分析した印象がカタコトで書かれている」）
   所見の文は Claude の案。N が決める。片仮名の送りがなで、メカバードの片言にする。自分のことは「本機」と呼ぶ。
   ===================================================================== */
const LOOK_NOTE = {
  hoshi:['声、マルイ。正弦波ニ近イ。\n聴クト、回路ノ温度ガ少シ上ガル。', '最初ニ返事ヲクレタ個体。\n記録ノ一番上ニ置イテアル。', '夜明ケ前ニ歌ウ。理由、不明。'],
  minato:['同ジ節ヲ何度モ繰リ返ス。\n誤作動デハ、ナイラシイ。', '声ガ細カク震エル。毎秒十二回。\n数エタ。', '水ノ匂イ。\n……匂イハ測レナイ。ナゼ書イタ。'],
  sumire:['短ク切ッテ、間ヲアケル。\n間ノ長サモ、歌ノウチ。', '声ノ角ガ少シ丸イ。三角波ト判定。', '森ノ奥カラ呼ンデイル。\n呼バレテイルノハ、本機カ。'],
  kinako:['胸ヲフクラマセテカラ歌ウ。\n立チ上ガリ、遅イ。0.08秒。', '日ダマリデ動カナイ。\n省電力モード、ト推定。', '喜ビノ歌。\n喜ビノ定義ヲ、検索中。'],
  ame:['同ジ音ヲ三ツ。四ツ目ヲ長ク。\n強イ。', '倍音ガ多イ。ノコギリ波。\n本機ト同ジ。', '雨ノ日ニヨク鳴ク。\n防水ヲ確認シタ。'],
  kurumi:['鳥刺シノ歌ヲ知ッテイル。\n鳥ガ、鳥刺シノ歌ヲ。……要確認。', '声ガカスカニ震エル。\n寒イ、ノカ。', 'ヨク跳ネル。着地ノ精度、高イ。'],
  momo:['細カイ音ガ転ガル。\n追イカケルト、回路ガ忙シイ。', '花ノ咲ク枝ヲ選ンデ止マル。\n基準、不明。', '春、トイウ歌。\n春ハ、マダ観測シテイナイ。'],
  tsuki:['前ノ鳥ノ歌ヲ、少シ遅レテ追ウ。\n遅レハ、ワザト。', '余韻ガ長イ。0.4秒。\n消エルマデ聴イテシマウ。', '月ガ出ルト歌ウ。\n月ノ明ルサ、記録中。'],
  sora:['同ジ節ヲ二度歌ワナイ。\n予測、不能。', '一番高イ枝ニイタ。\n今ハ、隣ニイル。', '譜面ガ見エナカッタ。\n耳ダケデ合ワセタ。'],
  free:['自己診断。異常ナシ。\n……異常ナシ。', '声ハ作リモノ。歌ハ写シタモノ。\nソレデモ、群レニイル。', '群レ、{n}羽。\n記録ヲ続ケル。'],
};
const LOOK_FIRST = {};   // 鳥ごとに、次に出す所見（一度目は先頭。そのあとはほかの所見から選ぶ）
const Look = {b:null, typeT:0, from:'title'};

// 触れた所に一番近い鳥（メカバードと、群れの鳥）。鳥の胸のあたりを画面に写して、鳥の大きさに応じた半径で拾う
const LOOK_MID = 0.17, LOOK_TOP = 0.34;
function lookObj(b){ return b.free ? stage.mecha : stage.birds[b.id]; }
function pickBird(x, y){
  let best = null, bd = 1e9;
  for (const b of [FREE_BIRD, ...BIRDS.filter(b=>save.joined[b.id])]){
    const ob = lookObj(b); if (!ob || !ob.visible || ob.flight) continue;
    const c = new V3(ob.pos.x, ob.pos.y + LOOK_MID, ob.pos.z).project(camera), t = new V3(ob.pos.x, ob.pos.y + LOOK_TOP, ob.pos.z).project(camera);
    const cx = (c.x + 1)/2*VW, cy = (1 - c.y)/2*VH, r = Math.max(26, Math.abs(t.y - c.y)/2*VH*1.15), d = Math.hypot(x - cx, y - cy);
    if (d < r && d < bd){ bd = d; best = b; }
  }
  return best;
}

// 鳥に寄る絵。奥の枝の鳥は遠いぶん小さく写るので、見る範囲を縮めて同じ大きさにする。少し顔の向きの側から映す
function lookView(ob){
  const yaw = clamp(ob.yaw*0.55, -0.45, 0.45), z = ob.pos.z, D = view.D;
  const f = D/(D - z/Math.cos(yaw)), yc = ob.pos.y + LOOK_MID;
  return {at:0.5, hw:0.38*f, hv:0.24*f, cx:ob.pos.x - z*Math.tan(yaw), cy:yc - 0.05 + 0.25*(1 - f)/f, sway:0.015, yaw, cap:4};
}

const fmt = (x, n)=>(+x).toFixed(n == null ? 2 : n);
// 波形と ENVELOPE の小さな図（線だけ。塗りや半透明は使わない）
function lookFigure(v){
  const W = 132, H = 46, P = [];
  for (let i = 0; i <= 96; i++){ const u = i/96; P.push((4 + u*(W - 8)).toFixed(1) + ',' + (H/2 - waveAt(v.wave, u*2)*(H/2 - 6)).toFixed(1)); }
  const tot = v.a + v.d + 0.35 + v.r, sx = (W - 8)/tot, x1 = 4 + v.a*sx, x2 = x1 + v.d*sx, x3 = x2 + 0.35*sx, x4 = x3 + v.r*sx, yb = H - 5, yt = 6, ys = yb - v.s*(yb - yt);
  const env = [[4, yb], [x1, yt], [x2, ys], [x3, ys], [x4, yb]].map(p=>p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
  return `<div class="lkfig"><svg viewBox="0 0 ${W} ${H}"><path d="M4 ${H/2}H${W - 4}" class="ax"/><polyline points="${P.join(' ')}"/></svg><span>WAVE</span></div>`
    + `<div class="lkfig"><svg viewBox="0 0 ${W} ${H}"><path d="M4 ${yb}H${W - 4}" class="ax"/><polyline points="${env}"/></svg><span>ENVELOPE</span></div>`;
}
function lookRows(b){
  const v = b.free ? freeVoice() : b.voice, lfo = v.lfo || {to:'none'};
  const rows = [['WAVE', WAVE_LABEL[v.wave] || v.wave.toUpperCase()],
    ['ENVELOPE', `A ${fmt(v.a, v.a < 0.01 ? 3 : 2)}　D ${fmt(v.d)}　S ${fmt(v.s)}　R ${fmt(v.r)}`],
    ['LFO', lfo.to === 'none' ? 'OFF' : `${LFO_TO_LABEL[lfo.to]}　${fmt(lfo.rate, 1)}Hz　${fmt(lfo.depth)}`]];
  if (b.free) rows.push(['FLOCK', BIRDS.filter(x=>save.joined[x.id]).length + ' / ' + BIRDS.length]);
  else { const best = save.best[b.id] || 0; rows.push(['SYNC', best ? Math.round(best*100) + '%' : '—']); }
  return rows.map(r=>`<div class="lkrow"><i>${r[0]}</i><b>${r[1]}</b></div>`).join('');
}
function lookNote(b){
  const id = b.free ? 'free' : b.id, all = LOOK_NOTE[id] || ['……'];
  let i = LOOK_FIRST[id];
  if (i == null) i = 0;
  LOOK_FIRST[id] = (i + 1 + Math.floor(Math.random()*(all.length - 1)))%all.length;   // 次は、今と違う所見
  return all[i].replace('{n}', BIRDS.filter(x=>save.joined[x.id]).length);
}
// 所見は一字ずつ打ち出す（メカバードが書いている間）
function typeNote(txt){
  const p = $('lookNote'); clearInterval(Look.typeT); p.textContent = ''; p.classList.add('typing');
  let k = 0; Look.typeT = setInterval(()=>{ k++; p.textContent = txt.slice(0, k); if (k >= txt.length){ clearInterval(Look.typeT); p.classList.remove('typing'); } }, 55);
}
// 触れた鳥が、自分の節の頭を少しだけ歌う
function lookChirp(b, ob){
  Sound.init(); Sound.stopAll(); clearSing(ob);
  const song = SONGS[b.song] || SONGS.twinkle, spb = 60/song.bpm, ns = parsePhrase(song.phrases[0], song).notes.slice(0, 4);
  if (!ns.length) return;
  const t0 = Sound.now() + 0.08 - ns[0].beat*spb, deck = b.free ? 'mecha' : 'bird', voice = b.free ? freeVoice() : b.voice;
  for (const n of ns){ const t = t0 + n.beat*spb, e = t + n.len*gateOf(n)*spb; Sound.phrase(deck, voice, [{midi:n.midi, t}], e, n.vel); singAt(ob, t, e); }
  Music.duck((ns[ns.length - 1].beat + ns[ns.length - 1].len - ns[0].beat)*spb + 0.4);
}

function goLook(b){
  const ob = lookObj(b); if (!ob) return;
  const again = screen === 'look' && Look.b === b;
  if (screen !== 'look') Look.from = screen === 'forest' ? 'forest' : 'title';
  Look.b = b;
  $('lookName').textContent = b.free ? 'MECHA BIRD' : b.en;
  $('lookSong').textContent = b.free ? '本機' : SONGS[b.song].title;
  $('look').style.setProperty('--c', b.color);
  $('lookScan').innerHTML = lookFigure(b.free ? freeVoice() : b.voice) + lookRows(b);
  show('look');
  fitToDock('look', lookView(ob));
  // メカバードは、のぞいている鳥のほうを向く（自分をのぞくときは前を向く）
  if (b.free) faceMecha(false); else turnTo(stage.mecha, ob.pos.x < stage.mecha.pos.x ? FACE_LEFT : FACE_RIGHT);
  typeNote(lookNote(b));
  if (!again || !ob.songs.length) lookChirp(b, ob);
}
function bindLook(){
  // 枝の鳥に触れる：タイトル・森・のぞき中。鳥のいない所に触れたら、来た画面（タイトルか森）にもどる
  $('gl').addEventListener('pointerup', e=>{
    if (screen !== 'title' && screen !== 'forest' && screen !== 'look') return;
    const b = pickBird(e.clientX, e.clientY);
    if (b){ Sound.sfx.tap(); goLook(b); }
    else if (screen === 'look'){ Sound.sfx.tap(); leaveLook(); }
  });
  $('btnLookBack').addEventListener('click', ()=>{ Sound.sfx.tap(); leaveLook(); });
}
function leaveLook(){ clearInterval(Look.typeT); Look.b = null; if (Look.from === 'forest') goForest(); else goTitle(); }
