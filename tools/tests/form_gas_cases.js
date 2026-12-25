// 受付（backend/forms.gs）の「問い合わせフォームから届ける」：フォームの読み方・埋め方・送ったあとの確かめ方。 node tools/tests/form_gas_cases.js
const fs=require('fs'),vm=require('vm'),path=require('path');
const ctx={};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../backend/forms.gs'),'utf8'),ctx);
let ng=0;const ok=(n,c,x)=>{console.log((c?'OK ':'NG ')+n+(c?'':' '+JSON.stringify(x)));if(!c)ng++};
const props={MAIL_FROM:'desk@x.jp'};ctx.prop_=k=>props[k]||null;
const MAIL={subject:'【KATACHI】見積のご相談：トート（受付番号 K1）',body:'株式会社テスト ご担当者さま\n本文'.padEnd(1500,'。'),short:'短い本文 https://katachi.shiokonbu.com/reply/?k=AAA'};
const fill=(html,me)=>{const f=ctx.formParse_(html,'https://a.jp/contact/');return f.error?f:Object.assign(ctx.formFill_(f,MAIL,me||ctx.formSender_()),{form:f})};
const val=(r,n)=>(r.pairs.find(p=>p[0]===n)||[])[1];

// ---- よくある国内のフォーム（表の見出し・必須の印・姓名・フリガナ・種類・同意） ----
const T=`<form action="confirm.php" method="post"><table>
<tr><th>お問い合わせの種類<span class="req">※必須</span></th><td><select name="kind" required><option value="">選択してください</option><option>採用について</option><option>お見積りのご依頼</option><option>その他</option></select></td></tr>
<tr><th>法人・個人</th><td><label><input type="radio" name="kubun" value="個人">個人</label><label><input type="radio" name="kubun" value="法人">法人</label></td></tr>
<tr><th>御社名</th><td><input type="text" name="company"></td></tr>
<tr><th>お名前 *</th><td>姓<input type="text" name="sei" required> 名<input type="text" name="mei" required></td></tr>
<tr><th>ふりがな</th><td><input type="text" name="kana"></td></tr>
<tr><th>メールアドレス *</th><td><input type="email" name="email" required></td></tr>
<tr><th>メールアドレス（確認用） *</th><td><input type="email" name="email_confirm" required></td></tr>
<tr><th>電話番号</th><td><input type="tel" name="tel"></td></tr>
<tr><th>FAX</th><td><input type="text" name="fax"></td></tr>
<tr><th>お問い合わせ内容 *</th><td><textarea name="message" required></textarea></td></tr>
<tr><td><input type="text" name="hp_website" style="display:none"></td></tr>
<tr><td><label><input type="checkbox" name="agree" value="1" required>個人情報の取り扱いに同意する</label></td></tr>
</table><input type="hidden" name="token" value="abc123"><input type="submit" name="submit" value="確認画面へ"></form>`;
{ const r=fill(T);
  ok('種類は「見積」を選ぶ（採用などは選ばない）',val(r,'kind')==='お見積りのご依頼',r.pairs);
  ok('法人・個人は法人',val(r,'kubun')==='法人');
  ok('会社名・姓名・ふりがな（ひらがな）',val(r,'company')==='KATACHI'&&val(r,'sei')==='KATACHI'&&val(r,'mei')==='見積窓口'&&val(r,'kana')==='かたち みつもりまどぐち',r.pairs);
  ok('メールと確認用は見積窓口のアドレス',val(r,'email')==='desk@x.jp'&&val(r,'email_confirm')==='desk@x.jp');
  ok('電話・FAXは任意なら空のまま',val(r,'tel')===''&&val(r,'fax')==='');
  ok('本文・隠し欄・同意・送信ボタン',val(r,'message')===MAIL.body&&val(r,'token')==='abc123'&&val(r,'agree')==='1'&&val(r,'submit')==='確認画面へ');
  ok('ロボット避けの隠し欄は空',val(r,'hp_website')==='');
  ok('埋められない必須の欄はない',!r.missing.length,r.missing);
  ok('送り先は確認画面（相対パス）',r.form.action==='https://a.jp/contact/confirm.php'&&r.form.method==='post');
}
// ---- 埋められない必須の欄 → 送らない ----
{ const r=fill('<form method="post"><p>お名前<input name="n" required></p><p>電話番号（必須）<input type="tel" name="tel" required></p><p>メール<input name="m" required></p><textarea name="b"></textarea></form>');
  ok('電話が必須で KATACHI の電話番号が無い → 埋められない',r.missing.some(x=>/電話番号/.test(x)),r.missing);
  props.MAIL_SENDER_TEL='03-1234-5678';
  const r2=fill('<form method="post"><p>電話番号（必須）<input name="tel1" required>-<input name="tel2" required>-<input name="tel3" required></p><p>メール<input name="m" required></p><textarea name="b"></textarea></form>');
  ok('電話番号（MAIL_SENDER_TEL）があれば入れる・3つに分かれた欄にも',!r2.missing.length&&val(r2,'tel1')==='03'&&val(r2,'tel2')==='1234'&&val(r2,'tel3')==='5678',r2.pairs);
  delete props.MAIL_SENDER_TEL;
  const r3=fill('<form method="post"><p>ご住所 必須<input name="addr" required></p><p>メール<input name="m"></p><textarea name="b"></textarea></form>');
  ok('住所が必須で MAIL_SENDER_ADDR が無い → 埋められない',r3.missing.some(x=>/住所/.test(x)));
  props.MAIL_SENDER_ADDR='〒100-0001 東京都千代田区千代田1-1';
  const r4=fill('<form method="post"><p>郵便番号*<input name="zip" required></p><p>都道府県*<select name="pref" required><option value="">--</option><option>大阪府</option><option>東京都</option></select></p><p>住所*<input name="addr" required></p><p>メール<input name="m"></p><textarea name="b"></textarea></form>');
  ok('住所があれば郵便番号・都道府県・住所に分けて入れる',!r4.missing.length&&val(r4,'zip')==='100-0001'&&val(r4,'pref')==='東京都'&&val(r4,'addr')==='千代田区千代田1-1',r4.pairs);
  delete props.MAIL_SENDER_ADDR;
  const r5=fill('<form method="post"><p>ご希望の納期<span>必須</span><input type="date" name="due" required></p><p>メール<input name="m"></p><textarea name="b"></textarea></form>');
  ok('分からない必須の欄（納期など）→ 埋められない',r5.missing.length===1,r5.missing);
  const r6=fill('<form method="post"><p>ご用件*<select name="k" required><option value="">選択</option><option>採用</option><option>取材</option></select></p><p>メール<input name="m"></p><textarea name="b"></textarea></form>');
  ok('合う種類が無い（採用・取材だけ）→ 選ばずに送らない',r6.missing.length===1,r6.pairs);
}
// ---- 読めないフォーム ----
ok('入力欄（本文）の無いページ',/見つからない/.test(ctx.formParse_('<form><input name="q" type="search"></form>','https://a.jp/').error));
ok('外部サービスのフォーム',/外部/.test(ctx.formParse_('<iframe src="https://docs.google.com/forms/d/e/x/viewform"></iframe>','https://a.jp/').error));
ok('スクリプトで送るフォーム',/スクリプト/.test(ctx.formParse_('<form action="javascript:void(0)"><textarea name="b"></textarea></form>','https://a.jp/').error));
ok('画像認証の印',['<div class="g-recaptcha" data-sitekey="x">','<script src="https://www.google.com/recaptcha/api.js?render=x"></script>','<div class="h-captcha">','<img src="captcha.php">','画像認証の文字を入力'].every(h=>ctx.FORM_CAPTCHA.test(h))&&!ctx.FORM_CAPTCHA.test('<p>お問い合わせ</p>'));
ok('本文の欄の文字数に上限があれば短い文',val(fill('<form method="post"><p>メール<input name="m"></p><p>内容<textarea name="b" maxlength="500"></textarea></p></form>'),'b')===MAIL.short);
ok('文字コード',ctx.formCs_('Shift_JIS')==='Shift_JIS'&&ctx.formCs_('x-sjis')==='Shift_JIS'&&ctx.formCs_('euc-jp')==='EUC-JP'&&ctx.formCs_('')==='UTF-8');
ok('相対パス',ctx.fUrl_('../send.php','https://a.jp/x/contact/')==='https://a.jp/x/send.php'&&ctx.fUrl_('','https://a.jp/c/#f')==='https://a.jp/c/'&&ctx.fUrl_('/s','https://a.jp/c/')==='https://a.jp/s');

