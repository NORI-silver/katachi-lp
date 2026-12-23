# AIどうしの引き継ぎメモ

どのAI（Claude・ChatGPT・Codex・Gemini・Muse）も、作業の終わりにいちばん上へ1行足します。新しいものが上。
- 2026-12-20 / Claude（道・形） / 記事→トップの入口：ガイド記事の本文の途中に入口（見出し4つ以上の記事）、スマホで読み進めると下に固定の「◯◯の会社をさがす」（要点の下の入口が消えてから、最後の入口が見えるまで）。site_cta の place に mid/bar / このPR / 2週間後に site_cta の place 別の数で効いたほうを残す
- 2026-12-16 / Claude / SEO第8弾：新記事8本（ロット生産とは・アイデアの商品化・アイス・パン・ラーメン・中国のOEM工場・犬服・下着、tools/guides_b8_*.py）、順位の低い語に答える章2本（tools/meta_boost.py MORE8） / このPR / 12/29ごろ第7弾と合わせてSearch Consoleで確認
- 2026-12-15 / Claude / SEO第7弾：表示が多くクリックの少ない17記事の title・description を検索語に合わせて直す（tools/meta_boost.py）、3記事に検索語の章、新記事7本（tools/guides_b7_*.py） / このPR / 2026-12-29ごろSearch Consoleでクリック率を確かめる
- 2026-12-14 / Claude / 工場へのメールを送信者の住所（MAIL_SENDER_ADDR）なしでも送る（Nori 12-14 の判断）。住所が入っていれば末尾に載せる / このPR / 受付の貼り直しと新しいバージョンのデプロイ
- 2026-12-14 / Claude / 届いた依頼3件が工場に届かず止まっていた（送り先未選択・MAIL_SENDER_ADDR 未設定）。受付に deliverTo（運営者が送り先を決めて送る・依頼者に知らせる）と remindPending（毎朝9時、止まっている依頼を運営者に知らせる、setupRemind）を追加。衣類の依頼で「ボタン」「量産」から金型・EMSの会社が★に出る読み違いを修正 / このPR / 受付の貼り直しと setupRemind の実行、MAIL_SENDER_ADDR（Nori さんの判断）
形：`日付 / AI / やったこと / PR / 残り・次の人へ`
- 2026-12-07 / ChatGPT（形） / 完成品・一括製作・設計の会社を並行で選べるよう修正。選択数、同意を除外した受付対象数、受付後の社数を表示 / chatgpt/multi-rfq-20261207 / 実送信・メール自動配信の設定・会社順位は変更なし。
- 2026-12-07 / ChatGPT（形） / 確認の最初に依頼先と内容、添付と任意欄は折りたたみ。受付番号が返った時だけ完了画面を表示 / chatgpt/rfq-review-receipt-20261207 / Apps Script・会社選定・配信ルールは変更なし。実依頼を使わず確認。
- 2026-12-05 / ChatGPT（道） / GSC 11/4〜12/1の検索実績から既存OEMガイド5本を改修。4品目に見積記入例と地域別工場一覧へのリンク、食品OEMの総合記事に品目別の入口を追加。URL・会社データ・受付は変更なし / chatgpt/oem-search-intent-20261205 / 公開後14日以降に対象URLの表示・クリックと見積導線を確認

