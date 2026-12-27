"""SEO第7弾（Nori 2026-12-15「SEO強化してください。既存の記事強化／新規記事の作成／タイトル説明文の強化」）。

Search Console（2026-11-15〜12-12）で表示があるのにクリックが0〜少ない記事の title・description を、
実際に表示された検索語とキーワードプランナーの月の検索数（2026-12-15）に合わせて直す。
あわせて、表示された語に答える章を3本に足し、新しい記事（tools/guides_b7_*.py）へ近い記事から内部リンクを張る。
数字は足さない（出典のある数字は各記事の本文にある）。guides.py の最後に apply() を呼ぶ。
"""

L = lambda s, t: f'<a href="/guide/{s}/">{t}</a>'
UPDATED = "2026-12-15"

# slug: (title, description)。コメントは Search Console の表示回数（28日）とキーワードプランナーの月の検索数
META = {
    # ノベルティ 小ロット 17・オリジナル 小ロット 14・名入れ 小ロット 18・景品法 8（計100回超、クリック0）
    "novelty-small-lot": (
        "ノベルティを小ロットで作る｜名入れの方法・予算・景品の上限",
        "ノベルティを少ない数で作りたい会社・お店向けに、名入れの方法ごとの最小単位、1個の値段の決まり方、短納期のコツ、配り方で変わる景品表示法の上限（総付景品は1,000円未満なら200円まで）をまとめました。"),
    # 化粧品oem 担当者 異動 14・委託先 変更 8・販路 6・製造元 販売元 違い（計60回、クリック0）
    "cosmetics-oem-license": (
        "化粧品OEMの許可と表示｜製造販売元・発売元の違いと委託先の変更",
        "化粧品をOEMで売るときに要る許可を、製造販売業・製造業・発売元の違いからやさしく解説。容器に書くこと、委託先や担当者が替わるときに確かめること、販路ごとの注意、言える効能の範囲までまとめました。"),
    # 2026-12-27：題にタレ・ソース・餃子・ジャムを入れたら、その語でこの総合記事が20〜40位に出て、
    # くわしい調味料・冷凍食品・お菓子の記事と取り合いになった。総合記事は入口に戻し、品目の語は各記事へ。
    "food-oem-small-lot": (
        "食品OEMを小ロットで頼む方法｜最小ロット・許可・進め方",
        "食品を小ロットのOEMで作りたい個人・お店向けの入口の記事。最小ロットを左右するもの（仕込み量・容器・保存方法・許可）、少なく始める工夫、進め方と表示に加え、調味料・お菓子・冷凍食品・レトルトなど品目ごとの記事へ案内します。"),
    # 2026-12-27：タレ・ソース・ドレッシング・ふりかけ oem（計40回ほど、15〜20位）の受け皿を題でもはっきりさせる
    "seasoning-oem": (
        "調味料OEMを小ロットで｜タレ・ソース・ドレッシング・ジャム",
        "タレ・ソース・ドレッシング・ジャム・ふりかけ・スパイスを小ロットのOEMで作りたいお店・個人向けに、公開されている最小ロットの例、常温で売るためのpHと殺菌、瓶・ボトル・パウチの選び方、表示で書くこと、よくある失敗をまとめました。"),
    # 2026-12-27：餃子 oem 小ロット 11回が総合の食品記事（36位）に出ていた
    "frozen-food-oem": (
        "冷凍食品・餃子のOEMを小ロットで｜許可・保存温度・表示",
        "餃子・惣菜などの冷凍食品をOEMで小ロットから作りたい個人・お店向けに、工場に要る許可の範囲、−15℃の保存基準、冷凍食品ならではの表示、少ない数で始める方法、見積で確かめることをまとめました。"),
    # 2026-12-27：フェイスパック oem 10・フェイスパック 製造 9（題に「フェイスパック」が無かった）
    "face-mask-oem": (
        "フェイスマスク・フェイスパックのOEMを小ロットで｜作り方",
        "フェイスマスク（シートマスク・フェイスパック）をOEMで小ロットから作りたいサロン・個人向けに、シート・美容液・個包装の決め方、化粧品で言える効果の範囲、個包装と箱で決まる最小ロット、よくある失敗と見積で確かめることをまとめました。"),
    # お菓子 oem 小ロット 22・焼き菓子 oem 4・クッキー odm（53位）
    "sweets-oem-small-lot": (
        "お菓子OEMを小ロットで頼む｜焼き菓子・クッキーの条件と許可",
        "お菓子・焼き菓子・クッキーを小ロットのOEMで作りたいお店・個人向けに、菓子製造業の許可、種類で変わる工程と賞味期限、水分と日持ちの関係、アレルゲン表示、見積で確かめることを業界団体の手引書をもとに解説します。"),
    # 商品開発 個人 32回（40位）。キーワードプランナー：商品 開発 個人 90・オリジナル 商品 開発 個人 50
    "individual-product-making": (
        "個人の商品開発の始め方｜何個から作れる？費用と手順",
        "個人でも自分の商品は作れます。アイデアを商品にする手順、形にする4つの方法、化粧品・服・お菓子・雑貨など品目別に何個から作れるか（公開例）、お金がかかるところ、売る前に要る届出と表示をまとめました。"),
    # 健康食品oem開発 制度対応 10・サプリ oem 選び方 6
    "supplement-oem-small-lot": (
        "サプリOEMを小ロットで｜費用の決まり方・制度対応・選び方",
        "サプリメント（健康食品）をOEMの小ロットで作りたい個人・中小企業向けに、売り方の3つの区分と制度対応、機能性表示食品の届出とGMP、表示・広告で書けないこと、形の選び方、メーカーの見極め方をまとめました。"),
    # 瓶詰 oem 15・缶詰 oem 15（description が短かった）
    "canned-food-oem": (
        "缶詰・瓶詰のOEMを小ロットで｜殺菌・許可・容器の選び方",
        "缶詰・瓶詰のOEMを小ロットで頼みたい個人・お店向けに、殺菌の方法と日持ち、作る物に合う許可、標準の容器を使うと最小ロットが下がる理由、試作・包材・送料をそろえた見積の比べ方を記入例つきでまとめました。"),
    # バッグ oem 23・鞄 oem 29・オリジナルバッグ oem 7（「バッグ OEM」を前に）
    "bag-oem": (
        "バッグOEMを小ロットで｜鞄・トート・リュックの作り方と費用",
        "自分のブランドのバッグ・鞄・リュックをOEMで小ロットから作りたい個人・会社向けに、素材と縫製で変わる作り方、最小ロットと費用を左右するもの、革かばんの品質表示、ブランド名の商標、見積で確かめることをまとめました。"),
    # dmm 3dプリント 料金/納期/素材・dmm.make（110回、クリック2）
    "dmm-make-guide": (
        "DMM.make 3Dプリントの料金・素材・納期｜注文の流れ",
        "DMM.make 3Dプリントの使い方を公式サイトの記載だけで解説。選べる素材と料金の決まり方、納期の考え方、法人と個人それぞれの注文の流れ、3Dデータの作成ルール、データがないときの頼み方と、ほかのサービスとの使い分け。"),
    # カレー oem 10・レトルト食品 oem 11・レトルト oem 7・スパイス oem 6（description が短かった）
    "retort-curry-oem": (
        "レトルトカレー・レトルト食品のOEMを小ロットで｜試作と見積",
        "レトルトカレーやスープなどレトルト食品のOEMを小ロットで頼みたい個人・飲食店向けに、試作と本番の最小ロットの違い、既製パウチで少なく始める方法、殺菌と表示、試作費・包材・送料をそろえた見積の比べ方をまとめました。"),
    # ゼリー oem 42回（17位、description が短かった）
    "jelly-oem": (
        "ゼリーのOEMを小ロットで｜常温・冷蔵とカップの選び方",
        "ゼリーのOEMを小ロットで頼みたい個人・お店向けに、要る許可と工場の選び方、常温と冷蔵の違い（殺菌と日持ち）、既製カップと専用包材で変わる最小ロット、表示の注意、試作・包材・味ごとの数を確かめる見積の記入例をまとめました。"),
    # ヘアオイル oem 13・ヘアオイル原料 5・マルチ美容オイル oem 5
    "hair-oil-oem": (
        "ヘアオイルのOEMを小ロットで｜原料・処方・容器と表示",
        "ヘアオイル（洗い流さないトリートメント）やマルチオイルをOEMで小ロットから作りたい美容室・個人向けに、原料の油の選び方と処方、容器の相性と最小ロット、ヘアオイルで言える表現、表示と見積で確かめることをまとめました。"),
    # ハンドクリーム oem 6・クリーム oem 2（description が短かった）
    "hand-cream-oem": (
        "ハンドクリームのOEMを小ロットで｜費用・容器・見積の比べ方",
        "ハンドクリームのOEMを小ロットで頼みたいお店・個人向けに、既存の処方とオリジナル処方の違い、既製チューブを使って少なく始める方法、小ロットで費用が変わる項目、サンプル費・包材・納期を聞く見積の記入例をまとめました。"),
    # バスソルト 販売 個人 4・入浴剤 販売 許可 1・バスボム oem 2
    "bath-salt-oem": (
        "入浴剤OEMを小ロットで｜バスソルト・バスボムの区分と販売",
        "入浴剤・バスソルト・バスボムをOEMで小ロットから作りたい個人・会社向けに、化粧品・医薬部外品・雑貨の違いと言える表現、個人で売るときに要る許可、形ごとの作り方と包装、ノベルティで配るときの注意をまとめました。"),
    # 外注単価決め方 9・外注工賃 とは
    "design-outsourcing-cost": (
        "設計の外注費用と単価の決め方｜見積の見方と安くするコツ",
        "製品や部品の設計を外注するときの費用と単価の決め方を、工数と時間単価、見積の3つの形、費用を左右する条件に分けて解説。設計者の賃金の公的統計、補助金での扱い、図面やデータの権利の決め方までまとめました。"),
    # プレーナー加工 見積もり 12（11位）・鉄加工 見積もり
    "sheet-metal-quote": (
        "板金・金属加工の見積の取り方｜費用が決まる要素と伝えること",
        "板金・プレーナーなど金属加工の見積を取りたい中小企業向けに、金額が決まる要素（材料・切断・曲げ・溶接・表面処理・数量）、依頼で伝えること、図面や3Dデータがないときの頼み方、見積の比べ方、取適法の注意点をまとめました。"),
    # meviy 2d・個人利用（title が36字で長かった）
    "meviy-guide": (
        "meviyの使い方｜2D図面・3D CADとMarketplace",
        "ミスミの部品調達サービス「meviy（メビー）」の使い方を公式サイトの記載だけで解説。3D CADデータの即時見積、2D図面での見積、meviy Marketplaceの違い、対応する加工とファイル形式、図面がない場合の使い分けまで。"),
}

