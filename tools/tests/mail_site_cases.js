// 見積の依頼で「メールですぐ届ける」が出るか、送る内容に入るか、確認メールのボタン（?send=）で送った結果が出るか。
// 使い方: リポジトリのルートで `python3 -m http.server 8765` を動かしてから node tools/tests/mail_site_cases.js [http://localhost:8765/] [スクショのフォルダ]
const {chromium}=require('playwright');const path=require('path');
const [base='http://localhost:8765/',shots]=process.argv.slice(2);
(async()=>{const b=await chromium.launch();let ng=0;const ok=(n,c,x)=>{console.log((c?'OK ':'NG ')+n+(c?'':' '+JSON.stringify(x)));if(!c)ng++};
  const c=await b.newContext({viewport:{width:1280,height:900}});
  await c.addInitScript(()=>(localStorage.setItem('katachi-lang',JSON.stringify({lang:'ja'})),sessionStorage.setItem('katachi-inp','free')));
  const posts=[];let mailName='',rfqMode='ok',stopName='';
  await c.route(/script\.google\.com/,r=>{let j={};try{j=JSON.parse(r.request().postData()||'{}')}catch(e){}posts.push(j);
    if(j.type==='mailable')return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,on:true,names:j.names.slice(0,1),stop:stopName?[stopName]:[],pii:['フォーム工業'],terms:'2026-12-23',max:10})});
    if(j.type==='rfq'||j.type==='consult'){
      if(rfqMode==='down')return r.abort();
      return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,id:'K261223-ABCD',dlv:{sent:(j.mail||[]).slice(0,1),pending:['手で届ける工業'],blocked:[]}})})}
    if(j.type==='rfqsend')return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,id:'K1',sent:['株式会社テスト'],skipped:['B工業']})});
    return r.fulfill({status:200,contentType:'application/json',body:'{"ok":true}'})});
  const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));await p.goto(base);
  await p.fill('#idea','店のロゴを入れたトートバッグを綿で100個作りたい。');await p.evaluate(()=>document.querySelector('#idea').form.requestSubmit());
  await p.waitForSelector('#mFspec,.stepnow',{timeout:20000});await p.waitForTimeout(400);
  // 国内の会社2社と海外1社を送り先にする
  const names=await p.evaluate(()=>{const D=window.KATACHI_DATA;const all=Object.entries(D.companies);const jp=all.filter(([,v])=>(v.country||'JP')==='JP').slice(0,2).map(x=>x[0]);const ab=all.filter(([,v])=>v.country&&v.country!=='JP').slice(0,1).map(x=>x[0]);return jp.concat(ab)});
  stopName=names[1];
  await p.evaluate(n=>window.KATACHI_RFQ(n),names);await p.waitForSelector('#rf',{timeout:10000});
  await p.waitForSelector('#f-mailsend',{timeout:8000}).catch(()=>{});
  const q=posts.find(x=>x.type==='mailable');
  ok('受付には国内の会社だけ聞く（海外は聞かない）',q&&q.names.length===2&&!q.names.includes(names[2]),q);
  ok('「メールですぐ届ける」とチェック（最初から入）',await p.$eval('#f-mailsend',x=>x.checked).catch(()=>false));
  ok('送り先の会社に「メールで届く」',await p.$$eval('#rf li[data-co] .chip.hi',a=>a.map(x=>x.textContent)).then(a=>a.includes('メールで届く')));
  ok('配信停止の会社に「KATACHIから届けられない」と、ほかの会社を選ぶ案内',await p.$$eval('#rf li[data-co] .chip',a=>a.map(x=>x.textContent)).then(a=>a.includes('KATACHIから届けられない'))&&/ほかの会社を選んでください/.test(await p.$eval('#rfTo',x=>x.textContent)));
  ok('担当者の箱の文言が変わる（送るとすぐ届く）',/送るとすぐKATACHIから届きます/.test(await p.$eval('#rfStaff',x=>x.textContent)));
  await p.evaluate(()=>{const r=document.querySelector('#wzRest');if(r)r.hidden=false;document.querySelectorAll('#rf details').forEach(d=>d.open=true)});
  // 必須を埋める
  await p.evaluate(()=>{const f=document.querySelector('#rf');f.dataset.who=1;f.querySelectorAll('.cks').forEach(x=>{const i=x.querySelector('input');if(i&&!x.querySelector('input:checked'))i.checked=true});
    f.querySelectorAll('select').forEach(s=>{if(!s.value&&s.options.length>1)s.selectedIndex=1});
    ['f-sum','f-qty','f-size','f-due'].forEach(id=>{const e=document.getElementById(id);if(e&&!e.value)e.value='テスト 100個'});
    document.getElementById('f-mail').value='a@example.com';document.getElementById('f-name')&&(document.getElementById('f-name').value='山田');document.getElementById('f-agree').checked=true});
  ok('フォームで電話番号・住所が必須になりうる会社があるときだけ、電話番号・住所の欄（任意）を出す',/フォーム工業/.test(await p.$eval('#piiBox',x=>x.textContent).catch(()=>''))&&!!(await p.$('#pii-tel'))&&!!(await p.$('#pii-addr')));
  ok('同意のところに、電話番号・住所をフォームで必須の会社に記入すると一文で書く',/電話番号・住所の記入が必須の問い合わせフォームの会社に送るときだけ/.test(await p.$eval('#f-agree',x=>x.closest('label').textContent)));
  await p.fill('#pii-tel','03-1111-2222');await p.fill('#pii-addr','東京都港区1-1');
  ok('送る人の名前・住所の欄は無い（送信者は KATACHI）',!(await p.$('#f-sname'))&&!(await p.$('#f-saddr')));
  ok('連絡先は「受ける」を選んだ会社にだけ伝えると書く',/「受ける」を選んだときだけ/.test(await p.$eval('#mlBox',x=>x.textContent)));
  await p.evaluate(()=>{const d=document.querySelector('#mlPrev');d.open=true;d.dispatchEvent(new Event('toggle'))});await p.waitForTimeout(200);
  const prev=await p.$eval('#mlPrev .trbox',x=>x.textContent);
  ok('見本の末尾の送信者は KATACHI',/送信者: KATACHI/.test(prev)&&!/依頼者）:/.test(prev),prev.slice(-120));
  ok('会社に届くメールの見本：要点あり、名前・メールなし',/ご担当者さま/.test(prev)&&/依頼の要点/.test(prev)&&!/a@example\.com|山田/.test(prev),prev.slice(0,200));
  if(shots){await p.$eval('#mlBox',x=>x.scrollIntoView());await p.waitForTimeout(200);await p.screenshot({path:path.join(shots,'mail_rfq.png')})}
  await p.evaluate(()=>document.querySelector('#rf').requestSubmit());await p.waitForTimeout(2500);
  const rq=posts.find(x=>x.type==='rfq');
  ok('依頼に mail（国内の会社名）・受付キー rk が入り、送る人は送らない',rq&&JSON.stringify(rq.mail)===JSON.stringify([q.names[0]])&&!rq.mail_sender&&/^[A-Za-z0-9]{20,}$/.test(rq.rk||'')&&rq.mail_off===false,rq&&{mail:rq.mail,rk:rq.rk,err:await p.$eval('#rfErr',x=>x.textContent).catch(()=>'')});
  ok('依頼に電話番号・住所と同意した規約の版が入る',rq&&rq.pii_form&&rq.pii_form.v==='2026-12-23'&&rq.pii_form.tel==='03-1111-2222'&&rq.pii_form.addr==='東京都港区1-1',rq&&rq.pii_form);
  const ov=await p.$eval('#ov',x=>x.textContent).catch(()=>'');
  ok('受付の画面: 受付番号・メールで届けた会社・これから届ける会社（まだ届いていない）を分けて出す',/K261223-ABCD/.test(ov)&&/KATACHIからメールで届けた会社/.test(ov)&&ov.includes(q.names[0])&&/KATACHIがこれから届ける会社/.test(ov)&&/まだ届いていません/.test(ov)&&/手で届ける工業/.test(ov),ov.slice(0,400));
  if(shots)await p.screenshot({path:path.join(shots,'mail_receipt.png')});
  // 受付に届かない（通信が切れた）→ 「受け付けました」と見せず、端末に残して、あとで同じ受付キーで送り直す
  { rfqMode='down';const p3=await c.newPage();p3.on('pageerror',e=>errs.push(e.message));await p3.goto(base);
    await p3.fill('#idea','店のロゴを入れたトートバッグを綿で100個作りたい。');await p3.evaluate(()=>document.querySelector('#idea').form.requestSubmit());
    await p3.waitForSelector('#mFspec,.stepnow',{timeout:20000});await p3.waitForTimeout(400);
    await p3.evaluate(n=>window.KATACHI_RFQ(n),names.slice(0,1));await p3.waitForSelector('#rf',{timeout:10000});await p3.waitForTimeout(600);
    await p3.evaluate(()=>{const f=document.querySelector('#rf');f.dataset.who=1;document.querySelectorAll('#rf details').forEach(d=>d.open=true);f.querySelectorAll('.cks').forEach(x=>{const i=x.querySelector('input');if(i&&!x.querySelector('input:checked'))i.checked=true});
      f.querySelectorAll('select').forEach(s=>{if(!s.value&&s.options.length>1)s.selectedIndex=1});['f-sum','f-qty','f-size','f-due'].forEach(id=>{const e=document.getElementById(id);if(e&&!e.value)e.value='テスト 100個'});
      document.getElementById('f-mail').value='b@example.com';document.getElementById('f-agree').checked=true;f.requestSubmit()});
    await p3.waitForSelector('#rfqRetryNow',{timeout:20000}).catch(()=>{});
    const t3=await p3.$eval('#ov',x=>x.textContent).catch(()=>'');
    const ob=await p3.evaluate(()=>JSON.parse(localStorage.getItem('katachi-outbox')||'[]'));
    ok('通信が切れたら「まだ受け付けられていません」（ありがとうございましたと出さない）・端末に残す',/まだ受け付けられていません/.test(t3)&&!/ありがとうございます/.test(t3)&&ob.length===1&&ob[0].p.type==='rfq'&&!ob[0].p.upload,{t:t3.slice(0,120),n:ob.length});
    if(shots)await p3.screenshot({path:path.join(shots,'mail_queued.png')});
    const tries=posts.filter(x=>x.type==='rfq'&&x.rk===ob[0].p.rk).length;
    ok('受付を確かめられるまで3回まで同じ受付キーで送る',tries===3,tries);
    rfqMode='ok';await p3.reload();await p3.waitForSelector('.obtoast',{timeout:15000}).catch(()=>{});
    const toast=await p3.$eval('.obtoast',x=>x.textContent).catch(()=>'');
    ok('ページを開き直すと自動で送り直し、受付番号を知らせる・端末から消す',/前に送れなかった依頼を受け付けました/.test(toast)&&/K261223-ABCD/.test(toast)&&!(await p3.evaluate(()=>localStorage.getItem('katachi-outbox'))),toast);
    ok('送り直しも同じ受付キー（受付が二重にしない）',posts.filter(x=>x.type==='rfq'&&x.rk===ob[0].p.rk).length===4);
    await p3.close(); }
  // チェックを外すと送らない
  // 前の形の確認メールのボタンから開く（届いているメールのために残す）
  const p2=await c.newPage();p2.on('pageerror',e=>errs.push(e.message));await p2.goto(base+'?send='+'A'.repeat(24));await p2.waitForTimeout(2500);
  const t2=await p2.$eval('#ov',x=>x.textContent).catch(()=>'');
  ok('?send= で送った結果（送った会社・担当者から打診する会社）',/送りました（1社）/.test(t2)&&/株式会社テスト/.test(t2)&&/担当者から打診する会社/.test(t2)&&!/send=/.test(p2.url()),t2.slice(0,200));
  if(shots)await p2.screenshot({path:path.join(shots,'mail_send.png')});
  ok('ページのエラーなし',!errs.length,errs);
  await b.close();console.log(ng?ng+'件 NG':'すべてOK');process.exit(ng?1:0)})();
