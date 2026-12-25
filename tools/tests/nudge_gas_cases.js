// 工場からの回答率を上げる（2026-12-25）：最初のメールの「ひと目で」・押すだけのリンク、返事のない会社への「お返事のお願い」1回、期限での依頼者への知らせ。
// node tools/tests/nudge_gas_cases.js
const fs=require('fs'),vm=require('vm'),path=require('path');
const ctx={};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../backend/forms.gs'),'utf8'),ctx);
let ng=0;const ok=(n,c,x)=>{console.log((c?'OK ':'NG ')+n+(c?'':' '+JSON.stringify(x)));if(!c)ng++};
const D=vm.runInContext('Date',ctx);
// 日本時間で書式を作る（GAS の Utilities.formatDate の代わり）
const fmt=(d,tz,f)=>{const j=new Date(d.getTime()+9*36e5),p=n=>String(n).padStart(2,'0');const dow=j.getUTCDay()||7;
  return f.replace('yyyy',j.getUTCFullYear()).replace('MMdd',p(j.getUTCMonth()+1)+p(j.getUTCDate())).replace('MM',p(j.getUTCMonth()+1)).replace('dd',p(j.getUTCDate())).replace('HH',p(j.getUTCHours())).replace('mm',p(j.getUTCMinutes())).replace(/^H$/,String(j.getUTCHours())).replace(/^u$/,String(dow))};
ctx.Utilities={formatDate:fmt};
const props={};ctx.PropertiesService={getScriptProperties:()=>({getProperty:k=>props[k]||null,setProperty:(k,v)=>{props[k]=v}})};
const cache={};ctx.CacheService={getScriptCache:()=>({get:k=>cache[k],put:(k,v)=>{cache[k]=v},remove:k=>{delete cache[k]}})};
ctx.Session={getEffectiveUser:()=>({getEmail:()=>'admin@x'})};

// ---- 件名と「ひと目で」 ----
ok('選んで伝えた文は「◯◯を作りたい」から作るものを取る',ctx.reqTitle_({summary:'プラスチックの部品を作りたい。\n数量：10個くらい'})==='プラスチックの部品');
ok('なければ概要の1行目（【図面・データあり】などの見出しは外す）',ctx.reqTitle_({summary:'【図面・データあり】ヒンジ部品\n詳しく'})==='ヒンジ部品');
ok('長い1行目は30字で切る',ctx.reqTitle_({summary:'あ'.repeat(50)}).length===31);
ctx.offerSummary_=()=>({summary:'プラスチックの部品を作りたい。\n数量：10個くらい\nヒンジが折れました。',qty:'10個',due:'1か月以内',items:[]});
const fm=ctx.factoryMail_('K9','A工業','https://x/reply/?k=AAA','https://x/reply/?k=AAA&stop=1','');
const top=fm.body.split('■ 依頼の要点')[0];
ok('最初のメール：先頭に「ひと目で」の作るもの・数量・時期',/■ ひと目で（受付番号 K9）\n・作るもの: プラスチックの部品\n・数量: 10個\n・希望の時期: 1か月以内/.test(top),top);
ok('最初のメール：要点より前にお返事の目安と押すだけの3つのリンク',/お返事の目安: \d+月\d+日ごろまで/.test(top)&&/k=AAA&a=accept/.test(top)&&/k=AAA&a=question/.test(top)&&/k=AAA&a=decline/.test(top),top);
ok('最初のメール：依頼者の連絡先は「受ける」のときだけ・配信停止・送信者の表示は残る',/「受ける」を選んでいただいたときに/.test(fm.body)&&/stop=1/.test(fm.body)&&/送信者: KATACHI/.test(fm.body));
ok('件名：作るものと受付番号',fm.subject==='【KATACHI】見積のご相談：プラスチックの部品（受付番号 K9）',fm.subject);

// ---- 送ってよい時間 ----
const J=(s)=>new D(s+'+09:00');
ok('平日の昼は送る',ctx.nudgeHour_(J('2026-12-25T10:00:00'))===true);
ok('夜・土日は送らない',!ctx.nudgeHour_(J('2026-12-25T19:00:00'))&&!ctx.nudgeHour_(J('2026-12-26T10:00:00'))&&!ctx.nudgeHour_(J('2026-12-27T10:00:00')));
ok('年末年始（12/28〜1/4）は送らない',!ctx.nudgeHour_(J('2026-12-28T10:00:00'))&&!ctx.nudgeHour_(J('2027-01-04T10:00:00'))&&ctx.nudgeHour_(J('2027-01-05T10:00:00')));

// ---- お返事のお願い・期限 ----
const tab=rows=>({rows,getLastRow:()=>rows.length,getLastColumn:()=>rows[0].length,getParent:()=>({getUrl:()=>'https://sheet'}),
  getRange:(r,c,n,m)=>({getValues:()=>rows.slice(r-1,r-1+(n||1)).map(x=>x.slice(c-1,c-1+(m||1))),setValue:v=>{rows[r-1][c-1]=v}})});
