// 音写しの試作を1枚の HTML にまとめる：node tools/build.mjs
//   src/index.html の <!--@js--> に src/js/*.js を名前の順でつなげて入れ、
//   {{vendor:名前}} を three.js の束（vendor/。羽休めと同じ three@0.160.0 の束の写し）に、
//   {{embed:パス}} を素材の base64 に置き換える（素材は assets/。鳥は claude-sandbox の shared/bird/ から写したもの）。
//   {{midi:パス}} は MIDI ファイル（このリポジトリからのパス）を読んで、曲のデータ（JSON）にする。BGM「検収」に使う。
//   出力は dist/otoutsushi.html（単体で動く。通信なし）。
//   明朝体は assets/fonts/ の woff2（tools/font.py で、使う字だけに絞って作る）。画面の字が増えて足りなくなったら、build が止まる。
// 直すのは src/ の中だけ。dist/otoutsushi.html は手で編集しない。
// src/js/00_tools.js で関数 OtoUtsushi が開き、99_boot.js の最後の } で閉じる。ファイルは全部その中身。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'src');
let html = fs.readFileSync(path.join(src, 'index.html'), 'utf8');
const jsDir = path.join(src, 'js');
const js = fs.readdirSync(jsDir).filter(f=>f.endsWith('.js')).sort()
  .map(f=>`/* ======== ${f} ======== */\n` + fs.readFileSync(path.join(jsDir, f), 'utf8')).join('\n');
