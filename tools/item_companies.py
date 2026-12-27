"""品目の記事に「◯◯を頼める会社」を、KATACHIの企業DBから実名で並べる（2026-12-27 Nori「SEO対策して。順位が低すぎる」）。

「ゼリー oem」「バッグ oem」などで上位に出るのは、作れる会社・製品のページ（イプロスのポータルや各社のサイト）。
検索した人は頼み先を探しているので、記事にその品目を書いている実在の会社を並べる（ほかのサイトにない中身）。
会社の選び方：記事の分野の工程を受ける国内の会社（工場をさがすと同じ数え方）のうち、社名・事業内容・公式サイトの品目に
その品目の言葉がある会社。掲載情報の確かさの順に最大10社。点数・口コミ・見積は付けない。3社に満たなければ章を足さない。
guides.py が最後に呼ぶ。
"""
import re
import factory_pages as F

FOOD = ("food.processed_oem", "food.beverage_oem", "food.pet_food")
COS = ("cosmetics.oem", "cosmetics.household")
WEAR = ("apparel.garment_oem", "apparel.knit", "apparel.leather", "apparel.print_embroidery", "manufacturing.textile")
GOODS = ("crafts.metal_goods", "crafts.wood_furniture", "crafts.ceramics_glass", "cosmetics.household", "manufacturing.textile",
         "packaging.box", "packaging.label_print")

# 記事 → (品目の名前, 品目の言葉, 工程)
ITEMS = {
    "jelly-oem": ("ゼリー", "ゼリー", FOOD),
    "retort-curry-oem": ("レトルトカレー・レトルト食品", "レトルト|カレー", FOOD),
    "seasoning-oem": ("タレ・ソース・ドレッシングなどの調味料", "ドレッシング|タレ|たれ|調味料|ソース|ふりかけ|スパイス", FOOD),
    "frozen-food-oem": ("餃子などの冷凍食品", "餃子|ぎょうざ|冷凍食品|冷凍", FOOD),
    "sweets-oem-small-lot": ("お菓子", "焼き菓子|洋菓子|和菓子|菓子|クッキー|チョコレート", FOOD),
    "canned-food-oem": ("缶詰・瓶詰", "缶詰|瓶詰|びん詰|罐詰", FOOD),
    "tea-oem": ("お茶", "茶", FOOD),
    "coffee-oem": ("コーヒー", "コーヒー|珈琲", FOOD),
    "drink-oem": ("ドリンク（清涼飲料水）", "飲料|ドリンク|ジュース", FOOD),
    "bread-oem": ("パン", "(?<!ャ)パン(?!ニ|ケ|フ|ツ)|ベーカリー", FOOD),
    "ice-cream-oem": ("アイス", "アイス|氷菓", FOOD),
    "ramen-oem": ("ラーメン・麺", "ラーメン|麺", FOOD),
    "aojiru-oem": ("青汁", "青汁|大麦若葉|ケール", FOOD),
    "protein-oem": ("プロテイン", "プロテイン", FOOD),
    "pet-food-oem": ("ペットフード", "ペットフード|ドッグフード|キャットフード|ペット", FOOD),
    "face-mask-oem": ("フェイスマスク・フェイスパック", "フェイスマスク|フェイスパック|シートマスク|ゲルマスク|セルロースマスク|マスク等", COS),
    "hair-oil-oem": ("ヘアオイル・ヘアケア", "ヘアオイル|ヘアケア|トリートメント", COS),
    "hand-cream-oem": ("ハンドクリーム", "ハンドクリーム|クリーム", COS),
    "bath-salt-oem": ("入浴剤", "入浴剤|バスソルト|バスボム", COS),
    "skincare-oem": ("スキンケア", "スキンケア|化粧水|美容液|乳液", COS),
    "lotion-oem": ("化粧水", "化粧水|ローション", COS),
    "shampoo-oem": ("シャンプー", "シャンプー|ヘアケア", COS),
    "soap-oem": ("石けん", "石鹸|石けん|せっけん|ソープ", COS),
    "perfume-oem": ("香水・フレグランス", "香水|フレグランス|香り", COS),
    "toothpaste-oem": ("歯みがき", "歯磨|歯みがき|オーラル", COS),
    "detergent-oem": ("洗剤", "洗剤|洗浄剤", COS),
    "aroma-candle-oem": ("キャンドル・アロマ", "キャンドル|アロマ|ろうそく", COS + GOODS),
    "bag-oem": ("バッグ・鞄", "バッグ|鞄|かばん|カバン|トート|リュック", WEAR),
    "leather-goods-oem": ("革小物", "革|レザー|財布", WEAR),
    "shoes-oem-small-lot": ("靴", "靴(?!下)|シューズ|スニーカー", WEAR),
    "tshirt-oem": ("Tシャツ", "Tシャツ|Ｔシャツ|カットソー", WEAR),
    "hoodie-oem": ("パーカー・スウェット", "パーカー|スウェット|カットソー", WEAR),
    "socks-oem": ("靴下", "靴下|ソックス", WEAR),
    "towel-oem": ("タオル", "タオル", WEAR),
    "cap-oem": ("帽子・キャップ", "帽子|キャップ", WEAR),
    "underwear-oem": ("下着・インナー", "下着|インナー|肌着|ランジェリー", WEAR),
    "knit-oem": ("ニット", "ニット", WEAR),
    "dog-clothes-oem": ("犬の服", "犬|ペット|ドッグ", WEAR),
    "ceramics-oem": ("陶磁器・食器", "陶磁器|陶器|磁器|食器|美濃焼|有田焼|波佐見焼|マグカップ", ("crafts.ceramics_glass", "crafts.metal_goods", "packaging.box")),
    "furniture-oem": ("家具", "家具|椅子|チェア|ソファ|テーブル(?!ウ)", ("crafts.wood_furniture", "crafts.metal_goods")),
    "stationery-oem": ("文房具", "文房具|文具|ノート|ボールペン|付箋|ふせん", GOODS),
    "plush-toy-small-lot": ("ぬいぐるみ", "ぬいぐるみ|マスコット", GOODS),
    "laser-cutting-request": ("レーザー加工", "レーザー", ("manufacturing.sheet_metal",)),
}

