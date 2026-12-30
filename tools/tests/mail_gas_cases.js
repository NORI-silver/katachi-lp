// 受付（backend/forms.gs）の工場へのメール：公開メールの拾い方・お断りの表示・工場に届く本文・送る流れ。 node tools/tests/mail_gas_cases.js
const fs=require('fs'),vm=require('vm'),path=require('path'),crypto=require('crypto');
const ctx={};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../backend/forms.gs'),'utf8'),ctx);
let ng=0;const ok=(n,c,x)=>{console.log((c?'OK ':'NG ')+n+(c?'':' '+JSON.stringify(x)));if(!c)ng++};
const F=(h,host,c)=>ctx.mailFind_(h,host,c).map(x=>x.email);

// ---- アドレスを拾う ----
ok('mailtoと本文から、同じドメインを先に',F('<a href="mailto:info@kaneso.co.jp">お問い合わせ</a> 担当 tanaka@kaneso.co.jp','kaneso.co.jp')[0]==='info@kaneso.co.jp');
ok('全角＠・&#64; も読む',F('<p>info＠abc-seiko.co.jp</p><p>sales&#64;abc-seiko.co.jp</p>','abc-seiko.co.jp').length===2);
ok('採用・個人情報・noreply は使わない',F('recruit@a-kogyo.jp privacy@a-kogyo.jp noreply@a-kogyo.jp','a-kogyo.jp').length===0);
ok('別の会社のドメイン（サイトの制作会社など）は使わない',F('<footer>制作 web@design-office.com</footer>','a-kogyo.jp').length===0);
ok('フリーメール・プロバイダは使う',F('メール: a.kogyo@gmail.com / koujou@abc.ocn.ne.jp','a-kogyo.jp').length===2);
ok('画像の名前（logo@2x.png）は拾わない',F('<img src="logo@2x.png"><img src="icon@3x.webp">','a.jp').length===0);
ok('example・sample は拾わない',F('例：xxx@example.com','a.jp').length===0);
ok('サブドメイン・名前が同じ別の語尾も同じ会社',ctx.mailSameDomain_('mail.kaneso.co.jp','kaneso.co.jp')&&ctx.mailSameDomain_('kaneso.jp','kaneso.co.jp')&&!ctx.mailSameDomain_('abc.co.jp','abd.co.jp'));
ok('短い名前どうしは別の会社扱い（ab.jp と ab.co.jp）',!ctx.mailSameDomain_('ab.jp','ab.co.jp'));
ok('www は外して比べる',ctx.mailHost_('https://www.kaneso.co.jp/about/')==='kaneso.co.jp');

// ---- お断りの表示 ----
['営業目的のお問い合わせはご遠慮ください。','広告・宣伝メールの送信はお断りいたします','セールスのご連絡はお受けしておりません','特定電子メールの受信を拒否します','※営業・勧誘メールは固くお断りします'].forEach(t=>ok('お断り: '+t,ctx.mailRefuses_('<p>'+t+'</p>')));
['お問い合わせはお気軽にどうぞ','試作のご相談を受け付けています','営業時間 9:00〜17:00 ご連絡はメールで'].forEach(t=>ok('お断りではない: '+t,!ctx.mailRefuses_('<p>'+t+'</p>')));

// ---- お問い合わせのページを探す ----
const L=ctx.mailLinks_('<a href="/company/">会社概要</a><a href="contact.html">お問い合わせ</a><a href="https://other.com/contact">他社</a><a href="mailto:a@b.jp">メール</a><a href="/news/">お知らせ</a><a href="/files/a.pdf">お問い合わせ票</a>','https://www.a-kogyo.jp/index.html');
ok('お問い合わせ→会社概要の順、同じサイトだけ',JSON.stringify(L)===JSON.stringify(['https://www.a-kogyo.jp/contact.html','https://www.a-kogyo.jp/company/']),L);

// ---- フォームと連絡手段 ----
{ const form='<form action="/send"><dl><dt>会社名</dt><dd><input name="co"></dd><dt>お名前</dt><dd><input name="n"></dd><dt>メールアドレス</dt><dd><input name="m"></dd><dt>数量</dt><dd><input name="q"></dd><dt>お問い合わせ内容</dt><dd><textarea></textarea></dd></dl></form>';
  const f1=ctx.mailForm_([{url:'https://a.jp/',html:'<p>top</p>'},{url:'https://a.jp/contact/',html:form,contact:true}]);
  ok('フォーム: お問い合わせのページと項目',f1.form==='あり'&&f1.page==='https://a.jp/contact/'&&/会社名/.test(f1.items)&&/数量・ロット/.test(f1.items)&&/自由記述/.test(f1.items),f1);
  const f2=ctx.mailForm_([{url:'https://a.jp/',html:'<form role="search"><input type="search" name="s"></form>'}]);
  ok('サイト内検索はフォームに数えない',f2.form==='なし',f2);
  const f3=ctx.mailForm_([{url:'https://a.jp/contact/',html:'<iframe src="https://docs.google.com/forms/d/e/x/viewform"></iframe>',contact:true}]);
  ok('Googleフォームなど外部のフォームも「あり」',f3.form==='あり'&&f3.ext==='docs.google.com/forms'&&/外部/.test(f3.items),f3);
  ok('読めないサイト',ctx.mailForm_([{url:'https://a.jp/',html:null}]).form==='');
  ok('連絡手段の分け方',ctx.contactKind_('送れる','あり')==='両方'&&ctx.contactKind_('送れる','なし')==='メールのみ'&&ctx.contactKind_('見つからない','あり')==='フォームのみ'&&ctx.contactKind_('営業お断りの表示','あり')==='フォームのみ'&&ctx.contactKind_('見つからない','なし')==='どちらも見つからない'&&ctx.contactKind_('読めない','')==='読めない');
  ok('見積のページを先に読む',ctx.mailLinks_('<a href="/contact/">お問い合わせ</a><a href="/estimate/">お見積り</a>','https://a.jp/')[0]==='https://a.jp/estimate/');
}

