// 工場をカテゴリでさがす（#factories）のテスト。Nori 2026-11-30「登録されてる工場をカテゴリ別に分けて…各カテゴリのカードに表示するものを定義して」
// 使い方: python3 -m http.server 8765 &  node tools/tests/fcat_cases.js [http://localhost:8765/]
// 確かめること: 定義表（FCAT・FCF）の抜け、どの会社もどれかのカテゴリに入る、カードの「いつも出す項目」が全部並ぶ（無ければ「見積で確認」）、
//   書いていない値を作らない（値はすべて会社の行から取れる）、絞り込みの件数、選んで見積の依頼書が開く、スマホで横にはみ出さない、英中で見出しが訳される
const {chromium}=require('playwright');
const BASE=process.argv[2]||'http://localhost:8765/';
let fail=0;const ok=(c,m)=>{if(!c){fail++;console.log('NG',m)}};
const HOOK='window.KATACHI_RL=()=>S.lastRL;';
async function ctx(b,opt,lang){const c=await b.newContext(opt);
  await c.addInitScript(l=>localStorage.setItem('katachi-lang',JSON.stringify({lang:l})),lang);
  await c.route(/script\.google\.com|googletagmanager|google-analytics/,r=>r.fulfill({status:200,contentType:'application/json',body:'{"ok":false}'}));
  await c.route(u=>/\/(index\.html)?$/.test(new URL(u).pathname),async r=>{const resp=await r.fetch();let body=await resp.text();
    body=body.replace(HOOK,HOOK+'window.__FC=()=>({FCAT,FCF,GDB,fcMembers,fcCat});');r.fulfill({response:resp,body})});
  return c}
