// 最初の画面の選択式（Nori 2026-12-01「基本選択式にして」）が、会社選びに正しく渡るかの回帰テスト。
// 種類×品目（tools/pick.py の全品目）と「ほかのもの」を画面で押して送り、②で読み取った工程（S.anal.codes）を確かめる。
//  - 種類ごとの工程（EXP）のどれかが出る
//  - 電子部品「使わない」を選んだら電子・ソフトの工程が出ない。食品・化粧品を選んでいないのに食品・化粧品の工程が出ない
//  - ②の会社の候補が1社以上出る
// 使い方: リポジトリのルートで `python3 -m http.server 8765` を動かしてから node tools/tests/pick_cases.js [http://localhost:8765/]
//   SHOW=1 で全件の工程を出す。ONLY=apparel,food で種類を絞る
const {chromium}=require('playwright');
const base=process.argv[2]||'http://localhost:8765/';
const EXP={elec:/^(electronics|sensing|software)/,metal:/^(manufacturing\.(cnc|sheet_metal|casting|welding|press)|crafts\.metal_goods)/,
  resin:/^(manufacturing\.(injection_molding|silicone_molding|rapid_proto|blow_molding)|crafts\.figure)/,apparel:/^(apparel|manufacturing\.textile)/,
  pet:/./,food:/^food/,cosme:/^cosmetics/,wood:/^crafts\.wood_furniture/,goods:/^(packaging|crafts|apparel\.print|cosmetics\.household|manufacturing\.(injection_molding|textile|rapid_proto))/,
  struct:/^(manufacturing\.(sheet_metal|welding|cnc)|crafts\.(wood_furniture|metal_goods)|construction|mechanical)/};
const NG_EL=/^(electronics|sensing|software)/,NG_FOOD=/^food\.(processed|beverage)/,NG_COS=/^cosmetics\.(skincare|haircare|cosme)/;
const OWN=[['metal','棚を壁に付ける金具'],['resin','スマホスタンド'],['apparel','犬の散歩用のバッグ'],['goods','ロゴ入りのボールペン'],['wood','猫の爪とぎ']];
async function one(b,cat,item,own){const c=await b.newContext({viewport:{width:1280,height:900}});
  try{await c.addInitScript(()=>localStorage.setItem('katachi-lang',JSON.stringify({lang:'ja'})));
  await c.route(/script\.google\.com|googletagmanager|google-analytics/,r=>r.fulfill({status:200,contentType:'application/json',body:'{"ok":false}'}));
  await c.route(u=>/\/(index\.html)?(#.*)?$/.test(new URL(u).pathname)&&!/\.(js|json|css|png|svg)$/.test(new URL(u).pathname),async r=>{const resp=await r.fetch();let body=await resp.text();
    body=body.replace('window.KATACHI_RL=()=>S.lastRL;','window.KATACHI_RL=()=>S.lastRL;window.__KM=()=>({S});');r.fulfill({response:resp,body})});
  const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));await p.goto(base);await p.waitForSelector('#pk');
  await p.click(`.pkcat[data-pkv="${cat}"]`);
  if(own){await p.fill('#pkOwn',own);await p.click('[data-pkown]')}else await p.click(`#pk .pkopt[data-pkv="${item}"]`);
  let elec='';
  for(let i=0;i<20;i++){const at=await p.$eval('#pk',e=>e.dataset.at);if(at==='done')break;
    const pref=at==='qty'?'100個くらい':at==='mat'?'おまかせ（相談したい）':at==='elec'?'使わない':at==='use'?'お店・ネットで売る':'わからない';
    if(at==='elec')elec=pref;const sel=await p.$(`#pk .pkopt[data-pkv="${pref}"]`);await (sel||await p.$('#pk .pkopt')).click()}
  await p.click('[data-pksub]');
  await p.waitForSelector('#mCq,#mPlans,.mstep',{timeout:30000,state:'attached'}).catch(()=>{});await p.waitForTimeout(500);
  const r=await p.evaluate(()=>{const {S}=window.__KM();return {codes:(S.anal||{}).codes||[],idea:S.idea,n:new Set((S.secs||[]).flatMap(s=>s.list.map(x=>x[0]))).size}});
  return {cat,item:own||item,elec,...r,errs}}finally{await c.close()}}
(async()=>{const b=await chromium.launch();const p0=await (await b.newContext()).newPage();await p0.goto(base);
  const PICK=await p0.evaluate(()=>{const m=document.documentElement.innerHTML.match(/const PICK=(\{.*?\});\n/);return JSON.parse(m[1])});
  const only=process.env.ONLY?new Set(process.env.ONLY.split(',')):null;
  const jobs=[];for(const c of PICK.cats){if(only&&!only.has(c.k))continue;for(const it of c.items)jobs.push([c.k,it,'']);}
  for(const [k,t] of OWN)if(!only||only.has(k))jobs.push([k,'',t]);
  const res=new Array(jobs.length);let next=0;
  await Promise.all(Array.from({length:+(process.env.PAR||4)},async()=>{while(next<jobs.length){const i=next++;try{res[i]=await one(b,...jobs[i])}catch(e){res[i]={cat:jobs[i][0],item:jobs[i][1]||jobs[i][2],codes:[],error:String(e).slice(0,160)}}}}));
  await b.close();let bad=0;
  for(const r of res){const why=[];if(r.error)why.push(r.error);if(r.errs&&r.errs.length)why.push('JSエラー '+r.errs[0]);
    if(!r.codes.some(x=>EXP[r.cat].test(x)))why.push('種類の工程が出ない');
    if(r.cat!=='elec'&&r.elec==='使わない'){const x=r.codes.filter(x=>NG_EL.test(x));if(x.length)why.push('電子を使わないのに '+x.join(','))}
    if(r.cat!=='food'&&!(r.cat==='pet'&&/フード|おやつ/.test(r.item))){const x=r.codes.filter(x=>NG_FOOD.test(x));if(x.length)why.push('食品でないのに '+x.join(','))}
    if(r.cat!=='cosme'){const x=r.codes.filter(x=>NG_COS.test(x));if(x.length)why.push('化粧品でないのに '+x.join(','))}
    if(!r.n)why.push('会社の候補が0社');
    if(why.length)bad++;
    if(why.length||process.env.SHOW)console.log(`${why.length?'×':'○'} ${r.cat.padEnd(7)} ${r.item}｜${(r.codes||[]).join(', ')}｜${r.n||0}社${why.length?'  ← '+why.join('／'):''}`)}
  console.log(`\n選択式 ${res.length}件中 ${res.length-bad}件 合格`);if(bad)process.exit(1)})();
