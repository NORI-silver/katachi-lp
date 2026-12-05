"""工場への依頼文づくり（/tool/spec-builder/）。python3 tools/seo_pages.py <リポジトリ> から呼ばれる。

きっかけ：産地OEMナビの「仕様書ビルダー」「問い合わせ文面ジェネレータ」と比べて、KATACHI には
「選んで答えると、工場にそのまま送れる依頼文ができる」単独の無料ツールがなかった（2026-12-05）。
項目は data/fspec.json（tools/fspec.py が作る共通の定義表）をそのまま使う。項目を足したらここは直さない。
入力した内容はこのページの中だけで使い、どこにも送らない（アクセス解析にも載せない）。
"""
import html
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from site_common import page

UPDATED = "2026-12-06"

CATS_ORDER = ["apparel", "goods", "cosme", "food", "pet", "resin", "metal", "elec", "wood", "struct"]
LABEL = {"elec": "電子機器・基板", "metal": "金属の部品", "resin": "樹脂・アクリル", "apparel": "服・布製品・バッグ", "pet": "ペット用品",
         "food": "食品・飲料", "cosme": "化粧品・日用品", "wood": "木工・家具", "goods": "雑貨・ノベルティ", "struct": "大きな物・据え付け"}

JS = r"""
(function(){
var D=JSON.parse(document.getElementById('fsd').textContent);
var UNK='わからない（工場の提案で）';
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function com(k){for(var i=0;i<D.common.length;i++)if(D.common[i].k===k)return D.common[i];return null}
function cat(id){for(var i=0;i<D.cats.length;i++)if(D.cats[i].id===id)return D.cats[i];return null}
// 画面に出す共通の項目（順番どおり）。選ぶ式は fspec.json の選択肢をそのまま使う
var COMMON=['purpose','scope','docs','qs','qf','qc','due','size','mat','fin','fit'];
function fieldsFor(id){
  var c=cat(id),out=[];
  COMMON.forEach(function(k){var f=com(k);if(f&&f.ch)out.push({k:k,t:f.t,ch:f.ch,need:f.need,multi:!!f.multi})});
  c.items.forEach(function(it){if(it.ch)out.push({k:'c_'+it.k,t:it.t,ch:it.ch,need:it.need,multi:!!it.multi})});
  return out;
}
function build(id,name,ans,memo,who){
  var c=cat(id),F=fieldsFor(id),know=[],open=[],lines=[];
  F.forEach(function(f){
    var v=ans[f.k];
    var has=v&&(Array.isArray(v)?v.length:v!==''),isUnk=(v===UNK);
    if(has&&!isUnk)know.push([f.k,f.t,Array.isArray(v)?v.join('、'):v]);
    else if(f.need==='must'||isUnk)open.push(f.t);
  });
  var q=function(k){return ans[k]&&ans[k]!==UNK?ans[k]:''};
  lines.push('件名：見積のご相談｜'+(name||'（製品名）')+'（'+LABEL[id]+'）');
  lines.push('');
  lines.push('はじめまして。'+(who||'')+'と申します。次の製品について、概算でもかまいませんので、見積のご相談をしたく連絡しました。');
  lines.push('');
  lines.push('■ 作りたいもの');
  lines.push('製品名：'+(name||'（未記入）'));
  if(q('purpose'))lines.push('用途：'+q('purpose'));
  if(q('scope'))lines.push('お願いしたい範囲：'+q('scope'));
  var qt=[];
  if(q('qs'))qt.push('試作・サンプル '+q('qs'));
  if(q('qf'))qt.push('初回 '+q('qf'));
  if(q('qc'))qt.push('継続 '+q('qc'));
  if(qt.length||q('due')){lines.push('');lines.push('■ 数量と時期');
    if(qt.length)lines.push('数量：'+qt.join(' ／ '));
    if(q('due'))lines.push('希望の時期：'+q('due'));}
  var rest=know.filter(function(p){return ['purpose','scope','docs','qs','qf','qc','due'].indexOf(p[0])<0});
  if(rest.length){lines.push('');lines.push('■ 決まっていること');rest.forEach(function(p){lines.push('・'+p[1]+'：'+p[2])})}
  if(open.length){lines.push('');lines.push('■ まだ決まっていないこと（ご提案をいただければ助かります）');open.forEach(function(t){lines.push('・'+t)})}
  var docs=ans.docs&&ans.docs.length?ans.docs.join('、'):'';
  if(docs){lines.push('');lines.push('■ 手元の資料');lines.push(docs)}
  lines.push('');lines.push('■ お聞きしたいこと');
  lines.push('・最小ロットと、試作・サンプルの費用と期間の目安');
  c.asks.forEach(function(a){lines.push('・'+a)});
  lines.push('・見積の提示に費用がかかる場合は、その金額');
  if(memo){lines.push('');lines.push('■ 補足');lines.push(memo)}
  lines.push('');
  lines.push('お忙しいところ恐れ入りますが、ご確認をお願いいたします。');
  return {text:lines.join('\n'),open:open,know:know.length};
}
var LABEL=%LABEL%;
var root=document.getElementById('sb'),state={cat:'',name:'',memo:'',who:'',ans:{}};
function render(){
  var h='';
  h+='<div class="sbs"><b>1. 何を作りますか</b><div class="sbc">';
  %ORDER%.forEach(function(id){h+='<button type="button" class="sbb'+(state.cat===id?' on':'')+'" data-cat="'+id+'">'+esc(LABEL[id])+'</button>'});
  h+='</div></div>';
  if(state.cat){
    var F=fieldsFor(state.cat);
    h+='<div class="sbs"><b>2. 答えられるところだけ選ぶ</b><p class="sbn">わからないところは、そのままか「わからない」でかまいません。工場への依頼文では「ご提案ください」に入ります。</p>';
    h+='<label class="sbl">製品名<input id="sbname" type="text" maxlength="60" value="'+esc(state.name)+'" placeholder="例：メンズ オーバーシャツ"></label>';
    h+='<label class="sbl">あなたの呼び方（依頼文の書き出しに使います）<input id="sbwho" type="text" maxlength="40" value="'+esc(state.who)+'" placeholder="例：個人でブランドを準備している◯◯"></label>';
    F.forEach(function(f){
      var v=state.ans[f.k],must=f.need==='must';
      h+='<fieldset class="sbf"><legend>'+esc(f.t)+(must?' <em>見積に必要</em>':'')+'</legend>';
      var opts=f.ch.concat([UNK]);
      opts.forEach(function(o,i){
        var on=f.multi?(v&&v.indexOf(o)>=0):(v===o);
        h+='<label class="sbo"><input type="'+(f.multi?'checkbox':'radio')+'" name="'+f.k+'" value="'+esc(o)+'"'+(on?' checked':'')+'><span>'+esc(o)+'</span></label>';
      });
      h+='</fieldset>';
    });
    h+='<label class="sbl">補足（寸法・参考にしたい商品・こだわりなど）<textarea id="sbmemo" rows="3" maxlength="600">'+esc(state.memo)+'</textarea></label></div>';
    h+='<div class="sbs"><b>3. 工場に送る依頼文</b><div id="sbmiss"></div><textarea id="sbout" rows="16" readonly></textarea>';
    h+='<p><button type="button" class="sbb on" id="sbcopy">コピーする</button> <span id="sbok" role="status"></span></p>';
    h+='<p class="sbn">この内容はこのページの中だけで作っています。どこにも送られません。送るかどうかも、送り先も、あなたが決めます。</p></div>';
  }
  root.innerHTML=h;
  if(state.cat)refresh();
}
function refresh(){
  var r=build(state.cat,state.name,state.ans,state.memo,state.who);
  document.getElementById('sbout').value=r.text;
  document.getElementById('sbmiss').innerHTML=r.open.length?'<p class="sbw">まだ決まっていない点：'+esc(r.open.join('、'))+'。このまま送っても、工場が提案してくれることがあります。</p>':'<p class="sbw ok">必要な点はそろっています。</p>';
}
root.addEventListener('click',function(e){
  var b=e.target.closest&&e.target.closest('[data-cat]');
  if(b){state.cat=b.getAttribute('data-cat');state.ans={};render();return}
  if(e.target.id==='sbcopy'){
    var t=document.getElementById('sbout');t.select();
    var done=function(){document.getElementById('sbok').textContent='コピーしました'};
    if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t.value).then(done,function(){document.execCommand('copy');done()})}
    else{document.execCommand('copy');done()}
  }
});
root.addEventListener('input',function(e){
  var t=e.target;
  if(t.id==='sbname'){state.name=t.value}
  else if(t.id==='sbwho'){state.who=t.value}
  else if(t.id==='sbmemo'){state.memo=t.value}
  else if(t.type==='radio'){state.ans[t.name]=t.value}
  else if(t.type==='checkbox'){
    var a=state.ans[t.name]||[],i=a.indexOf(t.value);
    if(t.checked&&i<0)a.push(t.value);if(!t.checked&&i>=0)a.splice(i,1);state.ans[t.name]=a;
  }
  if(state.cat)refresh();
});
var q=location.search.match(/[?&]c=([a-z]+)/);
if(q&&cat(q[1])){state.cat=q[1]}
render();
window.__sb={build:build,fieldsFor:fieldsFor};
})();
"""

