"""公開の依頼掲示板（/requests/）。python3 tools/seo_pages.py <リポジトリ> から呼ばれる。

きっかけ：類似サービス（AnyLot の「依頼を公開して工場から提案をもらう」方式）との比較で、
KATACHI は「選んだ工場だけに送る」形しかなく、依頼を公開して提案を待つ道がなかった（2026-12-06、Nori の判断で追加）。

載せるのは依頼の要点だけ。依頼者の名前・連絡先・納品先は出さない（AGENTS.md の打診と同じ決まり）。
掲載は運営者が確認してから data/requests.json に足す（このファイルを直すのは運営者だけ）。
工場からの提案は、受付（backend/forms.gs）の既存の「相談」の口に届き、運営者が依頼者に取り次ぐ
（会社どうしが直接やりとりしない決まりはそのまま）。そのため本ページの変更だけでは受付の改修はいらない。
"""
import html
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from site_common import page

UPDATED = "2026-12-06"

JS = r"""
(function(){
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
var URL_=%ENDPOINT%;
document.addEventListener('submit',function(e){
  var f=e.target.closest&&e.target.closest('form[data-rq]');
  if(!f)return;
  e.preventDefault();
  if(f.dataset.sent){return}
  var key=f.getAttribute('data-rq');
  var g=function(n){var el=f.querySelector('[name="'+n+'"]');return el?el.value.trim():''};
  var mail=g('mail'),co=g('co'),body=g('body');
  var err=f.querySelector('.rqerr');
  if(!co||!mail||!body){err.textContent='会社名・メールアドレス・提案の内容は入力してください';return}
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)){err.textContent='メールアドレスの形を確かめてください';return}
  var btn=f.querySelector('button[type="submit"]');
  f.dataset.sent=1;btn.disabled=true;err.textContent='';
  var lines=['【公開依頼 '+key+' への提案】','会社: '+co,'担当者: '+(g('who')||'（未記入）'),'着手できる時期: '+(g('when')||'（未記入）'),'見積の目安: '+(g('price')||'（未記入）'),'','提案の内容:','',body];
  var payload={type:'consult',topic:'公開依頼への提案（'+key+'）',body:lines.join('\n'),company:co,org:co,email:mail,lang:'ja',page:location.href.split('#')[0]};
  // 受付番号が返ってきたときだけ「受け付けました」と出す（2026-12-23）。送り直しても二重にならないよう受付キーを付ける
  payload.rk=f.dataset.rk||(f.dataset.rk=Math.random().toString(36).slice(2)+Date.now().toString(36));
  var tries=0,send=function(){
    fetch(URL_,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(payload)}).then(function(r){return r.json()}).then(function(j){
      if(!j||!j.ok||!/^K\d{6}-[A-Z0-9]{4}$/.test(j.id||''))throw new Error(j&&j.error||'x');
      f.innerHTML='<p class="rqok">提案を受け付けました（受付番号 '+j.id+'）。運営者が内容を確かめて、依頼者に取り次ぎます。結果はメールでお知らせします。</p>';
    }).catch(function(e){
      if(String(e&&e.message)!=='email'&&++tries<3){setTimeout(send,tries*3000);return}
      delete f.dataset.sent;btn.disabled=false;err.textContent=String(e&&e.message)==='email'?'メールアドレスの形を確かめてください':'受付に届いたことを確かめられませんでした。通信状況を確かめて、もう一度押してください（二重には届きません）';
    });
  };
  send();
});
})();
"""

