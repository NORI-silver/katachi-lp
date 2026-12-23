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
ok('本文に要点と打診リンク',/トートバッグ 綿 100個/.test(fm.body)&&/reply\/\?k=AAA\n/.test(fm.body)&&/用途・使う人: 店頭での販売/.test(fm.body),fm.body);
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
ok('MAIL_SEND=off のあいだはメールで送らない',ctx.mailable_({names:['株式会社テスト縫製']}).on===false&&ctx.mailPrepare_('K9',{mail:['株式会社テスト縫製'],team:[{company:'株式会社テスト縫製'}]},'z@x.jp')===null);
delete props.MAIL_SEND;
props.MAIL_SENDER_ADDR='東京都テスト区1-1';
const prep=ctx.mailPrepare_('K1',{mail:['株式会社テスト縫製','B工業','C製作所'],team:[{company:'株式会社テスト縫製',country:'JP'},{company:'B工業',country:'JP'}]},'a@example.com');
ok('準備: 依頼の送り先に入っていて送れる会社だけ（C製作所は送り先でない、B工業はお断り）。依頼者の名前・住所は要らない',JSON.stringify(prep.names)==='["株式会社テスト縫製"]'&&tabs['メール送信'].rows.length===2&&tabs['メール送信'].rows[1][3]==='送信待ち',prep);
const k=prep.key;
const r1=ctx.mailDeliver_(k);
ok('ボタンを待たずに送る',r1.ok&&JSON.stringify(r1.sent)==='["株式会社テスト縫製"]'&&sent.filter(m=>m.to==='info@t.jp').length===1,r1);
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
ok('MAIL_SEND=off で止まる',ctx.mailable_({names:['株式会社テスト縫製']}).on===false&&ctx.mailPrepare_('K2',{mail:['株式会社テスト縫製'],team:[{company:'株式会社テスト縫製'}]},'b@x.jp')===null);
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
const p2=ctx.mailPrepare_('K3',{mail:['C製作所'],team:[{company:'C製作所',country:'JP'}]},'c@x.jp');
tabs['工場のメール'].rows[3][5]='送らない（手で止める）';
const r3=ctx.mailDeliver_(p2.key);
ok('送る前に止めた会社には送らない',r3.ok&&!r3.sent.length&&r3.skipped[0]==='C製作所'&&!sent.some(m=>m.to==='info@c.jp'),r3);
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
  ok('依頼者への知らせ: 送った会社と手で打診する会社、連絡先はまだ伝えていない',got[0].to==='a@x.jp'&&/K1/.test(got[0].s)&&/株式会社ウエスト/.test(got[0].b)&&/有限会社J PLUS/.test(got[0].b)&&/まだ伝えていません/.test(got[0].b),got[0]);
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
  ok('返信の記録: 同じメールは2回入れない',ctx.collectReplies(th)===0&&rp.rows.length===3);
  ctx.slotTab_=keepS;ctx.offerTab_=keepO; }
console.log(ng?ng+' NG':'all OK');process.exit(ng?1:0);
