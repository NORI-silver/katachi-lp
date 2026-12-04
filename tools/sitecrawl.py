"""公式サイトから自動で抜き出した原文（企業DBの data/real/site_auto.jsonl）を、まだ詳細（pf）の無い会社のカードと「詳しく見る」に足す。
Nori 2026-12-03「ぜんかーどやって」。抜き出しは katachi-data の work/enrich/crawl.py（Nori の Mac で実行）。

- 足すのは画面に出す原文の欄だけ（工程・材料・設備・認証・大きさ・最小ロット・納期・精度・OEM・許可・充填）。
  並べ方（fitOf）が使う t・m・el と、列6〜8（試作・図面なし・最小ロット）は作らない＝マッチングの結果は変えない。
- pf.au=1 を付け、画面では出典を「公式サイト（自動で抜き出し）」と出す。手で読んだ pf がある会社には足さない。
- 会社の行とはサイトのドメインで結ぶ（同名の別会社に入れない）。

使い方: python3 tools/sitecrawl.py <katachi-matching> data/companies.json
"""
import json, os, re, sys
sys.path.insert(0, os.path.dirname(__file__))
from profiles import show, _host


def load(root):
    p = os.path.join(root, 'data', 'real', 'site_auto.jsonl')
    out = {}
    if os.path.exists(p):
        for l in open(p, encoding='utf-8'):
            l = l.strip()
            if not l:
                continue
            o = json.loads(l)
            if o.get('err') or not o.get('url'):
                continue
            out[(o['name'], _host(o.get('web')))] = o
    return out


def tidy(v):
    """ページの題名から拾った「社名｜地名｜小ロット対応」のような文は、最後の区切りのあとだけにする。行頭の番号（「05 」）も外す"""
    if not isinstance(v, str):
        return v
    parts = [p.strip() for p in re.split(r'[｜|]', v) if p.strip()]
    v = parts[-1] if parts else v
    return re.sub(r'^\d{1,2}[ .．、)]\s*', '', v).strip()


def pf_of(o):
    o = {k: tidy(v) for k, v in o.items() if k in ('procs', 'mats', 'certs', 'size', 'minlot', 'lead', 'tol', 'equip', 'oem', 'license', 'filling')}
    pf = show({}, o)
    if not pf:
        return None
    return pf


def main(root, path):
    A = load(root)
    d = json.load(open(path, encoding='utf-8'))
    n = 0
    for r in d['c']:
        x = r[14] if len(r) > 14 and isinstance(r[14], dict) else None
        if x and x.get('pf') or not r[4]:
            continue
        o = A.get((r[0], _host(r[4])))
        if not o:
            continue
        pf = pf_of(o)
        if not pf:
            continue
        pf.update({'src': o['url'], 'd': o.get('checked'), 'au': 1})
        if len(r) < 15:
            r.extend([None] * (15 - len(r)))
        r[14] = dict(r[14] or {}, pf=pf)
        n += 1
    json.dump(d, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(n, 'rows')


if __name__ == '__main__':
    main(*sys.argv[1:3])