// ---- 1社ぶんの判断 ----
const d1=ctx.mailDecide_('https://a-kogyo.jp/',[{url:'https://a-kogyo.jp/',html:'<p>tanaka@a-kogyo.jp</p>'},{url:'https://a-kogyo.jp/contact/',html:'<a href="mailto:info@a-kogyo.jp">mail</a>',contact:true}]);
ok('送れる・お問い合わせの info を選ぶ',d1.state==='送れる'&&d1.email==='info@a-kogyo.jp'&&d1.page==='https://a-kogyo.jp/contact/',d1);
const d2=ctx.mailDecide_('https://a-kogyo.jp/',[{url:'https://a-kogyo.jp/',html:'info@a-kogyo.jp'},{url:'https://a-kogyo.jp/contact/',html:'営業のメールはご遠慮ください',contact:true}]);
ok('どこかのページにお断りがあれば送らない',d2.state==='営業お断りの表示',d2);
ok('読めない',ctx.mailDecide_('https://x.jp/',[{url:'https://x.jp/',html:null}]).state==='読めない');
const d3=ctx.mailDecide_('https://x-kogyo.jp/',[{url:'https://x-kogyo.jp/',html:'web@hp-maker.com'}]);
ok('別ドメインだけ→見つからない（メモに残す）',d3.state==='見つからない'&&/hp-maker/.test(d3.memo),d3);

// ---- 工場に届く本文・依頼者への確認メール ----
const sheet=rows=>({rows,getLastRow:()=>rows.length,getLastColumn:()=>rows[0].length,getParent:()=>({getSheetByName:()=>null,getUrl:()=>'https://sheet'}),
  getRange:(r,c,n,m)=>({getValues:()=>rows.slice(r-1,r-1+(n||1)).map(x=>x.slice(c-1,c-1+(m||1))),setValue:v=>{rows[r-1][c-1]=v},setValues:vs=>{vs.forEach((v,i)=>{rows[r-1+i]=rows[r-1+i]||[];v.forEach((y,j)=>rows[r-1+i][c-1+j]=y)})}})});
const other=['用途・使う人: 店頭での販売','材質（記号）: おまかせ（工場の提案で）','納品先: 大阪府大阪市北区1-2-3','写真・動画・図面: logo.png'].join('\n');
const main=sheet([ctx.HEAD,['K1',new Date(),'見積の依頼','ja','a@example.com','山田商店 / 山田','個人','090-1111-2222','トートを作りたい','トートバッグ 綿 100個','100個','2027年3月まで','縫製: A社','',other,'logo.png','未対応','1件']]);
ctx.sheet_=()=>main;
const props={MAIL_SENDER_ADDR:'東京都テスト区1-1'};
ctx.PropertiesService={getScriptProperties:()=>({getProperty:k=>props[k]||null,setProperty:(k,v)=>{props[k]=v}})};
const fm=ctx.factoryMail_('K1','株式会社テスト縫製','https://katachi.shiokonbu.com/reply/?k=AAA','https://katachi.shiokonbu.com/reply/?k=AAA&stop=1','https://t.jp/contact/');
ok('本文に要点と打診リンク',/トートバッグ 綿 100個/.test(fm.body)&&/reply\/\?k=AAA&a=accept\n/.test(fm.body)&&/用途・使う人: 店頭での販売/.test(fm.body),fm.body);
ok('依頼者のメール・電話・納品先・ファイル名は入らない',!/example\.com|090|山田|大阪府|logo\.png/.test(fm.body+fm.subject),fm.body);
ok('送信者は KATACHI・住所・配信停止・掲載ページ（特定電子メール法の表示）',/送信者: KATACHI（KATACHI 見積窓口）/.test(fm.body)&&/住所: 東京都テスト区1-1/.test(fm.body)&&/stop=1/.test(fm.body)&&/t\.jp\/contact/.test(fm.body)&&!/依頼者）:/.test(fm.body),fm.body);
ok('依頼者の連絡先は「受ける」を選んだときに送ると書く',/「受ける」を選んでいただいたときに/.test(fm.body));
ok('おまかせの項目は「ご提案ください」に',/決まっていない点（ご提案ください）\n材質/.test(fm.body)&&!/材質（記号）: おまかせ/.test(fm.body),fm.body);
ok('件名に受付番号',/K1/.test(fm.subject)&&/^【KATACHI】見積のご相談/.test(fm.subject),fm.subject);
const ms={names:['株式会社テスト縫製','B工業']};
const rm=ctx.buildReplyMail_('K1',{type:'rfq',lang:'ja',team:[]},{'f-sum':'トート'},ms);
ok('確認メールに「2社に KATACHI からメールで送りました」（ボタンは無い）',/2社に KATACHI からメールで送りました/.test(rm.html)&&/株式会社テスト縫製、B工業/.test(rm.text)&&!/send=/.test(rm.html+rm.text),rm.text);
ok('送った会社がなければその枠なし',!/メールで送りました/.test(ctx.buildReplyMail_('K1',{type:'rfq',lang:'ja',team:[]},{},null).html));
ok('英語・中国語の確認メールも出る',/KATACHI emailed 2 companies/.test(ctx.buildReplyMail_('K1',{type:'rfq',lang:'en',team:[]},{},ms).html)&&/2家公司/.test(ctx.buildReplyMail_('K1',{type:'rfq',lang:'zh',team:[]},{},ms).html));

// ---- 送る流れ（確認待ち→送信済み、2回押しても1回だけ、お断り・停止の会社には送らない） ----
const tabs={'工場のメール':sheet([ctx.MAIL_HEAD,['株式会社テスト縫製','大阪府','https://t.jp/','info@t.jp','https://t.jp/contact/','送れる','2026-11-15',''],['B工業','東京都','https://b.jp/','info@b.jp','https://b.jp/','営業お断りの表示','2026-11-15',''],['C製作所','東京都','https://c.jp/','info@c.jp','https://c.jp/','送れる','2026-11-15','']]),
  'メール送信':sheet([ctx.SEND_HEAD]),'工場への打診':sheet([ctx.OFFER_HEAD])};
