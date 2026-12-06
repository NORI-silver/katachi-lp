"""数量を入れると、その場で見積の目安を計算（/tool/estimate/）。python3 tools/seo_pages.py <リポジトリ> から呼ばれる。

きっかけ：類似サービス（ミスミ meviy の即時見積、CADDi の見積プラットフォーム）との比較で、
「工程と数量を選ぶと、その場で概算の目安がわかる」単独の無料ツールがなかった（2026-12-06）。
数字は tools/estimates.py の出典つきの行だけを使う（新しい数字・推測は足さない）。
合計は画面での足し算・かけ算で、「計算」と明記する（estimates.py の決まりどおり）。
確定見積ではない。入力はこのページの中だけで使い、どこにも送らない（アクセス解析にも載せない）。
"""
import html
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from site_common import page
import estimates

UPDATED = "2026-12-06"

LEVEL = {"official": "会社・公的機関の料金表", "article": "報道・記事", "listing": "掲載ページ・まとめサイト", "rough": "根拠の記載のない目安"}
UNIT = {"yen": "円", "usd": "ドル", "pcs": "個", "yen_cm3": "円/cm³", "none": ""}
KIND = {"init": "初期費用", "unit": "単価", "moq": "最低ロット", "min": "最低発注額", "fee": "費用", "note": "補足"}

