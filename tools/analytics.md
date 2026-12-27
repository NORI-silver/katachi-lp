# KATACHI サイトの GA4 計測

## 有効にする方法
`template.html`（= v2.html）の `GA_IDS` に測定IDを入れて再生成するだけ。
- ペットサイト（pet.shiokonbu.com）と同じく「サイト専用プロパティ」と「総合プロパティ」の両方に送れる（配列に2つ入れる）。総合側は hostName でサイトを絞る運用。
- claude.ai の試作版では外部スクリプトが読み込めないため、GA には届かない（`window.dataLayer` に積むだけ）。本番ドメインに置いたときに初めて送信される。
- ページビューは手動送信（`send_page_view:false`）。トップ `/` と結果 `/result` を仮想ページとして送る。
- デバッグ: ブラウザで `localStorage.setItem('katachi-ga-debug','1')` を実行すると、送ったイベントがコンソールに出る。

## 依頼までの流れ（目標到達プロセス、2026-12-04）
1回の訪問（タブ）につき各1回。GA4 の「探索 → 目標到達プロセス」で、この順に5つのイベントを並べると離脱が見える。共通パラメータ `entry`（来たところ：search/ai/guide/idea/factory/site/direct/other）、`via`（その段階に入ったイベント名）。

| イベント | 段階 | いつ |
|---|---|---|
| funnel_top | ① トップを見た | トップ（/）の表示 |
| funnel_start | ② 始めた | 選択式で1問答えた・文章を書き始めた・例や作例を押した・添付した・工場のカテゴリを選んだ・「この内容で会社を探す」 |
| funnel_list | ③ 候補を見た | 会社を選ぶ画面（/companies・/pick）の表示 |
| funnel_form | ④ 送る画面を開いた | 見積依頼・相談の画面（open_inquiry） |
| funnel_sent | ⑤ 送った | 見積依頼・相談の送信が受付に届いた（generate_lead の sent が true） |

記事などのページ（`tools/site_common.py`）からは `site_cta`（page_type：guide/idea/factory/other、place：top（要点の下）/mid（本文の途中）/bar（スマホで読み進めると下に出るボタン）/end/header/footer/crumb/text、cat：set/none）。ガイドから `?cat=<種類>` で来ると、選択式で種類を選んだ状態から始まり `cat_from_page`（category）が出る。記事の種類の対応は `tools/seo_pages.py` の `PICK_CAT`。

## イベント一覧（ペットサイトと同じ snake_case の命名）
共通パラメータ: `site_lang`（ja/en/zh）、`dataset`（real/demo）

