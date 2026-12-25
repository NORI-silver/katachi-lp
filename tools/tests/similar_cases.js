// 送る画面の「似た会社にも一緒に問い合わせませんか？」（Nori 2026-12-25「スーモみたいに…おすすめ類似事業者をサジェストして、一括で問い合わせ」）
// 選んだ会社と同じ工程を受けられる国内の会社が選んだ状態で出て、外すと送り先から外れ、送ると選んだ会社と一緒に届く。
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const [base='http://127.0.0.1:8769/', shots='/tmp', executablePath]=process.argv.slice(2);
const CASES=[
 ['one','オリジナルのロゴ入りTシャツを50枚作りたい。綿100%。'],
 ['steps','アルミの板金で作る小さな機械のカバーを30個。黒の粉体塗装。図面はあります。'],
 ['design','大型犬用の折りたたみプール階段を1台。外も水中も階段、金属製、100kgまで。図面なし。'],
 ['maker','大型犬用の車椅子を1台作りたい。後ろ足の補助輪、幅や長さを体に合わせる。'],
];
(async()=>{
 const browser=await chromium.launch({executablePath});
 try{
  for(const [kind,idea] of CASES){
   for(const vw of [375,1280]){
   const c=await browser.newContext({locale:'ja-JP',viewport:{width:vw,height:900}});
   const sent=[],errors=[],mailable=[];
   await c.route(/googletagmanager|google-analytics/,r=>r.abort());
   await c.route(/script\.google\.com/,async r=>{
    const o=JSON.parse(r.request().postData()||'{}');if(o.type==='rfq')sent.push(o);if(o.type==='mailable')mailable.push(o.names);
    await r.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(o.type==='rfq'?{ok:true,id:'K261225-SIM1'}:{ok:true,on:false,names:[]})});
   });
   const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));
   await p.goto(base);await p.evaluate(()=>sessionStorage.setItem('katachi-inp','free'));await p.reload();
   await p.click('[data-inp="free"]');await p.fill('#idea',idea);await p.click('#cmp button.pri');
   await p.waitForSelector('#mCq [data-cqu],#gRfq',{state:'attached'});
   for(let i=0;i<6&&await p.locator('#mCq [data-cqu]').count();i++){await p.locator('#mCq [data-cqu]').first().click();await p.waitForTimeout(250)}
   await p.locator('#gRfq').waitFor();
   await p.click('#gRfq');await p.locator('#rfToCount').waitFor();
   const chosen=await p.locator('#rfTo li[data-co]').evaluateAll(xs=>xs.map(x=>x.dataset.co));
   const sims=await p.locator('#rfSim input[data-sim]').evaluateAll(xs=>xs.map(x=>[x.dataset.sim,x.checked]));
   console.log(kind,vw,'chosen',chosen.length,'sims',sims.map(x=>x[0]).join(' / '));
   assert.ok(sims.length>=1&&sims.length<=4,kind+': suggestions '+sims.length);
   assert.ok(sims.every(x=>x[1]),'checked by default');
   const base0=chosen.filter(n=>!sims.some(s=>s[0]===n));
   assert.equal(base0.length+sims.length,chosen.length,'suggestions added to recipients');
   assert.equal(+await p.locator('#rfToCount').innerText(),chosen.length);
   assert.ok(chosen.length<=8);
   assert.ok(sims.every(s=>!base0.includes(s[0])),'no duplicates');
   // 1社外すと送り先から外れる
   const off=sims[0][0];
   await p.locator('#rfSim .rfsimc').first().click();
   assert.equal(await p.locator('#rfSim input[data-sim]').first().isChecked(),false);
   assert.equal(+await p.locator('#rfToCount').innerText(),chosen.length-1);
   assert.equal(await p.locator(`#rfTo li[data-co="${off}"]`).count(),0);
   assert.ok(!mailable.length||!mailable[mailable.length-1].includes(off),'mail check follows recipients');
   if(vw===375)await p.screenshot({path:shots+'/similar-'+kind+'.png',fullPage:false});
   await p.locator('#rfSim').scrollIntoViewIfNeeded();if(vw===375)await p.screenshot({path:shots+'/similar-'+kind+'-box.png'});
   await p.locator('#qkWho .qkopt').last().click();
   if(await p.locator('#f-draft:checked').count()){await p.click('.qcompact summary');await p.uncheck('#f-draft');await p.click('.qcompact summary')}
   await p.fill('#f-mail','test@example.invalid');await p.check('#f-agree');
   await p.evaluate(()=>document.querySelector('#rf').requestSubmit());
   await p.locator('#rfqReceiptTitle').waitFor();
   assert.equal(sent.length,1);
   const team=sent[0].team.map(x=>x.company);
   assert.deepEqual([...team].sort(),chosen.filter(n=>n!==off).sort());
   assert.ok(sent[0].team.every(x=>x.step),'every recipient has a role');
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
   assert.deepEqual(errors,[]);
   await c.close();console.log('PASS '+kind+' '+vw);
   }
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