// 明朝体（assets/fonts/ の woff2）は、画面で使う字だけに絞ってある。字が増えていたら止める（tools/font.py と同じ取り出し方）
{
  const files = [path.join(src, 'index.html'), ...fs.readdirSync(jsDir).filter(f=>f.endsWith('.js')).sort().map(f=>path.join(jsDir, f))];
  let t = files.map(f=>fs.readFileSync(f, 'utf8')).join('');
  t = t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/(^|[^:'"\\])\/\/[^\n]*/gm, '$1');
  const have = new Set(fs.readFileSync(path.join(root, 'assets', 'fonts', 'chars.txt'), 'utf8'));
  const miss = [...new Set(t)].filter(c=>c.codePointAt(0) > 0x7e && !have.has(c));
  if (miss.length) throw new Error('明朝体に入っていない字がある：' + miss.join('') + '\n  python3 tools/font.py を走らせてから、もう一度 build する');
}
if(!html.includes('<!--@js-->')) throw new Error('src/index.html に <!--@js--> が無い');
html = html.replace('<!--@js-->', ()=>js);
const vendorPath = p=>path.join(root, 'vendor', p);
html = html.replace(/\{\{vendor:([^}]+)\}\}/g, (_, p)=>fs.readFileSync(vendorPath(p), 'utf8'));
const assetPath = p=>path.join(root, 'assets', p);
html = html.replace(/\{\{embed:([^}]+)\}\}/g, (_, p)=>fs.readFileSync(assetPath(p)).toString('base64'));
html = html.replace(/\{\{raw:([^}]+)\}\}/g, (_, p)=>fs.readFileSync(assetPath(p), 'utf8').trim());   // JSON をそのまま入れる（とまり木）
html = html.replace(/\{\{midi:([^}]+)\}\}/g, (_, p)=>JSON.stringify(midiToSong(fs.readFileSync(path.join(root, p)))));
if(/\{\{(vendor|embed|midi|raw):/.test(html)) throw new Error('置き換え残りがある');
const out = path.join(root, 'dist', 'otoutsushi.html'); fs.mkdirSync(path.dirname(out), {recursive:true});
fs.writeFileSync(out, html);
console.log('dist/otoutsushi.html を作った（' + (html.length/1024).toFixed(0) + ' KB）');
// 声の調整台：同じ中身に、調整台で開く印を足しただけの写し（N が鳥の声の数を直して Claude に渡すため）
const tune = html.replace('<script>OtoUtsushi();</script>', ()=>'<script>window.OU_TUNE = true; document.title = "音写し 声の調整";</script><script>OtoUtsushi();</script>');
if (tune === html) throw new Error('調整台の印を入れられない');
fs.writeFileSync(path.join(root, 'dist', 'voice_tune.html'), tune);
console.log('dist/voice_tune.html を作った');

/* ---- MIDI → 曲のデータ ----
   形式1の MIDI を読み、トラックごとに [拍, 長さ, ノート番号, ベロシティ] の並びにする（拍は4分音符＝1）。
   楽器はトラック名で決める（返信不要の MUSIC.kenshu と同じ割り当て）。輪の長さはマーカー「Loop」の位置。
   ベロシティとタイミングは MIDI のまま（手で書かれたもの）。ここでずらしたり、ならしたりはしない。 */
function midiToSong(buf){
  const u = new Uint8Array(buf); let p = 0;
  const r32 = ()=>(u[p++]<<24 | u[p++]<<16 | u[p++]<<8 | u[p++])>>>0, r16 = ()=>u[p++]<<8 | u[p++];
  const vlq = ()=>{ let v = 0, c; do { c = u[p++]; v = (v<<7) | (c & 127); } while (c & 128); return v; };
  if (String.fromCharCode(...u.slice(0, 4)) !== 'MThd') throw new Error('MIDI ではない');
  p = 8; r16(); const nt = r16(), ppq = r16();
  let tempo = 0, loopTick = 0, endTick = 0; const tracks = [];
  for (let k = 0; k < nt; k++){
    if (String.fromCharCode(...u.slice(p, p + 4)) !== 'MTrk') throw new Error('MTrk がない'); p += 4;
    const len = r32(), stop = p + len; let tick = 0, rs = 0, name = ''; const on = {}, notes = [];
    while (p < stop){
      tick += vlq(); let st = u[p]; if (st & 128) p++; else st = rs;
      if (st === 0xFF){ const ty = u[p++], l = vlq(), d = u.slice(p, p + l); p += l;
        if (ty === 0x51 && !tempo) tempo = d[0]<<16 | d[1]<<8 | d[2];
        if (ty === 0x03) name = Buffer.from(d).toString('latin1');
        if (ty === 0x06 && Buffer.from(d).toString('latin1') === 'Loop') loopTick = tick;
        continue; }
      if (st === 0xF0 || st === 0xF7){ p += vlq(); continue; }
      rs = st; const hi = st >> 4, ch = st & 15;
      if (hi === 9 || hi === 8){ const n = u[p++], v = u[p++], key = ch*128 + n;
        if (hi === 9 && v > 0){ if (on[key]) notes.push([on[key].t, tick - on[key].t, n, on[key].v]); on[key] = {t:tick, v}; }
        else if (on[key]){ notes.push([on[key].t, tick - on[key].t, n, on[key].v]); delete on[key]; } }
      else if (hi === 12 || hi === 13) p += 1; else p += 2;
    }
    p = stop; endTick = Math.max(endTick, tick);
    if (notes.length) tracks.push({name, notes});
  }
  const INST = {'Electric Piano':['epiano', 0.55], 'Marimba':['marimba', 0.5], 'Bass':['bass', 0.8], 'Vibes (Melody)':['vibes', 0.62], 'Bird Whistle':['whistle', 0.32], 'Drums (GM)':['drums', 0.6]};
  const r4 = x=>Math.round(x*1e4)/1e4;
  return {bpm:Math.round(60e6/(tempo || 500000)*100)/100, beats:r4((loopTick || endTick)/ppq), loop:true,
    tracks:tracks.map(t=>{ const [inst, gain] = INST[t.name] || ['epiano', 0.4];
      return {name:t.name, inst, gain, notes:t.notes.sort((a, b)=>a[0] - b[0] || a[2] - b[2]).map(n=>[r4(n[0]/ppq), r4(n[1]/ppq), n[2], n[3]])}; })};
}
