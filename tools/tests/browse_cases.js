// 探しやすさ（2026-12-27 Nori「エアビアンドビーのUIUXがよいからとりいれて」）のテスト。
// 使い方: python3 -m http.server 8765 &  node tools/tests/browse_cases.js [http://localhost:8765/]
// 確かめること: カテゴリのアイコン、♡で保存（ナビの数・保存した会社・外す・この端末に残る）、最近見た会社、
//   スマホの絞り込みは下から出る画面で「結果を表示 · ◯社」と一覧の件数が合う、会社の詳しい情報の下のボタンが画面に入る、横にはみ出さない、英語で訳される
const {chromium}=require('playwright');
const BASE=process.argv[2]||'http://localhost:8765/';
let fail=0;const ok=(m,c,x)=>{console.log((c?'OK ':'NG ')+m+(c?'':' '+JSON.stringify(x??'')));if(!c)fail++};
async function ctx(b,w,lang){const c=await b.newContext({viewport:{width:w,height:800}});
  await c.addInitScript(l=>localStorage.setItem('katachi-lang',JSON.stringify({lang:l})),lang);
  await c.route(/script\.google\.com|googletagmanager|google-analytics/,r=>r.fulfill({status:200,contentType:'application/json',body:'{"ok":false}'}));return c}
