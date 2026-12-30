"""ガイド記事・sitemap.xml・llms.txt を作る。python3 tools/seo_pages.py <リポジトリ>

- 記事の本文は tools/guides.py、llms.txt の前半は tools/llms_head.md。
- トップ（index.html）・規約・プライバシーは別の手順（tools/README.md）で作る。ここでは sitemap に載せるだけ。
- 新しい固定ページを作ったら STATIC に足す（lastmod はそのページの本文を変えた日）。
- 作例のページ（/idea/ と /idea/<k>/）は tools/ideas.py から作る。ガイドには、そのガイドを参照する作例へのリンクを出す。
- 工場をさがす（/factory/）は tools/factory_pages.py が data/companies.json から作る。ガイド・作例・工場のページは互いにリンクする。
- llms-full.txt はガイドの本文をテキストにしたもの（AI検索向け、自動）。
"""
import html, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from site_common import page
from guides import ARTICLES
import ideas as IDEAS_MOD
import visuals as V
import factory_pages as F

OUT = sys.argv[1] if len(sys.argv) > 1 else "."
SITE = "https://katachi.shiokonbu.com"
STATIC = [("/", "2026-11-12"), ("/terms/", "2026-11-12"), ("/privacy/", "2026-11-13"), ("/partner/", "2026-11-13"), ("/tool/spec-builder/", "2026-12-06"), ("/scope/", "2026-12-06"), ("/tool/estimate/", "2026-12-06"), ("/tool/quote-compare/", "2026-12-06"), ("/requests/", "2026-12-06")]
ORG = {"@type": "Organization", "@id": SITE + "/#org", "name": "KATACHI", "url": SITE + "/", "logo": SITE + "/icon-512.png"}

CSS = """<style>.crumb{font-size:12.5px;color:var(--mute);margin:0}.crumb a{color:var(--mute)}.upd{font-size:12.5px;color:var(--mute);margin:4px 0 18px}
.points{background:#f3f6fd;border:1px solid var(--line);border-radius:10px;padding:14px 18px;margin:18px 0}.points b{display:block;margin-bottom:4px}
.points ul{margin:0}h3{font-size:16px;margin:22px 0 4px}.cta{margin:36px 0 10px;padding:20px;border:1px solid var(--ice);border-radius:12px}
.cta.m{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;margin:26px 0;padding:12px 16px}.cta.m span{font-size:14px;font-weight:600}.cta.m a.btn{margin-top:0}.cta.bar{display:none}@media (max-width:760px){.cta.bar:not([hidden]){display:flex;position:fixed;left:0;right:0;bottom:0;z-index:20;margin:0;border-radius:0;border:0;border-top:1px solid var(--line)!important;background:#fff;padding:10px 16px calc(10px + env(safe-area-inset-bottom));align-items:center;gap:10px;box-shadow:0 -4px 16px rgba(16,28,58,.08)}.cta.bar span{font-size:12px;color:var(--mute);flex:1;min-width:0}.cta.bar a.btn{margin:0;padding:10px 14px;font-size:14px;white-space:nowrap}body{padding-bottom:72px}}.cta.s{margin:18px 0;padding:14px 16px}.cta.s p{margin:2px 0 4px;font-size:14px;color:var(--mute)}.cta a.btn{display:inline-block;margin-top:8px;background:var(--ice);color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600}
.tbl{overflow-x:auto;margin:12px 0}.tbl table{border-collapse:collapse;min-width:100%;font-size:14px;line-height:1.6}.tbl th,.tbl td{border:1px solid var(--line);padding:6px 9px;text-align:left;vertical-align:top}.tbl th{background:#f3f6fd;white-space:nowrap}.src{font-size:13px;color:var(--mute)}.src li{color:var(--mute)}
.list a{font-weight:600}.list p{margin:2px 0 18px;color:var(--mute)}</style>"""
CTA = """<div class="cta"><b>作りたいものを押して選ぶだけで、頼める会社の候補が出ます</b>
<p>図面がなくても大丈夫です。種類・数量・用途などを選ぶと、1社で全部を受けられる会社がいれば先に出します。会社さがしと見積の依頼は無料で、会員登録もいりません。</p>
<a class="btn" href="/">作りたいものから会社をさがす</a></div>"""
# 記事から来た人を、記事の品目の種類を選んだ状態で最初の画面に送る（2026-12-04 依頼までの離脱を測って直す）。
# 種類のキーは tools/pick.py の CATS。どれにも当たらない記事（進め方・制度など）は種類を選ばずにトップへ
PICK_CAT = [(r'pet-food|coffee|seasoning|sweets|souvenir|retort|canned|frozen|jelly|restaurant|food', 'food'),
            (r'pet-goods', 'pet'),
            (r'cosmetic|lotion|shampoo|salon|soap|bath-salt|hair-oil|hand-cream|perfume|face-mask|detergent|aroma-candle', 'cosme'),
            (r'apparel|uniform|sportswear|bag-oem|socks|towel', 'apparel'),
            (r'novelty|store-original|goods-small-lot|outdoor', 'goods'),
            (r'pcb|iot', 'elec'), (r'sheet-metal|cnc-machining|metal-3d', 'metal'),
            (r'injection|resin|3d-print|dmm-make', 'resin')]