CSS = """<style>.sbs{margin:22px 0}.sbs>b{display:block;font-size:16px;margin-bottom:6px}.sbc{display:flex;flex-wrap:wrap;gap:8px}
.sbb{border:1px solid var(--line);background:#fff;color:var(--fg);border-radius:999px;padding:8px 14px;font:inherit;font-size:14px;cursor:pointer}
.sbb.on{background:var(--ice);border-color:var(--ice);color:#fff}.sbn{font-size:13.5px;color:var(--mute);margin:4px 0 10px}
.sbl{display:block;font-size:14px;margin:12px 0}.sbl input,.sbl textarea{display:block;width:100%;margin-top:4px;padding:9px 10px;border:1px solid var(--line);border-radius:8px;font:inherit;font-size:15px}
.sbf{border:1px solid var(--line);border-radius:10px;margin:10px 0;padding:8px 12px}.sbf legend{font-size:14px;font-weight:700;padding:0 4px}
.sbf legend em{font-style:normal;font-size:11.5px;font-weight:400;color:var(--ice);border:1px solid var(--ice);border-radius:999px;padding:0 7px;margin-left:6px}
.sbo{display:inline-flex;align-items:center;gap:6px;margin:3px 14px 3px 0;font-size:14px;line-height:1.5}.sbo input{margin:0}
#sbout{width:100%;padding:10px;border:1px solid var(--line);border-radius:8px;font:inherit;font-size:14px;line-height:1.7;background:#f7f9fd}
.sbw{font-size:13.5px;background:#fff7e6;border:1px solid #f0d9a8;border-radius:8px;padding:8px 12px;margin:6px 0}.sbw.ok{background:#eef8f0;border-color:#bfe0c6}
#sbok{font-size:13.5px;color:var(--mute)}</style>"""