// ---- 送ったあとのページ ----
ok('完了の表示 → 届いた',ctx.formResult_('<h2>送信完了</h2><p>お問い合わせありがとうございました。</p>','').st==='done');
ok('入力エラー → 送れない',ctx.formResult_('<p class="err">お名前を入力してください</p><form><input name="n"><textarea name="b"></textarea></form>','').st==='error');
ok('確認画面 → もう一度送る',ctx.formResult_('<p>以下の内容でよろしければ送信ボタンを押してください。</p><form method="post"><input type="hidden" name="n" value="x"><input type="submit" name="send" value="送信する"><input type="submit" name="back" value="戻る"></form>','').st==='confirm');
ok('何も分からない → 確かめられない',ctx.formResult_('<p>トップページ</p>','').st==='unknown');
{ const c=ctx.formConfirmPairs_('<form action="send.php" method="post"><input type="hidden" name="n" value="KATACHI"><input type="hidden" name="b" value="本文"><input type="submit" name="back" value="戻る"><input type="submit" name="send" value="送信する"></form>','https://a.jp/contact/confirm.php');
  ok('確認画面: 隠し欄と「送信」のボタン（戻るは押さない）',c.action==='https://a.jp/contact/send.php'&&JSON.stringify(c.pairs)==='[["n","KATACHI"],["b","本文"],["send","送信する"]]',c); }

