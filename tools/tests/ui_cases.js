// 全面リニューアル（2026-11）の画面の流れを確かめる：トップ→整理した条件→会社→確認して送る→受付。
// スマホ（375・320）とPC、日英中で、横スクロールが出ないこと・ページのエラーがないことも確かめる。
// 使い方: リポジトリのルートで `python3 -m http.server 8765` を動かしてから node tools/tests/ui_cases.js [http://localhost:8765/] [スクショのフォルダ]
const {chromium}=require('playwright');const path=require('path');
const [base='http://localhost:8765/',shots]=process.argv.slice(2);
(async()=>{const b=await chromium.launch();let ng=0;const ok=(n,c,x)=>{console.log((c?'OK ':'NG ')+n+(c?'':' '+JSON.stringify(x)));if(!c)ng++};
  const ctx=async(w,h,lang)=>{const c=await b.newContext({viewport:{width:w,height:h}});await c.addInitScript(l=>localStorage.setItem('katachi-lang',JSON.stringify({lang:l})),lang);return c};
  const hs=p=>p.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
  /* 0. トップは選択式が主役（Nori 2026-12-01「基本選択式にして。自由記述はベータとしてタブ切り替えで」）：
     押すだけで 種類→作る物→数量…→確認 と進み、選び直せて、送ると②（#co）へ。選んだ内容は文章で書くタブに引き継ぐ */
  {const c=await ctx(375,667,'ja');await c.route(/script\.google\.com|googletagmanager/,r=>r.fulfill({status:200,body:'{}'}));const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));await p.goto(base);
    const t0=await p.evaluate(()=>({pk:!!document.querySelector('#pk'),tabs:[...document.querySelectorAll('[data-inp]')].map(b=>b.dataset.inp+':'+b.getAttribute('aria-selected')),beta:!!document.querySelector('[data-inp="free"] .beta'),
      cats:document.querySelectorAll('#pk .pkcat').length,ta:!!document.querySelector('#idea')?.offsetParent,cat1:(()=>{const e=document.querySelector('#pk .pkcat');const z=e&&e.getBoundingClientRect();return !!z&&z.bottom<=innerHeight})()}));
    ok('最初は「選んで伝える」、文章で書くはベータのタブ',t0.pk&&t0.tabs.join()==='pick:true,free:false'&&t0.beta&&!t0.ta,t0);
    ok('1問目は種類（10）で、最初の画面に入る（375×667）',t0.cats===10&&t0.cat1,t0);
    ok('横スクロールなし（選択式 375）',await hs(p)<=0,await hs(p));
    await p.click('.pkcat[data-pkv="goods"]');await p.click('#pk .pkopt[data-pkv="マグカップ"]');await p.click('#pk .pkopt[data-pkv="100個くらい"]');
    const chip=await p.$$eval('#pk .pkc',x=>x.map(e=>e.textContent));
    ok('答えたものは押して選び直せる形で残る',chip.some(t=>/マグカップ/.test(t))&&chip.some(t=>/100個/.test(t)),chip);
    for(let i=0;i<14;i++){const at=await p.$eval('#pk',e=>e.dataset.at);if(at==='done')break;const v={use:'配る（ノベルティ・記念品）',mat:'陶器・ガラス',elec:'使わない',due:'3か月以内'}[at]||'わからない';
      const b=await p.$(`#pk .pkopt[data-pkv="${v}"]`);await (b||await p.$('#pk .pkopt')).click()}
    await p.click('#pk .pkedit >> nth=2');ok('確認から選び直せる（数量）',await p.$eval('#pk',e=>e.dataset.at)==='qty');
    await p.click('#pk .pkopt[data-pkv="1,000個くらい"]');
    const sm=await p.evaluate(()=>({at:document.querySelector('#pk').dataset.at,sum:[...document.querySelectorAll('#pk .pksum dd')].map(e=>e.textContent).join('|')}));
    ok('選び直すと確認に戻り、答えが変わる',sm.at==='done'&&/1,000個くらい/.test(sm.sum)&&/マグカップ/.test(sm.sum),sm);
    ok('横スクロールなし（選択式の確認 375）',await hs(p)<=0,await hs(p));
    if(shots)await p.screenshot({path:path.join(shots,'ui_pick.png'),fullPage:true});
    await p.click('[data-pksub]');await p.waitForSelector('.stepnow',{timeout:30000});await p.waitForTimeout(400);
    const pq=await p.evaluate(()=>({hash:location.hash,n:document.querySelector('#mCq .cqn b')?.textContent||'0'}));
    ok('送ると②（#co）、聞き直す質問は多くても2問',pq.hash==='#co'&&+(pq.n.split('/')[1]||0)<=2,pq);
    for(let i=0;i<6&&await p.$('#mCq');i++){await p.click('#mCq [data-cqu]');await p.waitForTimeout(300)}
    const rows=await p.$$eval('#mCond .cdr',a=>a.map(r=>[r.querySelector('dt').textContent,r.querySelector('.cdt').textContent]));
    ok('整理した条件：数量・材料・納期は「あなたの入力」',['数量','材料','納期'].every(k=>rows.some(([t,l])=>t===k&&l==='あなたの入力')),rows);
    await p.evaluate(()=>{location.hash='home'});await p.waitForSelector('#pk');
    ok('入力に戻ると選んだ答えが残る（確認）',await p.$eval('#pk',e=>e.dataset.at)==='done');
    await p.click('[data-inp="free"]');const fv=await p.inputValue('#idea');
    ok('文章で書くに切り替えると、選んだ内容が文章で入る',/マグカップを作りたい/.test(fv)&&/数量：1,000個くらい/.test(fv),fv);
    ok('ページのエラーなし（選択式）',!errs.length,errs);await c.close()}
  /* 1. 文章で書く（ベータ）：見出し・入力欄・添付・「相談を始める」が最初の画面に収まり、数量や会社の種類を選ばせない */
  {const c=await ctx(375,667,'ja');await c.route(/script\.google\.com|googletagmanager/,r=>r.fulfill({status:200,body:'{}'}));const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));await p.goto(base);
    await p.click('[data-inp="free"]');await p.evaluate(()=>window.scrollTo(0,0));
    const r=await p.evaluate(()=>{const v=s=>{const e=document.querySelector(s);if(!e)return false;const z=e.getBoundingClientRect();return z.bottom<=innerHeight&&z.width>0};
      return {h1:document.querySelector('.hero h1').textContent,ta:v('#idea'),go:v('#cmp button.pri'),clip:v('#pick'),qty:document.querySelectorAll('#cmp [data-qty]').length,goTxt:document.querySelector('#cmp button.pri').textContent.trim()}});
    ok('トップの見出しは「作りたいものを、カタチに。」',r.h1==='作りたいものを、カタチに。',r.h1);
    ok('入力欄・添付・「相談を始める」が最初の画面に入る（375×667）',r.ta&&r.go&&r.clip,r);
    ok('トップで数量を選ばせない',r.qty===0,r);ok('ボタンの文言は「相談を始める」',r.goTxt==='相談を始める',r.goTxt);
    ok('横スクロールなし（トップ 375）',await hs(p)<=0,await hs(p));
    // 空のまま押すと進まない
    await p.click('#cmp button.pri');ok('空のまま押しても進まない',await p.evaluate(()=>location.hash===''));
    // 添付：名前の省略・外す・元に戻す
    await p.setInputFiles('#fileIn',{name:'とても長いファイルの名前のサンプル_図面_最終版_v12.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 test')});
    let f=await p.evaluate(()=>({n:document.querySelectorAll('#files .fchip').length,t:document.querySelector('#files .fchip .n')?.textContent||''}));
    ok('添付するとチップが出て、名前は拡張子を残して省略',f.n===1&&/…/.test(f.t)&&/\.pdf$/.test(f.t),f);
    await p.click('#files .fx');f=await p.evaluate(()=>({n:document.querySelectorAll('#files .fchip').length,u:!!document.querySelector('[data-fundo]')}));
    ok('外すと「元に戻す」が出る',f.n===0&&f.u,f);await p.click('[data-fundo]');
    ok('「元に戻す」で戻る',await p.evaluate(()=>document.querySelectorAll('#files .fchip').length)===1);
    // ほかの始め方
    ok('入力欄の上で図面の「ある／ない」を選べる',await p.$$eval('.hasdw [data-start]',x=>x.length)===2);
    // 図面がない人のガイド：押すと入力欄に1行足し、書いた点に ✓ が付く。押し直すと同じ行を置き換える
    await p.fill('#idea','');await p.click('[data-gadd="qty"]:nth-child(3)');await p.click('[data-gadd="qty"]:nth-child(2)');await p.click('[data-gadd="mat"]:nth-child(3)');
    let g=await p.evaluate(()=>({v:document.querySelector('#idea').value,ok:[...document.querySelectorAll('#gde li.gdok')].map(l=>l.dataset.gk),n:document.querySelectorAll('#gde [data-gk]').length}));
    ok('ガイドは7項目（何を・数量・大きさ・材料・用途・電子部品・時期）',g.n===7,g);
    ok('押すと入力欄に足し、同じ項目は置き換える',g.v==='数量：10個くらい\n材料：布',g.v);
    ok('書いた点に ✓ が付く',g.ok.includes('qty')&&g.ok.includes('mat')&&!g.ok.includes('size'),g.ok);
    ok('ガイドに写真・似た製品のURL・例文',await p.$$eval('#gde [data-gpick],#gde [data-gref],#gde [data-gex]',x=>x.length)===3);
    await p.fill('#idea','アルミの部品');await p.click('.hasdw [data-start="draw"]');
    ok('「ある」に切り替えても書いた文は残り、図面の添付が出る',await p.inputValue('#idea')==='アルミの部品'&&await p.$$eval('#dPick',x=>x.length)===1);
    await p.click('.hasdw [data-start="idea"]');await p.fill('#idea','');
    if(shots)await p.screenshot({path:path.join(shots,'ui_top.png')});
    // 2. 書いて進む → 整理した条件と会社
    await p.fill('#idea','店のロゴを入れたトートバッグを綿で100個作りたい');await p.click('#cmp button.pri');
    await p.waitForSelector('.stepnow',{timeout:30000});await p.waitForTimeout(300);
    // 2a. 会社の候補の前に、未定の点を1問ずつ聞く（Nori 2026-11-15「必要なことはちゃんと入力するように」）
    const q0=await p.evaluate(()=>({hash:location.hash,step:document.querySelector('.stepbar li.on')?.textContent,cq:!!document.querySelector('#mCq'),n:document.querySelector('#mCq .cqn b')?.textContent,
      h:document.querySelector('#cqH')?.textContent,unk:!!document.querySelector('#mCq [data-cqu]'),dock:!!document.querySelector('#gRfq'),list:!!document.querySelector('.cqhold[hidden]'),
      ex:[...document.querySelectorAll('#mCond .cdv')].some(x=>/^例[:：]/.test(x.textContent))}));
    ok('②は #co、進み具合は「会社を選ぶ」',q0.hash==='#co'&&/会社を選ぶ/.test(q0.step),q0);
    ok('会社の前に、未定の点を1問ずつ聞く（「わからない」あり・送るボタンはまだ出ない）',q0.cq&&/^1 \/ \d/.test(q0.n)&&q0.unk&&!q0.dock&&q0.list,q0);
    ok('整理した条件に「例：」の大きさを推定として出さない',!q0.ex,q0);
    ok('横スクロールなし（②の質問 375）',await hs(p)<=0,await hs(p));
    const h1=q0.h;await p.click('#mCq [data-cqa]');await p.waitForTimeout(400);
    const q1=await p.evaluate(()=>({n:document.querySelector('#mCq .cqn b')?.textContent,h:document.querySelector('#cqH')?.textContent,back:!!document.querySelector('#mCq [data-cqb]')}));
    ok('答えると次の質問に進み、ひとつ前に戻れる',q1.n&&/^2 /.test(q1.n)&&q1.h!==h1&&q1.back,q1);
    await p.click('#mCq [data-cqb]');await p.waitForTimeout(400);ok('ひとつ前に戻ると同じ質問',await p.$eval('#cqH',x=>x.textContent)===h1);
    await p.click('#mCq [data-cqa]');await p.waitForTimeout(400);
    for(let i=0;i<10&&await p.$('#mCq');i++){await p.click('#mCq [data-cqu]');await p.waitForTimeout(300)}
    const m=await p.evaluate(()=>{const rows=[...document.querySelectorAll('#mCond .cdr')].map(r=>[r.querySelector('dt').textContent,r.querySelector('.cdt').textContent]);
      return {cq:!!document.querySelector('#mCq'),rows,files:document.querySelectorAll('.rqf .fchip').length,dock:!!document.querySelector('#gRfq'),h:[...document.querySelectorAll('.stepnow')].filter(e=>e.offsetParent).map(e=>e.textContent)}});
    ok('全部答える（わからないも可）と、会社の候補と送るボタンが出る',!m.cq&&m.dock&&m.h.length===1,m);
    ok('整理した条件：数量・材料は「あなたの入力」',m.rows.some(([t,l])=>t==='数量'&&l==='あなたの入力')&&m.rows.some(([t,l])=>t==='材料'&&l==='あなたの入力'),m.rows);
    ok('「わからない」と答えた項目は「相談したい」',await p.$$eval('#mCond .cdv',a=>a.some(x=>x.textContent==='相談したい')));
    ok('②に添付が引き継がれる',m.files===1,m);
    ok('横スクロールなし（② 375）',await hs(p)<=0,await hs(p));
    if(shots)await p.screenshot({path:path.join(shots,'ui_list.png'),fullPage:true});
    // 3. 確認して送る
    await p.click('#gRfq');await p.waitForSelector('#rf',{timeout:10000});
    ok('送る画面の進み具合は「確認して送る」',/確認して送る/.test(await p.$eval('#ov .stepbar li.on',x=>x.textContent)));
    await p.evaluate(()=>document.querySelector('#rf').requestSubmit());await p.waitForTimeout(200);
    ok('必須が空なら止まって知らせる',/入力してください/.test(await p.$eval('#rfErr',x=>x.textContent)));
    ok('横スクロールなし（送る画面 375）',await hs(p)<=0,await hs(p));
    ok('ページのエラーなし（ja 375）',!errs.length,errs);await c.close()}
  /* 4. 二重送信しない・通信の失敗で入力が消えない（受付をまねる） */
  {const c=await ctx(1280,900,'ja');let n=0,mode='busy';const rks=new Set();
    await c.route(/script\.google\.com/,async r=>{let j={};try{j=JSON.parse(r.request().postData()||'{}')}catch(e){}if(j.type==='rfq'){n++;rks.add(j.rk);await new Promise(z=>setTimeout(z,600));if(mode==='network')return r.abort();return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(mode==='busy'?{ok:false,error:'busy'}:mode==='email'?{ok:false,error:'email'}:{ok:true,id:'K261207-AB12'})})}return r.fulfill({status:200,contentType:'application/json',body:'{"ok":true}'})});
    await c.route(/googletagmanager/,r=>r.fulfill({status:200,body:''}));
    const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));await p.goto(base);await p.click('[data-inp="free"]');
    // FORM_URL がある本番の形で試す（localhost でも送る）
    await p.fill('#idea','アルミの部品を10個つくりたい。図面があります');await p.click('#cmp button.pri');await p.waitForSelector('.stepnow,#mPlans',{timeout:30000});await p.waitForTimeout(300);
    const open=async()=>{await p.evaluate(()=>window.KATACHI_RFQ(Object.keys(window.KATACHI_DATA.companies).filter(k=>(window.KATACHI_DATA.companies[k].country||'JP')==='JP').slice(0,1)));await p.waitForSelector('#rf');
      await p.evaluate(()=>{document.querySelector('#qkWho .qkopt')?.click();document.getElementById('f-mail').value='a@example.com';document.getElementById('f-agree').checked=true;const ms=document.getElementById('f-mailsend');if(ms)ms.checked=false})};
    await open();
    mode='email';await p.evaluate(()=>document.querySelector('#rf').requestSubmit());await p.waitForTimeout(1500);
    ok('受付がメールアドレスを受け付けない場合、入力を残して知らせる',/メールアドレスを確かめてください/.test(await p.$eval('#rfErr',x=>x.textContent).catch(()=>''))&&await p.evaluate(()=>document.getElementById('f-mail').value)==='a@example.com');
    mode='busy';n=0;rks.clear();
    await p.evaluate(()=>{const f=document.querySelector('#rf');f.requestSubmit();f.requestSubmit()});await p.waitForSelector('#rfqRetryNow',{timeout:20000}).catch(()=>{});
    const t1=await p.$eval('#ov',x=>x.textContent).catch(()=>'');const ob=await p.evaluate(()=>JSON.parse(localStorage.getItem('katachi-outbox')||'[]'));
    ok('2回押しても1つの依頼として送る（送り直しは同じ受付キー、3回まで）',rks.size===1&&n===3,{n,rks:rks.size});
    ok('受付が混雑して確かめられないときは「まだ受け付けられていません」と出し、端末に残す',/まだ受け付けられていません/.test(t1)&&!/ありがとうございます/.test(t1)&&ob.length===1,{t:t1.slice(0,100),ob:ob.length});
    mode='ok';n=0;await p.click('#rfqRetryNow');await p.waitForTimeout(2500);
    ok('「いますぐ送り直す」で受け付けられ、端末から消える（同じ受付キー）',n===1&&rks.size===1&&!(await p.evaluate(()=>localStorage.getItem('katachi-outbox'))),{n});
    await open();n=0;await p.evaluate(()=>document.querySelector('#rf').requestSubmit());await p.waitForTimeout(2500);
    ok('ふつうに送れれば、送ったあとの流れが出る',n===1&&/ご依頼ありがとうございます[\s\S]*K261207-AB12/.test(await p.$eval('#ov',x=>x.textContent)),{n});
    if(shots)await p.screenshot({path:path.join(shots,'ui_done.png')});
    ok('ページのエラーなし（送信）',!errs.length,errs);await c.close()}
  /* 5. 日英中 × 幅：横スクロールなし・エラーなし */
  for(const lang of ['ja','en','zh'])for(const [w,h] of [[320,640],[375,812],[1280,860]]){const c=await ctx(w,h,lang);await c.route(/script\.google\.com|googletagmanager/,r=>r.fulfill({status:200,body:'{}'}));
    const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));await p.goto(base);await p.waitForTimeout(300);
    await p.click('.pkcat[data-pkv="apparel"]');await p.waitForTimeout(200);const h0=await hs(p);
    const pkKana=lang==='ja'?'':await p.evaluate(()=>{const t=[...document.querySelectorAll('#pkQ,#pk .pkopt,.itabs button,#pk .pkc')].map(e=>e.textContent).join(' ');return /[ぁ-んァ-ヶ]/.test(t)?t:''});
    await p.click('[data-inp="free"]');const h1=Math.max(h0,await hs(p));
    if(lang!=='ja'&&w===375)ok(`選択式が訳されている（${lang}）`,!pkKana,pkKana);
    await p.fill('#idea',{ja:'ステンレスの折りたたみ焚き火台を200個つくりたい',en:'I want to make 200 folding stainless fire pits',zh:'想做200个不锈钢折叠篝火台'}[lang]);await p.click('#cmp button.pri');await p.waitForSelector('.stepnow,.empty',{timeout:30000}).catch(()=>{});await p.waitForTimeout(300);const h2=await hs(p);
    const kana=lang==='ja'?'':await p.evaluate(()=>{const q=document.querySelector('#mCq');if(!q)return 'no question';const t=[...q.querySelectorAll('#cqH,.cqk,.cqn,.cqch button,.cqnav')].map(e=>e.textContent).join(' ');return /[ぁ-んァ-ヶ]/.test(t)?t:''});
    for(let i=0;i<10&&await p.$('#mCq');i++){await p.click('#mCq [data-cqu]');await p.waitForTimeout(300)}const h2b=await hs(p);
    await p.click('#gRfq').catch(()=>{});await p.waitForTimeout(500);const h3=await hs(p);
    ok(`横スクロールなし・エラーなし（${lang} ${w}px：トップ/②の質問/②/送る）`,h1<=0&&h2<=0&&h2b<=0&&h3<=0&&!errs.length,{h1,h2,h2b,h3,errs});
    if(lang!=='ja'&&w===375)ok(`②の質問が訳されている（${lang}）`,!kana,kana);await c.close()}
  await b.close();console.log(ng?ng+'件 NG':'すべてOK');process.exit(ng?1:0)})();