| イベント | いつ | 主なパラメータ | キーイベント候補 |
|---|---|---|---|
| page_view | トップ・結果の表示 | page_path, page_title | |
| form_input_start | 入力欄に最初に文字を入れた | form | |
| input_tab | 最初の画面で「選んで伝える／文章で書く（ベータ）」を切り替えた | tab（pick/free） | |
| pick_step | 選択式で1問答えた | step（cat/item/qty…）, value（種類のときだけ。種類のキー）, own（ほかのものに書いた） | 書いた中身は送らない |
| pick_edit | 選択式の答えを選び直した | step | |
| form_cta | 「チームを組む」を押した | form（idea＝はじめる／design＝設計の相談先を見る／pick＝選択式で「この内容で会社を探す」。pick のときは category・own・steps も）, quantity, files, chars | ○ |
| form_error | 空のまま送信しようとした | reason | |
| example_click | 例のボタン | example | |
| idea_jump | 「思いつかないときは、業種から選ぶ」 | | |
| factory_list_open | トップの「工場をカテゴリで見る」 | | |
| factory_category | 工場のカテゴリを選んだ（#factories） | category | |
| idea_industry | 作例の業種を切り替え | industry | |
| idea_click | 作例の「この内容で探す」 | idea, industry, picked_from | |
| idea_edit | 作例の「書き換えてから探す」 | idea, industry, place（card / page） | |
| idea_more | 作例の「詳しく見る」 | idea | |
| idea_from_page | 作例のページからトップに来た | idea, edit | |
| filter_company | 絞り込み・並べ替えを変えた | filter, active_filters | |
| sort_company | 候補の会社を料金・品質・納期で並べ替えた | sort（rec/price/qual/lead）, source | |
| choose_plan | 「一社にまとめる案」「組み合わせる案」「両方」を選んだ | plan（one/combo/both/none）, companies | 届け先の都道府県は送らない（filter=deliver_to だけ） |
| select_quantity | 試作/小ロット/量産 | quantity | |
| import_design | AI設計の取り込み | file_kind, file_ext / source | |
| view_team | 結果（チーム）を表示 | scenario, steps, companies, gaps | |
| select_plan | チーム案を切り替え | plan | |
| open_step | 工程を開いた | step_id | |
| swap_company | 担当会社を入れ替え | step_id, company_level, overseas | |
| design_type | ③「まず設計」で相談先の種類を変えた | type（fab/prod/elec/id/pattern/free/pub）, rec（★の種類か） | |
| design_link | ③「まず設計」で探す場所（ココナラ・公設試など）を開いた | type | 届け先の都道府県は送らない |
| design_site | ③「まず設計」で会社の公式サイトを開いた | なし | 社名は送らない |
| select_tab | 表で比べる/作り方 | tab | |
| demo_toggle | 見積後の画面の切替 | on | |
| view_partners | 会社の詳細を開いた | company_level, overseas | |
| view_company | カードの「詳しく見る」で会社1社の詳しい情報を開いた | company_level, overseas, items（書いてある項目の数）, from（画面） | |
| save_company | 会社のカードの♡で保存した・外した（保存はこの端末だけ） | on（1＝保存・0＝外す）, saved（保存している社数）, from（画面） | 会社名は送らない |
| filter_apply | スマホの絞り込みの画面で「結果を表示」を押した | source, filters（選んだ数）, companies（件数） | |
| view_public_records | 会社の詳細で国の公開データ（gBizINFO）が出た | kinds（記録のある種類の数） | |
| official_site | 出典・公式サイトのリンク | link_domain | |
| header_cta | 下部の相談/見積ボタン | cta, place | |
| open_inquiry | 見積依頼・相談の画面を開いた | type (rfq/consult), companies | |
| translate_preview | 依頼書の翻訳を確認 | | |
| generate_lead | 見積依頼・相談を送信 | type, companies, quantity, files, requester, optional_filled/optional_total, nda, overseas_ok | ◎（最重要） |
| add_photo | 「写真・動画を追加」でファイルを選んだ（トップ・選んで探す・結果・見積画面） | files（件数だけ） | |
| upload_files | 見積依頼・相談と一緒にファイルを送り終えた | files, sent, failed, skipped, mb（件数と大きさだけ。ファイル名は送らない） | |
| ai_prompt_copy | 「写真・動画を、お使いのAIで仕様メモにする」の指示文をコピー | ok | |
| ai_prompt_open | 同じ欄から ChatGPT/Claude/Gemini を開いた | ai | |
| ai_consult_open | 文章入力の結果画面で「ChatGPTで相談」「Claudeで相談」を押した | ai, steps, short（URLに入りきらず全文をコピーだけで渡した） | |
| ai_consult_copy | 同じ欄の「質問文をコピー」 | ok | |
| ai_answer_paste | AIの回答を貼って「読み直す」 | chars（文字数だけ） | |
| concept_show | 文章入力の結果画面に「製品イメージ案」が出た | concept（種類のID。例 slope_mower） | |
| concept_direction | 製品イメージ案の「方向性」を選んだ・外した | concept, direction（0始まり、外したら -1） | |
| concept_chat | 製品イメージ案の「相談しながら詰める」で答えた・とばした・やり直した | q（質問のID）, how（option/free/skip/reset）。答えの中身は送らない | |
| lai_available | パソコンのChromeに内蔵AI（Prompt API）があった（1回だけ） | state（available/downloadable/downloading） | 内蔵AIがない端末では送らない |
| lai_ready | 内蔵AIの準備ができた | sec（かかった秒数）, state | |
| lai_send | 「内蔵AIと話す」でメッセージを送った | turn（何回目か） | 文章の中身は送らない。会話は端末の中だけで処理される |
| lai_error | 内蔵AIが答えられなかった | kind（エラーの種類名） | |
| lai_reset | 内蔵AIとの会話をやり直した | なし | |
| concept_3d | 製品イメージ案の3Dを回した・拡大縮小した・向きを戻した・3D／寸法図を切り替えた（1つの表示につき各1回） | action（rotate/zoom/reset/tab_3d/tab_fig）, kind（図の種類） | |
| concept_kind | AIの回答から別の種類とも読めたとき、「この種類に切り替える」「元の種類に戻す」を押した | concept（案のID）, switched（切り替えたか） | |
| spec_paste | AIの回答を貼ったとき、最後のJSON（決まった項目）を読めたか | json（true/false） | |
| spec_lookup | 長い仕様文で、受付に保存済みの整理結果があったか（SPECDB が true のときだけ） | hit | |
| spec_ai_hint | 製品イメージ案の「AIで項目に整理する」を押した | なし | |
| concept_ai | 「この案をもとにAIで詰める」を押した | concept | |
| blocked_alt | 扱わない分野（酒類）のとき「ラベル・化粧箱」「グラス・ノベルティ」の入口を押した | alt | |
| lang_change | 言語切替 | from, to | |
| view_estimate | 概算の目安を表示（タブ・選択式・文章入力） | scenario | |
| estimate_qty | 概算の数量を変えた | qty_bucket (1-10/11-100/101-1000/1001+) | |

ペットサイトはキーイベントが0件のまま（2026-11-11時点のGA4レポート）。KATACHIでは最初から `generate_lead` をキーイベントに設定することを推奨。