# Search Console で表示された語に答える章
MORE = [
    # 化粧品oem 担当者 異動 14回（15位）
    ("cosmetics-oem-license", dict(
        after="OEM先（委託先）を変えるときに確かめること",
        sec=("OEM先の担当者が替わる・連絡が取りにくくなったとき",
             "<p>担当者が替わっても、契約と許可の持ち主は会社どうしなので、商品はそのまま作れます。困るのは、記録と約束が担当者の頭の中にしかないときです。</p>"
             '<div class="tbl"><table><tr><th>引き継いでもらう物</th><th>なぜ要るか</th></tr>'
             "<tr><td>処方・全成分の一覧と、処方の持ち主の取り決め</td><td>表示の根拠になり、委託先を変えるときにも要る</td></tr>"
             "<tr><td>原料・容器の規格書と仕入れ先</td><td>原料が終売・変更になったときの代わりを決める</td></tr>"
             "<tr><td>過去のロットの記録（製造日・数・検査）</td><td>お客様からの問い合わせ・回収のときにさかのぼる</td></tr>"
             "<tr><td>次の注文の最小ロット・単価・納期と、その期限</td><td>口約束の値引きや特別な数は、担当者が替わると消えやすい</td></tr>"
             "<tr><td>新しい窓口と、品質・表示の相談先</td><td>製造販売元（許可を持つ会社）の誰に聞くかを決める</td></tr></table></div>"
             "<ul><li><strong>書面に残す</strong>：上の約束をメールか覚え書きで1枚にまとめ、新しい担当者に確かめてもらう。</li>"
             "<li><strong>返事が遅いとき</strong>：次の注文の日付から逆算した締め切りを伝え、会社の代表窓口にも同じ文を送る。</li>"
             "<li><strong>委託先を変えるか迷ったら</strong>：上の章の手順で、新しい会社に同じ処方・容器で見積を取って比べる。" + L("oem-contract", "OEMの契約書") + "で処方と型の持ち主を決めておくと移りやすい。</li></ul>"),
        faq=("化粧品OEMの担当者が替わったら何を確かめればいいですか？",
             "処方と全成分の一覧、原料・容器の規格書、過去のロットの記録、次の注文の最小ロット・単価・期限を引き継いでもらいます。口約束の条件は書面にして、新しい担当者に確かめてもらいます。"))),
    # 名入れ シャーペン 小ロット 最小単位 8回（10位）・名入れ 小ロット 4
    ("novelty-small-lot", dict(
        after="ノベルティを小ロットで安く・早く作るコツ",
        sec=("名入れの方法で変わる最小単位：印刷・刻印・刺しゅうの比べ",
             "<p>名入れの最小単位は、品物よりも「名入れの方法に版や型が要るか」で決まります。版が要る方法は、少ない数だと1個あたりが高くなります。</p>"
             '<div class="tbl"><table><tr><th>方法</th><th>向いている品</th><th>版・型</th><th>少ない数との相性</th></tr>'
             "<tr><td>パッド印刷</td><td>ボールペン・シャーペンなど曲面の小物</td><td>版が要る</td><td>色の数だけ版代がかかる。1色にしぼる</td></tr>"
             "<tr><td>シルク印刷</td><td>袋・布・平らな面</td><td>版が要る</td><td>色・面の数で上がる。同じ版で追加注文すると安い</td></tr>"
             "<tr><td>UV印刷（インクジェット）</td><td>平らな小物・アクリル・スマホまわり</td><td>要らない</td><td>フルカラーでも少ない数で作りやすい</td></tr>"
             "<tr><td>レーザー刻印</td><td>金属・木・革・ステンレスボトル</td><td>要らない</td><td>1個ずつ名前を変える名入れにも向く</td></tr>"
             "<tr><td>刺しゅう</td><td>タオル・帽子・服</td><td>刺しゅうデータを作る</td><td>データ代が最初にかかり、2回目からは要らない</td></tr></table></div>"
             "<ul><li><strong>最小単位を聞くとき</strong>：「品物の最小数」と「名入れの最小数」は別のことが多い。両方と、版代・データ代を分けて聞く。</li>"
             "<li><strong>筆記具の名入れ</strong>：軸の細い物は名入れできる幅が狭い。ロゴは横長にし、細い線を避ける。</li>"
             "<li><strong>同じ物をまた配るなら</strong>：版・データを工場で取っておいてもらえるか、期間を聞いておく。</li></ul>"),
        faq=("名入れのノベルティは何個から作れますか？",
             "品物の最小数と名入れの最小数は別に決まり、版が要るパッド印刷・シルク印刷は少ない数だと割高になります。UV印刷やレーザー刻印は版が要らず、少ない数でも作りやすい方法です。"))),
    # 商品開発 個人 32回（40位）・キーワードプランナー 商品 開発 個人 90
    ("individual-product-making", dict(
        after="品目別：個人でも何個から作れる？",
        sec=("個人の商品開発でお金がかかるところ",
             "<p>個人の商品開発のお金は「最初に1回だけかかる物」と「作るたびにかかる物」に分けると見通せます。最初の物を小さくするほど、売れなかったときの損が減ります。</p>"
             '<div class="tbl"><table><tr><th></th><th>中身</th><th>小さくする工夫</th></tr>'
             "<tr><td>最初に1回</td><td>試作・見本、型・版、デザイン、検査、商標の出願</td><td>工場の既存の型・処方・容器を使い、色やロゴだけ変える</td></tr>"
             "<tr><td>作るたび</td><td>最小ロット×単価、パッケージ、送料・保管</td><td>最初は1品・1色・1サイズにしぼる</td></tr>"
             "<tr><td>売るとき</td><td>販売サイトの手数料、発送、表示のシール</td><td>受注生産や予約販売で、在庫を持つ前に売れるかを見る</td></tr></table></div>"
             "<ul><li><strong>見積は3社から</strong>：同じ条件の文で頼むと比べやすい（" + L("oem-minimum-lot", "最小ロットの決まり方") + "）。</li>"
             "<li><strong>予算の上限を先に伝える</strong>：工場が数や作り方を提案しやすくなる。</li>"
             "<li><strong>許可の要る品</strong>：化粧品・食品は、許可のある会社に作ってもらい、その会社の名前で出す形なら自分で許可を取らずに始められることが多い（" + L("cosmetics-oem-license", "化粧品") + "・" + L("food-oem-license", "食品") + "）。</li></ul>"),
        faq=("個人で商品開発をするといくらかかりますか？",
             "品目と作り方で大きく変わり、最初に1回かかる試作・型・デザインと、作るたびにかかる最小ロット×単価に分かれます。既存の型や処方を使い、1品・1色にしぼると最初のお金を小さくできます。"))),
]
# 第8弾（Nori 2026-12-16「SEOつよくして」）：Search Console（10/15〜12/13）で順位が低い語に答える章
UPDATED8 = "2026-12-16"
MORE8 = [
    # お菓子 oem 小ロット 22回（53位）・お菓子 oem 5回（51位）
    ("sweets-oem-small-lot", dict(
        after="お菓子のOEMに要る許可：菓子製造業",
        sec=("お菓子を小ロットで頼める先：4つの選び方",
             "<p>お菓子の小ロットは「どこに頼むか」で始めやすさが大きく変わります。数と、自分で決めたい中身の多さで選びます。</p>"
             '<div class="tbl"><table><tr><th>頼む先</th><th>向いているとき</th><th>気をつけること</th></tr>'
             "<tr><td>工場の既製品に自分のラベル（ODM）</td><td>早く・少なく始めたい。味は工場の定番から選ぶ</td><td>同じ中身を他社も売っていることがある。独占で使えるかを聞く</td></tr>"
             "<tr><td>お菓子のOEM工場に自分のレシピで頼む</td><td>味にこだわりがあり、ある程度の数を売る</td><td>工場の機械に合わせて配合を直す試作が要る。最小ロットは工場の仕込み量で決まる</td></tr>"
             "<tr><td>地元の菓子店・パン屋に製造を頼む</td><td>少ない数・手作りの見た目・地域の名物</td><td>菓子製造業の許可がある店か確かめる。表示の作成や日持ちの検査は自分で手配することが多い</td></tr>"
             "<tr><td>自治体の商品化支援・OEMマッチング</td><td>地元の材料を使いたい・相談相手がほしい</td><td>自治体が運営するOEMの紹介サイトの例がある（宮城県など）。対象は県内の事業者のことが多い</td></tr></table></div>"
             "<ul><li><strong>最初に伝えること</strong>：種類（焼き菓子・チョコ・生菓子）、1回の数、常温か冷蔵か、個包装か、売る場所。</li>"
             "<li><strong>聞くこと</strong>：最小ロットが「1回の仕込み」なのか「1種類の数」なのか、味を変えたときに別のロットになるか。</li></ul>"
             '<p>' + L("bread-oem", "パンのOEM") + 'や' + L("ice-cream-oem", "アイスのOEM") + 'も同じ考え方で選べます。</p>'),
        faq=("お菓子のOEMを小ロットで頼むならどこがいいですか？",
             "早く少なく始めるなら工場の既製品に自分のラベルを付ける形、味にこだわるならOEM工場、手作りの少ない数なら許可のある地元の菓子店が向きます。最小ロットが仕込み1回の数か、1種類の数かを確かめます。"))),
    # 3dプリント 受託 シリコン 費用 4回（39位）・3dプリント 受託 量産 コスト
    ("3d-print-cost", dict(
        after="3Dプリントの費用を下げるコツ",
        sec=("数が増えたら：シリコン型（真空注型）・簡易型との費用の比べ方",
             "<p>3Dプリントは1個ごとに同じ費用がかかるので、数が増えても1個の値段はあまり下がりません。数十個を超えるなら、3Dプリントの原型からシリコン型を作る真空注型と比べます。</p>"
             '<div class="tbl"><table><tr><th>作り方</th><th>最初にかかる費用</th><th>1個の費用</th><th>向いている数</th></tr>'
             "<tr><td>3Dプリント</td><td>ほぼない（データだけ）</td><td>大きさ・素材で決まり、数で下がりにくい</td><td>1個〜少し</td></tr>"
             "<tr><td>真空注型（シリコン型）</td><td>原型とシリコン型</td><td>樹脂を流すだけなので3Dプリントより下がることが多い</td><td>数個〜数十個</td></tr>"
             "<tr><td>簡易型・樹脂型の射出成形</td><td>簡易な金型</td><td>さらに下がる</td><td>数百個〜</td></tr></table></div>"
             "<ul><li><strong>見積の取り方</strong>：同じ形で「3Dプリントで◯個」「注型で◯個」の両方を聞くと、どの数で入れ替わるかが分かる。</li>"
             "<li><strong>型の持ち主と寿命</strong>：シリコン型は1つの型で取れる数に限りがある。何個まで取れるか、型は誰の物かを聞く。</li></ul>"
             '<p>作り方の詳しい流れは' + L("vacuum-casting", "真空注型の記事") + '、量産への切り替えは' + L("prototype-to-production", "試作から量産まで") + 'へ。</p>'),
        faq=("3Dプリントで数を作ると高くなりますか？",
             "3Dプリントは1個ごとに同じ費用がかかるので、数が増えても1個の値段は下がりにくい作り方です。数個〜数十個なら、シリコン型の真空注型と両方の見積を取って比べます。"))),
]


