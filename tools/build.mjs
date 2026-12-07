// 音写しの試作を1枚の HTML にまとめる：node otoutsushi/tools/build.mjs
//   src/index.html の <!--@js--> に src/js/*.js を名前の順でつなげて入れ、
//   {{vendor:名前}} を three.js の束（羽休めの hane-yasume/vendor/ のものを共用）に、
//   {{embed:パス}} を素材の base64 に置き換える（素材は otoutsushi/assets/ になければ shared/ から読む）。
//   出力は ../prototypes/otoutsushi.html（単体で動く。通信なし）。
// 直すのは src/ の中だけ。prototypes/otoutsushi.html は手で編集しない。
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
if(!html.includes('<!--@js-->')) throw new Error('src/index.html に <!--@js--> が無い');
html = html.replace('<!--@js-->', ()=>js);
const vendorPath = p=>{ const a = path.join(root, 'vendor', p); return fs.existsSync(a) ? a : path.join(root, '..', 'hane-yasume', 'vendor', p); };
html = html.replace(/\{\{vendor:([^}]+)\}\}/g, (_, p)=>fs.readFileSync(vendorPath(p), 'utf8'));
const assetPath = p=>{ const a = path.join(root, 'assets', p); return fs.existsSync(a) ? a : path.join(root, '..', 'shared', p); };
html = html.replace(/\{\{embed:([^}]+)\}\}/g, (_, p)=>fs.readFileSync(assetPath(p)).toString('base64'));
if(/\{\{(vendor|embed):/.test(html)) throw new Error('置き換え残りがある');
const out = path.resolve(root, '..', 'prototypes', 'otoutsushi.html');
fs.writeFileSync(out, html);
console.log('prototypes/otoutsushi.html を作った（' + (html.length/1024).toFixed(0) + ' KB）');