Object.values(tabs).forEach(t=>{t.appendRow=r=>t.rows.push(r)});
ctx.slotTab_=n=>tabs[n];
const cache={};ctx.CacheService={getScriptCache:()=>({get:k=>cache[k],put:(k,v)=>{cache[k]=v},remove:k=>{delete cache[k]}})};
ctx.Utilities={getUuid:()=>crypto.randomUUID(),formatDate:(d)=>d.toISOString().slice(0,16),base64EncodeWebSafe:b=>Buffer.from(b).toString('base64'),computeDigest:(a,s)=>[...crypto.createHash('md5').update(String(s)).digest()],DigestAlgorithm:{MD5:1}};
ctx.LockService={getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})};
ctx.Session={getEffectiveUser:()=>({getEmail:()=>'admin@x'})};
const sent=[];ctx.MailApp={getRemainingDailyQuota:()=>90,sendEmail:o=>sent.push(o)};
const av=ctx.mailable_({names:['株式会社テスト縫製','B工業','D社']});
ok('mailable: 送れる会社の名前だけ（アドレスは返さない）',av.on&&JSON.stringify(av.names)==='["株式会社テスト縫製"]'&&!JSON.stringify(av).includes('@'),av);
delete props.MAIL_SENDER_ADDR;
ok('送信者の住所（MAIL_SENDER_ADDR）が無くても送る（Nori 2026-12-14「住所なしでメールを送る」）、本文に「住所:」の行は出さない',ctx.mailable_({names:['株式会社テスト縫製']}).on===true&&!/住所:/.test(ctx.factoryMail_('K1','株式会社テスト縫製','https://x/reply/?k=a','https://x/stop','').body));
props.MAIL_SEND='off';
{ const d=ctx.dlvPlan_('K9',[{company:'株式会社テスト縫製',country:'JP'}],'z@x.jp');
  ok('MAIL_SEND=off のあいだはメールで送らず、捨てずに「あとで送る」に残す',ctx.mailable_({names:['株式会社テスト縫製']}).on===false&&!d.sent.length&&d.later[0]==='株式会社テスト縫製'&&!sent.length,d);
  tabs['メール送信'].rows.length=1; }
delete props.MAIL_SEND;
props.MAIL_SENDER_ADDR='東京都テスト区1-1';
const prep=ctx.dlvPlan_('K1',[{company:'株式会社テスト縫製',country:'JP'},{company:'B工業',country:'JP'}],'a@example.com');
ok('依頼の送り先ごとに1行（送れる会社はすぐ送る、B工業は営業お断り→届けられない）。依頼者の名前・住所は要らない',JSON.stringify(prep.sent)==='["株式会社テスト縫製"]'&&JSON.stringify(prep.blocked)==='["B工業"]'&&!prep.hand.length&&tabs['メール送信'].rows.length===3,prep);
ok('営業お断りの会社にはメールもフォームも送らず「届けられない」（依頼者に送り直せると知らせる）',!sent.some(m=>m.to==='info@b.jp')&&tabs['メール送信'].rows[2][3]==='届けられない'&&/営業お断り/.test(tabs['メール送信'].rows[2][9]),tabs['メール送信'].rows[2]);
const k=prep.key;
const r1=ctx.mailDeliver_(k);
ok('ボタンを待たずに送る・もう一度呼んでも送り直さない',r1.ok&&r1.already&&JSON.stringify(r1.sent)==='["株式会社テスト縫製"]'&&sent.filter(m=>m.to==='info@t.jp').length===1,r1);
ok('記録: 送信済み・打診リンク・打診タブ',tabs['メール送信'].rows[1][3]==='送信済み'&&/reply\/\?k=/.test(tabs['メール送信'].rows[1][7])&&tabs['工場への打診'].rows.length===2);
ok('運営者に控え（本文つき）',sent.some(m=>m.to==='admin@x'&&/控え/.test(m.body)&&/1社目に送った本文/.test(m.body)));
ok('差出人が無いときも名前は「KATACHI 見積窓口」',sent.find(m=>m.to==='info@t.jp').name==='KATACHI 見積窓口');
{ // 差出人のアドレス（MAIL_FROM）: Gmail の別名にあれば GmailApp で from、無ければ返信先だけ
  const gs=[];ctx.GmailApp={getAliases:()=>['factory@x.jp'],sendEmail:(to,su,bo,o)=>gs.push({to,o})};
  props.MAIL_FROM='factory@x.jp';ctx.factorySend_('a@b.jp','s','b');
  ok('別名にあれば差出人・返信先ともそのアドレス',gs.length===1&&gs[0].o.from==='factory@x.jp'&&gs[0].o.replyTo==='factory@x.jp'&&gs[0].o.name==='KATACHI 見積窓口');
  ctx.GmailApp.getAliases=()=>[];const n0=sent.length;ctx.factorySend_('a@b.jp','s','b');
  ok('別名に無ければ MailApp で返信先だけ',gs.length===1&&sent.length===n0+1&&sent[n0].replyTo==='factory@x.jp');
  sent.pop();delete props.MAIL_FROM;delete ctx.GmailApp;
}
{ const g1=ctx.runGuard_('collectMail',330),g2=ctx.runGuard_('collectMail',330);g1.done();const g3=ctx.runGuard_('collectMail',330);
  ok('アドレス集めは同時に2つ動かない・終われば次が動く（スクリプトの鍵は持ち続けない）',g1&&g2===null&&g3);g3.done(); }
const r2=ctx.rfqSend_({k});
ok('前の形のボタンを押しても送り直さない',r2.ok&&r2.already&&sent.filter(m=>m.to==='info@t.jp').length===1,r2);
ok('知らない鍵',ctx.rfqSend_({k:'x'.repeat(24)}).error==='key'&&ctx.rfqSend_({k:'../'}).error==='key');
props.MAIL_SEND='off';
{ const n0=tabs['メール送信'].rows.length,d=ctx.dlvPlan_('K2',[{company:'株式会社テスト縫製',country:'JP'}],'b@x.jp');
  ok('MAIL_SEND=off で止まる（あとで送る）',ctx.mailable_({names:['株式会社テスト縫製']}).on===false&&d.later.length===1&&!d.sent.length);
  tabs['メール送信'].rows.length=n0; }
