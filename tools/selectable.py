"""サイトで選べる会社のうち、data/companies.json に無い会社（設計の相談先・完成品メーカーの手で集めた行）を data/sel.json に書き出す。

受付（backend/forms.gs）は送り先の会社の公式サイトを companies.json から引いて、公開メール・問い合わせフォームを調べる。
設計の相談先（designers.py）・完成品メーカー（makers.py）の手で集めた会社は画面（index.html）にだけ入っていて companies.json に無いため、
受付が「公式サイトが分からない」として届けられなかった（2026-12-27 受付 K261227-1Y8F、5社とも）。受付は companies.json と sel.json の両方を読む。
行の形は companies.json と同じ。seo_pages.py から自動で作る（手で直さない）。
"""
import json, os
import designers, makers


def rows(have):
    out, seen = [], set(have)
    for r in [r for t in designers.TYPES for r in t.get('rows', [])] + [r for t in makers.CATS for r in t.get('rows', [])]:
        if r[0] in seen:
            continue
        seen.add(r[0])
        out.append(r[:5] + [[]])  # 受付が使うのは 社名・国・都道府県・市区町村・公式サイト（工程は空）
    return out


def build(root):
    have = [r[0] for r in json.load(open(os.path.join(root, 'data', 'companies.json')))['c']]
    c = rows(have)
    with open(os.path.join(root, 'data', 'sel.json'), 'w') as f:
        json.dump({'note': 'サイトで選べる会社のうち companies.json に無い会社（tools/selectable.py が作る）', 'c': c}, f, ensure_ascii=False, separators=(',', ':'))
        f.write('\n')
    return c


if __name__ == '__main__':
    import sys
    c = build(sys.argv[1] if len(sys.argv) > 1 else '.')
    print(len(c), '社', sum(1 for r in c if not r[4]), '社は公式サイトなし')