CSS = """<style>.rqs{margin:26px 0}.rqs>b{display:block;font-size:16px;margin-bottom:8px}
.rqcard{border:1px solid var(--line);border-radius:12px;padding:16px 18px;margin:14px 0;background:#fff}
.rqcard.demo{border-style:dashed;background:#fbfbfd}
.rqtag{display:inline-block;font-size:11.5px;border-radius:999px;padding:1px 9px;margin-right:6px}
.rqtag.cat{background:#f3f6fd;color:var(--ice);border:1px solid var(--ice)}
.rqtag.demo{background:#fff7e6;color:#8a6d1a;border:1px solid #f0d9a8}
.rqcard h3{margin:6px 0 4px;font-size:16px}.rqmeta{font-size:13px;color:var(--mute);margin:2px 0 8px}
.rqcard ul{margin:4px 0;font-size:14px}.rqn{font-size:13.5px;color:var(--mute);margin:8px 0}
.rqw{font-size:13.5px;background:#fff7e6;border:1px solid #f0d9a8;border-radius:8px;padding:8px 12px;margin:8px 0}
.rqf{display:none;margin-top:12px;border-top:1px dashed var(--line);padding-top:12px}
.rqf.open{display:block}.rqf label{display:block;font-size:13.5px;margin:8px 0}
.rqf input,.rqf textarea{display:block;width:100%;margin-top:3px;padding:8px 10px;border:1px solid var(--line);border-radius:8px;font:inherit;font-size:14px}
.rqbtn{border:1px solid var(--line);background:#fff;color:var(--fg);border-radius:999px;padding:8px 14px;font:inherit;font-size:14px;cursor:pointer}
.rqbtn.on{background:var(--ice);border-color:var(--ice);color:#fff}
.rqerr{font-size:13px;color:#a33;margin:6px 0}.rqok{font-size:14px;background:#eef8f0;border:1px solid #bfe0c6;border-radius:8px;padding:10px 14px}</style>"""

BODY_HEAD = """<p class="crumb"><a href="/">KATACHI</a> › 公開の依頼掲示板</p>
<h1>公開の依頼掲示板：作りたいものを公開して、工場から提案をもらう</h1>
<p class="upd">更新：__UPD__｜依頼の公開も提案も無料</p>
<p>ふだんの見積の依頼は、あなたが選んだ会社にだけ届きます。ここはその逆で、<strong>作りたいものの要点を公開し、それを見た工場・開発企業から提案を受け取る</strong>掲示板です。「どの会社に頼むか決められない」「思いがけない作り方の提案がほしい」というときに使えます。</p>
"""

BODY_TAIL = """
<h2>依頼を公開したい人へ（依頼者）</h2>
<ol><li>まず<a href="/">トップ</a>からふつうに見積を依頼します（無料・会員登録なし）。</li>
<li>送る画面の「もっと詳しく伝える」→ 補足の欄に <strong>「公開掲載を希望」</strong> と書いて送ります。</li>
<li>運営者が内容を確かめて、要点だけをこのページに載せます。載せるのは 作りたいもの・数量・時期・決まっていること だけで、<strong>あなたの名前・会社名・メールアドレス・電話番号・納品先は公開しません</strong>。</li>
<li>工場からの提案は運営者が取り次ぎ、あなたのメールに届きます。気に入った提案にだけ進める返事をします。やめたいときは、受付番号を書いて運営者に連絡すれば下げます。</li></ol>
<h2>工場・開発企業の人へ（提案する）</h2>
<ol><li>公開中の依頼を読み、受けられそうなものに「この依頼に提案する」から提案を送ります（無料）。</li>
<li>提案は運営者が依頼者に取り次ぎます。<strong>依頼者の名前・連絡先は、依頼者が進めたいと言ったときだけ</strong>、運営者からお伝えします（KATACHIの打診と同じ決まりです）。</li>
<li>掲載の依頼は、依頼者が注文できる内容に限ります。取り扱わない分野（<a href="/scope/">酒類・医薬品・医療機器など</a>）の依頼は載りません。</li></ol>
<h2>決まりごと</h2>
<ul><li>掲載・提案はどちらも無料です。会社どうしの直接のやりとりやお金の授受は、KATACHIを通してください。</li>
<li>掲載は運営者が内容を確認してから行います。法令に反する製品・用途の依頼は載せません。</li>
<li>提案の内容（金額・時期など）は提案した工場の見積であり、KATACHIが保証するものではありません。発注の前に、見積書・発注書で内容を確かめてください。</li>
<li>公開中の依頼への提案が集まらないこともあります。急ぐときは、ふだんどおり<a href="/">会社を選んで見積を依頼する</a>ほうが確実です。</li></ul>
<p>依頼文のたたき台は<a href="/tool/spec-builder/">工場への依頼文をつくる</a>、公開相場からの概算は<a href="/tool/estimate/">見積の目安をその場で計算</a>、届いた見積の比べ方は<a href="/tool/quote-compare/">見積の比較表をつくる</a>へ。</p>
"""


def esc(s):
    return html.escape(str(s), quote=True)