delete props.MAIL_SEND;
ok('送ったメールに依頼者のメール・電話・名前は入らない',sent.filter(m=>m.to==='info@t.jp').every(m=>!/a@example\.com|090-1111|山田/.test(m.body+m.subject)));
{ // ---- 工場が「受ける」を選んだら、その工場に依頼者の連絡先を送り、依頼者に知らせる ----
  const kk=tabs['工場への打診'].rows[1][11],n0=sent.length;
  const ra=ctx.offerReply_({k:kk,answer:'accept',when:'来月から',price:'10万円前後',msg:'型の確認をしたい'});
  const toCo=sent.slice(n0).find(m=>m.to==='info@t.jp'),toReq=sent.slice(n0).find(m=>m.to==='a@example.com');
  ok('受ける→工場に依頼者のお名前・メール・電話',ra.ok&&toCo&&/山田商店 \/ 山田/.test(toCo.body)&&/a@example\.com/.test(toCo.body)&&/090-1111-2222/.test(toCo.body)&&/受付番号 K1/.test(toCo.subject),toCo);
  ok('受ける→工場へのメールに納品先は入らない・添付は追って送る',toCo&&!/大阪府大阪市/.test(toCo.body)&&/追ってお送りします/.test(toCo.body));
  ok('受ける→依頼者に知らせる（時期・目安・メッセージ）',toReq&&/株式会社テスト縫製/.test(toReq.subject)&&/来月から/.test(toReq.body)&&/10万円前後/.test(toReq.body)&&/直接ご連絡/.test(toReq.body),toReq);
  ok('運営者に控え（添付の共有を頼む）',sent.slice(n0).some(m=>m.to==='admin@x'&&/連絡先を共有しました/.test(m.subject)&&/フォルダ/.test(m.body)));
  ok('履歴に「連絡先を共有」',/連絡先を共有/.test(tabs['工場への打診'].rows[1][12]));
  const n1=sent.length;ctx.offerReply_({k:kk,answer:'accept',when:'再来月'});
  ok('もう一度「受ける」を押しても、連絡先は送り直さない',!sent.slice(n1).some(m=>m.to==='info@t.jp'||m.to==='a@example.com'));
  const n2=sent.length;const kq=ctx.offerEnsure_('K1','E社（メール不明）','').split('k=')[1];ctx.offerReply_({k:kq,answer:'question',msg:'材料は？'});
  ok('質問・断るでは連絡先を送らない',!sent.slice(n2).some(m=>/a@example\.com/.test(m.body)&&m.to!=='admin@x'));
  const n3=sent.length;ctx.offerReply_({k:kq,answer:'accept'});
  ok('メールの分からない工場が受けた→運営者に手で伝えるよう頼む・依頼者には担当者が伝えると知らせる',sent.slice(n3).some(m=>m.to==='admin@x'&&/してください/.test(m.subject))&&sent.slice(n3).some(m=>m.to==='a@example.com'&&/担当者が/.test(m.body)));
}
// 配信停止
const kk=tabs['工場への打診'].rows[1][11];
const st=ctx.offerReply_({k:kk,answer:'stop'});
ok('配信停止を押すと、その会社には送らない',st.ok&&tabs['工場のメール'].rows[1][5]==='送らない（配信停止）'&&ctx.mailable_({names:['株式会社テスト縫製']}).names.length===0,st);
// 確認待ちの間に会社が止めた
props.MAIL_SEND='off';const p2=ctx.dlvPlan_('K3',[{company:'C製作所',country:'JP'}],'c@x.jp');delete props.MAIL_SEND;
tabs['工場のメール'].rows[3][5]='送らない（手で止める）';
const r3=ctx.mailDeliver_(p2.key);
ok('送る前に止めた会社には送らない（届けられないに回す）',r3.ok&&!r3.sent.length&&r3.skipped[0]==='C製作所'&&!sent.some(m=>m.to==='info@c.jp')&&ctx.dlvStatus_(p2.key).noway[0]==='C製作所',r3);
ok('配信停止の会社は mailable の stop に出る（サイトで「届けられない」と見せる）',JSON.stringify(ctx.mailable_({names:['株式会社テスト縫製','C製作所']}).stop)==='["株式会社テスト縫製"]');