JS = r"""
(function(){
var D=JSON.parse(document.getElementById('eqd').textContent);
var USDJPY=D.usdjpy;
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function yen(n){return Math.round(n).toLocaleString('ja-JP')+'円'}
function proc(id){for(var i=0;i<D.rows.length;i++)if(D.rows[i].code===id)return D.rows[i];return null}
function num(r){
  if(r.u==='none')return '';
  var u=UNIT[r.u]||'';
  if(r.lo===r.hi)return r.lo.toLocaleString('ja-JP')+u;
  return r.lo.toLocaleString('ja-JP')+'〜'+r.hi.toLocaleString('ja-JP')+u;
}
var UNIT=%UNIT%,KIND=%KIND%,LEVEL=%LEVEL%;
function calcOf(e,q){
  var c=e.calc;if(!c)return null;
  var lo=0,hi=0,parts=[];
  if(c.init){lo+=c.init[0];hi+=c.init[1];parts.push(['初期費用',c.init[0],c.init[1],0]);}
  if(c.fixed){lo+=c.fixed[0];hi+=c.fixed[1];parts.push(['数量によらない費用',c.fixed[0],c.fixed[1],0]);}
  if(c.usd_fixed){var a=c.usd_fixed[0]*USDJPY,b=c.usd_fixed[1]*USDJPY;lo+=a;hi+=b;parts.push(['数量によらない費用（ドルの出典値×'+USDJPY+'円・計算）',a,b,0]);}
  if(c.unit){lo+=c.unit[0]*q;hi+=c.unit[1]*q;parts.push(['単価 '+c.unit[0].toLocaleString('ja-JP')+'〜'+c.unit[1].toLocaleString('ja-JP')+'円 × '+q.toLocaleString('ja-JP')+'個（計算）',c.unit[0]*q,c.unit[1]*q,0]);}
  if(c.tiers){var t=null,i;for(i=0;i<c.tiers.length;i++)if(c.tiers[i][0]<=q)t=c.tiers[i];var under=!t;if(!t)t=c.tiers[0];
    lo+=t[1]*q;hi+=t[2]*q;parts.push(['単価（出典の「'+t[0].toLocaleString('ja-JP')+'個以上」の値 '+t[1].toLocaleString('ja-JP')+'〜'+t[2].toLocaleString('ja-JP')+'円）× '+q.toLocaleString('ja-JP')+'個（計算）'+(under?' ※入力の数量は出典の最小の数量より少ない':''),t[1]*q,t[2]*q,0]);}
  return {lo:lo,hi:hi,parts:parts,qmin:c.qmin||0,qmax:c.qmax||0,assume:c.assume||''};
}
var root=document.getElementById('eq'),state={code:'',qty:100};
function render(){
  var h='';
  h+='<div class="eqs"><b>1. 工程を選ぶ</b><div class="eqc">';
  D.rows.forEach(function(e){h+='<button type="button" class="eqb'+(state.code===e.code?' on':'')+'" data-code="'+e.code+'">'+esc(e.name)+'</button>'});
  h+='</div></div>';
  if(state.code){
    var e=proc(state.code);
    h+='<div class="eqs"><b>2. 数量を入れる</b><p class="eqn">試作なら 1〜10、初回の量産ならその個数で。入れ直すとすぐ計算し直します。</p>';
    h+='<label class="eql">数量（個）<input id="eqq" type="number" min="1" max="10000000" step="1" value="'+state.qty+'"></label></div>';
    h+='<div class="eqs"><b>3. 目安の結果</b><div id="eqout"></div></div>';
  }
  root.innerHTML=h;
  if(state.code)refresh();
}
function refresh(){
  var e=proc(state.code),q=Math.max(1,Math.min(10000000,parseInt(state.qty,10)||1));
  var out=document.getElementById('eqout'),h='';
  var r=calcOf(e,q);
  if(r){
    h+='<div class="eqtotal"><span>合計の目安（'+q.toLocaleString('ja-JP')+'個・計算）</span><b>'+yen(r.lo)+(r.lo!==r.hi?' 〜 '+yen(r.hi):'')+'</b></div>';
    h+='<ul class="eqparts">'+r.parts.map(function(p){return '<li><span>'+esc(p[0])+'</span><b>'+yen(p[1])+(p[1]!==p[2]?' 〜 '+yen(p[2]):'')+'</b></li>'}).join('')+'</ul>';
    if(r.qmin&&q<r.qmin)h+='<p class="eqw">出典の数字は '+r.qmin.toLocaleString('ja-JP')+'個以上が前提です。それより少ない数量は工場の見積で確かめてください。</p>';
    if(r.qmax&&q>r.qmax)h+='<p class="eqw">出典の数字は '+r.qmax.toLocaleString('ja-JP')+'個までが前提です。それより多い数量は工場の見積で確かめてください。</p>';
    if(r.assume)h+='<p class="eqn">前提：'+esc(r.assume)+'</p>';
    h+='<p class="eqn">合計は公開の数字の足し算・かけ算（計算）です。確定見積ではありません。工場の見積で必ず変わります。</p>';
  }else{
    h+='<p class="eqw">この工程は、公開相場の数字だけでは合計を計算できません（形・材料・仕様で大きく変わるため）。下の公開の数字を確かめて、工場の見積を取ってください。</p>';
  }
  h+='<h3>公開されている数字（出典つき・'+esc(D.retrieved)+'に確認）</h3>';
  h+='<div class="eqtbl"><table><thead><tr><th>項目</th><th>公開の数字</th><th>出典</th></tr></thead><tbody>';
  e.rows.forEach(function(x){
    var s=x.s?D.src[x.s]:null;
    h+='<tr><td><span class="eqk">'+esc(KIND[x.k]||x.k)+'</span>'+esc(x.t)+'</td><td class="eqnum">'+esc(num(x))+'</td>'
      +'<td>'+(s?'<a href="'+esc(s.url)+'" target="_blank" rel="noopener">'+esc(s.t)+'</a><span class="eqlv">'+esc(LEVEL[s.level]||s.level)+'</span>':'—')+'</td></tr>';
  });
  h+='</tbody></table></div>';
  out.innerHTML=h;
}
root.addEventListener('click',function(e){
  var b=e.target.closest&&e.target.closest('[data-code]');
  if(b){state.code=b.getAttribute('data-code');render()}
});
root.addEventListener('input',function(e){
  if(e.target.id==='eqq'){state.qty=e.target.value;refresh()}
});
var q=location.search.match(/[?&]p=([a-z_.]+)/);
if(q&&proc(q[1]))state.code=q[1];
render();
window.__eq={calcOf:calcOf};
})();
"""

