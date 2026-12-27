"""サブページ（規約・ガイドなど）の共通の見た目。legal.py と seo_pages.py から使う。"""
import os
GA = ["G-3C2RRECKB8", "G-ZYX17VBTWB"]  # KATACHI専用, shiokonbu.com 総合（どちらも消さない）
CSS = """:root{--bg:#fff;--fg:#0d1424;--mute:#566176;--line:rgba(16,28,58,.12);--ice:#2350c8}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font-family:"IBM Plex Sans JP","Hiragino Sans","Noto Sans JP",system-ui,sans-serif;line-height:1.85;font-size:15.5px}
header,main,footer{max-width:760px;margin:0 auto;padding:0 20px}header{display:flex;align-items:center;gap:10px;height:64px;border-bottom:1px solid var(--line);max-width:none}
header a{color:var(--fg);text-decoration:none;font-weight:700;letter-spacing:.18em;font-size:14px;display:flex;gap:10px;align-items:center}
main{padding-top:28px;padding-bottom:40px}h1{font-size:26px;line-height:1.4;margin:10px 0 6px}h2{font-size:18px;margin:34px 0 8px;padding-top:12px;border-top:1px solid var(--line)}
p,li,dd{color:#1f2a40}ol,ul{padding-left:1.4em}a{color:var(--ice)}.lead{color:var(--mute)}dt{font-weight:600;margin-top:12px}dd{margin:2px 0 0}
footer{border-top:1px solid var(--line);padding:22px 20px 40px;font-size:12.5px;color:var(--mute);display:flex;gap:18px;flex-wrap:wrap}footer a{color:var(--mute)}"""
# 記事・作例・工場のページから最初の画面（/ と /?…）へのリンクを押した数（依頼までの離脱を測る。2026-12-04）。中身は送らない
TRACK = ("document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href]');if(!a)return;"
         "var u;try{u=new URL(a.getAttribute('href'),location.href)}catch(x){return}if(u.host!==location.host||u.pathname!=='/')return;"
         "var p=location.pathname,t=/^\\/guide\\//.test(p)?'guide':/^\\/idea\\//.test(p)?'idea':/^\\/factory\\//.test(p)?'factory':'other',"
         "c=a.closest('.cta'),pl=c?(c.getAttribute('data-place')||'end'):a.closest('header')?'header':a.closest('footer')?'footer':a.closest('.crumb')?'crumb':'text';"
         "try{gtag('event','site_cta',{page_type:t,place:pl,cat:u.searchParams.get('cat')||u.searchParams.get('idea')?'set':'none'})}catch(x){}})")
LOGO = '<img src="/logo-mark.png" width="24" height="24" alt="" style="display:block;border-radius:50%">'
def page(OUT, path, title, desc, body, noindex=False, head='', full_title=False):
    html = f'''<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title if full_title else title + '｜KATACHI'}</title><meta name="description" content="{desc}">
{'<meta name="robots" content="noindex">' if noindex else f'<link rel="canonical" href="https://katachi.shiokonbu.com{path}">'}
<link rel="icon" href="/favicon.ico" sizes="any"><link rel="icon" href="/icon-32.png" type="image/png" sizes="32x32"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><link rel="manifest" href="/site.webmanifest">
<script async src="https://www.googletagmanager.com/gtag/js?id={GA[0]}"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){{dataLayer.push(arguments)}}gtag("js",new Date());{''.join(f'gtag("config","{g}");' for g in GA)}</script>
<style>{CSS}</style>{head}</head><body>
<header><a href="/">{LOGO}KATACHI</a></header>
<main>{body}</main>
<footer><a href="/">トップ</a><a href="/guide/">ガイド</a><a href="/idea/">作例</a><a href="/factory/">工場をさがす</a><a href="/scope/">取り扱わない分野</a><a href="/terms/">利用規約</a><a href="/privacy/">プライバシーポリシー</a><a href="/privacy/#operator">運営者情報</a><a href="/partner/">工場・開発企業の方へ</a><div class="fitems" style="flex-basis:100%;display:flex;flex-wrap:wrap;gap:6px 14px"><b>品目から探す：</b><a href="/guide/food-oem-small-lot/">食品OEM</a><a href="/guide/seasoning-oem/">タレ・調味料OEM</a><a href="/guide/sweets-oem-small-lot/">お菓子OEM</a><a href="/guide/jelly-oem/">ゼリーOEM</a><a href="/guide/retort-curry-oem/">レトルトカレーOEM</a><a href="/guide/frozen-food-oem/">冷凍食品・餃子OEM</a><a href="/guide/tea-oem/">お茶OEM</a><a href="/guide/cosmetics-oem-small-lot/">化粧品OEM</a><a href="/guide/face-mask-oem/">フェイスマスクOEM</a><a href="/guide/hair-oil-oem/">ヘアオイルOEM</a><a href="/guide/hand-cream-oem/">ハンドクリームOEM</a><a href="/guide/bath-salt-oem/">入浴剤OEM</a><a href="/guide/bag-oem/">バッグOEM</a><a href="/guide/apparel-oem-small-lot/">アパレルOEM</a><a href="/guide/ceramics-oem/">陶磁器・食器OEM</a><a href="/guide/novelty-small-lot/">ノベルティ</a><a href="/guide/laser-cutting-request/">レーザー加工の依頼</a><a href="/guide/3d-print-request/">3Dプリントの依頼</a></div><span>© 2026 KATACHI</span></footer>
<script>{TRACK}</script>
</body></html>
'''
    d = OUT + path
    os.makedirs(d, exist_ok=True) if path.endswith('/') else None
    open((d + 'index.html') if path.endswith('/') else d, 'w').write(html)

