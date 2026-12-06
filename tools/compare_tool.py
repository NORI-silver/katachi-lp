"""届いた見積を同じ軸で並べる比較表（/tool/quote-compare/）。python3 tools/seo_pages.py <リポジトリ> から呼ばれる。

きっかけ：類似サービス（CADDi の複数社見積の一元管理など）との比較で、「届いた見積を同じ軸で並べる」
道具がなかった（2026-12-06）。利用者が工場から受け取った見積を、自分で表に入れて比べる。
入力はこのページの中だけで使い、どこにも送らない（アクセス解析にも載せない）。
合計・1個あたりは画面の足し算・かけ算で「計算」と明記。記入例は架空の値だけ（AGENTS.md）。
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from site_common import page

UPDATED = "2026-12-06"

JS = r"""
(function(){
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function yen(n){return Math.round(n).toLocaleString('ja-JP')+'円'}
function num(v){var n=parseFloat(String(v).replace(/,/g,''));return isFinite(n)?n:null}
var FIELDS=[['name','会社名'],['init','初期費用（金型・版代など）'],['unit','単価（円/個）'],['moq','最小ロット（個）'],['lead','納期の目安'],['pay','支払条件'],['note','その他の費用・備考']];
var SAMPLE=[['架空工場A','300000','480','500','試作3週間・量産45日','月末締め翌月末払い','送料別'],
['架空工場B','0','950','100','量産30日','納品後30日以内','金型なし・試作は単価に含む'],
['架空メーカーC','120000','620','300','試作2週間・量産60日','前金50%','検査費を含む']];
var MAX=5;
var root=document.getElementById('qc'),state={qty:500,rows:[['','','','','','',''],['','','','','','','']],sample:false};
function total(r){var i=num(r[1])||0,u=num(r[2]);if(u===null)return null;return i+u*(state.qty||0)}
function render(){
  var h='';
  h+='<div class="qcs"><b>比べる数量</b><p class="qcn">合計の計算に使う個数です。見積の数量に合わせてください。</p>';
  h+='<label class="qcl">数量（個）<input id="qcq" type="number" min="1" max="10000000" step="1" value="'+state.qty+'"></label></div>';
  h+='<div class="qcs"><b>見積を入れる（'+state.rows.length+' / '+MAX+'社）</b>';
  if(state.sample)h+='<p class="qcw">いま表に入っているのは<strong>記入例（架空）</strong>です。架空の会社・架空の値段で、実在しません。</p>';
  h+='<div class="qctbl"><table><thead><tr><th>項目</th>';
  state.rows.forEach(function(r,i){h+='<th>会社'+(i+1)+' <button type="button" class="qcdel" data-del="'+i+'" aria-label="この会社を消す">×</button></th>'});
  h+='</tr></thead><tbody>';
  FIELDS.forEach(function(f,fi){
    h+='<tr><th>'+esc(f[1])+'</th>';
    state.rows.forEach(function(r,i){
      var v=r[fi],inp;
      if(fi===0||fi>=4)inp='<input type="text" data-r="'+i+'" data-f="'+fi+'" value="'+esc(v)+'"'+(fi===0?' placeholder="例：◯◯工業"':'')+'>';
      else inp='<input type="text" inputmode="numeric" data-r="'+i+'" data-f="'+fi+'" value="'+esc(v)+'">';
      h+='<td>'+inp+'</td>';
    });
    h+='</tr>';
  });
  var best=null;
  state.rows.forEach(function(r,i){var t=total(r);if(t!==null&&(best===null||t<best.t))best={i:i,t:t}});
  h+='<tr class="qct"><th>合計の目安（'+ (state.qty||0).toLocaleString('ja-JP') +'個・計算）</th>';
  state.rows.forEach(function(r,i){var t=total(r);h+='<td'+(best&&best.i===i&&state.rows.filter(function(x){return total(x)!==null}).length>1?' class="best"':'')+'>'+(t===null?'—':'<b>'+yen(t)+'</b>')+'</td>'});
  h+='</tr><tr class="qct"><th>1個あたり（計算）</th>';
  state.rows.forEach(function(r,i){var t=total(r);h+='<td>'+(t===null||!state.qty?'—':yen(t/state.qty))+'</td>'});
  h+='</tr></tbody></table></div>';
  h+='<p class="qcb">'+(state.rows.length<MAX?'<button type="button" class="qcb2" id="qcadd">会社を足す</button>':'')
    +'<button type="button" class="qcb2" id="qcsample">記入例（架空）を入れる</button>'
    +'<button type="button" class="qcb2" id="qcclear">すべて消す</button>'
    +'<button type="button" class="qcb2 on" id="qccopy">表をコピーする</button>'
    +'<button type="button" class="qcb2" id="qcprint">印刷する</button> <span id="qcok" role="status"></span></p>';
  h+='<p class="qcn">合計は「初期費用＋単価×数量」の足し算（計算）です。送料・検査費・支払条件の違いは「その他の費用・備考」に書いて、金額だけで決めないでください。</p>';
  h+='<p class="qcn">入力した内容はこのページの中だけで使われ、どこにも送られません。再読み込みすると消えます。</p></div>';
  root.innerHTML=h;
}
function asText(){
  var L=['見積の比較表（数量 '+state.qty+' 個）'+(state.sample?' ※記入例（架空）':'')];
  FIELDS.forEach(function(f,fi){L.push(f[1]+'\t'+state.rows.map(function(r){return r[fi]||'—'}).join('\t'))});
  L.push('合計の目安（計算）\t'+state.rows.map(function(r){var t=total(r);return t===null?'—':yen(t)}).join('\t'));
  L.push('1個あたり（計算）\t'+state.rows.map(function(r){var t=total(r);return t===null||!state.qty?'—':yen(t/state.qty)}).join('\t'));
  return L.join('\n');
}
root.addEventListener('input',function(e){
  var t=e.target;
  if(t.id==='qcq'){state.qty=Math.max(1,parseInt(t.value,10)||0);render();return}
  var r=t.getAttribute('data-r'),f=t.getAttribute('data-f');
  if(r!==null&&f!==null){state.sample=false;state.rows[+r][+f]=t.value;
    var tr=t.closest('table');render();
    var again=root.querySelector('input[data-r="'+r+'"][data-f="'+f+'"]');
    if(again){again.focus();again.setSelectionRange(again.value.length,again.value.length)}
  }
});
root.addEventListener('click',function(e){
  var t=e.target;
  var del=t.closest&&t.closest('[data-del]');
  if(del){state.rows.splice(+del.getAttribute('data-del'),1);if(!state.rows.length)state.rows.push(['','','','','','','']);render();return}
  if(t.id==='qcadd'){state.rows.push(['','','','','','','']);render();return}
  if(t.id==='qcsample'){state.rows=SAMPLE.map(function(r){return r.slice()});state.sample=true;render();return}
  if(t.id==='qcclear'){state.rows=[['','','','','','',''],['','','','','','','']];state.sample=false;render();return}
  if(t.id==='qcprint'){window.print();return}
  if(t.id==='qccopy'){
    var done=function(){document.getElementById('qcok').textContent='コピーしました'};
    if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(asText()).then(done,function(){done()})}else{done()}
  }
});
render();
window.__qc={total:total};
})();
"""

CSS = """<style>.qcs{margin:22px 0}.qcs>b{display:block;font-size:16px;margin-bottom:6px}.qcn{font-size:13.5px;color:var(--mute);margin:8px 0}
.qcl{display:block;font-size:14px;margin:8px 0}.qcl input{display:block;margin-top:4px;padding:9px 10px;border:1px solid var(--line);border-radius:8px;font:inherit;font-size:15px;width:160px}
.qcw{font-size:13.5px;background:#fff7e6;border:1px solid #f0d9a8;border-radius:8px;padding:8px 12px;margin:8px 0}
.qctbl{overflow-x:auto;margin:12px 0}.qctbl table{border-collapse:collapse;min-width:100%;font-size:13.5px;line-height:1.6}
.qctbl th,.qctbl td{border:1px solid var(--line);padding:6px 9px;text-align:left;vertical-align:top}
.qctbl thead th{background:#f3f6fd;white-space:nowrap}.qctbl tbody th{background:#f7f9fd;font-weight:600;white-space:nowrap}
.qctbl input{width:100%;min-width:110px;padding:6px 8px;border:1px solid var(--line);border-radius:6px;font:inherit;font-size:13.5px}
.qct td{background:#f3f6fd}.qct td.best{background:#eef8f0;box-shadow:inset 2px 0 0 #7fb98a}
.qcdel{border:0;background:none;color:var(--mute);font-size:14px;cursor:pointer;padding:0 2px}
.qcb{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:10px 0}
.qcb2{border:1px solid var(--line);background:#fff;color:var(--fg);border-radius:999px;padding:8px 14px;font:inherit;font-size:14px;cursor:pointer}
.qcb2.on{background:var(--ice);border-color:var(--ice);color:#fff}#qcok{font-size:13.5px;color:var(--mute)}
@media print{.qcb,.qcdel,header,footer{display:none}}</style>"""

BODY = """<p class="crumb"><a href="/">KATACHI</a> › 見積の比較表をつくる</p>
<h1>見積の比較表をつくる：複数の工場を同じ軸で並べる（無料）</h1>
<p class="upd">更新：__UPD__｜登録なし・送信なし</p>
<p>工場から届いた見積を、そのまま表に入れて並べます。初期費用・単価・最小ロット・納期・支払条件を同じ軸で見ると、<strong>「単価は安いが金型が高い」「ロットが合わない」</strong>といった違いが見えます。合計と1個あたりは自動で計算します。</p>
<div id="qc" aria-live="polite"></div>
<noscript><p class="qcw">このツールはJavaScriptを使います。ブラウザの設定で有効にしてください。</p></noscript>
<h2>比べるときの軸と、その理由</h2>
<ul><li><strong>合計（初期費用＋単価×数量）</strong>：単価だけで比べると、金型・版代の高い先を見落とします。作る数量での合計で並べます。この表が計算するのはこの合計です。</li>
<li><strong>最小ロット</strong>：欲しい数量に届かないロットの先は、端数の在庫を持つことになります。数量が変わると単価も変わるので、ロットごとの単価は工場に確かめてください。</li>
<li><strong>納期</strong>：試作と量産で分けて書いてもらうと比べやすくなります。急ぎの指定は割増になることがあります。</li>
<li><strong>支払条件</strong>：前金・月末締め・検収後払いなど。資金繰りと、検収の前にお金が出るかどうかに関係します。</li>
<li><strong>その他の費用</strong>：送料・検査費・型の保管費・2回目以降の単価。見積に載っていない費用は「確認中」と書いておきます。</li></ul>
<h2>金額だけで決めないために</h2>
<ul><li><strong>サンプル（試作）を承認してから量産する</strong>：届いたものを確かめる流れと、検収の決まりは<a href="/guide/sample-approval-inspection/">OEMの検収とサンプル承認</a>へ。</li>
<li><strong>見積の内訳をそろえる</strong>：何が含まれて何が別か（材料費・送料・検査）を、各社に同じ形で聞き直します。依頼文のたたき台は<a href="/tool/spec-builder/">工場への依頼文をつくる</a>で作れます。</li>
<li><strong>返事の速さ・質</strong>もメモしておく：量産中の相談相手になる会社です。</li></ul>
<h2>この表の使い方と注意</h2>
<ul><li>入力した内容は<strong>このページの中だけ</strong>で使われ、サーバーにもアクセス解析にも送られません。再読み込みすると消えるので、残したいときは「表をコピーする」か「印刷する」を使ってください。</li>
<li>「記入例（架空）」は、表の見方を試すための架空の会社・架空の値段です。実在する会社・相場ではありません（KATACHIは実在企業の見積を作り上げません）。</li>
<li>合計は「初期費用＋単価×数量」の単純な足し算です。数量割引・送料・税は入っていません。最終的な金額は見積書で確かめてください。</li>
<li>まだ見積を取っていないときは、<a href="/tool/estimate/">見積の目安をその場で計算</a>で公開相場からの概算を見てから、<a href="/">トップ</a>で会社の候補を出して見積を依頼できます（無料）。</li></ul>
<p>依頼を公開して工場からの提案を待ちたいときは、<a href="/requests/">公開の依頼掲示板</a>へ。見積の取り方そのものは<a href="/guide/sheet-metal-quote/">板金の見積の取り方</a>や<a href="/guide/design-outsourcing-cost/">設計の外注の費用はどう決まる</a>にも書いています。</p>"""


def build(OUT):
    body = BODY.replace("__UPD__", UPDATED.replace("-", "年", 1).replace("-", "月") + "日")
    body += f'<script>{JS}</script>'
    page(OUT, "/tool/quote-compare/", "見積の比較表をつくる｜複数の工場を同じ軸で",
         "工場から届いた見積を、初期費用・単価・最小ロット・納期・支払条件の同じ軸で並べて比べる無料ツール。合計と1個あたりを自動計算。登録なし、入力は送信しません。",
         body, head=CSS)


if __name__ == "__main__":
    build(sys.argv[1] if len(sys.argv) > 1 else ".")
    print("ok /tool/quote-compare/")