// ---- 申し込みを必ず届ける（2026-12-23 Nori「申し込みが受け付けられない状態を撲滅」） ----
{ const DT=vm.runInContext('Date',ctx),old=new DT(Date.now()-40*864e5),fresh=new DT();
  const mt=tabs['工場のメール'].rows;
  mt.push(['E製作所','東京都','https://e.jp/','','','見つからない',old,'','あり','https://e.jp/form/']);
  mt.push(['F工業','東京都','https://f.jp/','','','見つからない',fresh,'','あり','https://f.jp/contact/']);
  mt.push(['G精工','東京都','https://g.jp/','','','読めない',old,'','','']);
  props.MAIL_FROM='desk@x.jp';
  const d=ctx.dlvPlan_('K1',[{company:'株式会社テスト縫製',country:'JP'},{company:'D社',country:'JP'},{company:'E製作所',country:'JP'},{company:'F工業',country:'JP'},{company:'H Ltd',country:'CN'}],'a@example.com');
  ok('配信停止→届けない／工場のメールに無い→調べ直す／メールが無くフォームあり→KATACHIがフォームで送る／海外→手で届ける',
    JSON.stringify(d.blocked)==='["株式会社テスト縫製"]'&&JSON.stringify(d.recheck)==='["D社"]'&&JSON.stringify(d.form)==='["E製作所","F工業"]'&&JSON.stringify(d.hand)==='["H Ltd"]'&&!d.sent.length,d);
  const note=ctx.dlvAdminNote_('K1',d);
  ok('運営者への知らせ: フォームで自動で届ける会社・手で届ける会社（海外）と貼る文・markSent',/フォームから KATACHI が自動で届ける会社.*E製作所、F工業/.test(note)&&/H Ltd：海外/.test(note)&&/フォームに貼る文/.test(note)&&/markSent\('K1'/.test(note)&&/調べ直す会社.*D社/.test(note),note);
  ok('貼る文に依頼者の連絡先は入らない',!/a@example\.com|090-1111|山田/.test(note));
  ok('一度知らせた会社は、次の知らせで繰り返さない',!/H Ltd：/.test(ctx.dlvAdminNote_('K1',d)));
  const rm=ctx.buildReplyMail_('K1',{type:'rfq',lang:'ja',team:[]},{},{names:[],pend:d.pending,block:d.blocked});
  ok('依頼者の確認メール: まだの会社は「まだ届いていません」、配信停止は「お届けできません」。「送りました」とは書かない',/お預かりしました/.test(rm.text)&&/まだ届いていません/.test(rm.text)&&/F工業/.test(rm.text)&&/お届けできません/.test(rm.text)&&!/送りました/.test(rm.text),rm.text);
  // 調べ直し → メールがわかった会社は自動で送る。フォームの会社はフォームから送る（E製作所は送れる、F工業は画像認証で届けられない）
  const posts=[];
  const res=(code,html,h)=>({getResponseCode:()=>code,getAllHeaders:()=>h||{'Content-Type':'text/html; charset=UTF-8'},getHeaders:()=>h||{'Content-Type':'text/html; charset=UTF-8'},getContentText:()=>html});
  ctx.UrlFetchApp={fetch:(u,o)=>{
    if(/companies\.json/.test(u))return res(200,JSON.stringify({caps:[],c:[['D社','JP','大阪府','','https://d.jp/',[]],['E製作所','JP','東京都','','https://e.jp/',[]]]}));
    if(u==='https://e.jp/form/'&&(!o||o.method!=='post'))return res(200,'<form method="post" action="send.php"><dl><dt>会社名</dt><dd><input name="co"></dd><dt>お名前<span>必須</span></dt><dd><input name="nm" required></dd><dt>メール<span>必須</span></dt><dd><input type="email" name="ml" required></dd><dt>お問い合わせ内容<span>必須</span></dt><dd><textarea name="body" required></textarea></dd></dl><input type="submit" value="送信"></form>');
    if(u==='https://e.jp/form/send.php'){posts.push(o);return res(200,'<h1>送信が完了しました</h1><p>お問い合わせありがとうございました。</p>');}
    if(u==='https://f.jp/contact/')return res(200,'<form method="post"><input name="n"><textarea name="b"></textarea><div class="g-recaptcha" data-sitekey="x"></div></form>');
    return res(404,'');}};
  const keepF=ctx.mailFetch_;ctx.mailFetch_=urls=>urls.map(u=>/d\.jp\/?$/.test(u)?'<a href="mailto:info@d.jp">mail</a>':null);
  ctx.ScriptApp={getProjectTriggers:()=>[]};
  const n0=sent.length,lg=ctx.deliverPending();ctx.mailFetch_=keepF;
  const s2=ctx.dlvSum_(ctx.dlvRows_(r=>r[0]==='K1'));
  ok('巡回: D社はメールがわかって送った・E製作所はフォームで届けた・F工業は画像認証で届けられない',s2.sent.includes('D社')&&s2.done.includes('E製作所')&&s2.noway.includes('F工業')&&sent.slice(n0).some(m=>m.to==='info@d.jp'),{lg,s2});
  const pb=decodeURIComponent((posts[0]&&posts[0].payload||'').replace(/\+/g,' '));
  ok('フォームに入れたのは KATACHI の名前・見積窓口のメール・依頼の要点と打診リンクだけ（依頼者の連絡先なし）',posts.length===1&&/co=KATACHI/.test(pb)&&/nm=KATACHI 見積窓口/.test(pb)&&/ml=desk@x\.jp/.test(pb)&&/reply\/\?k=/.test(pb)&&/お問い合わせフォームから/.test(pb)&&!/a@example\.com|090-1111|山田/.test(pb),pb.slice(0,300));
  ok('フォームで届けた記録（送信日時・打診の履歴）',/フォームで送信/.test(ctx.dlvRows_(r=>r[0]==='K1'&&r[1]==='E製作所')[0].r[9])&&/画像認証/.test(ctx.dlvRows_(r=>r[0]==='K1'&&r[1]==='F工業')[0].r[9]));
  ok('調べ直した結果は「工場のメール」タブに入る（今日の日付）',mt.some(r=>r[0]==='D社'&&r[3]==='info@d.jp'&&r[5]==='送れる'));
  const tm=sent.slice(n0).find(m=>m.to==='a@example.com');
  ok('依頼者に、届けた会社（メール・フォーム）と届けられない会社を知らせる',tm&&/D社/.test(tm.body)&&/E製作所/.test(tm.body)&&/F工業/.test(tm.body)&&/ほかの会社を選んで/.test(tm.body),sent.slice(n0).map(m=>m.to));
  ok('運営者に、届けられない会社（F工業）を知らせる',sent.slice(n0).some(m=>m.to==='admin@x'&&/届けられない会社があります/.test(m.subject)&&/F工業/.test(m.body)));
  const n00=sent.length;ctx.deliverPending();
  ok('同じ会社を2回送らない・同じ知らせを繰り返さない',posts.length===1&&!sent.slice(n00).some(m=>/F工業/.test(m.body)));
  // Gmail の上限・送信エラー → あとで送り直す、続けば手で届ける
  mt.push(['J工業','東京都','https://j.jp/','info@j.jp','https://j.jp/','送れる',fresh,'','','']);
  const q0=ctx.MailApp.getRemainingDailyQuota;ctx.MailApp.getRemainingDailyQuota=()=>5;
  const d2=ctx.dlvPlan_('K1',[{company:'J工業',country:'JP'}],'a@example.com');
  ok('Gmail の上限→「送信待ち（あとで）」（捨てない）',d2.later[0]==='J工業'&&!d2.sent.length,d2);
  ctx.MailApp.getRemainingDailyQuota=q0;
  const n1=sent.length;ctx.deliverPending();
  ok('上限が戻ったら次の巡回で送り、依頼者に知らせる',ctx.dlvStatus_(d2.key).sent[0]==='J工業'&&sent.slice(n1).some(m=>m.to==='info@j.jp')&&sent.slice(n1).some(m=>m.to==='a@example.com'&&/J工業/.test(m.body)));
  mt.push(['K工業','東京都','https://k.jp/','info@k.jp','https://k.jp/','送れる',fresh,'','','']);
  const send0=ctx.MailApp.sendEmail;ctx.MailApp.sendEmail=o=>{if(o.to==='info@k.jp')throw new Error('Service invoked too many times');sent.push(o)};
  const d3=ctx.dlvPlan_('K1',[{company:'K工業',country:'JP'}],'a@example.com');
  ok('送信エラー1回目→あとで送る',d3.later[0]==='K工業');
  const clr=()=>{for(const k in cache)if(/^mc/.test(k))delete cache[k]};  // 同じ会社への1日の上限は翌日に戻る
  ok('送信エラー1回目→あとで送る（回数を記録）',/送信エラー1/.test(ctx.dlvRows_(r=>r[1]==='K工業')[0].r[9]));
  ctx.MAIL_CFG.PER_COMPANY_DAY=1;ctx.mailDeliver_(d3.key);ctx.MAIL_CFG.PER_COMPANY_DAY=2;const lim=ctx.dlvRows_(r=>r[1]==='K工業')[0].r[9];
  clr();ctx.mailDeliver_(d3.key);const s3=ctx.dlvStatus_(d3.key);
  clr();ctx.mailDeliver_(d3.key);const s4=ctx.dlvStatus_(d3.key);
  ok('同じ会社の1日の上限で待つあいだも、送信エラーの回数は残る',/この会社に今日は送った/.test(lim)&&/送信エラー1/.test(lim),lim);
  ok('送信エラーが3回続いたら手で届ける（打診リンクつき）',s3.later[0]==='K工業'&&s4.hand[0]==='K工業'&&/reply/.test(ctx.dlvRows_(r=>r[1]==='K工業')[0].r[7]),{s3,s4});
  ctx.MailApp.sendEmail=send0;
  // 担当者がフォームで届けた
  const n2=sent.length,ms=ctx.markSent('K1','E製作所','フォーム');
  ok('markSent: 手で届けた記録・依頼者に知らせる',ctx.dlvSum_(ctx.dlvRows_(r=>r[0]==='K1')).done.includes('E製作所')&&sent.slice(n2).some(m=>m.to==='a@example.com'&&/届けた会社/.test(m.body)&&/E製作所/.test(m.body)),ms);
  // 工場の質問・断る → 依頼者に知らせる
  const kq=ctx.offerEnsure_('K1','F工業','').split('k=')[1],n3=sent.length;
  ctx.offerReply_({k:kq,answer:'question',msg:'材料はABSでよいですか？'});
  const qm=sent.slice(n3).find(m=>m.to==='a@example.com');
  ok('工場の質問を依頼者に転送（返信で答えられる・連絡先は伝えない）',qm&&/質問/.test(qm.subject)&&/ABSでよいですか/.test(qm.body)&&/返信/.test(qm.body),qm);
  const n4=sent.length;ctx.offerReply_({k:kq,answer:'decline',reasons:['時期が合わない']});
  ok('工場の断りを依頼者に知らせる',sent.slice(n4).some(m=>m.to==='a@example.com'&&/お受けできない/.test(m.body)&&/時期が合わない/.test(m.body)));
}

// ---- 設計の相談先・完成品メーカー（companies.json に無い会社）も公式サイトを引ける（2026-12-30、受付 K261227 で5社とも「公式サイトが分からない」） ----
{ const DT=vm.runInContext('Date',ctx),today=new DT(),mt=tabs['工場のメール'].rows;
  const res=(code,txt)=>({getResponseCode:()=>code,getAllHeaders:()=>({}),getHeaders:()=>({}),getContentText:()=>txt});
  const keepU=ctx.UrlFetchApp,keepF=ctx.mailFetch_;
  ctx.UrlFetchApp={fetch:u=>/companies\.json/.test(u)?res(200,JSON.stringify({caps:[],c:[['工場A','JP','東京都','','https://a-kojo.jp/',[]]]})):/sel\.json/.test(u)?res(200,JSON.stringify({c:[['株式会社設計工房','JP','東京都','墨田区','https://sekkei.jp/',[]],['工場A','JP','x','','https://wrong.jp/',[]]]})):res(404,'')};
  const d=ctx.siteCompanies_();
  ok('受付の会社一覧: companies.json に sel.json の会社を足す（同じ名前は companies.json を優先）',d.c.length===2&&d.c[1][0]==='株式会社設計工房'&&d.c[0][4]==='https://a-kojo.jp/',d.c);
  // 前に「公式サイトが分からない」で見つからないにした会社（今日の日付）でも、次の依頼では調べ直す
  mt.push(['株式会社設計工房','','','','','見つからない',today,'公式サイトが分からない（調べ直し）','','','','','どちらも見つからない','その他']);
  const p=ctx.dlvPlan_('K9',[{company:'株式会社設計工房',country:'JP'}],'s@x.jp',{admin:true});
  ok('公式サイトが分からなかった会社は日付によらず調べ直す',JSON.stringify(p.recheck)==='["株式会社設計工房"]',p);
  ctx.mailFetch_=urls=>urls.map(u=>/sekkei\.jp\/?$/.test(u)?'<a href="mailto:info@sekkei.jp">mail</a>':null);
  ctx.ScriptApp={getProjectTriggers:()=>[]};
  const n0=sent.length;ctx.deliverPending();ctx.mailFetch_=keepF;
  ok('sel.json の公式サイトを読んで、メールで届ける',ctx.dlvSum_(ctx.dlvRows_(r=>r[0]==='K9')).sent.includes('株式会社設計工房')&&sent.slice(n0).some(m=>m.to==='info@sekkei.jp'),ctx.dlvRows_(r=>r[0]==='K9').map(x=>x.r.slice(1,4)));
  // 公式サイトがどこにも無い会社は、調べ直したら届けられない（繰り返し読まない）
  ctx.UrlFetchApp={fetch:u=>/companies\.json/.test(u)?res(200,JSON.stringify({caps:[],c:[['官報だけ工業','JP','東京都','','',[]]]})):res(404,'')};
  ctx.dlvPlan_('K10',[{company:'官報だけ工業',country:'JP'}],'s@x.jp',{admin:true});ctx.deliverPending();
  ok('公式サイトがどこにも無い→届けられない（sel.json が無くても動く）',ctx.dlvSum_(ctx.dlvRows_(r=>r[0]==='K10')).noway.includes('官報だけ工業'),ctx.dlvRows_(r=>r[0]==='K10').map(x=>x.r.slice(1,4)));
  ctx.UrlFetchApp=keepU; }
// ---- 依頼者の電話番号・住所（フォームで必須の会社に送るときだけ使う。2026-12-23 の版に同意した依頼だけ） ----
{ ctx.dlvPlan_('K7',[{company:'Z社',country:'JP'}],'z@x.jp',{pii:{v:'2026-12-23',tel:'090-3333-4444',addr:'東京都港区1-1'}});
  const r7=ctx.dlvRows_(r=>r[0]==='K7')[0].r;
  ok('送り先の行に依頼者の電話番号・住所を残す（フォームで必須のときだけ使う）',ctx.piiOf_(r7)&&ctx.piiOf_(r7).tel==='090-3333-4444',r7);
  ctx.dlvPlan_('K7',[{company:'Y社',country:'JP'}],'z@x.jp',{admin:true});
  ok('運営者が送り先を足しても、同じ依頼の電話番号・住所を引き継ぐ',ctx.piiOf_(ctx.dlvRows_(r=>r[0]==='K7'&&r[1]==='Y社')[0].r).addr==='東京都港区1-1');
  ctx.dlvPlan_('K8',[{company:'Z社',country:'JP'}],'z@x.jp',{pii:{v:'2026-11-12',tel:'090-3333-4444'}});
  ok('前の版の規約で送られた依頼には残さない',ctx.piiOf_(ctx.dlvRows_(r=>r[0]==='K8')[0].r)===null);
  const mm=ctx.mailable_({names:['E製作所','F工業','D社']});
  ok('mailable: フォームで届ける会社で電話・住所の欄がある会社を pii で返す',Array.isArray(mm.pii)&&mm.terms==='2026-12-23',mm);
}
// ---- 同じ依頼の送り直しは二重に受け付けない ----
{ const main2=sheet([ctx.HEAD]);main2.appendRow=r=>main2.rows.push(r);
  const keepS=ctx.sheet_;ctx.sheet_=()=>main2;ctx.ContentService={createTextOutput:t=>({setMimeType:()=>JSON.parse(t)}),MimeType:{JSON:1}};
  const body={type:'rfq',rk:'abcDEF123456789012',lang:'ja',fields:[{id:'f-mail',value:'r@x.jp'},{id:'f-sum',value:'箱を10個'}],team:[]};
  const a=ctx.doPost({postData:{contents:JSON.stringify(body)}});
  for(const k in cache)if(k.startsWith('rk_'))delete cache[k];  // キャッシュが消えても受付の行で見つける
  const b=ctx.doPost({postData:{contents:JSON.stringify(body)}});
  ok('同じ受付キーの送り直しは同じ受付番号を返し、1件だけ',a.ok&&b.ok&&a.id===b.id&&b.dup&&main2.rows.length===2,{a,b,n:main2.rows.length});
  const c=ctx.doPost({postData:{contents:JSON.stringify(Object.assign({},body,{rk:'zzzDEF123456789012'}))}});
  ok('別の依頼は別の受付番号',c.ok&&c.id!==a.id&&main2.rows.length===3);
  ctx.sheet_=keepS; }
// ---- 受付はすぐ返し、送信はあとで（2026-12-27 Nori「工場への依頼のサブミットがめっちゃ時間かかる」） ----
{ const main3=sheet([ctx.HEAD]);main3.appendRow=r=>main3.rows.push(r);
  const keepS=ctx.sheet_;ctx.sheet_=()=>main3;
  const fresh=new (vm.runInContext('Date',ctx))();
  tabs['工場のメール'].rows.push(['速い工業','東京都','https://fast.jp/','info@fast.jp','https://fast.jp/','送れる',fresh,'','','']);
  const trig=[];ctx.ScriptApp={getProjectTriggers:()=>trig,deleteTrigger:t=>trig.splice(trig.indexOf(t),1),newTrigger:h=>({timeBased:()=>({after:ms=>({create:()=>{const t={getHandlerFunction:()=>h,ms};trig.push(t);return t}})})})};
  const body={type:'rfq',rk:'fastDEF1234567890',lang:'ja',fields:[{id:'f-mail',value:'q@x.jp'},{id:'f-sum',value:'金具を20個'}],team:[{step:'板金',company:'速い工業',country:'JP'}]};
  const n0=sent.length,a=ctx.doPost({postData:{contents:JSON.stringify(body)}});
  ok('受付: 受付番号をすぐ返す（工場・運営者・依頼者へのメールはまだ送らない）',a.ok&&a.after&&sent.length===n0&&a.dlv.pending.includes('速い工業')&&!a.dlv.sent.length,{a,s:sent.slice(n0)});
  ok('受付: ページが閉じられたときのために、約2分後の引き金を1つ',trig.filter(t=>t.getHandlerFunction()==='rfqAfterRun').length===1);
  ok('rfqafter: 合言葉が違えば送らない',ctx.rfqAfter_({id:a.id,t:'wrong'}).done===true&&sent.length===n0);
  const r=ctx.rfqAfter_({id:a.id,t:a.after}),got=sent.slice(n0);
  ok('rfqafter: 工場へメール・運営者に知らせ・依頼者に確認メール（届いた会社つき）を送り、届き具合を返す',r.ok&&r.dlv.sent.includes('速い工業')&&got.some(m=>m.to==='info@fast.jp')&&got.some(m=>m.to==='q@x.jp'&&/速い工業/.test(m.body+(m.htmlBody||'')))&&got.some(m=>m.to==='admin@x'&&/新しい/.test(m.subject)),{r,to:got.map(m=>m.to)});
  const n1=sent.length,r2=ctx.rfqAfter_({id:a.id,t:a.after});
  ok('rfqafter: 2回目は送らず、届き具合だけ返す',r2.done&&r2.dlv.sent.includes('速い工業')&&sent.length===n1);
  ok('引き金: 送った依頼はもう送らない',ctx.rfqAfterRun()===0&&sent.length===n1&&!trig.length);
  // サイトから呼ばれなかった（ページを閉じた）：引き金が送る
  for(const k in cache)if(/^mc/.test(k))delete cache[k];
  const b=ctx.doPost({postData:{contents:JSON.stringify(Object.assign({},body,{rk:'slowDEF1234567890'}))}});
  const q=JSON.parse(props.AFTER_Q);q.forEach(x=>{x.t-=5*60e3});props.AFTER_Q=JSON.stringify(q);
  const n2=sent.length;ctx.rfqAfterRun();const got2=sent.slice(n2);
  ok('引き金: サイトから呼ばれなかった依頼を送る（工場・依頼者・運営者）',got2.some(m=>m.to==='info@fast.jp')&&got2.some(m=>m.to==='q@x.jp')&&got2.some(m=>m.to==='admin@x')&&JSON.parse(props.AFTER_Q).length===0,got2.map(m=>m.to));
  ok('rfqafter: 引き金が送ったあとに呼ばれても送らない',ctx.rfqAfter_({id:b.id,t:b.after}).done&&sent.length===n2+got2.length);
  ctx.sheet_=keepS; }
// ---- 連絡手段まとめ ----
{ const H=ctx.MAIL_HEAD,row=(n,st,f,it,k,c)=>[n,'東京都','https://'+n+'.jp/','','',st,'2026-11-15','',f,'',it,'',k,c];
  const mt=sheet([H,row('a','送れる','あり','会社名、お名前、数量・ロット','両方','金属切削'),row('b','送れる','なし','','メールのみ','金属切削'),row('c','見つからない','あり','お名前、自由記述','フォームのみ','化粧品'),
    row('d','見つからない','あり','（外部のフォームのため項目は読めない）','フォームのみ','化粧品'),row('e','読めない','','','読めない','化粧品'),row('f','送れる','なし','','','金属切削')]);
  const out=sheet([['x']]);out.clear=()=>{out.rows.length=0};
  const keep=ctx.slotTab_;ctx.slotTab_=n=>n==='工場のメール'?mt:out;
  const sum=ctx.contactTally();ctx.slotTab_=keep;
  const col=out.rows[0].indexOf('全体'),get=k=>(out.rows.find(r=>r[0]===k)||[])[col];
  ok('まとめ: 連絡手段ごとの件数（まだ見ていない行は数えない）',get('読んだ会社')===5&&get('両方')===1&&get('メールのみ')===1&&get('フォームのみ')===2&&get('読めない')===1&&/フォームのみ: 2社/.test(sum),out.rows);
  ok('まとめ: 項目の割合は項目を読めたフォームで割る（外部は別に数える）',get('項目を読めたフォーム')===2&&get('外部サービスのフォーム（項目は読めない）')===1&&get('お名前')===100&&get('数量・ロット')===50,out.rows);
}

// ---- 止まっている依頼を知らせる・依頼者への届け先の知らせ（2026-12-14） ----
{ const day=864e5,now=Date.now(),row=(id,h,st,mail,to)=>{const r=new Array(ctx.HEAD.length).fill('');r[0]=id;r[1]=new (vm.runInContext('Date',ctx))(now-h*36e5);r[4]=mail;r[9]='シャツを100枚\n詳しく';r[12]=to||'';r[16]=st;return r};
  const rows=[row('K1',24,'未対応','a@x.jp'),row('K2',2,'未対応','b@x.jp'),row('K3',24,'未対応','owner@x.jp'),row('K4',24,'未対応','c@x.jp','射出成形: 光沢'),row('K5',24,'対応中','d@x.jp')];
  const sent=[];const tab=v=>({getLastRow:()=>v.length+1,getRange:()=>({getValues:()=>v}),getParent:()=>({getUrl:()=>'U'})});
  ctx.sheet_=()=>tab(rows);ctx.prop_=()=>'';ctx.Session={getEffectiveUser:()=>({getEmail:()=>'owner@x.jp'})};
  ctx.SpreadsheetApp={openById:()=>({getSheetByName:n=>n==='工場への打診'?tab([['K4']]):null})};
  ctx.MailApp={sendEmail:o=>sent.push(o)};ctx.Utilities={formatDate:()=>'12/04 10:00'};
  const n=ctx.remindPending();
  ok('止まっている依頼: 12時間以上・未対応・打診なし・運営者のテストを除く',n===1&&/K1/.test(sent[0].body)&&!/K2|K3|K4|K5/.test(sent[0].body)&&/選ばれていません/.test(sent[0].body),sent[0]);
  const got=[];ctx.factorySend_=(to,s,b)=>got.push({to,s,b});
  ctx.tellRequester_('K1','a@x.jp','ja',['株式会社ウエスト'],['有限会社J PLUS']);
  ok('依頼者への知らせ: 送った会社と手で打診する会社、連絡先は受けると決まったときに伝える',got[0].to==='a@x.jp'&&/K1/.test(got[0].s)&&/株式会社ウエスト/.test(got[0].b)&&/有限会社J PLUS/.test(got[0].b)&&/「受ける」を選んだときだけ/.test(got[0].b),got[0]);
}
{ ctx.offerSummary_=()=>({summary:'部品を2個',qty:'2個',due:'',items:[]});const f=ctx.factoryMail_('K1','A社','https://x/reply/?k=a','https://x/stop','','画像は3Dプリント用モデルのページの画面です。');
  ok('運営者の補足は「KATACHI からの補足」として載る',/■ KATACHI からの補足\n画像は3Dプリント用モデル/.test(f.body),f.body.slice(-600));
  ok('補足が無ければ見出しも出さない',!/KATACHI からの補足/.test(ctx.factoryMail_('K1','A社','https://x/reply/?k=a','https://x/stop','').body)); }
// ---- 工場からのメールの返信を記録する（2026-12-23） ----
{ const D=vm.runInContext('Date',ctx);const mk=(rows)=>{const r=rows.slice();return {rows:r,getLastRow:()=>r.length,getRange:(row,col,n,w)=>({getValues:()=>r.slice(row-1,row-1+n).map(x=>x.slice(col-1,col-1+(w||1))),setValue:v=>{r[row-1][col-1]=v},setValues:v=>{v.forEach((x,i)=>{r[row-1+i]=x})}})}};
  const of=mk([['h'],['K261211-6R5V','有限会社光沢','','','','','','','','','','k1','メールで送信 12-15 08:33（data@kotaku.co.jp）\n'],['K261213-R8W6','有限会社光沢','','','','','','','','','','k2','メールで送信 12-15 08:33（data@kotaku.co.jp）\n'],['K261204-GS5O','ApparelX','','','','','','','','','','k3','メールで送信 12-15 08:33（info@apparelx.jp）\n']]);
  const rp=mk([['受け取り日時']]);
  const keepS=ctx.slotTab_,keepO=ctx.offerTab_;ctx.slotTab_=()=>rp;ctx.offerTab_=()=>of;ctx.prop_=k=>k==='MAIL_FROM'?'desk@x.jp':'';
  ctx.Session={getEffectiveUser:()=>({getEmail:()=>'owner@x.jp'})};ctx.Utilities={formatDate:()=>'12-20 10:00'};
  const msg=(id,from,to,subj,body)=>({getId:()=>id,getFrom:()=>from,getTo:()=>to,getCc:()=>'',getSubject:()=>subj,getPlainBody:()=>body,getDate:()=>new D(0)});
  const th=[{getMessages:()=>[msg('m0','KATACHI 見積窓口 <desk@x.jp>','data@kotaku.co.jp','【KATACHI】見積のご相談（受付番号 K261213-R8W6）','送った本文'),
    msg('m1','光沢 <data@kotaku.co.jp>','KATACHI 見積窓口 <desk@x.jp>','Re: 【KATACHI】見積のご相談（受付番号 K261213-R8W6）','お見積りします。\n> 引用')]},
    {getMessages:()=>[msg('m2','info@apparelx.jp','desk@x.jp','Re: ご相談','対応可能です'),msg('m3','spam@z.jp','other@x.jp','広告','x')]}];
  const n=ctx.collectReplies(th);
  ok('返信の記録: 見積窓口あての工場の返信だけ入る（自分の送信・ほかあては入らない）',n===2&&rp.rows.length===3,rp.rows);
  ok('返信の記録: 受付番号で打診を当て、引用は切る',rp.rows[1][1]==='K261213-R8W6'&&rp.rows[1][2]==='有限会社光沢'&&rp.rows[1][5]==='お見積りします。'&&/^メールで返信/.test(of.rows[2][12])&&!/^メールで返信/.test(of.rows[1][12]),[rp.rows[1],of.rows[1][12],of.rows[2][12]]);
  ok('返信の記録: 受付番号が無くても送り先が1件ならその打診',rp.rows[2][1]==='K261204-GS5O'&&rp.rows[2][2]==='ApparelX',rp.rows[2]);
  ctx.GmailApp={search:()=>th};rp.rows.length=1;
  ok('返信の記録: 時間の引き金（イベントが渡る）でも Gmail を探す',ctx.collectReplies({triggerUid:'x'})===2&&rp.rows.length===3,rp.rows.length);
  ok('返信の記録: 同じメールは2回入れない',ctx.collectReplies(th)===0&&rp.rows.length===3);
  ctx.slotTab_=keepS;ctx.offerTab_=keepO; }
console.log(ng?ng+' NG':'all OK');process.exit(ng?1:0);