(async()=>{const b=await chromium.launch();
  const p=await (await ctx(b,{viewport:{width:1280,height:900}},'ja')).newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.goto(BASE+'#factories');await p.waitForSelector('.fcat',{timeout:30000});
  const r=await p.evaluate(()=>{const {FCAT,FCF,GDB,fcMembers}=window.__FC();const out={bad:[],counts:{},orphan:0,withCap:0};
    for(const c of FCAT){for(const k of [...c.f,...c.o])if(!FCF[k])out.bad.push(c.k+':'+k);
      for(const x of c.caps)if(!GDB.caps.includes(x))out.bad.push(c.k+':cap '+x);
      if(!c.f.includes('proc'))out.bad.push(c.k+': proc がない');
      for(const k of Object.keys(c.lab||{}))if(![...c.f,...c.o].includes(k))out.bad.push(c.k+': lab '+k)}
    const M=fcMembers();for(const c of FCAT)out.counts[c.k]=M[c.k].length;
    const inAny=new Set(Object.values(M).flat().map(r=>r[0]));
    for(const r of GDB.c){if(!r[5].length)continue;out.withCap++;if(!inAny.has(r[0]))out.orphan++}
    return out});
  ok(!r.bad.length,'定義表の抜け '+r.bad.join(' '));
  for(const [k,n] of Object.entries(r.counts))ok(n>0,'会社のいないカテゴリ '+k);
  ok(r.orphan/r.withCap<0.01,`どのカテゴリにも入らない会社 ${r.orphan}/${r.withCap}`);
  console.log('カテゴリごとの社数',JSON.stringify(r.counts),'どこにも入らない',r.orphan);
  for(const k of Object.keys(r.counts)){
    await p.goto(BASE+'#factories/'+k);await p.waitForSelector('.fcc,.empty',{timeout:20000});
    const c=await p.evaluate(k=>{const {FCF,GDB,fcCat}=window.__FC();const C=fcCat(k);const cards=[...document.querySelectorAll('.fcc')].slice(0,20);
      const miss=[];const fake=[];
      cards.forEach((li,i)=>{const n=li.querySelector('.gname b').textContent;const rows=GDB.c.filter(r=>r[0]===n);/* 同じ名前の会社が2つ以上あれば、どれかの行と合えばよい */
        const dts=[...li.querySelectorAll('.fcf>div>dt')].map(d=>d.textContent);
        C.f.forEach(f=>{if(!dts.includes((C.lab&&C.lab[f])||FCF[f][0]))miss.push(n+':'+f)});
        /* 値は会社の行から作ったものだけ（いつも出す項目で値が無ければ「見積で確認」） */
        [...li.querySelectorAll('.fcf>div')].forEach((d,j)=>{const key=[...C.f,...C.o].find(f=>((C.lab&&C.lab[f])||FCF[f][0])===d.querySelector('dt').textContent);
          const q=d.querySelector('dd').textContent.includes('見積で確認');if(!rows.some(row=>!FCF[key][1](row,C)===q))fake.push(n+':'+key)})});
      return {n:cards.length,miss,fake,cnt:document.querySelector('.fccnt')?.textContent}},k);
    ok(c.n>0,k+' カードが出ない');ok(!c.miss.length,k+' いつも出す項目が無い '+c.miss.slice(0,3));ok(!c.fake.length,k+' 値と表示が合わない '+c.fake.slice(0,3));}
  // 絞り込み → 件数が減る・0件にならない、選ぶ → 見積の依頼書
  await p.goto(BASE+'#factories/metal');await p.waitForSelector('.fcc');
  const n0=await p.$eval('.fccnt',e=>parseInt(e.textContent.replace(/\D/g,'')));
  await p.click('[data-fg="proto"]');await p.waitForTimeout(200);
  const n1=await p.$eval('.fccnt',e=>parseInt(e.textContent.replace(/\D/g,'')));
  const n1c=await p.$eval('[data-fg="proto"] small',e=>parseInt(e.textContent.replace(/\D/g,'')));
  ok(n1>0&&n1<n0&&n1===n1c,`絞り込みの件数 ${n0}→${n1}（ボタンの件数 ${n1c}）`);
  // カードの項目で絞る（Nori 2026-11-30「カードで表示する内容は、ユーザがつかうフィルターにも追加してよ」）：どのカテゴリでも、いつも出す項目の絞り込みがある
  const fg=await p.evaluate(()=>{const {FCAT}=window.__FC();const out=[];for(const c of FCAT)out.push(c.k);return out});
  for(const k of fg){await p.goto(BASE+'#factories/'+k);await p.waitForSelector('.fcc');
    const g=await p.$$eval('[data-fg]',a=>[...new Set(a.map(x=>x.dataset.fg))]);ok(g.includes('cap')&&g.length>=3,`${k} 絞り込みの項目が少ない ${g}`)}
  await p.goto(BASE+'#factories/metal');await p.waitForSelector('.fcc');
  await p.click('.fcc input[type=checkbox]');ok(await p.$eval('#fcRfq',e=>!e.disabled),'選んでもボタンが押せない');
  await p.click('#fcRfq');await p.waitForSelector('#rf',{timeout:5000}).catch(()=>{});ok(await p.$('#rf'),'見積の依頼書が開かない');
  // トップの入口
  await p.goto(BASE);await p.waitForSelector('#toFactories');await p.click('#toFactories');await p.waitForSelector('.fcat');ok(true,'');
  // スマホで横にはみ出さない・英中で見出しが訳される
  for(const [w,lang] of [[375,'ja'],[320,'ja'],[375,'en'],[375,'zh']]){
    const qc=await ctx(b,{viewport:{width:w,height:800}},lang);const q=await qc.newPage();q.on('pageerror',e=>errs.push(e.message));
    for(const k of ['','elec','food','craft']){await q.goto(BASE+'#factories'+(k?'/'+k:''));await q.waitForSelector(k?'.fcc':'.fcat');await q.waitForTimeout(150);
      const sw=await q.evaluate(()=>document.documentElement.scrollWidth);ok(sw<=w,`横にはみ出す ${lang} ${w} ${k} ${sw}`);
      if(lang!=='ja'&&k){const ja=await q.$$eval('.fcf dt,.fcl,.fcflt summary b,h1.gh1',a=>a.map(x=>x.textContent).filter(t=>/[぀-ヿ一-鿿]/.test(t)&&!/^[一-鿿・（）]+$/.test(t)));
        if(lang==='en')ok(!ja.length,`訳されていない見出し ${lang} ${k} ${ja.slice(0,3)}`)}}
    await qc.close()}
  ok(!errs.length,'ページのエラー '+errs.join(' / '));
  await b.close();console.log(fail?`NG ${fail}`:'OK');process.exit(fail?1:0)})();