# 新しい記事（tools/guides_b7_*.py）へ、近い記事から内部リンク
LINKS = (("goods-small-lot", "zakka-oem"), ("store-original-goods", "zakka-oem"), ("ceramics-oem", "zakka-oem"),
         ("novelty-small-lot", "stationery-oem"), ("goods-small-lot", "stationery-oem"),
         ("accessory-oem", "sunglasses-oem"), ("cap-oem", "sunglasses-oem"),
         ("outdoor-goods-oem", "furniture-oem"), ("store-original-goods", "furniture-oem"),
         ("tea-oem", "drink-oem"), ("coffee-oem", "drink-oem"), ("food-oem-small-lot", "drink-oem"),
         ("cosmetics-oem-small-lot", "nail-oem"), ("salon-original-cosmetics", "nail-oem"),
         ("cosmetics-oem-license", "maker-seller-label"), ("food-oem-license", "maker-seller-label"),
         ("oem-contract", "maker-seller-label"), ("individual-product-making", "maker-seller-label"),
         # 第8弾の新しい記事（tools/guides_b8_*.py）
         ("oem-minimum-lot", "lot-production"), ("small-lot-oem", "lot-production"),
         ("individual-product-making", "idea-to-product"), ("own-product-development", "idea-to-product"),
         ("sweets-oem-small-lot", "ice-cream-oem"), ("frozen-food-oem", "ice-cream-oem"),
         ("sweets-oem-small-lot", "bread-oem"), ("restaurant-product-oem", "ramen-oem"), ("retort-curry-oem", "ramen-oem"),
         ("find-manufacturer", "china-oem-factory"), ("sample-approval-inspection", "china-oem-factory"),
         ("pet-goods-oem", "dog-clothes-oem"), ("apparel-oem-small-lot", "underwear-oem"), ("swimwear-oem-small-lot", "underwear-oem"))