BODY = """<p class="crumb"><a href="/">KATACHI</a> › 工場への依頼文をつくる</p>
<h1>工場への依頼文をつくる：選ぶだけで、見積の相談メールができる（無料）</h1>
<p class="upd">更新：2026年12月6日｜登録なし・送信なし</p>
<p>作りたいものの種類を選び、答えられるところだけ選ぶと、工場にそのまま送れる日本語の依頼文ができます。図面がなくても使えます。できた文は、<strong>コピーして、工場のお問い合わせフォームやメールに貼る</strong>ためのものです。</p>
<div id="sb" aria-live="polite"></div>
<noscript><p class="sbw">このツールはJavaScriptを使います。ブラウザの設定で有効にしてください。</p></noscript>
<h2>この依頼文に入る項目と、その理由</h2>
<p>項目は、KATACHIが工場に見積を頼むときに使っている共通の表（品目ごとの必須の点）と同じです。工場が見積を出すのに要る点を、先に渡すためです。</p>
<ul><li><strong>数量（試作・初回・継続）</strong>：最小ロットと単価は、数量で大きく変わります。「まだ決めていない」でも、目安の幅を伝えると返事が早くなります。</li>
<li><strong>お願いしたい範囲</strong>：設計からか、図面があって作るだけか。工場が受けられるかどうかが分かれます。</li>
<li><strong>手元の資料</strong>：図面、3Dデータ、スケッチ、写真、現物。なくても相談できる会社を選ぶ目安になります。</li>
<li><strong>品目ごとの点</strong>：服なら生地・サイズ展開・プリント、食品なら配合・形態、化粧品なら品目・容量・容器、など。品目を選ぶと出ます。</li>
<li><strong>希望の時期</strong>：サンプルと量産で分けて考えると、日程の相談が進めやすくなります。</li></ul>
<h2>できた文の使い方</h2>
<ol><li>「コピーする」を押し、工場の公式サイトのお問い合わせフォームかメールに貼ります。</li>
<li>書き出しの名前や、補足の寸法・参考にしたい商品を自分の言葉で直します。</li>
<li>返事が来たら、最小ロット・サンプルの費用・納期を表にして比べます。サンプルを承認して、届いたものを確かめる流れは<a href="/guide/sample-approval-inspection/">OEMの検収とサンプル承認</a>へ。</li></ol>
<p>相手の会社をさがすところから始めるなら、<a href="/">トップ</a>で作りたいものを選ぶと、頼める会社の候補が出ます。工程ごとの会社は<a href="/factory/">工場をさがす</a>からも見られます。</p>
<h2>気をつけること</h2>
<ul><li><strong>入力した内容は送られません</strong>。このページの中で文を作るだけで、サーバーにもアクセス解析にも載せていません。</li>
<li>依頼文は<strong>たたき台</strong>です。製品によっては、法律や表示の決まりで別に確かめることがあります。食品・化粧品は営業許可や表示、電気を使う製品は認証が要ることがあります。品目ごとのガイドで確かめてください。</li>
<li>見積の額や、工場の返事の内容は、このツールでは分かりません。見積を出すのは工場です。</li>
<li>金額や契約にかかわる約束は、依頼文には書かないでください。決まった内容は、見積書や発注書で残します。</li></ul>
<p>数量ごとの作り方の違いは<a href="/guide/prototype-to-production/">試作から量産まで</a>、最小ロットの目安は<a href="/guide/oem-minimum-lot/">OEMの最小ロットの目安</a>、図面がないときは<a href="/guide/no-drawing/">図面がないときの頼み方</a>に書いています。</p>"""


