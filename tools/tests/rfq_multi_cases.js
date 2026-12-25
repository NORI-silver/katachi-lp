const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const [base='http://127.0.0.1:8769/', shots='/tmp', executablePath]=process.argv.slice(2);
(async()=>{
 const browser=await chromium.launch({executablePath});
 try{
  for(const [kind,idea,selector] of [
   ['design','大型犬用の折りたたみプール階段を1台。外も水中も階段、金属製、100kgまで。図面なし。','[data-dsn]'],
   ['maker','大型犬用の車椅子を1台作りたい。後ろ足の補助輪、幅や長さを体に合わせる。','[data-mk]']
  ]){
   const c=await browser.newContext({locale:'ja-JP',viewport:{width:375,height:812}});
   const sent=[],errors=[];
   await c.route(/googletagmanager|google-analytics/,r=>r.abort());
   await c.route(/script\.google\.com/,async r=>{
    const o=JSON.parse(r.request().postData()||'{}');if(o.type==='rfq')sent.push(o);
    await r.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(o.type==='rfq'?{ok:true,id:'K261207-XQ11'}:{ok:true,on:false,names:[]})});
   });
   const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));
   await p.goto(base);
   await p.click('[data-inp="free"]');await p.fill('#idea',idea);await p.click('#cmp button.pri');
   await p.waitForSelector('#mCq [data-cqu],#gRfq',{state:'attached'});
   for(let i=0;i<5&&await p.locator('#mCq [data-cqu]').count();i++){await p.locator('#mCq [data-cqu]').click();await p.waitForTimeout(250)}
   await p.locator('#gRfq').waitFor();
   const group=kind==='design'?'#mDesign':'#mPlans';
   await p.locator(group+' details.alts summary').click();
   const picks=p.locator(group+' '+selector);
   const v=await picks.evaluateAll(xs=>xs.map(x=>[x.dataset.dsn||x.dataset.mk,x.checked,x.type]));
   assert.ok(v.length>=2&&v.every(x=>x[2]==='checkbox'),JSON.stringify(v));
   assert.equal(v.filter(x=>x[1]).length,1);
   const first=v.findIndex(x=>x[1]), second=v.findIndex(x=>!x[1]);const names=[v[first][0],v[second][0]];
   await picks.nth(second).check();
   assert.ok(await picks.nth(first).isChecked());
   assert.match(await p.locator('#dock').innerText(),/2社を選択中/);
   assert.match(await p.locator('#gRfq').innerText(),/まとめて依頼を確認/);
   await picks.nth(second).uncheck();assert.equal(await picks.nth(first).isChecked(),true);
   await picks.nth(second).check();
   await p.click('#gRfq');await p.locator('#rfToCount').waitFor();
   await p.locator('#rfSim input[data-sim]:checked').evaluateAll(xs=>xs.forEach(x=>x.click()));/* 似た会社のおすすめは similar_cases.js で確かめる。ここでは外す */
   assert.equal(await p.locator('#rfToCount').innerText(),'2');
   assert.deepEqual(await p.locator('#rfTo li[data-co]').evaluateAll(xs=>xs.map(x=>x.dataset.co)),names);
   assert.equal(sent.length,0);
   await p.screenshot({path:shots+'/rfq-multi-'+kind+'.png'});
   await p.locator('#qkWho .qkopt').last().click();
   if(await p.locator('#f-draft:checked').count()){await p.click('.qcompact summary');await p.uncheck('#f-draft');await p.click('.qcompact summary')}
   await p.fill('#f-mail','test@example.invalid');await p.check('#f-agree');
   await p.evaluate(()=>{const f=document.querySelector('#rf');f.requestSubmit();f.requestSubmit()});
   await p.locator('#rfqReceiptTitle').waitFor();
   assert.equal(sent.length,1);assert.deepEqual(sent[0].team.map(x=>x.company),names);
   assert.equal(sent[0].idea,idea);
   assert.match(await p.locator('.qreceipt').innerText(),/2社分の依頼をKATACHIが受け付けました/);
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
   assert.deepEqual(errors,[]);
   await c.close();console.log('PASS '+kind);
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
