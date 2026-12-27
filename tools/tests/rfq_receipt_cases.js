const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const [base='http://127.0.0.1:8767/', where='/tmp', executablePath]=process.argv.slice(2);
(async()=>{
const browser=await chromium.launch({executablePath});
try{
 for(const scenario of ['receipt','ambiguous','attachment-failed']){
  const context=await browser.newContext({locale:'ja-JP',viewport:{width:375,height:812}});
  let calls=[];const err=[];
  await context.route(/googletagmanager|google-analytics/,route=>route.abort());
  await context.route(/script\.google\.com/,async route=>{
    const o=JSON.parse(route.request().postData()||'{}');calls.push(o);
    const co=(o.team||[]).map(t=>t.company);
    // 受付はすぐ番号を返し（届け先はまだ「これから」）、続く rfqafter で工場に送った結果を返す（2026-12-27）
    const body=o.type==='rfq'?(scenario==='ambiguous'?{ok:false,error:'unavailable'}:{ok:true,id:'K261207-AB12',after:'tok123',dlv:{sent:[],pending:co,blocked:[]}}):o.type==='rfqafter'?{ok:true,id:o.id,dlv:{sent:['速い工業テスト'],pending:[],blocked:[]}}:o.type==='file'?{ok:false,error:'size'}:{ok:true,on:false,names:[]};
    if(o.type==='rfq')await new Promise(r=>setTimeout(r,200));
    await route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(body)});
  });
  const p=await context.newPage();p.on('pageerror',e=>err.push(e.message));
  await p.goto(base);
  await p.click('[data-inp="free"]');
  await p.fill('#idea','大型犬用の折りたたみプール階段を1台。外も水中も階段式、幅広、使用荷重100kg。図面なし。');
  await p.setInputFiles('#fileIn',[{name:'image1.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64')},{name:'spec.txt',mimeType:'text/plain',buffer:Buffer.from('TEST')}]);
  await p.click('#cmp button.pri');
  await p.waitForSelector('#mCq [data-cqu],#gRfq',{state:'attached'});
  for(let i=0;i<5&&await p.locator('#mCq [data-cqu]').count();i++){await p.locator('#mCq [data-cqu]').click();await p.waitForTimeout(250)}
  await p.waitForSelector('#gRfq');
  assert.match(await p.locator('#gRfq').innerText(),/送信内容を確認する|まとめて依頼を確認/);
  await p.click('#gRfq');await p.waitForSelector('.qsum');
  assert.equal(await p.locator('#ov h2').first().innerText(),'送信内容の確認');
  assert.match(await p.locator('#rfTo').innerText(),/送り先/);
  assert.match(await p.locator('.qrequest').innerText(),/大型犬用/);
  assert.match(await p.locator('#qfilesCount').innerText(),/2/);
  assert.equal(await p.locator('.qcompact').getAttribute('open'),null);
  assert.equal(await p.locator('.wzopt-more').getAttribute('open'),null);
  assert.equal(calls.filter(x=>x.type==='rfq').length,0);
  if(scenario==='receipt')await p.screenshot({path:where+'/kat-review.png'});
  await p.click('[data-qedit]');
  await p.fill('#f-sum','大型犬用の階段。外・水中の両方。使用荷重100kg、短い踏み板。');
  await p.click('[data-qedit]');
  assert.match(await p.locator('.qrequest').innerText(),/短い踏み板/);
  // Use the same upload path; optionally remove attachments in the other cases.
  await p.click('.qcompact summary');
  if(await p.locator('#f-draft:checked').count())await p.uncheck('#f-draft');
  if(scenario!=='attachment-failed')for(let i=0;i<2;i++)await p.locator('#mediaBox .mx').first().click();
  await p.click('.qcompact summary');
  await p.locator('#qkWho .qkopt').last().click();
  await p.fill('#f-mail','test@example.invalid');await p.check('#f-agree');
  await p.evaluate(()=>{const f=document.querySelector('#rf');f.requestSubmit();f.requestSubmit()});
  if(scenario==='ambiguous'){
    // 受付を確かめられない：「ありがとうございます」と見せず、端末に残して同じ受付キーで送り直す（2026-12-23）
    await p.locator('#rfqReceiptTitle').filter({hasText:'まだ受け付けられていません'}).waitFor({timeout:30000});
    const ob=await p.evaluate(()=>JSON.parse(localStorage.getItem('katachi-outbox')||'[]'));
    assert.equal(ob.length,1);assert.equal(ob[0].p.email===undefined,true);
    const rq=calls.filter(x=>x.type==='rfq');assert.equal(rq.length,3);assert.equal(new Set(rq.map(x=>x.rk)).size,1);
    assert.equal(await p.locator('#rf').count(),0);
  } else {
    await p.locator('#rfqReceiptTitle').waitFor();
    assert.match(await p.locator('#rfqReceiptTitle').innerText(),/ありがとうございます/);
    assert.match(await p.locator('.qreceipt').innerText(),/受付番号 K261207-AB12/);
    assert.equal(await p.locator('#rf').count(),0);
    // 添付を送り終えてから rfqafter を1回（受付番号と合言葉）。返ってきたら届き具合を書き換える
    await p.locator('.qreceipt .dlvbox').filter({hasText:'速い工業テスト'}).waitFor({timeout:5000});
    const ra=calls.filter(x=>x.type==='rfqafter');assert.equal(ra.length,1);assert.equal(ra[0].id,'K261207-AB12');assert.equal(ra[0].t,'tok123');
    const ia=calls.findIndex(x=>x.type==='rfqafter'),lf=calls.map(x=>x.type).lastIndexOf('file');assert.ok(lf<ia);
    assert.match(await p.locator('.qreceipt .dlvbox').innerText(),/メールで届けた会社/);
    if(scenario==='attachment-failed')assert.match(await p.locator('.qreceipt').innerText(),/ファイルは送れませんでした/);
    else await p.screenshot({path:where+'/kat-receipt.png'});
    await p.click('#rfqReceiptHome');assert.equal(await p.locator('#ov .sheet').count(),0);
  }
  if(scenario!=='ambiguous')assert.equal(calls.filter(x=>x.type==='rfq').length,1);
  assert.match(calls.find(x=>x.type==='rfq').idea,/短い踏み板/);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  assert.deepEqual(err,[]);
  await context.close();console.log('PASS '+scenario);
 }
}finally{await browser.close()}
})().catch(err=>{console.error(err);process.exit(1)});
