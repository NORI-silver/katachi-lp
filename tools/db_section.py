"""品目・工程の記事に「KATACHIの企業DBで見た◯◯の会社」の章を足す（Nori 2026-12-04「5をいまの5倍やって」：過去記事の充実）。

企業DB（data/companies.json、国内）から、その工程の会社の数・試作対応／図面なし相談／最小ロットを書いている会社の数・多い都道府県を出す。
数え方は工場をさがす（tools/factory_pages.py）と同じ（国の登録情報だけの会社は、社名・事業内容に工程の言葉がある会社だけ）。
記事ごとにちがう数字になる、ほかのサイトにない中身。guides.py が最後に呼ぶ。
"""
import collections
import factory_pages as F

# 記事 → 工程（PROC の関連ガイドにない記事の分）
EXTRA = {
    "socks-oem": "apparel.knit", "knit-oem": "apparel.knit", "tshirt-oem": "apparel.garment_oem", "shirt-oem": "apparel.garment_oem", "hoodie-oem": "apparel.garment_oem",
    "towel-oem": "manufacturing.textile", "plush-toy-small-lot": "manufacturing.textile", "cap-oem": "apparel.print_embroidery",
    "leather-goods-oem": "apparel.leather", "accessory-oem": "crafts.metal_goods", "ceramics-oem": "crafts.ceramics_glass",
    "vacuum-casting": "manufacturing.silicone_molding", "cosmetic-container-small-lot": "packaging.container",
    "coffee-oem": "food.processed_oem", "tea-oem": "food.beverage_oem", "protein-oem": "food.beverage_oem", "aojiru-oem": "food.beverage_oem",
    "seasoning-oem": "food.processed_oem", "pet-food-oem": "food.pet_food", "detergent-oem": "cosmetics.household",
    "aroma-candle-oem": "cosmetics.household", "perfume-oem": "cosmetics.oem", "face-mask-oem": "cosmetics.oem",
    "skincare-oem": "cosmetics.oem", "toothpaste-oem": "cosmetics.oem", "lotion-oem": "cosmetics.oem", "shampoo-oem": "cosmetics.oem",
    "soap-oem": "cosmetics.oem", "bath-salt-oem": "cosmetics.oem", "hair-oil-oem": "cosmetics.oem", "hand-cream-oem": "cosmetics.oem",
    "retort-curry-oem": "food.processed_oem", "canned-food-oem": "food.processed_oem", "frozen-food-oem": "food.processed_oem",
    "jelly-oem": "food.processed_oem", "souvenir-oem": "food.processed_oem", "restaurant-product-oem": "food.processed_oem",
    "novelty-small-lot": "apparel.print_embroidery", "outdoor-goods-oem": "manufacturing.textile", "pet-goods-oem": "food.pet_food",
    "cnc-machining-small-lot": "manufacturing.cnc", "metal-3d-print": "manufacturing.rapid_proto",
}


def code_for(slug):
    if slug in EXTRA:
        return EXTRA[slug]
    ps = F.guide_links(slug)
    return ps[0][0] if ps else None


def section(db, code):
    p = F.PROC_BY[code]
    rows = db.nat.get(code, [])
    if len(rows) < 10:
        return None
    s = F.stats(rows)
    pct = lambda x: f"{x / s['n'] * 100:.1f}%"
    top = collections.Counter(r[2] for r in rows if r[2]).most_common(5)
    d = db.date
    date = f"{int(d[:4])}年{int(d[5:7])}月{int(d[8:10])}日"
    tbl = ('<div class="tbl"><table><tr><th>KATACHIの企業DB</th><th>会社の数</th><th>割合</th></tr>'
           f"<tr><td>国内の{p[2]}の会社</td><td>{s['n']:,}社</td><td>100%</td></tr>"
           f"<tr><td>試作に対応すると書いている</td><td>{s['proto']:,}社</td><td>{pct(s['proto'])}</td></tr>"
           f"<tr><td>図面なしで相談できると書いている</td><td>{s['nodraw']:,}社</td><td>{pct(s['nodraw'])}</td></tr>"
           f"<tr><td>最小ロット（何個から）を書いている</td><td>{s['lot']:,}社</td><td>{pct(s['lot'])}</td></tr></table></div>")
    pref = "・".join(f"{k}（{v:,}社）" for k, v in top)
    body = (f"<p>KATACHIが公式サイト・掲載ページ・国の登録情報から集めた国内の会社（{date}時点）のうち、{p[2]}を受ける会社の数です。</p>" + tbl +
            f"<ul><li><strong>多い都道府県</strong>：{pref}。</li>"
            "<li><strong>読み方</strong>：試作・図面なし・最小ロットを書いている会社は少なく、書いていない会社も受けることがある。問い合わせで聞く。</li>"
            f'<li><strong>会社を探す</strong>：<a href="/factory/{p[1]}/">{p[2]}の会社を都道府県から探す</a>。</li></ul>')
    return (f"{p[2]}の会社はどのくらいある？KATACHIの企業DBで見た数", body)


def apply(articles, root):
    db = F.DB(root)
    for a in articles:
        code = code_for(a["slug"])
        if not code or code not in F.PROC_BY:
            continue
        sec = section(db, code)
        if not sec:
            continue
        secs = a["sections"]
        secs.insert(max(len(secs) - 1, 1), sec)