- 2026-12-04 / Claude（道） / SEO第4弾：新記事16本（tools/guides_b4_*.py、5担当で並行執筆→出典・表現を点検）、過去記事52本に企業DBの会社数の章（tools/db_section.py） / claude/seo-batch4 / 12/14 に Search Console で表示・順位を確認
- 2026-12-04 / Claude（道・形） / 依頼までの離脱を測る：GA4に funnel_top→start→list→form→sent と記事の入口クリック site_cta を追加。記事の要点の下にも入口、記事の品目の種類を選んだ状態でトップを開く（?cat=）、トップに「無料・会員登録なし・図面なしでOK」 / このPR / 1〜2週間後に GA4 で段階ごとの数を見て、いちばん落ちる段階を直す
- 2026-12-04 / Claude / 全カード：公式サイト8,080社を Nori の Mac で読み、原文を自動で抜き出して6,623社に追加（tools/sitecrawl.py、並べ方は変えない）、gBizINFO 6種類で国の公開データ（data/rec）を約1.9万社に / このPR / 読めなかった576社、詳細の作れる品目（it）は自動では取っていない
- 2026-12-03 / Claude（道） / SEO第3弾：OEM契約書・受託加工とは・町工場が受注を増やす方法の3本、品目の記事40本に「工場側の事情」 / claude/seo-batch3 / 12/14 に Search Console で表示・順位を確認
- 2026-12-03 / Claude（道） / SEO第2弾：新記事5本（靴下・タオル・コーヒー・ペットフード・洗剤のOEM）、過去記事12本に検索語の章 / claude/seo-batch2 / 第3弾（料金の相場・初めての人のコツ・工場側の事情・個人と法人）を続ける
- 2026-12-03 / Claude（道） / キーワードプランナーで新記事4本（香水・フェイスマスク・キャンドル/アロマ・調味料のOEM）、過去記事5本改題・6本に章を追加 / claude/seo-new-oem-articles / 12/14 に Search Console で表示・順位を確認
- 2026-12-03 / Claude / 会社1社の「詳しく見る」（全項目・見積で確かめる点・国の公開データ data/rec・口コミ・出典）、公式サイトで確認済みなのに詳細が空だった72社を公式サイトから収集（詳細あり 667→739社）、/factory/ の行に品目・設備など / このPR / 公式サイトのない gov のみの会社は増やせない。gBizINFO の設立・資本金・認定・特許は Nori の Mac で API を回せば足せる
- 2026-12-03 / Claude / 検索2ページ目の記事を検索語で育てる（tools/boost.py）、トップのフッターに10本へ直リンク / このPR / 被リンク（shiokonbu.com の他サイトから）はNoriさんの判断待ち。12/14に表示回数を見直す
- 2026-12-01 / Claude / 工場への依頼を KATACHI からすぐメールで送り、工場が「受ける」を選んだときだけ依頼者の連絡先を送る（backend/forms.gs の mailDeliver_・offerShare_） / このPR / 受付の貼り直し・デプロイと、プロパティ MAIL_SENDER_ADDR（送信者の住所）・MAIL_FROM（専用アドレス）の設定が要る
- 2026-12-01 / Claude / 最初の画面を選択式に（自由記述はベータのタブ）。表は tools/pick.py、テスト tools/tests/pick_cases.js / このPR / 品目は利用の多いものから増やす
- 2026-11-30 / Claude / 工場を13カテゴリに分け、カテゴリごとにカードの項目を定義（#factories、②のカードにも項目を足す） / このPR / 能力DB（profiles.jsonl）を増やすと「見積で確認」が減る
- 2026-11-22 / Claude / どのAIでも同じ作業ができるように docs/ai/ と GEMINI.md を用意 / このPR / —
- 2026-12-06 / Instinct / 類似サービス（AnyLot・Fuji Up・OEM JAPAN・産地OEMナビ・YOUTOWN・ミスミ・CADDi・Mitsuri）と比べて足りない記事2本を追加 / このPR / 残り：問い合わせ文面ジェネレータ・仕様書ビルダー・靴/水着ガイド・扱わない分野の明記

- /tool/spec-builder/ は tools/spec_tool.py が作る（seo_pages.py から呼ぶ）。項目は data/fspec.json が元。

- /scope/ は tools/scope_page.py が作る。利用規約第6条を変えたら一緒に直す。

- 靴のOEMガイドは tools/guides_b6_shoes.py。水着・サングラス・ベビー用品の専用ガイドはまだない。

- 水着のOEMガイドは tools/guides_b6_swimwear.py。
- 2026-12-06 / Instinct / 即時見積ツール・見積比較ツール・公開依頼掲示板を追加（Nori 12-06「1」で判断の3件） / このPR / 残り：公開掲載の送り画面へのチェック欄（template.html。index.html の作り直しが要るので運営者の再生成待ち）・サングラス/ベビー用品ガイド・最小ロット特集
- 2026-12-23 / Claude / 申し込みを必ず届ける：受付キーで送り直し・端末に残す、会社ごとの届け方（調べ直し・あとで送る・手で届ける・配信停止）、工場の質問・断りを依頼者へ、factoryMail_ の数量・時期が抜けていたのを直す（docs/request-delivery.md） / このPR / 残り：受付の新バージョンのデプロイと setupDeliver の実行、見積窓口 Gmail の自動転送（Nori）
- 2026-12-23 / Claude / 工場からのメールの返信を受付が「工場からの返信」タブに記録（collectReplies、見積窓口→運営者のGmailへの転送が前提） / このPR / 残り：Noriが見積窓口のGmailで転送を設定
- 2026-12-23 / Claude / フォームしかない会社に受付が問い合わせフォームから自動で届ける（formDeliver_、完了の表示を確かめて記録、画像認証・必須の欄を埋められない・営業お断りは「届けられない」→依頼者に送り直しの案内） / このPR / 残り：受付のデプロイ、formDryRun で埋められる割合を確認、KATACHIの電話番号（MAIL_SENDER_TEL）を入れるとフォームの約8割に送れる
