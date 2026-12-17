/* =====================================================================
   2. 記録（localStorage。使えない環境でも遊べるように、失敗は黙って無視する）
   ===================================================================== */
const SAVE_KEY = 'otoutsushi.v1';
const save = (()=>{
  let s = null;
  try { s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) { s = null; }
  s = s && typeof s === 'object' ? s : {};
  s.voices = s.voices || {}; s.best = s.best || {}; s.joined = s.joined || {}; s.heard = s.heard || {}; s.matched = s.matched || {};
  s.bestScore = s.bestScore || {}; s.bestCombo = s.bestCombo || {};
  if (s.sound === undefined) s.sound = true;
  if (s.tick === undefined) s.tick = true;
  if (s.bgm === undefined) s.bgm = true;
  return s;
})();
function persist(){ try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} }
const cloneVoice = v=>({wave:v.wave, a:v.a, d:v.d, s:v.s, r:v.r, lfo:{to:v.lfo.to, rate:v.lfo.rate, depth:v.lfo.depth}});
// その鳥のための自分の声。開けられない部品は、森の鳥の設定に合わせておく。
function myVoice(bird){
  if (!save.voices[bird.id]){
    const v = cloneVoice(MECHA_VOICE), t = bird.voice;
    if (!bird.parts.includes('cam')) { v.a = t.a; v.d = t.d; v.s = t.s; v.r = t.r; }
    if (!bird.parts.includes('motor')) v.lfo = {to:t.lfo.to, rate:t.lfo.rate, depth:t.lfo.depth};
    save.voices[bird.id] = v;
  }
  return save.voices[bird.id];
}
const birdIndex = id=>BIRDS.findIndex(b=>b.id === id);
const isOpen = i=>i === 0 || !!save.joined[BIRDS[i - 1].id] || !!save.openAll;
