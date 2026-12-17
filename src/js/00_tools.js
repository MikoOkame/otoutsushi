function OtoUtsushi(){
'use strict';
const $ = id=>document.getElementById(id);
const V3 = THREE.Vector3;
const clamp = (x, a, b)=>Math.min(b, Math.max(a, x));
const lerp = (a, b, t)=>a + (b - a)*t;
const smooth = t=>t*t*(3 - 2*t);
const damp = (cur, target, lambda, dt)=>lerp(cur, target, 1 - Math.exp(-lambda*dt));
const easeOut = t=>1 - Math.pow(1 - t, 3);
function mulberry(seed){ let a = seed >>> 0; return ()=>{ a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0)/4294967296; }; }
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
// 音名 → MIDI ノート番号（C4 = 60。ヤマハ式の C3 = 60 ではなく、国際式で書く）
function noteNum(s){
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(s); if (!m) throw new Error('音名が読めない：' + s);
  return 12*(+m[3] + 1) + {C:0, D:2, E:4, F:5, G:7, A:9, B:11}[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}
const mtof = m=>440*Math.pow(2, (m - 69)/12);
const isBlack = m=>[1, 3, 6, 8, 10].includes(((m%12) + 12)%12);
const el = (tag, cls, html)=>{ const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const pct = x=>Math.round(clamp(x, 0, 1)*100);