UPDATED9 = "2026-12-27"

# 2026-12-27：総合の食品記事が品目の語（タレ・ソース・お菓子・餃子）で20〜40位に出て、くわしい記事と取り合っていた。
# 総合記事の品目の章は「品目ごとの記事」の表にまとめ、くわしい記事へ品目の名前でリンクする。
FOOD_HUB = ("品目ごとの記事：何を作るかで決まること",
    "<p>食品は品目で、工場に要る許可・保存の温度・容器・最小ロットが変わります。作る物が決まっていれば、品目の記事から読みます。</p>"
    '<div class="tbl"><table><tr><th>作る物</th><th>先に決めること</th></tr>'
    "<tr><td>" + L("seasoning-oem", "タレ・ソース・ドレッシング・ジャムのOEM") + "</td><td>常温か冷蔵か（pHと殺菌）、瓶・ボトル・パウチ</td></tr>"
    "<tr><td>" + L("sweets-oem-small-lot", "お菓子のOEM（焼き菓子・クッキー）") + "</td><td>菓子製造業の許可、水分と日持ち</td></tr>"
    "<tr><td>" + L("frozen-food-oem", "餃子・惣菜など冷凍食品のOEM") + "</td><td>冷凍食品製造業、−15℃以下の保管と配送</td></tr>"
    "<tr><td>" + L("retort-curry-oem", "レトルトカレー・レトルト食品のOEM") + "</td><td>既製パウチを使うか、殺菌の条件</td></tr>"
    "<tr><td>" + L("canned-food-oem", "缶詰・瓶詰のOEM") + "</td><td>缶か瓶か、標準の容器を使えるか</td></tr>"
    "<tr><td>" + L("jelly-oem", "ゼリーのOEM") + "</td><td>常温か冷蔵か、既製カップか専用包材か</td></tr>"
    "<tr><td>" + L("bread-oem", "パンのOEM") + "・" + L("ice-cream-oem", "アイスのOEM") + "</td><td>日持ちの短さと冷凍での配送</td></tr>"
    "<tr><td>" + L("ramen-oem", "ラーメン・麺のOEM") + "</td><td>生麺・乾麺・冷凍麺、スープを付けるか</td></tr>"
    "<tr><td>" + L("tea-oem", "お茶のOEM") + "・" + L("drink-oem", "ドリンクのOEM") + "・" + L("coffee-oem", "コーヒーのOEM") + "</td><td>茶葉・ティーバッグか、清涼飲料水の許可と容器</td></tr>"
    "<tr><td>" + L("restaurant-product-oem", "お店の味を商品にする") + "</td><td>レシピを持ち込むか、工場の配合を使うか</td></tr>"
    "</table></div>"
    '<p>許可の区分は' + L("food-oem-license", "食品OEMの許可と表示") + '、地域で探すなら<a href="/factory/food-oem/">食品OEMの会社を地域から探す</a>へ。</p>')