def card(x, demo=False):
    tag = f'<span class="rqtag cat">{esc(x.get("cat", "ものづくり"))}</span>'
    if demo:
        tag += '<span class="rqtag demo">記入例（架空）</span>'
    pts = "".join(f"<li>{esc(p)}</li>" for p in x.get("points", []))
    asks = "".join(f"<li>{esc(p)}</li>" for p in x.get("asks", []))
    meta = "　".join(v for v in [f'数量：{esc(x["qty"])}' if x.get("qty") else "", f'時期：{esc(x["due"])}' if x.get("due") else ""] if v)
    body = f'<div class="rqcard{" demo" if demo else ""}" id="{esc(x.get("key", "demo"))}">{tag}<h3>{esc(x["title"])}</h3>'
    if meta:
        body += f'<p class="rqmeta">{meta}</p>'
    if pts:
        body += f'<p class="rqn">決まっていること</p><ul>{pts}</ul>'
    if asks:
        body += f'<p class="rqn">工場に聞きたいこと</p><ul>{asks}</ul>'
    if demo:
        body += '<p class="rqn">↑ これは掲載の見た目を示す記入例（架空）です。実在する依頼ではありません。</p>'
    else:
        body += (f'<p><button type="button" class="rqbtn on" data-open="{esc(x["key"])}">この依頼に提案する</button>'
                 f'<span class="rqn"> 受付番号 {esc(x["key"])}（{esc(x.get("posted", ""))} 掲載）</span></p>'
                 f'<form class="rqf" id="f-{esc(x["key"])}" data-rq="{esc(x["key"])}" novalidate>'
                 '<label>会社名・屋号（必須）<input name="co" type="text" maxlength="80" required></label>'
                 '<label>ご担当者名<input name="who" type="text" maxlength="60"></label>'
                 '<label>メールアドレス（必須。結果のお知らせに使います）<input name="mail" type="email" maxlength="120" required></label>'
                 '<label>着手できる時期<input name="when" type="text" maxlength="60" placeholder="例：1月中旬から"></label>'
                 '<label>見積の目安（任意）<input name="price" type="text" maxlength="120" placeholder="例：試作 ◯◯円程度・量産は数量確認後"></label>'
                 '<label>提案の内容（必須。作り方の案・実績のある分野など）<textarea name="body" rows="4" maxlength="1500" required></textarea></label>'
                 '<p class="rqerr" role="alert"></p>'
                 '<p><button type="submit" class="rqbtn on">提案を送る</button></p>'
                 '<p class="rqn">提案は運営者が確かめて依頼者に取り次ぎます。ここに書いた内容が依頼者以外に公開されることはありません。</p></form>')
    return body + "</div>"


OPEN_JS = r"""
<script>document.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('[data-open]');if(!b)return;var f=document.getElementById('f-'+b.getAttribute('data-open'));if(f)f.classList.toggle('open')});</script>"""


def build(OUT):
    d = json.load(open(os.path.join(OUT, "data", "requests.json"), encoding="utf-8"))
    items = [x for x in d.get("items", []) if x.get("status") == "open"]
    m = re.search(r"https://script\.google\.com/macros/s/[A-Za-z0-9_-]+/exec", open(os.path.join(OUT, "index.html"), encoding="utf-8").read())
    endpoint = m.group(0) if m else ""
    body = BODY_HEAD.replace("__UPD__", UPDATED.replace("-", "年", 1).replace("-", "月") + "日")
    body += '<h2>公開中の依頼</h2>'
    if items:
        body += "".join(card(x) for x in items)
    else:
        body += ('<p class="rqn">いま公開中の依頼はありません。公開されると、ここに並びます。</p>'
                 + card({"key": "demo", "cat": "服・布製品", "title": "オリジナルのオーバーシャツを作りたい",
                         "qty": "試作 5枚・量産 200枚", "due": "量産は4月までに",
                         "points": ["生地は綿100%・無地", "サイズはS・M・Lの3展開", "図面なし・参考の既製品あり"],
                         "asks": ["試作の費用と期間", "200枚のときの1枚あたりの目安"]}, demo=True))
    body += BODY_TAIL
    if items:
        body += OPEN_JS
        body += f'<script>{JS.replace("%ENDPOINT%", json.dumps(endpoint))}</script>'
    page(OUT, "/requests/", "公開の依頼掲示板｜作りたいものを公開して工場から提案を",
         "作りたいものの要点を公開して、工場・開発企業から提案を受け取れる無料の掲示板。名前や連絡先は公開しません。提案は運営者が取り次ぎます。",
         body, head=CSS)


if __name__ == "__main__":
    build(sys.argv[1] if len(sys.argv) > 1 else ".")
    print("ok /requests/")
