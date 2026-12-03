# AIどうしの引き継ぎメモ

どのAI（Claude・ChatGPT・Codex・Gemini・Muse）も、作業の終わりにいちばん上へ1行足します。新しいものが上。
形：`日付 / AI / やったこと / PR / 残り・次の人へ`

- 2026-12-04 / Claude / 全カード：公式サイト8,080社を Nori の Mac で読み、原文を自動で抜き出して6,623社に追加（tools/sitecrawl.py、並べ方は変えない）、gBizINFO 6種類で国の公開データ（data/rec）を約1.9万社に / このPR / 読めなかった576社、詳細の作れる品目（it）は自動では取っていない
- 2026-12-03 / Claude / 会社1社の「詳しく見る」（全項目・見積で確かめる点・国の公開データ data/rec・口コミ・出典）、公式サイトで確認済みなのに詳細が空だった72社を公式サイトから収集（詳細あり 667→739社）、/factory/ の行に品目・設備など / このPR / 公式サイトのない gov のみの会社は増やせない。gBizINFO の設立・資本金・認定・特許は Nori の Mac で API を回せば足せる
- 2026-12-03 / Claude / 検索2ページ目の記事を検索語で育てる（tools/boost.py）、トップのフッターに10本へ直リンク / このPR / 被リンク（shiokonbu.com の他サイトから）はNoriさんの判断待ち。12/14に表示回数を見直す
- 2026-12-01 / Claude / 工場への依頼を KATACHI からすぐメールで送り、工場が「受ける」を選んだときだけ依頼者の連絡先を送る（backend/forms.gs の mailDeliver_・offerShare_） / このPR / 受付の貼り直し・デプロイと、プロパティ MAIL_SENDER_ADDR（送信者の住所）・MAIL_FROM（専用アドレス）の設定が要る
- 2026-12-01 / Claude / 最初の画面を選択式に（自由記述はベータのタブ）。表は tools/pick.py、テスト tools/tests/pick_cases.js / このPR / 品目は利用の多いものから増やす
- 2026-11-30 / Claude / 工場を13カテゴリに分け、カテゴリごとにカードの項目を定義（#factories、②のカードにも項目を足す） / このPR / 能力DB（profiles.jsonl）を増やすと「見積で確認」が減る
- 2026-11-22 / Claude / どのAIでも同じ作業ができるように docs/ai/ と GEMINI.md を用意 / このPR / —