NO_OEM = {"laser-cutting-request"}
GOOD = re.compile("OEM|ＯＥＭ|受託|小ロット|試作|オリジナル|PB|プライベートブランド")


def _text(r):
    x = r[14] or {}
    pf = x.get("pf") or {}
    it = pf.get("it") or []
    pr = pf.get("pr") or []
    return " ".join([r[0] or "", r[11] or "", " ".join(map(str, it)), " ".join(map(str, pr)), str(pf.get("oe") or ""), str(x.get("lt") or "")])


def pick(db, codes, rx, n=10):
    seen, out = set(), []
    pat = re.compile(rx)
    for c in codes:
        for r in db.nat.get(c, []):
            if r[0] in seen or (r[4] and r[4] in seen):
                continue
            t = _text(r)
            # 国の登録情報だけの会社は、社名にその品目の言葉がある会社だけ（業種の分類だけでは作る物が分からない）
            if not (pat.search(r[0] or "") if r[10] == "gov" else pat.search(t)):
                continue
            seen.add(r[0])
            if r[4]:
                seen.add(r[4])
            x = r[14] or {}
            score = ({"pub": 4, "unk": 2}.get(r[10], 0) + (3 if GOOD.search(t) else 0) + (1 if r[6] else 0) + (1 if r[7] else 0)
                     + (1 if r[8] is not None else 0) + (2 if x.get("pf") else 0) + (1 if r[4] else 0))
            out.append((-score, r[0], r))
    out.sort(key=lambda z: (z[0], z[1]))
    return [z[2] for z in out[:n]]


def section(db, slug):
    name, rx, codes = ITEMS[slug]
    rows = pick(db, codes, rx)
    if len(rows) < 3:
        return None
    d = db.date
    date = f"{int(d[:4])}年{int(d[5:7])}月{int(d[8:10])}日"
    body = (F.CSS + f"<p>KATACHIの企業DB（{date}時点、国内）で、{name}を社名・事業内容・公式サイトの品目に書いている会社です。"
            "掲載情報の要約で、点数や口コミではありません。小ロット・個人を受けるかは、会社ごとに問い合わせで確かめます。</p>"
            '<ul class="clist">' + "".join(F.company_li(r, show_pref=True) for r in rows) + "</ul>"
            "<p>まとめて見積を頼むときは、作りたい物と数量を<a href=\"/\">KATACHIのトップ</a>に書くと、"
            "工程に合う会社を選んでまとめて問い合わせできます。</p>")
    head = f"{name}を頼める会社" if slug in NO_OEM else f"{name}のOEMを頼める会社"
    return (f"{head}：KATACHIの企業DBから{len(rows)}社", body)


def apply(articles, root):
    db = F.DB(root)
    by = {a["slug"]: a for a in articles}
    for slug in ITEMS:
        a = by.get(slug)
        if not a:
            continue
        sec = section(db, slug)
        if not sec:
            continue
        secs = a["sections"]
        # 検索した人がまず知りたい「頼み先」なので、最初の章のすぐ後に置く
        secs.insert(min(1, len(secs)), sec)
        a["updated"] = "2026-12-27"