PICK_NAME = {'food': '食品・飲料', 'pet': 'ペット用品', 'cosme': '化粧品・日用品', 'apparel': '服・布製品・バッグ', 'goods': '雑貨・ノベルティ',
             'elec': '電子機器・IoT', 'metal': '金属の部品・製品', 'resin': 'プラスチック・ゴム'}


def pick_cat(slug):
    import re
    for pat, k in PICK_CAT:
        if re.search(pat, slug):
            return k
    return ''


def cta(slug, top=False):
    """記事の頼む入口。top=True は要点のすぐ下に置く短い版"""
    k = pick_cat(slug)
    href = f'/?cat={k}' if k else '/'
    lab = f'{PICK_NAME[k]}の会社をさがす' if k else '作りたいものから会社をさがす'
    if top:
        return (f'<div class="cta s" data-place="top"><b>先に、頼める会社を見てみる</b>'
                f'<p>押して選ぶだけ。図面なし・会員登録なし・無料です。</p><a class="btn" href="{href}">{lab}</a></div>')
    return CTA.replace('href="/">作りたいものから会社をさがす', f'href="{href}">{lab}')


def cta_mid(slug):
    """記事の途中（本文のまん中の見出しの前）に置く1行の入口"""
    k = pick_cat(slug)
    href = f'/?cat={k}' if k else '/'
    lab = f'{PICK_NAME[k]}の会社をさがす' if k else '作りたいものから会社をさがす'
    return f'<div class="cta m" data-place="mid"><span>読みながら、頼める会社も見てみる（無料・図面なし）</span><a class="btn" href="{href}">{lab}</a></div>'


def cta_bar(slug):
    """スマホで記事を読み進めたときだけ下に出る入口（2026-12-20：記事を読んだ人の約1割しかトップへ進んでいなかった）。
    要点の下の入口が画面から消えてから出て、最後の入口が見えたら消える"""
    k = pick_cat(slug)
    href = f'/?cat={k}' if k else '/'
    lab = f'{PICK_NAME[k]}の会社をさがす' if k else '作りたいものから会社をさがす'
    return (f'<div class="cta bar" data-place="bar" hidden><span>無料・図面なし・会員登録なし</span><a class="btn" href="{href}">{lab}</a></div>'
            "<script>(function(){var b=document.querySelector('.cta.bar'),t=document.querySelector('.cta.s'),e=document.querySelector('.cta:not(.s):not(.m):not(.bar)');"
            "if(!b||!t)return;var q=0,f=function(){q=0;var h=innerHeight,past=t.getBoundingClientRect().bottom<0,end=e&&e.getBoundingClientRect().top<h;b.hidden=!(past&&!end)};"
            "addEventListener('scroll',function(){if(!q){q=1;requestAnimationFrame(f)}},{passive:true});addEventListener('resize',f);f()})()</script>")


