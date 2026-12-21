// N のとまり木（assets/perch/perch.fbx、Maya）を、ゲームが読む形（assets/perch/perch.json）に直す。
//   使い方：three@0.160.0 をどこかに入れて（npm i --prefix <dir> three@0.160.0）、node tools/perch.mjs <dir>/node_modules/three
//   ・メッシュは材質ごと（bark・leaf）に一つにまとめ、ワールド座標（m）に焼き込む。ロケータ seat_* は位置（m）だけ取る。
//   ・FBX は UnitScaleFactor 100000 で書かれていて、FBXLoader が 1e-5 を掛ける。Maya の cm を m にするため 1000 倍する。
//   ゲームの中では FBX を読まない（ローダーを足さずに済む）。枝を直したら、これを走らせ直して build する。
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const three = process.argv[2]; if (!three) throw new Error('three の場所を渡す：node tools/perch.mjs <…>/node_modules/three');
const THREE = await import(pathToFileURL(path.join(three, 'build/three.module.js')));
const {FBXLoader} = await import(pathToFileURL(path.join(three, 'examples/jsm/loaders/FBXLoader.js')));
THREE.TextureLoader.prototype.load = function(u){ const t = new THREE.Texture(); t.name = u; return t; };   // 絵は読まない（ゲームが assets/perch/*.jpg を貼る）
const g = new FBXLoader().parse(new Uint8Array(fs.readFileSync(path.join(root, 'assets/perch/perch.fbx'))).buffer, '');
g.updateMatrixWorld(true);
const K = 1000, S = new THREE.Matrix4().makeScale(K, K, K), out = {mats:{}, seats:{}}, r = (x, n)=>Math.round(x*n)/n;
g.traverse(o=>{
  if (o.isMesh){
    const m = [].concat(o.material)[0].name, geo = o.geometry.clone().toNonIndexed();
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(S, o.matrixWorld)); geo.computeVertexNormals();
    const M = out.mats[m] || (out.mats[m] = {pos:[], uv:[], nrm:[]});
    for (const x of geo.attributes.position.array) M.pos.push(r(x, 1000));
    for (const x of geo.attributes.uv.array) M.uv.push(r(x, 10000));
    for (const x of geo.attributes.normal.array) M.nrm.push(r(x, 1000));
  } else if (/^seat_/.test(o.name)){ const p = new THREE.Vector3(); o.getWorldPosition(p); out.seats[o.name] = p.toArray().map(x=>r(x*K, 1000)); }
});
fs.writeFileSync(path.join(root, 'assets/perch/perch.json'), JSON.stringify(out));
console.log('assets/perch/perch.json：' + Object.entries(out.mats).map(([k, v])=>k + ' ' + v.pos.length/9 + '面').join('・') + '、席 ' + Object.keys(out.seats).length);