// ---- 送る流れ（確認画面つき・Contact Form 7・画像認証・営業お断り） ----
ctx.offerSummary_=()=>({summary:'トートバッグを100枚',qty:'100枚',due:'3月',items:[],files:0});
const res=(code,html,h)=>({getResponseCode:()=>code,getAllHeaders:()=>h||{'Content-Type':'text/html; charset=UTF-8'},getHeaders:()=>h||{'Content-Type':'text/html; charset=UTF-8'},getContentText:()=>html});
const run=(routes)=>{const log=[];ctx.UrlFetchApp={fetch:(u,o)=>{log.push({u,o});const f=routes[(o&&o.method==='post'?'POST ':'')+u];return f?f(o):res(404,'')}};return log};
{ const log=run({'https://a.jp/contact/':()=>res(200,T,{'Content-Type':'text/html; charset=UTF-8','Set-Cookie':'PHPSESSID=s1; path=/'}),
    'POST https://a.jp/contact/confirm.php':o=>res(200,'<p>入力内容の確認</p><form action="thanks.php" method="post"><input type="hidden" name="t" value="z"><input type="submit" name="go" value="送信する"></form>'),
    'POST https://a.jp/contact/thanks.php':o=>res(302,'',{Location:'/contact/done.html'}),
    'https://a.jp/contact/done.html':()=>res(200,'<h1>送信が完了しました</h1>')});
  const r=ctx.formDeliverOne_('K1','株式会社テスト','https://a.jp/contact/','https://katachi.shiokonbu.com/reply/?k=AAA','');
  ok('確認画面つきのフォーム: 入力→確認→完了まで進んで「届いた」',r.st==='done',r);
  ok('Cookie（セッション）を持ち回る',log.filter(x=>x.o&&x.o.method==='post').every(x=>/PHPSESSID=s1/.test(x.o.headers.Cookie||'')));
  const body=decodeURIComponent(log[1].o.payload.replace(/\+/g,' '));
  ok('フォーム用の本文（「お問い合わせフォームから」・打診リンク・配信停止のリンク）',/お問い合わせフォームから/.test(body)&&/reply\/\?k=AAA&a=decline\n/.test(body)&&/stop=1/.test(body)&&!/メールアドレス宛てに/.test(body),body.slice(-500)); }
{ run({'https://a.jp/contact/':()=>res(200,'<form class="wpcf7-form" action="/contact/#wpcf7-f5-p2-o1" method="post"><input type="hidden" name="_wpcf7" value="5"><input type="hidden" name="_wpcf7_unit_tag" value="wpcf7-f5-p2-o1"><p>お名前<input name="your-name" class="wpcf7-validates-as-required" aria-required="true"></p><p>メール<input type="email" name="your-email" aria-required="true"></p><p>内容<textarea name="your-message"></textarea></p><input type="submit" value="送信"></form>'),
    'POST https://a.jp/wp-json/contact-form-7/v1/contact-forms/5/feedback':o=>res(200,JSON.stringify({status:/your-email=desk%40x\.jp/.test(o.payload)?'mail_sent':'validation_failed'}),{'Content-Type':'application/json'})});
  ok('Contact Form 7: 結果（mail_sent）で確かめる',ctx.formDeliverOne_('K1','A','https://a.jp/contact/','https://k/reply/?k=A','').st==='done'); }
{ run({'https://a.jp/contact/':()=>res(200,'<form method="post"><p>メール<input name="m"></p><textarea name="b"></textarea><div class="g-recaptcha" data-sitekey="x"></div></form>')});
  const r=ctx.formDeliverOne_('K1','A','https://a.jp/contact/','https://k/reply/?k=A','');
  ok('画像認証 → 無理に送らず「届けられない」',r.st==='noway'&&/画像認証/.test(r.why),r); }
{ const log=run({'https://a.jp/contact/':()=>res(200,'<p>営業目的のお問い合わせはご遠慮ください。</p><form method="post"><p>メール<input name="m"></p><textarea name="b"></textarea></form>')});
  const r=ctx.formDeliverOne_('K1','A','https://a.jp/contact/','https://k/reply/?k=A','');
  ok('営業お断りの表示 → フォームでも送らない',r.st==='noway'&&/営業お断り/.test(r.why)&&!log.some(x=>x.o&&x.o.method==='post'),r); }
{ run({'https://a.jp/contact/':()=>res(503,'')});
  ok('サイトの一時的なエラー → あとで送り直す',ctx.formDeliverOne_('K1','A','https://a.jp/contact/','https://k/reply/?k=A','').st==='retry'); }
{ const log=run({'https://a.jp/contact/':()=>res(200,'<form method="post"><p>メール<input name="m"></p><textarea name="b"></textarea></form>')});props.FORM_SEND='dry';
  const r=ctx.formDeliverOne_('K1','A','https://a.jp/contact/','https://k/reply/?k=A','');delete props.FORM_SEND;
  ok('FORM_SEND=dry は送らずに入れる内容を返す',r.st==='dry'&&!log.some(x=>x.o&&x.o.method==='post'),r); }
{ run({'https://a.jp/contact/':()=>res(200,'<p>お問い合わせは下のフォームから</p><a href="/recruit/">採用</a><a href="form.html">お問い合わせフォームはこちら</a>'),
    'https://a.jp/contact/form.html':()=>res(200,'<form method="post" action="/thanks"><p>メール<input name="m"></p><textarea name="b"></textarea></form>'),
    'POST https://a.jp/thanks':()=>res(200,'<p>送信しました。ありがとうございました。</p>')});
  ok('ページに入力欄が無ければ、同じサイトの「フォーム」へのリンクをたどる',ctx.formDeliverOne_('K1','A','https://a.jp/contact/','https://k/reply/?k=A','').st==='done'); }