def with_mid(slug, secs_list):
    """本文の見出しが4つ以上あるとき、まん中の見出しの前に途中の入口を入れる"""
    if len(secs_list) < 4:
        return "".join(secs_list)
    i = len(secs_list) // 2
    return "".join(secs_list[:i]) + cta_mid(slug) + "".join(secs_list[i:])


def ld(obj):
    return '<script type="application/ld+json">' + json.dumps(obj, ensure_ascii=False) + "</script>"


def article(a):
    url = f"{SITE}/guide/{a['slug']}/"
    pts = "".join(f"<li>{p}</li>" for p in a["points"])
    secs = with_mid(a["slug"], [f"<h2>{h}</h2>{b.strip()}" for h, b in a["sections"]])
    faq = ""
    if a.get("faq"):
        faq = "<h2>よくある質問</h2><dl>" + "".join(f"<dt>{q}</dt><dd>{ans}</dd>" for q, ans in a["faq"]) + "</dl>"
    src = ""
    if a.get("sources"):
        src = (f'<h2>出典</h2><p class="src">数字はいずれも次の公開資料から（{a["checked"]}に確認）。</p><ol class="src">'
               + "".join(f'<li><a href="{u}" target="_blank" rel="noopener">{t}</a></li>' for t, u in a["sources"]) + "</ol>")
    rel = ""
    ex = IDEAS_MOD.by_guide().get(a["slug"], [])
    if ex:
        rel += "<h2>このテーマの作例</h2><ul>" + "".join(f'<li><a href="/idea/{x["k"]}/">{x["t"][0]}</a>（{x["lot"][0]}）</li>' for x in ex[:8]) + "</ul>"
    if a.get("related"):
        by = {x["slug"]: x for x in ARTICLES}
        rel += "<h2>関連するガイド</h2><ul>" + "".join(f'<li><a href="/guide/{s}/">{by[s]["h1"]}</a></li>' for s in a["related"] if s in by) + "</ul>"
    if a.get("cluster"):
        nm, xs = a["cluster"]
        rel += (f'<h2 class="sub">{nm}のほかの記事</h2><style>.clus{{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}}.clus a{{display:inline-block;padding:5px 12px;border:1px solid #dde3ee;border-radius:999px;font-size:14px;line-height:1.5;text-decoration:none;background:#fff}}</style><p class="clus">'
                + "".join(f'<a href="/guide/{s}/">{t}</a>' for s, t in xs) + "</p>")
    cat, fig = V.topic(a["slug"])
    body = (f'<p class="crumb"><a href="/">KATACHI</a> › <a href="/guide/">ガイド</a></p><h1>{a["h1"]}</h1>'
            f'<p class="upd">更新日：{a["updated"].replace("-", "/")}</p>{V.hero(cat, fig, a["main"])}<div class="lead">{a["lead"]}</div>'
            + V.points("この記事の要点", a["points"]) + cta(a["slug"], True) + V.restructure(f'{secs}{faq}{cta(a["slug"])}{src}{rel}') + factory_rel(a["slug"]) + pillar_index(a["slug"]) + cta_bar(a["slug"]))
    graph = [ORG,
             {"@type": "Article", "headline": a["h1"], "description": a["desc"], "dateModified": a["updated"],
              "datePublished": a.get("published", a["updated"]), "inLanguage": "ja", "mainEntityOfPage": url,
              "author": {"@id": SITE + "/#org"}, "publisher": {"@id": SITE + "/#org"}, "image": f"{SITE}/og/guide-{a['slug']}.png"},
             {"@type": "BreadcrumbList", "itemListElement": [
                 {"@type": "ListItem", "position": 1, "name": "KATACHI", "item": SITE + "/"},
                 {"@type": "ListItem", "position": 2, "name": "ガイド", "item": SITE + "/guide/"},
                 {"@type": "ListItem", "position": 3, "name": a["h1"], "item": url}]}]
    if a.get("faq"):
        graph.append({"@type": "FAQPage", "mainEntity": [
            {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": ans}} for q, ans in a["faq"]]})
    head = CSS + V.CSS + og(a["title"], a["desc"], url, "article", f"/og/guide-{a['slug']}.png") + ld({"@context": "https://schema.org", "@graph": graph})
    page(OUT, f"/guide/{a['slug']}/", a["title"], a["desc"], body, head=head, full_title=True)


def pillar_index(slug):
    """柱の記事（個人でも自分の商品は作れる）から、品目・個人向けの記事すべてへリンクする（新しい記事を早く見つけてもらう）"""
    if slug != "individual-product-making":
        return ""
    names = {"cosmetics": "化粧品", "food": "食品・お菓子", "supplement": "サプリ", "apparel": "服・バッグ", "goods": "グッズ・雑貨", "parts": "試作・3Dプリント"}
    keep = {"parts": ("individual-prototype", "3d-print-request", "3d-print-cost", "prototype-cost", "resin-prototype")}
    out = '<h2 class="sub">品目ごとの記事</h2>'
    for cat, nm in names.items():
        arts = [x for x in ARTICLES if V.topic(x["slug"])[0] == cat and x["slug"] != slug and (cat not in keep or x["slug"] in keep[cat])]
        if arts:
            out += f"<h3>{nm}</h3><ul>" + "".join(f'<li><a href="/guide/{x["slug"]}/">{x["h1"].split("：")[0]}</a></li>' for x in arts) + "</ul>"
    return out


def factory_rel(slug):
    ps = F.guide_links(slug)
    if not ps:
        return ""
    return ('<h2 class="sub">このテーマの会社をさがす</h2><ul>'
            + "".join(f'<li><a href="/factory/{p[1]}/">{p[2]}の会社を都道府県から探す</a></li>' for p in ps) + "</ul>")


def factory():
    by = {a["slug"]: a for a in ARTICLES}
    pages = F.all_pages(OUT, by)
    for path, title, desc, body, graph, img, _ in pages:
        head = CSS + V.CSS + F.CSS + og(title, desc, SITE + path, "website", img) + ld({"@context": "https://schema.org", "@graph": [ORG] + graph})
        page(OUT, path, title, desc, body, head=head, full_title=True)
    return pages


def og(title, desc, url, typ, img="/og.png"):
    e = html.escape
    return (f'<meta property="og:type" content="{typ}"><meta property="og:site_name" content="KATACHI">'
            f'<meta property="og:title" content="{e(title)}"><meta property="og:description" content="{e(desc)}">'
            f'<meta property="og:url" content="{url}"><meta property="og:image" content="{SITE}{img}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">'
            f'<meta property="og:locale" content="ja_JP"><meta name="twitter:card" content="summary_large_image">')


def index():
    url = SITE + "/guide/"
    title = "自社製品の試作・製造を外注するためのガイド"
    desc = "個人や、設計部門・図面がない中小企業が、自分の商品の試作・小ロット製造・OEMを頼むときの進め方、品目別に何個から作れるか、頼む先の選び方、見積の比べ方をまとめたガイドです。"
    items = V.guide_index(ARTICLES)
    body = (f'<p class="crumb"><a href="/">KATACHI</a></p><h1>{title}</h1><p class="lead">{desc}</p>'
            '<p>頼み先を地域と工程から探すなら <a href="/factory/">工場をさがす</a>、つくるものの例は <a href="/idea/">作例</a> へ。</p>' + f'{items}{CTA}')
    graph = [ORG, {"@type": "CollectionPage", "name": title, "url": url, "description": desc, "inLanguage": "ja",
                   "hasPart": [{"@type": "Article", "headline": a["h1"], "url": f"{SITE}/guide/{a['slug']}/"} for a in ARTICLES]}]
    page(OUT, "/guide/", title, desc, body, head=CSS + V.CSS + og(title + "｜KATACHI", desc, url, "website") + ld({"@context": "https://schema.org", "@graph": graph}))


def idea_pages():
    by = {a["slug"]: a for a in ARTICLES}
    for x in IDEAS_MOD.IDEAS:
        url = f"{SITE}/idea/{x['k']}/"
        title, desc, body, graph = IDEAS_MOD.page_html(x, OUT, by)
        cat = V.FIG_CAT.get(x["fig"], V.IND_CAT.get(x["ind"], "goods"))
        i = body.find('<div class="points">')
        j = body.find('</div>', i) + 6
        body = (body[:i] + V.hero(cat, x["fig"], x["t"][0], x["t"][0] if len(x["t"][0]) <= 8 else None) + body[i:j] + V.restructure(body[j:])) if i > 0 else body
        body = body.replace('<p><a href="/idea/">作例をすべて見る</a></p>', idea_factory(x) + '<p><a href="/idea/">作例をすべて見る</a></p>')
        img = f"/og/idea-{x['k']}.png"
        for g in graph:
            if g.get("@type") == "Article":
                g["image"] = SITE + img
        head = IDEAS_MOD.CSS + V.CSS + F.CSS + og(title, desc, url, "article", img) + ld({"@context": "https://schema.org", "@graph": graph})
        # 濃くしてから公開（Nori 2026-11-14）：中身が足りない作例は検索に出さない（ideas.is_deep）
        page(OUT, f"/idea/{x['k']}/", title, desc, body, head=head, full_title=True, noindex=not IDEAS_MOD.is_deep(x))
    title, desc, body, graph = IDEAS_MOD.index_html()
    page(OUT, "/idea/", title, desc, body, head=IDEAS_MOD.CSS + og(title + "｜KATACHI", desc, SITE + "/idea/", "website") + ld({"@context": "https://schema.org", "@graph": [ORG] + graph}))


def idea_factory(x):
    codes = list(dict.fromkeys([x["code"]] + [c for c, _ in x["est"]]))
    ps = [F.PROC_BY[c] for c in codes if c in F.PROC_BY]
    if not ps:
        return ""
    # 会社の例：その工程で試作対応・図面なし相談・最小ロットの記載がある会社（企業DBの公開情報。推薦や評価ではない）
    global _FDB
    if _FDB is None:
        _FDB = F.DB(OUT)
    rows = sorted((r for r in _FDB.nat.get(ps[0][0], []) if r[6] or r[7] or r[8] is not None), key=F._key)[:6]
    ex = ""
    if rows:
        ex = (f'<h2>{ps[0][2]}で試作・小ロットの記載がある会社（例）</h2>'
              '<p>KATACHIの企業DB（公開情報）から、試作対応・図面なし相談・最小ロットの記載がある会社を挙げています。掲載の順は推薦や評価ではありません。</p>'
              '<ul class="clist">' + "".join(F.company_li(r, show_pref=True) for r in rows) + "</ul>")
    return (ex + '<h2 class="sub">この作例を頼める会社</h2><ul>'
            + "".join(f'<li><a href="/factory/{p[1]}/">{p[2]}の会社を都道府県から探す</a></li>' for p in ps) + "</ul>")


_FDB = None


def sitemap(fpages=()):
    rows = list(STATIC) + [("/guide/", max(a["updated"] for a in ARTICLES))] + [(f"/guide/{a['slug']}/", a["updated"]) for a in ARTICLES]
    rows += [("/idea/", IDEAS_MOD.UPDATED)] + [(f"/idea/{x['k']}/", IDEAS_MOD.UPDATED) for x in IDEAS_MOD.IDEAS if IDEAS_MOD.is_deep(x)]
    rows += [(p[0], p[6]) for p in fpages]
    x = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    x += "".join(f"  <url><loc>{SITE}{p}</loc><lastmod>{d}</lastmod></url>\n" for p, d in rows)
    open(os.path.join(OUT, "sitemap.xml"), "w").write(x + "</urlset>\n")


def llms(fpages=()):
    head = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "llms_head.md")).read()
    s = head + "## ページ\n"
    s += f"- [トップ（入力と工場チームの提案）]({SITE}/)\n- [ガイド一覧]({SITE}/guide/)\n- [工場をさがす（工程×都道府県）]({SITE}/factory/)\n- [全文版（ガイドの本文）]({SITE}/llms-full.txt)\n"
    s += f"- [工場への依頼文をつくる]({SITE}/tool/spec-builder/)\n- [見積の目安をその場で計算]({SITE}/tool/estimate/)\n- [見積の比較表をつくる]({SITE}/tool/quote-compare/)\n- [公開の依頼掲示板]({SITE}/requests/)\n"
    s += f"- [利用規約]({SITE}/terms/)\n- [プライバシーポリシー・運営者情報]({SITE}/privacy/)\n"
    s += "\n## ガイド\n" + "".join(f"- [{a['h1']}]({SITE}/guide/{a['slug']}/): {a['summary']}\n" for a in ARTICLES)
    s += f"\n## 作例（業種別に、小ロットから作りやすいもの）\n- [作例の一覧]({SITE}/idea/)\n"
    s += "".join(f"- [{x['t'][0]}]({SITE}/idea/{x['k']}/): {x['d'][0]}（{x['lot'][0]}から）\n" for x in IDEAS_MOD.IDEAS if IDEAS_MOD.is_deep(x))
    s += f"\n## 工場をさがす（工程×都道府県の会社一覧。KATACHIの企業DB・公開情報から）\n- [工程の一覧]({SITE}/factory/)\n"
    s += "".join(f"- [{t}]({SITE}{p})\n" for p, t, *_ in fpages if p.count("/") == 3)
    s += "".join(f"- [{t}]({SITE}{p})\n" for p, t, *_ in fpages if p.count("/") == 4)
    open(os.path.join(OUT, "llms.txt"), "w").write(s)
    # 全文版：ガイドの本文をテキストに（AI検索・要約向け）
    import re
    def txt(h):
        h = re.sub(r"<(script|style|svg)[^>]*>.*?</\1>", "", h, flags=re.S)
        h = re.sub(r"</(p|li|tr|h3|dt|dd)>", "\n", h)
        h = re.sub(r"</t[dh]>", " | ", h)
        h = re.sub(r"<li>", "- ", h)
        h = re.sub(r"<[^>]+>", "", h)
        return re.sub(r"\n\s*\n+", "\n", html.unescape(h)).strip()
    f = head + "\n# ガイド全文\n"
    for a in ARTICLES:
        f += f"\n## {txt(a['h1'])}\nURL: {SITE}/guide/{a['slug']}/\n更新日: {a['updated']}\n\n{txt(a['lead'])}\n\n要点:\n" + "".join(f"- {txt(p)}\n" for p in a["points"])
        for h, b in a["sections"]:
            f += f"\n### {txt(h)}\n{txt(b)}\n"
        if a.get("faq"):
            f += "\n### よくある質問\n" + "".join(f"Q. {txt(q)}\nA. {txt(x)}\n" for q, x in a["faq"])
        if a.get("sources"):
            f += "\n出典: " + " / ".join(f"{t} {u}" for t, u in a["sources"]) + "\n"
    open(os.path.join(OUT, "llms-full.txt"), "w").write(f)


if __name__ == "__main__":
    for a in ARTICLES:
        article(a)
    index()
    idea_pages()
    import spec_tool
    spec_tool.build(OUT)
    import scope_page
    scope_page.build(OUT)
    import estimate_tool
    estimate_tool.build(OUT)
    import compare_tool
    compare_tool.build(OUT)
    import requests as requests_page
    requests_page.build(OUT)
    import selectable
    selectable.build(OUT)
    fp = factory()
    sitemap(fp)
    llms(fp)
    print("ok", len(ARTICLES), "記事", len(IDEAS_MOD.IDEAS), "作例", len(fp), "工場ページ")