FOOD_DROP = ("タレ・ソース・ドレッシングを小ロットで作るには",)
FOOD_DROP_FAQ = ("お店のタレやドレッシングを小ロットで商品にできますか？",)

# 同じ分野のくわしい記事どうしをつなぐ（くわしい記事への内部リンクが4〜8本しかなく、総合記事に47本集まっていた）
CLUSTERS = {
    "食品・飲み物": ["seasoning-oem", "sweets-oem-small-lot", "frozen-food-oem", "retort-curry-oem", "canned-food-oem", "jelly-oem",
                 "bread-oem", "ice-cream-oem", "ramen-oem", "restaurant-product-oem", "tea-oem", "drink-oem", "coffee-oem",
                 "aojiru-oem", "protein-oem", "pet-food-oem", "food-oem-small-lot", "food-oem-license"],
    "化粧品・日用品": ["face-mask-oem", "hair-oil-oem", "hand-cream-oem", "skincare-oem", "lotion-oem", "shampoo-oem", "bath-salt-oem",
                 "soap-oem", "perfume-oem", "nail-oem", "toothpaste-oem", "detergent-oem", "aroma-candle-oem",
                 "cosmetics-oem-small-lot", "cosmetics-oem-license", "maker-seller-label", "salon-original-cosmetics"],
    "服・バッグ": ["tshirt-oem", "hoodie-oem", "shirt-oem", "socks-oem", "towel-oem", "underwear-oem", "swimwear-oem-small-lot",
              "sportswear-oem", "knit-oem", "uniform-custom", "dog-clothes-oem", "bag-oem", "cap-oem", "shoes-oem-small-lot",
              "leather-goods-oem", "apparel-oem-small-lot"],
    "グッズ・雑貨": ["zakka-oem", "stationery-oem", "ceramics-oem", "plush-toy-small-lot", "novelty-small-lot", "furniture-oem",
               "sunglasses-oem", "accessory-oem", "souvenir-oem", "outdoor-goods-oem", "pet-goods-oem", "goods-small-lot",
               "store-original-goods"],
    "加工・試作": ["laser-cutting-request", "sheet-metal-quote", "sheet-metal-prototype", "cnc-machining-small-lot",
              "injection-molding-small-lot", "resin-prototype", "vacuum-casting", "3d-print-cost", "3d-print-request",
              "metal-3d-print", "pcb-prototype", "iot-development", "meviy-guide", "dmm-make-guide", "emidas-guide",
              "prototype-service-comparison", "prototype-cost"],
}