## 提携の申込み（/partner/）
- `offer_view`：工場が打診のページ（/reply/）を開いて依頼が読めたとき。`answered`（前に答えたことがあるか）。
- `offer_reply`：工場が返事を送れたとき。`answer`（accept／question／decline）。会社名・依頼の中身・鍵は送らない（page_location から ?k= を外す）。
- `partner_submit`：工場・開発企業の提携申込みを送れたとき。`completeness`（掲載の充実度 %）、`files`（写真・証明書の数）。会社名などの中身は送らない。
| step_next | 「2 イメージを確かめる」から「3 会社を選ぶ」へ進んだ | to（3）, concept（製品イメージ案の種類ID） | |
| step_back | 上の進み具合から前のステップに戻った | to（1〜3） | |
| fold_open | 畳んだ補助の欄を開いた | fold（cfeat/cvar/cchat/ai/flt/all/est/reg） | |
| page_view | 4ステップの画面 | /match＝2 イメージを確かめる、/companies＝3 会社を選ぶ | |
| tune_mode | ②の「この案を、相談して詰める」で相談のしかたを切り替えた | mode（q/ai/human） | |
| tune_human | ②から「担当者・工場に相談する」を開いた | なし | |
| ai_return | 外部のAIを開いたあと、このページに戻ってきた（貼る場所を開く） | ai | |
| review_link | 口コミ欄の「Googleマップで開く ↗」を押した | site（google_maps）, place（place）。会社名は送らない | |
| open_reviews | 会社の「Googleの口コミを見る」を開いた | place（recommend/list）。会社名は送らない | |
| reviews_result | 口コミの取り寄せ結果 | place, result（shown/none/notfound/off/limit/busy/net/unavailable） | |
| choose_plan | （追記）おすすめに戻す・担当者に任せる | plan（rec/staff） | |
| ref_open | トップの「既製品をもとに作る」を開いた・閉じた | open | |
| ref_product | 既製品をもとにした依頼で「はじめる」を押した | changes（変える点の数）, has_url, host（参考URLのドメインだけ） | URLの全体や商品名は送らない |
| rfq_fs_answer | 見積依頼のフォームで「見積に要ること」の項目を選んだ | item（項目のキー。例 scope・docs・fabric） | 選んだ値は送らない |
| ref_peek | 入れたURLのページを受付が読み取った結果 | result（ok／失敗の種類）, host（ドメインだけ） | URLの全体・読み取った文字は送らない |
| fspec_answer | 工場向け仕様書の質問に答えて「答えを反映する」を押した | answered（答えた数） | 答えの中身は送らない |
| fspec_copy | 工場向け仕様書を「テキストをコピー」した | ok | |
| fspec_print | 工場向け仕様書を「印刷・PDFで保存」した | なし | |
| fspec_draft | 設計の下書き（STL・寸法図SVG）を保存した | kind（stl/svg） | |
| fspec_jplatpat | 既製品をもとにした依頼で「J-PlatPatで調べる」を押した | なし | |
| fspec_giteki | 工場向け仕様書で技適を調べた | via（api/site）, result（hit/none/error） | 型式は送らない |
| fspec_parts | 工場向け仕様書で部品の参考価格（DigiKey）を調べた | result（hit/none/エラーの種類） | 部品名は送らない |
| shape_edit | イメージ図を直した（指示の文・数値・切り替え・仕様書から） | how、ok | 指示の文は送らない |
| shape_request | 図に描けない要望を仕様書に入れた | n（件数） | 要望の文は送らない |
| attach_draft | 見積の依頼に3D・寸法図・仕様書を添付するかを切り替えた | on | |
| ai_shape_go | 「ChatGPT／Claude／Geminiで直す」を押した | ai | 質問文は送らない |
| ai_shape_back | AIの「KATACHIで開く」リンクか貼り付けで戻った | ok、via（link/paste）、skip、reason | 中身は送らない |
| mail_offer | 見積の依頼で「メールですぐ届ける」が出た | companies（届けられる社数）, of（送り先の社数） | 会社名は送らない |
| similar_shown | 送る画面で「似た会社にも一緒に問い合わせ」が出た | companies（おすすめの社数）, selected（もとの送り先の社数） | 会社名は送らない |
| similar_toggle | 似た会社のおすすめを選んだ・外した | on（1＝選んだ、0＝外した） | 会社名は送らない |
| mail_toggle | 「メールですぐ届ける」を切り替えた | on | |
| mail_preview | 「会社に届くメールを見る」を開いた | なし | |
| mail_request | メールで届ける会社つきで依頼を送った | companies, of | |
| mail_send | 確認メールの「◯社にメールで送る」から開いた | sent, skipped, again / error | 会社名は送らない |
| offer_stop | 工場が打診ページで「今後のメールを止める」を押した | なし | |

## 送らないもの
入力文・会社名・ファイル名などの中身は送らない（個人情報や未公開アイデアを含みうるため）。種類・件数・文字数だけを送る。
| plan_question | ③の「おすすめを確かめる質問」に答えた | question（fit/docs） | 答えの中身は送らない |
| agent_referral | AIエージェント（KATACHI API の katachi_url）から ?q= で来た | from（claude / chatgpt / gemini など） | 入力文は送らない |