const hs=p=>p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
(async()=>{const b=await chromium.launch();const errs=[];
  {const c=await ctx(b,375,'ja');const p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));
    await p.goto(BASE);await p.waitForSelector('#pk .pkcat');
    ok('最初の画面の種類10個すべてにアイコン',await p.$$eval('#pk .pkcat',a=>a.length===10&&a.every(x=>x.querySelector('.ic svg'))));
    ok('保存がないときはナビに♡を出さない',await p.$eval('#svNav',e=>e.hidden));
    await p.evaluate(()=>location.hash='factories');await p.waitForSelector('.fcat');
    ok('カテゴリ13個すべてにアイコン',await p.$$eval('.fcat',a=>a.length===13&&a.every(x=>x.querySelector('.ic svg'))));
    await p.evaluate(()=>location.hash='factories/metal');await p.waitForSelector('.fcc');
    ok('カテゴリの帯にアイコン、スマホでは上に残る',await p.evaluate(()=>{const t=document.querySelector('.fcstick');return getComputedStyle(t).position==='sticky'&&document.querySelectorAll('.fctabs a .ic').length===13}));
    const n0=await p.$eval('.fccnt',e=>+e.textContent.replace(/\D/g,''));
    await p.click('#fcFltB');await p.waitForSelector('#ov .fsh');
    await p.click('#ov [data-fg="proto"]');await p.waitForTimeout(150);
    const sh=await p.$eval('#fcShow',e=>+e.textContent.replace(/\D/g,''));
    const chip=await p.$eval('#ov [data-fg="proto"] small',e=>+e.textContent.replace(/\D/g,''));
    ok('絞り込みの画面：押すと「結果を表示」の件数が変わり、ボタンの件数と合う',sh>0&&sh<n0&&sh===chip,{n0,sh,chip});
    ok('絞り込みの画面のボタンは画面の下に入る',await p.$eval('#fcShow',e=>{const r=e.getBoundingClientRect();return r.bottom<=innerHeight&&r.top>innerHeight-120}));
    await p.click('#fcShow');await p.waitForSelector('.fcc');
    ok('結果を表示で一覧の件数が同じになり、絞り込みの数が出る',await p.$eval('.fccnt',e=>+e.textContent.replace(/\D/g,''))===sh&&await p.$eval('#fcFltB .n',e=>e.textContent.trim()==='1'),sh);
    await p.click('#fcFltB');await p.waitForSelector('#ov .fsh');await p.click('#ov #fcClr');await p.click('#ov .x');await p.waitForTimeout(200);
    ok('すべて外して閉じると元の件数',await p.$eval('.fccnt',e=>+e.textContent.replace(/\D/g,''))===n0);
    const name=await p.$eval('.fcc .gname b',e=>e.textContent);
    await p.click('.fcc .heart');await p.waitForTimeout(100);
    ok('♡で保存：押した状態・お知らせ・ナビに1',await p.evaluate(()=>document.querySelector('.fcc .heart').getAttribute('aria-pressed')==='true'&&!!document.querySelector('#svToast')&&!document.querySelector('#svNav').hidden&&document.querySelector('#svNav b').textContent==='1'));
    ok('♡を押してもカードは選ばれない',await p.$eval('.fcc input[type=checkbox]',e=>!e.checked));
    await p.click('.fcc:nth-child(2) [data-prof]');await p.waitForSelector('#ov .pfact');await p.waitForTimeout(300);
    ok('詳しい情報の下のボタン（保存・選ぶ）は画面の下に残る',await p.$eval('#ov .pfact',e=>{const r=e.getBoundingClientRect();return r.bottom<=innerHeight+1&&r.top<innerHeight&&!!e.querySelector('.heart')}));
    ok('詳しい情報のボタンは1行',await p.$eval('#ov .pfact',e=>e.getBoundingClientRect().height<90));
    const seenName=await p.$eval('#ov .sh h2',e=>e.textContent.trim());
    await p.click('#ov .x');
    await p.reload();await p.waitForSelector('.fcc');
    ok('保存はこの端末に残る（読み直しても押した状態）',await p.evaluate(n=>[...document.querySelectorAll('.fcc')].some(li=>li.querySelector('.gname b').textContent===n&&li.querySelector('.heart').getAttribute('aria-pressed')==='true'),name));
    await p.click('#svNav');await p.waitForSelector('.svpg');await p.waitForTimeout(300);
    ok('保存した会社：保存した1社がカードで出る',await p.$$eval('.svpg .fcc .gname b',(a,n)=>a.length===1&&a[0].textContent===n,name));
    ok('最近見た会社：詳しく見た会社が出る',await p.$$eval('.svseen b',(a,n)=>a.some(x=>x.textContent===n),seenName),seenName);
    await p.click('.svpg .fcc input[type=checkbox]');ok('保存した会社から選んで見積を依頼できる',await p.$eval('#fcRfq',e=>!e.disabled));
    ok('横にはみ出さない（保存した会社 375）',await hs(p)<=0,await p.evaluate(()=>[document.documentElement.scrollWidth,...[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).slice(0,5).map(e=>e.className+':'+Math.round(e.getBoundingClientRect().right))]));
    await p.click('.svpg .fcc .heart');await p.waitForTimeout(300);
    ok('外すと一覧から消え、ナビの♡も消える',!(await p.$('.svpg .fcc'))&&await p.$eval('#svNav',e=>e.hidden));
    await c.close()}
  /* ②（#co）のカードにも♡ */
  {const c=await ctx(b,1280,'ja');const p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));await p.goto(BASE);await p.waitForSelector('#pk');
    await p.click('.pkcat[data-pkv="goods"]');await p.click('#pk .pkopt[data-pkv="マグカップ"]');await p.click('#pk .pkopt[data-pkv="100個くらい"]');
    for(let i=0;i<14;i++){const at=await p.$eval('#pk',e=>e.dataset.at);if(at==='done')break;await (await p.$('#pk .pkopt')).click()}
    await p.click('[data-pksub]');await p.waitForSelector('.stepnow',{timeout:30000});for(let i=0;i<6&&await p.$('#mCq');i++){await p.click('#mCq [data-cqu]');await p.waitForTimeout(250)}
    ok('②の会社のカードにも♡',await p.$$eval('#app [data-save]',a=>a.length>0));
    const sel=()=>p.$$eval('#app input[type=checkbox]:checked,#app input[type=radio]:checked',a=>a.map(x=>x.dataset.onepick||x.dataset.pick||x.dataset.swapn||'').join('|'));const before=await sel();const h=await p.$('#app .opt [data-save]');
    if(h){await h.click();ok('②で♡を押しても選んだ会社は変わらない',await sel()===before)}
    await c.close()}
  /* 英語・中国語・320 */
  for(const [w,lang] of [[375,'en'],[320,'ja'],[375,'zh']]){const c=await ctx(b,w,lang);await c.addInitScript(()=>localStorage.setItem('katachi-saved',JSON.stringify([{n:'__none__',p:''}])));const p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));
    await p.goto(BASE+'#factories/food');await p.waitForSelector('.fcc');await p.waitForTimeout(200);
    ok(`横にはみ出さない（工場の一覧 ${lang} ${w}）`,await hs(p)<=0,await hs(p));
    await p.click('#fcFltB');await p.waitForSelector('#ov .fsh');await p.waitForTimeout(200);
    if(lang==='en')ok('英語：絞り込みの画面のボタンが訳される',await p.$eval('#fcShow',e=>/Show results/.test(e.textContent)&&!/[぀-ヿ]/.test(e.textContent)),await p.$eval('#fcShow',e=>e.textContent));
    ok(`横にはみ出さない（絞り込み ${lang} ${w}）`,await p.$eval('#ov .sheet',e=>e.scrollWidth<=e.clientWidth));
    await p.click('#ov .x');await p.evaluate(()=>location.hash='saved');await p.waitForSelector('.svpg');await p.waitForTimeout(200);
    if(lang==='en')ok('英語：保存した会社の見出しが訳される',await p.$eval('.svpg h1',e=>e.textContent==='Saved companies'),await p.$eval('.svpg h1',e=>e.textContent));
    await c.close()}
  ok('ページのエラーなし',!errs.length,errs);
  await b.close();console.log(fail?`NG ${fail}`:'すべてOK');process.exit(fail?1:0)})();