CSS = """<style>.eqs{margin:22px 0}.eqs>b{display:block;font-size:16px;margin-bottom:6px}.eqc{display:flex;flex-wrap:wrap;gap:8px}
.eqb{border:1px solid var(--line);background:#fff;color:var(--fg);border-radius:999px;padding:8px 14px;font:inherit;font-size:14px;cursor:pointer}
.eqb.on{background:var(--ice);border-color:var(--ice);color:#fff}.eqn{font-size:13.5px;color:var(--mute);margin:8px 0}
.eql{display:block;font-size:14px;margin:8px 0}.eql input{display:block;margin-top:4px;padding:9px 10px;border:1px solid var(--line);border-radius:8px;font:inherit;font-size:15px;width:160px}
.eqtotal{background:#f3f6fd;border:1px solid var(--line);border-radius:10px;padding:14px 18px;margin:12px 0;display:flex;flex-wrap:wrap;gap:4px 14px;align-items:baseline}
.eqtotal span{font-size:14px;color:var(--mute)}.eqtotal b{font-size:22px}
.eqparts{list-style:none;margin:0 0 8px;padding:0;display:grid;gap:4px}.eqparts li{display:flex;justify-content:space-between;gap:10px;font-size:13.5px;border-bottom:1px dashed var(--line);padding:4px 0}
.eqparts li span{color:var(--mute)}
.eqw{font-size:13.5px;background:#fff7e6;border:1px solid #f0d9a8;border-radius:8px;padding:8px 12px;margin:8px 0}
.eqtbl{overflow-x:auto;margin:12px 0}.eqtbl table{border-collapse:collapse;min-width:100%;font-size:13.5px;line-height:1.6}
.eqtbl th,.eqtbl td{border:1px solid var(--line);padding:6px 9px;text-align:left;vertical-align:top}.eqtbl th{background:#f3f6fd;white-space:nowrap}
.eqk{display:inline-block;font-size:11.5px;color:var(--ice);border:1px solid var(--ice);border-radius:999px;padding:0 7px;margin-right:6px}
.eqnum{white-space:nowrap;font-weight:600}.eqlv{display:block;font-size:11.5px;color:var(--mute)}</style>"""