def build(OUT):
    d = json.load(open(os.path.join(OUT, "data", "fspec.json"), encoding="utf-8"))
    keep = {"common": [c for c in d["common"] if c.get("ch")],
            "cats": [{"id": c["id"], "asks": c["asks"], "items": [{"k": i["k"], "t": i["t"], "ch": i.get("ch"), "need": i.get("need"), "multi": i.get("multi")} for i in c["items"]]} for c in d["cats"]]}
    keep["common"] = [{"k": c["k"], "t": c["t"], "ch": c["ch"], "need": c.get("need"), "multi": c.get("multi")} for c in keep["common"]]
    js = JS.replace("%LABEL%", json.dumps(LABEL, ensure_ascii=False)).replace("%ORDER%", json.dumps(CATS_ORDER))
    data = json.dumps(keep, ensure_ascii=False).replace("</", "<\\/")
    body = BODY + f'<script type="application/json" id="fsd">{data}</script><script>{js}</script>'
    page(OUT, "/tool/spec-builder/", "工場への依頼文をつくる｜選ぶだけ・無料",
         "作りたいものの種類を選び、答えられるところだけ選ぶと、工場にそのまま送れる見積相談の依頼文ができる無料ツール。登録なし、入力内容は送信しません。",
         body, head=CSS)