const now=J('2027-01-07T10:00:00'),day=864e5,ago=d=>new D(now.getTime()-d*day);
const send=tab([ctx.SEND_HEAD,
  ['K1','A社','a@a.jp','送信済み','x',ago(5),ago(5),'https://k/reply/?k=AAAAAAAAAAAAAAAAAAAAAAAA',''],   // 5日：お願いを送る
  ['K1','B社','b@b.jp','送信済み','x',ago(2),ago(2),'https://k/reply/?k=BBBBBBBBBBBBBBBBBBBBBBBB',''],   // 2日：まだ
  ['K1','C社','c@c.jp','送信済み','x',ago(6),ago(6),'https://k/reply/?k=CCCCCCCCCCCCCCCCCCCCCCCC',''],   // 返事あり
  ['K1','D社','d@d.jp','送信済み','x',ago(6),ago(6),'https://k/reply/?k=DDDDDDDDDDDDDDDDDDDDDDDD',''],   // メールで返信あり
  ['K1','E社','e@e.jp','送信済み','x',ago(6),ago(6),'https://k/reply/?k=EEEEEEEEEEEEEEEEEEEEEEEE',''],   // 配信停止
  ['K2','F社','f@f.jp','送信済み','x',ago(12),ago(12),'https://k/reply/?k=FFFFFFFFFFFFFFFFFFFFFFFF',''], // お願いから5日・12日：期限
  ['K2','G社','g@g.jp','送信済み','x',ago(12),ago(12),'https://k/reply/?k=GGGGGGGGGGGGGGGGGGGGGGGG',''], // お願いから1日：まだ知らせない
  ['K3','H社','','手で届ける','x',ago(9),'','https://k/reply/?k=HHHHHHHHHHHHHHHHHHHHHHHH','']]);
const md=d=>fmt(d,'','MM-dd');
const offer=tab([ctx.OFFER_HEAD,
  ['K1','A社','','','未回答','','','','','','','AAAAAAAAAAAAAAAAAAAAAAAA','メールで送信'],
  ['K1','B社','','','未回答','','','','','','','BBBBBBBBBBBBBBBBBBBBBBBB','メールで送信'],
  ['K1','C社','','','断る','','','','','','','CCCCCCCCCCCCCCCCCCCCCCCC','メールで送信'],
  ['K1','D社','','','未回答','','','','','','','DDDDDDDDDDDDDDDDDDDDDDDD','メールで返信 01-05\nメールで送信'],
  ['K1','E社','','','未回答','','','','','','','EEEEEEEEEEEEEEEEEEEEEEEE','メールで送信'],
  ['K2','F社','','','未回答','','','','','','','FFFFFFFFFFFFFFFFFFFFFFFF','お返事のお願いを送信 '+md(ago(5))+' 10:00（f@f.jp）\nメールで送信'],
  ['K2','G社','','','未回答','','','','','','','GGGGGGGGGGGGGGGGGGGGGGGG','お返事のお願いを送信 '+md(ago(1))+' 10:00（g@g.jp）\nメールで送信'],
  ['K3','H社','','','未回答','','','','','','','HHHHHHHHHHHHHHHHHHHHHHHH','']]);
ctx.sendTab_=()=>send;ctx.offerTab_=()=>offer;
ctx.mailMap_=()=>({'E社':{state:'送らない（配信停止）'}});
const req={K1:['K1','','','ja','req1@x.jp'],K2:['K2','','','en','req2@x.jp']};
ctx.reqRow_=id=>req[id]?{r:req[id]}:null;
const fsent=[],msent=[];ctx.factorySend_=(to,s,b)=>fsent.push({to,s,b});ctx.MailApp={getRemainingDailyQuota:()=>90,sendEmail:o=>msent.push(o)};
// new Date() を「今」に固定する
vm.runInContext('(function(){var R=Date;function F(a){if(!arguments.length)return new R('+now.getTime()+');return new (Function.prototype.bind.apply(R,[null].concat([].slice.call(arguments))))()}F.prototype=R.prototype;F.now=function(){return '+now.getTime()+'};F.UTC=R.UTC;F.parse=R.parse;Date=F})()',ctx);
const log=ctx.factoryNudge_(now.getTime(),300000);
ok('お願いは、メールで送って4日たった返事のない会社だけ（A社）',fsent.length===1&&fsent[0].to==='a@a.jp',fsent.map(x=>x.to));
ok('お願いの本文：受付番号・お返事の目安・押すだけのリンク・今回かぎり・配信停止',/受付番号 K1/.test(fsent[0].b)&&/ごろまで/.test(fsent[0].b)&&/k=AAAAAAAAAAAAAAAAAAAAAAAA&a=decline/.test(fsent[0].b)&&/今回かぎり/.test(fsent[0].b)&&/stop=1/.test(fsent[0].b)&&/^【KATACHI】お返事のお願い/.test(fsent[0].s),fsent[0]);
ok('お願いの本文に依頼者の連絡先は入らない',!/req1@x\.jp/.test(fsent[0].b+fsent[0].s));
ok('お願いを送ったことを履歴に残す',/^お返事のお願いを送信/.test(offer.rows[1][12]),offer.rows[1][12]);
const toReq=msent.filter(o=>o.to==='req2@x.jp');
ok('期限：お願いから4日以上・送って10日以上の会社（F社）を依頼者に知らせる（英語）',toReq.length===1&&/F社/.test(toReq[0].body)&&!/G社/.test(toReq[0].body)&&/not replied/.test(toReq[0].subject),toReq);
ok('K1 の依頼者には知らせない（まだ期限前）',!msent.some(o=>o.to==='req1@x.jp'));
ok('運営者に控え',msent.some(o=>o.to==='admin@x'&&/A社/.test(o.body)&&/F社/.test(o.body)));
ok('数を返す',log.nudged===1&&log.closed===1,log);
fsent.length=0;msent.length=0;
const log2=ctx.factoryNudge_(now.getTime(),300000);
ok('2回目は何も送らない（お願いも知らせも1回だけ）',fsent.length===0&&msent.length===0&&log2.nudged===0&&log2.closed===0,{fsent,msent});
props.NUDGE_SEND='off';offer.rows[2][12]='メールで送信';send.rows[2][6]=ago(5);
ctx.factoryNudge_(now.getTime(),300000);
ok('NUDGE_SEND=off なら送らない',fsent.length===0);
delete props.NUDGE_SEND;
console.log(ng?ng+' NG':'all OK');process.exit(ng?1:0);