BODY = """<p class="crumb"><a href="/">KATACHI</a> › 見積の目安をその場で計算</p>
<h1>見積の目安をその場で計算：工程と数量を選ぶだけ（無料）</h1>
<p class="upd">更新：__UPD__｜登録なし・送信なし</p>
<p>作りたいものの工程（射出成形・切削加工・基板実装・衣料品OEMなど）を選んで数量を入れると、<strong>公開されている料金表・記事の数字から、その場で概算の目安</strong>がわかります。工場に依頼を出す前の「だいたいいくらか」の確認用です。</p>
<div id="eq" aria-live="polite"></div>
<noscript><p class="eqw">このツールはJavaScriptを使います。ブラウザの設定で有効にしてください。</p></noscript>
<h2>この数字の読み方</h2>
<ul><li><strong>目安であって、確定見積ではありません</strong>。ものづくりの値段は、形・材料・精度・時期で変わります。必ず工場の見積で確かめてください。</li>
<li><strong>「計算」とある数字</strong>は、公開の数字を画面で足し算・かけ算したものです（例：単価×数量、ドルの出典値×円の換算レート）。出典にそのまま書かれた金額ではありません。</li>
<li><strong>出典のない数字は入れていません</strong>。各工程の表には、公開された料金表・記事の数字だけを、出典と確かさの区分つきで載せています。</li>
<li>公開相場が見つかっていない工程は「公開相場なし・見積が必要」と出します。数字をでっち上げることはしません。</li></ul>
<h2>出典の確かさの区分</h2>
<ul><li><strong>会社・公的機関の料金表</strong>：サービス提供会社や公的機関が公開している価格表。いちばん確かです。</li>
<li><strong>報道・記事</strong>：専門メディアの記事に書かれた価格例。時期が古いものは、いまの相場とずれることがあります。</li>
<li><strong>掲載ページ・まとめサイト</strong>：業者の掲載ページや比較サイトの数字。条件が限られる例があります。</li>
<li><strong>根拠の記載のない目安</strong>：出典内に根拠の説明がない数字。参考程度に見てください。</li></ul>
<h2>目安がわかったら、次は</h2>
<ol><li><a href="/tool/spec-builder/"><strong>工場への依頼文をつくる</strong></a>：種類を選んで答えるだけで、見積の相談メールの文ができます。</li>
<li><a href="/">作りたいものから会社をさがす</a>：頼める会社の候補が出て、そのまま見積を依頼できます（無料・会員登録なし）。工程と都道府県からは<a href="/factory/">工場をさがす</a>でも。</li>
<li>見積が届いたら <a href="/tool/quote-compare/"><strong>見積の比較表をつくる</strong></a>：複数の工場の見積を同じ軸で並べて比べられます。</li></ol>
<h2>工程・品目ごとのくわしいガイド</h2>
<ul><li><a href="/guide/oem-minimum-lot/">OEMの最小ロットの目安</a>：業界別の比較表と、小さく始める方法。</li>
<li><a href="/guide/prototype-cost/">試作品の費用の目安</a>：工法別の比較表と、費用を安くする方法。</li>
<li><a href="/guide/sheet-metal-quote/">板金の見積の取り方</a>：費用が決まる要素と、見積の比べ方。</li>
<li><a href="/guide/meviy-guide/">meviy（メビー）の使い方</a>：3D CADの即時見積との違いと使い分け。</li>
<li><a href="/guide/sample-approval-inspection/">OEMの検収とサンプル承認</a>：見積のあと、発注から届いたものを確かめるまで。</li></ul>
<p>依頼を公開して工場からの提案を待ちたいときは、<a href="/requests/">公開の依頼掲示板</a>へ。</p>"""


def build(OUT):
    d = json.load(open(os.path.join(OUT, "data", "companies.json"), encoding="utf-8"))
    names = dict(zip(d.get("caps", []), d.get("names", [])))
    rows = []
    for code in sorted(estimates.EST):
        e = estimates.EST[code]
        rows.append({
            "code": code,
            "name": names.get(code, code),
            "rows": [{k: r.get(k) for k in ("k", "t", "lo", "hi", "u", "s") if r.get(k) is not None} for r in e["rows"]],
            "calc": e.get("calc") or None,
        })
    src = {k: {"t": v["t"], "url": v["url"], "level": v["level"]} for k, v in estimates.SRC.items()}
    data = json.dumps({"rows": rows, "src": src, "usdjpy": estimates.USDJPY, "retrieved": estimates.RETRIEVED}, ensure_ascii=False).replace("</", "<\\/")
    js = (JS.replace("%UNIT%", json.dumps(UNIT, ensure_ascii=False))
            .replace("%KIND%", json.dumps(KIND, ensure_ascii=False))
            .replace("%LEVEL%", json.dumps(LEVEL, ensure_ascii=False)))
    body = BODY.replace("__UPD__", UPDATED.replace("-", "年", 1).replace("-", "月") + "日")
    body += f'<script type="application/json" id="eqd">{data}</script><script>{js}</script>'
    page(OUT, "/tool/estimate/", "見積の目安をその場で計算｜工程と数量を選ぶだけ",
         "射出成形・切削加工・基板実装・衣料品OEMなどの工程と数量を選ぶと、公開の料金表・記事の数字から概算の目安をその場で計算する無料ツール。登録なし、入力は送信しません。",
         body, head=CSS)


if __name__ == "__main__":
    build(sys.argv[1] if len(sys.argv) > 1 else ".")
    print("ok /tool/estimate/", len(estimates.EST), "工程")