// ---- 電話番号・住所が必須のフォーム：依頼者が送るときに同意した電話番号・住所を、その欄にだけ記入する（Nori 2026-12-23） ----
{ const TF='<form method="post" action="/s"><p>お名前*<input name="n" required></p><p>電話番号*<input type="tel" name="tel" required></p><p>FAX<input name="fax"></p><p>ご住所<input name="addr"></p><p>メール*<input type="email" name="m" required></p><p>内容*<textarea name="b" required></textarea></p></form>';
  const mk=()=>{const log=run({'https://a.jp/contact/':()=>res(200,TF),'POST https://a.jp/s':()=>res(200,'<p>送信が完了しました</p>')});return log};
  let log=mk();let r=ctx.formDeliverOne_('K1','A','https://a.jp/contact/','https://k/reply/?k=A','',null);
  ok('依頼者の電話番号が無い（前の版の依頼など）→ 送らない',r.st==='noway'&&/電話番号・住所が必須/.test(r.why)&&!log.some(x=>x.o&&x.o.method==='post'),r);
  log=mk();r=ctx.formDeliverOne_('K1','A','https://a.jp/contact/','https://k/reply/?k=A','',{v:'2026-12-23',tel:'090-1111-2222',addr:'東京都千代田区1-1'});
  const pb=decodeURIComponent((log.find(x=>x.o&&x.o.method==='post')||{o:{payload:''}}).o.payload.replace(/\+/g,' '));
  ok('必須の電話番号の欄にだけ依頼者の電話番号を入れて送る（任意の住所の欄には入れない）',r.st==='done'&&/tel=090-1111-2222/.test(pb)&&/addr=&/.test(pb)&&/n=KATACHI 見積窓口/.test(pb)&&/依頼者の電話番号を記入/.test(r.why),{r,pb:pb.slice(0,200)});
  ok('本文に「必須のため依頼者の電話番号を記入」と書く',/必須のため、電話番号・住所の欄には依頼者の電話番号を記入/.test(pb));
  log=run({'https://a.jp/contact/':()=>res(200,'<form method="post" action="/s"><p>電話番号<input type="tel" name="tel"></p><p>メール*<input type="email" name="m" required></p><textarea name="b"></textarea></form>'),'POST https://a.jp/s':()=>res(200,'<p>送信が完了しました</p>')});
  r=ctx.formDeliverOne_('K1','A','https://a.jp/contact/','https://k/reply/?k=A','',{v:'2026-12-23',tel:'090-1111-2222',addr:''});
  const pb2=decodeURIComponent(log.find(x=>x.o&&x.o.method==='post').o.payload);
  ok('電話番号が任意のフォームには、依頼者の電話番号を入れない',r.st==='done'&&!/090/.test(pb2),pb2.slice(0,120));
  log=run({'https://a.jp/contact/':()=>res(200,'<form method="post" action="/s"><p>住所*<input name="addr" required></p><p>メール*<input type="email" name="m" required></p><textarea name="b"></textarea></form>')});
  r=ctx.formDeliverOne_('K1','A','https://a.jp/contact/','https://k/reply/?k=A','',{v:'2026-12-23',tel:'090-1111-2222',addr:''});
  ok('住所が必須で依頼者の住所が無い → 送らない',r.st==='noway'&&/住所が入っていない/.test(r.why),r);
  ok('同意した規約の版が違う依頼には使わない',ctx.piiPack_({v:'2026-11-01',tel:'090'})===''&&/090/.test(ctx.piiPack_({v:'2026-12-23',tel:'090-1',addr:''}))&&ctx.piiOf_(['','','','','','','','','','',''])===null);
}
console.log(ng?ng+' NG':'all OK');process.exit(ng?1:0);