def short(h1):
    return h1.split("：")[0].split("｜")[0]


def apply9(by):
    a = by["food-oem-small-lot"]
    secs = [s for s in a["sections"] if s[0] not in FOOD_DROP]
    i = next(n for n, s in enumerate(secs) if s[0].startswith("品目別の見積例"))
    secs[i] = FOOD_HUB
    a["sections"] = secs
    a["faq"] = [f for f in a.get("faq", []) if f[0] not in FOOD_DROP_FAQ]
    for slug in ("food-oem-small-lot", "seasoning-oem", "frozen-food-oem", "face-mask-oem"):
        by[slug]["updated"] = UPDATED9
    for name, slugs in CLUSTERS.items():
        have = [x for x in slugs if x in by]
        for s in have:
            by[s]["cluster"] = (name, [(x, short(by[x]["h1"])) for x in have if x != s])


def apply(articles):
    by = {a["slug"]: a for a in articles}
    for slug, (t, d) in META.items():
        by[slug]["title"] = t
        by[slug]["desc"] = d
    for slug, x in MORE + MORE8:
        a = by[slug]
        secs = a["sections"]
        i = next((n for n, s in enumerate(secs) if s[0].startswith(x["after"])), len(secs) - 1)
        secs.insert(i + 1, x["sec"])
        a["faq"] = list(a.get("faq", [])) + [x["faq"]]
        a["updated"] = UPDATED8 if (slug, x) in MORE8 else UPDATED
    for slug, new in LINKS:
        if slug in by and new in by:
            rel = list(by[slug].get("related", []))
            if new not in rel:
                by[slug]["related"] = [new] + rel
    apply9(by)
