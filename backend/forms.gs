/**
 * KATACHI（katachi.shiokonbu.com）の「見積の依頼」と「相談」の受付（Google Apps Script）
 *
 * 流れ（提携の申込み type:'partner' は「提携申込」タブへ。下の partner_ を参照）
 *   1. サイトのフォーム → doPost で、スプレッドシート「KATACHI 受付」の「受付」タブに1行追加
 *   2. 運営者に「新しい受付」のメール
 *   3. 依頼した人に「受け付けました」のメール（受付番号つき）
 *   会社への打診は、担当者が内容を確認してから手で行う。公開メールのわかる国内の会社には、依頼者が確認メールのボタンを押すとメールで届く（下の「見積の依頼を工場へメールで届ける」）。
 *
 * 置き方（はじめの1回だけ）
 *   script.google.com → 新しいプロジェクト（名前は「KATACHI 受付」）→ このファイルの中身を貼って保存
 *   → 関数 setup を選んで「実行」（権限の確認が出たら許可）→ スプレッドシートが作られる
 *   → デプロイ → 新しいデプロイ → 種類「ウェブアプリ」・実行ユーザー「自分」・アクセスできるユーザー「全員」
 *   → 出てきた URL（https://script.google.com/macros/s/〇〇/exec）をサイト担当に渡す
 *
 * 公開リポジトリに置くので、メールアドレスやシートIDはここに書かない（スクリプトのプロパティに入る）。
 */
var CONFIG = {
  SERVICE_NAME: 'KATACHI',
  SITE_URL: 'https://katachi.shiokonbu.com/',
  // 運営者のメール。空なら、このスクリプトを動かしている Google アカウント
  ADMIN_EMAIL: '',
  // 1日に受け付ける上限（いたずら対策）
  DAILY_LIMIT: 200,
  // 写真・動画などのアップロード（受付番号ごとに Google ドライブの非公開フォルダへ保存）
  UPLOAD_MAX_FILES: 20,             // 1件の依頼で送れるファイルの数
  UPLOAD_MAX_BYTES: 300 * 1048576,  // 1件の依頼で送れる合計（300MB）
  UPLOAD_FILE_MAX: 200 * 1048576,   // 1ファイルの上限（200MB、動画を想定）
  UPLOAD_FOLDER_NAME: 'KATACHI 受付ファイル',
  // 入力ログ（文章で書く・選んで探す）の1日の上限
  LOG_DAILY_LIMIT: 3000,
  // Googleの口コミ（Places API。ペットサイトと同じ方式）。スクリプトのプロパティ PLACES_API_KEY が無ければ動かず、サイトはGoogleマップへのリンクだけ出す
  REVIEW_MONTHLY_LIMIT: 900,        // 1か月に口コミを取り寄せる回数（無料の範囲 1,000回に収める。超えたら月末までリンクだけ）
  REVIEW_SEARCH_MONTHLY_LIMIT: 900, // 1か月に場所を探す回数（場所IDは覚えるので、同じ会社は2回目から探さない）
  PEEK_DAILY_LIMIT: 500,            // 参考品ページの読み取り：1日の上限
  GITEKI_DAILY_LIMIT: 500,
  PARTS_DAILY_LIMIT: 800,           // 部品の参考価格（DigiKey Product Information v4、無料枠は1日1,000回）：1日の上限          // 技適の検索（総務省 Web-API）：1日の上限
  SPEC_DAILY_LIMIT: 500,            // 仕様の整理結果の保存・読み出し：1日の上限（いたずら対策）
  SPEC_MAX_CHARS: 20000,            // 依頼文の文字数の上限
  REVIEW_DAILY_LIMIT: 150,          // 1日の上限（いたずら対策）
};

var HEAD = ['受付番号', '受付日時', '種類', '言語', 'メール', '会社名・お名前', '依頼者の区分', '電話', 'つくりたいもの（入力文）',
  '製品の概要', '段階と数量', '希望の時期', '送り先（工程: 会社）', '海外への提供に同意', 'その他の項目', '取り込んだ設計ファイル名', '状態', 'アップロードしたファイル'];

function setup() {
  sheet_();
  uploadRoot_();  // 写真・動画の保存先フォルダ（ここでGoogleドライブの権限の確認が出ます）
  UrlFetchApp.getRequest('https://www.googleapis.com/');  // 大きいファイルの小分け保存に使う権限の確認
  Logger.log('準備できました: ' + SpreadsheetApp.openById(prop_('SHEET_ID')).getUrl());
}

function doPost(e) {
  var out = {ok: false};
  try {
    var p = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (p.type === 'idea') return json_(logIdea_(p));
    if (p.type === 'file') return json_(saveChunk_(p));
    if (p.type === 'partner') return json_(partner_(p));
    if (p.type === 'reviews') return json_(reviews_(p));
    if (p.type === 'peek') return json_(peek_(p));
    if (p.type === 'giteki') return json_(giteki_(p));
    if (p.type === 'parts') return json_(parts_(p));
    if (p.type === 'spec') return json_(spec_(p));
    if (p.type === 'specsave') return json_(specSave_(p));
    if (p.type === 'offer') return json_(offerView_(p));
    if (p.type === 'offerreply') return json_(offerReply_(p));
    if (p.type === 'mailable') return json_(mailable_(p));
    if (p.type === 'rfqsend') return json_(rfqSend_(p));
    if (p.type === 'rfqafter') return json_(rfqAfter_(p));
    if (!limit_()) return json_({ok: false, error: 'busy'});
    if (p.type !== 'rfq' && p.type !== 'consult') return json_({ok: false, error: 'type'});
    var f = {};
    (p.fields || []).forEach(function (x) { if (x && x.id) f[x.id] = String(x.value || '').slice(0, 4000); });
    var email = String(p.type === 'rfq' ? (f['f-mail'] || '') : (p.email || '')).trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json_({ok: false, error: 'email'});
    // 同じ依頼の送り直し（通信が切れて応答だけ届かなかったとき・端末に残した依頼の再送）は、同じ受付番号を返して二重に受け付けない
    var rk = String(p.rk || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 40), dup = rk ? rkFind_(rk) : null;
    if (dup) return json_(dup);
    var id = 'K' + Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyMMdd') + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
    var team = (p.team || []).map(function (t) { return t.step + ': ' + t.company + (t.country && t.country !== 'JP' ? '（' + t.country + '）' : ''); }).join('\n');
    var known = ['f-mail', 'f-org', 'f-name', 'f-who', 'f-tel', 'f-sum', 'f-qty', 'f-due'];
    var other = (p.fields || []).filter(function (x) { return known.indexOf(x.id) < 0; }).map(function (x) { return x.label + ': ' + x.value; });
    if (p.type === 'consult') other = ['相談したいこと: ' + (p.topic || ''), 'いまの状況: ' + (p.body || ''), '相談先: ' + (p.to || []).join('、'), '会社: ' + (p.company || '')].concat((p.fields || []).map(function (x) { return x.label + ': ' + x.value; }));
    if (rk) other.push(RK_MARK + rk);
    var row = [id, new Date(), p.type === 'rfq' ? '見積の依頼' : '相談', p.lang || 'ja', email,
      p.type === 'rfq' ? [f['f-org'], f['f-name']].filter(String).join(' / ') : (p.org || ''),
      f['f-who'] || '', f['f-tel'] || '', String(p.idea || '').slice(0, 4000), f['f-sum'] || '', f['f-qty'] || '', f['f-due'] || '',
      team, p.abroad_ok ? 'はい' : '', other.join('\n').slice(0, 45000), (p.files || []).join('、'), '未対応', openUpload_(id, p.upload)];
    var sh = sheet_();
    sh.appendRow(row.map(safe_));
    if (p.type === 'rfq') { try { slotRequest_(id, p.slot, f); } catch (err) { console.error(err); } }
    out = {ok: true, id: id};
    if (rk) rkSave_(rk, out);  // ここから先で失敗しても、受け付けた依頼は二重にしない
    // 選ばれたどの会社にも必ず届ける（Nori 2026-12-23「申し込みが受け付けられない状態を撲滅」「事業者の連絡先が分からないとかも含めて」）。
    // メールのわかる会社には KATACHI からすぐ送り、ほかは「連絡先の調べ直し」「担当者がフォーム等で届ける」として「メール送信」タブに残す（dlvPlan_）。
    var dv = null, note = '';
    if (p.type === 'rfq' && (p.team || []).length) {
      // 2026-12-27 Nori「工場への依頼のサブミットがめっちゃ時間かかる」：ここでは送り先を「メール送信」タブに入れるだけにして、すぐ受付番号を返す。
      // 工場へのメール・運営者への知らせ・依頼者の確認メールは、サイトがすぐ続けて呼ぶ type:'rfqafter'（rfqAfter_）で送る。呼ばれなくても引き金（rfqAfterRun）と deliverPending が送る
      try { dv = dlvPlan_(id, p.team, email, {mailOff: !!p.mail_off, pii: p.pii_form, defer: true}); } catch (err) { console.error(err); note = '■ 届け方の準備でエラー: ' + String(err).slice(0, 200) + '。deliverTo(\'' + id + '\', [\'会社名\']) で届けてください。'; }
    }
    if (dv) {
      out.dlv = {sent: dv.sent, pending: dv.pending, blocked: dv.blocked};
      try { out.after = afterQueue_(id, dv.key, email, p, f); } catch (err) { console.error(err); }
      if (out.after) { if (rk) rkSave_(rk, out); return json_(out); }
      // 預けられなかったときは、ここで今までどおり送る
      try { mailDeliver_(dv.key); dlvLinks_(dv.key); dv = dlvStatus_(dv.key); out.dlv = {sent: dv.sent, pending: dv.pending, blocked: dv.blocked}; } catch (err) { console.error(err); }
      note = dlvAdminNote_(id, dv); if (rk) rkSave_(rk, out);
    }
    else if (p.type === 'rfq' && !note) note = '送り先が選ばれていません。送り先を決めて deliverTo(\'' + id + '\', [\'会社名\']) を実行してください（依頼者には担当者が選んで届けると伝えています）。';
    try { notifyAdmin_(id, row, sh, note); } catch (err) { console.error(err); }
    try { replyUser_(id, email, p, f, dv ? {names: dv.sent, pend: dv.pending, block: dv.blocked} : null); } catch (err) { console.error(err); }
  } catch (err) {
    console.error(err);
    out = {ok: false, error: 'unavailable'};
  }
  return json_(out);
}

// 「文章で書く」「選んで探す」の入力を「入力ログ」タブに1行ずつ残す（傾向分析用。メールは送らない）
var LOG_HEAD = ['日時', '入口', '言語', '入力文', '数量', '読み取った工程', '工程の数', '候補の社数', '各工程の1位', '扱わない分野', '選択式の内容', '補足', 'ファイルの種類', 'ページ'];
function logIdea_(p) {
  if (!limit_('i', CONFIG.LOG_DAILY_LIMIT)) return {ok: false, error: 'busy'};
  var s = function (v, n) { return String(v == null ? '' : v).slice(0, n || 2000); };
  var list = function (v) { return (v || []).map(String).join('\n').slice(0, 4000); };
  var guided = p.mode === 'guided' ? [p.category, p.process, p.material, p.quantity, p.drawing, p.due, p.region].filter(String).join(' / ') : '';
  var row = [new Date(), p.mode === 'guided' ? '選んで探す' : '文章で書く', s(p.lang, 5), s(p.text), s(p.quantity, 40),
    list(p.steps), (p.steps || []).length, Number(p.companies) || '', list(p.top), list(p.notices), guided, s(p.note, 1000),
    (p.file_kinds || []).join('、').slice(0, 200), s(p.page, 200)];
  logSheet_().appendRow(row.map(safe_));
  return {ok: true};
}

function logSheet_() {
  var ss = sheet_().getParent();
  var sh = ss.getSheetByName('入力ログ');
  if (!sh) {
    sh = ss.insertSheet('入力ログ');
    sh.appendRow(LOG_HEAD);
    sh.setFrozenRows(1);
  }
  return sh;
}

function doGet() { return json_({ok: true, service: CONFIG.SERVICE_NAME}); }

function notifyAdmin_(id, row, sh, extra) {
  var to = CONFIG.ADMIN_EMAIL || Session.getEffectiveUser().getEmail();
  var body = HEAD.map(function (h, i) { return '■ ' + h + '\n' + (row[i] instanceof Date ? Utilities.formatDate(row[i], 'Asia/Tokyo', 'yyyy-MM-dd HH:mm') : row[i]); }).join('\n\n');
  MailApp.sendEmail({to: to, subject: '[KATACHI] 新しい' + row[2] + ' ' + id, body: (extra ? '■ ' + extra + '\n\n' : '') + body + '\n\n一覧: ' + sh.getParent().getUrl()});
}

// ---------- 依頼した人への自動返信（HTMLメール＋テキスト版） ----------
var MAIL_TEXT = {
  ja: {
    subj_rfq: '【KATACHI】見積の依頼を受け付けました（{id}）', subj_consult: '【KATACHI】ご相談を受け付けました（{id}）',
    title_rfq: '見積の依頼を受け付けました', title_consult: 'ご相談を受け付けました',
    lead: 'KATACHI をご利用いただきありがとうございます。担当者が内容を確認してから、対応できそうな工場・専門家にお声がけします。',
    ref: '受付番号', ref_note: 'お問い合わせの際はこの番号をお知らせください',
    steps_rfq: [['受付', 'いま'], ['内容の確認', '1〜2営業日'], ['工場へ打診', '担当者が連絡'], ['見積が届く', 'ふつう1〜2週間']],
    steps_consult: [['受付', 'いま'], ['内容の確認', '1〜2営業日'], ['専門家・工場へ相談', '担当者が連絡'], ['返事が届く', 'ふつう1週間前後']],
    sum_h: 'お送りいただいた内容', k_sum: '製品の概要', k_idea: 'つくりたいもの', k_qty: '段階と数量', k_due: '希望の時期', k_team: '打診する予定の会社', k_topic: '相談したいこと', k_to: '相談先',
    att_h: '図面・写真・設計データはありますか？', att: 'このメールにそのまま返信して添付してください（合計20MBまで）。手描きのスケッチやスマホの写真でもかまいません。見積の精度が上がります。',
    att_up_h: '送っていただいたファイル', att_up: '{n}件のファイルをお預かりしました。担当者だけが見られる場所に保存し、見積を頼む会社にだけ渡します。あとから足したいファイルは、このメールへの返信で送れます。',
    note: 'まだ発注は決まっていません。見積や返事を見てから、依頼するかどうかをお決めください。工程の整理・会社の検索・見積の依頼は無料です。',
    send_h: '{n}社に KATACHI からメールで送りました', send_t: '{names} に、依頼の要点を KATACHI の見積窓口からお送りしました。あなたのお名前・メール・電話はまだ伝えていません。会社が「受ける」を選んだときだけ、その会社にお伝えし、このメールアドレスにお知らせします。', send_note: 'ほかの会社には、このあと KATACHI が問い合わせフォームなどから届けます。届けたらお知らせします。',
    pend_h: '依頼は KATACHI がお預かりしました', pend_t: '{names} には、このあと KATACHI がメールかお問い合わせフォームからお届けします（まだ届いていません）。届けたら、このアドレスにお知らせします。', block_t: '{names} には KATACHI からお届けできません（受け付けを止めている・営業お断りの表示など）。サイトの候補からほかの会社を選んで、もう一度お送りいただけます。',
    btn: 'KATACHI を開く', foot: 'このメールは KATACHI のフォームから送信された方にお送りしています。お心当たりがない場合は、このメールに返信してお知らせください。'
  },
  en: {
    subj_rfq: '[KATACHI] We received your quote request ({id})', subj_consult: '[KATACHI] We received your consultation request ({id})',
    title_rfq: 'We received your quote request', title_consult: 'We received your consultation request',
    lead: 'Thank you for using KATACHI. Our staff will review what you sent and reach out to factories and experts who can help.',
    ref: 'Reference', ref_note: 'Please quote this number when contacting us',
    steps_rfq: [['Received', 'Now'], ['Review', '1–2 business days'], ['Contact factories', 'By our staff'], ['Quotes arrive', 'Usually 1–2 weeks']],
    steps_consult: [['Received', 'Now'], ['Review', '1–2 business days'], ['Ask experts', 'By our staff'], ['Replies arrive', 'Usually about 1 week']],
    sum_h: 'What you sent', k_sum: 'Product summary', k_idea: 'What you want to make', k_qty: 'Stage and quantity', k_due: 'Desired timing', k_team: 'Companies we plan to contact', k_topic: 'Topic', k_to: 'Ask',
    att_h: 'Do you have drawings, photos or design files?', att: 'Just reply to this email with them attached (up to 20 MB in total). Hand sketches and phone photos are fine, and they make quotes more accurate.',
    att_up_h: 'Files you sent', att_up: 'We received {n} file(s). They are stored where only our staff can see them, and are shared only with the companies we ask for quotes. To add more files later, just reply to this email.',
    note: 'Nothing has been ordered yet. You can decide whether to proceed after seeing the quotes. Organizing the process, searching companies and requesting quotes are free.',
    send_h: 'KATACHI emailed {n} companies', send_t: 'KATACHI sent the key points of your request to {names}. Your name, email and phone number have not been shared. Only when a company chooses to accept do we share them with that company, and we let you know at this address.', send_note: 'For other companies, KATACHI will send it shortly through their inquiry form, etc., and let you know.',
    pend_h: 'KATACHI is holding your request', pend_t: 'For {names}, KATACHI will send it shortly by email or their inquiry form (not sent yet). We will let you know at this address when it is sent.', block_t: 'KATACHI cannot send it to {names} (not accepting requests, etc.). You can pick other companies on the site and send again.',
    btn: 'Open KATACHI', foot: 'You received this email because this address was entered in a KATACHI form. If this was not you, please reply and let us know.'
  },
  zh: {
    subj_rfq: '[KATACHI] 已收到您的报价委托（{id}）', subj_consult: '[KATACHI] 已收到您的咨询（{id}）',
    title_rfq: '已收到您的报价委托', title_consult: '已收到您的咨询',
    lead: '感谢您使用 KATACHI。工作人员确认内容后，会联系合适的工厂和专家。',
    ref: '受理编号', ref_note: '咨询时请告知此编号',
    steps_rfq: [['受理', '现在'], ['确认内容', '1〜2个工作日'], ['联系工厂', '由工作人员联系'], ['收到报价', '通常1〜2周']],
    steps_consult: [['受理', '现在'], ['确认内容', '1〜2个工作日'], ['咨询专家・工厂', '由工作人员联系'], ['收到回复', '通常1周左右']],
    sum_h: '您提交的内容', k_sum: '产品概要', k_idea: '想做的东西', k_qty: '阶段与数量', k_due: '希望时间', k_team: '计划联系的公司', k_topic: '咨询内容', k_to: '咨询对象',
    att_h: '有图纸、照片或设计文件吗？', att: '请直接回复本邮件并附上（合计20MB以内）。手绘草图或手机照片也可以，能让报价更准确。',
    att_up_h: '您发送的文件', att_up: '已收到{n}个文件。文件保存在只有工作人员能查看的位置，只会提供给我们请求报价的公司。之后如需补充文件，请直接回复本邮件。',
    note: '目前尚未下单。看到报价或回复后，再决定是否委托即可。整理工序、搜索公司、委托报价均免费。',
    send_h: 'KATACHI 已通过邮件发送给{n}家公司', send_t: 'KATACHI 已将委托要点发送给 {names}。您的姓名、邮箱和电话尚未告知。只有当公司选择「接单」时，才会告知该公司，并通过此邮箱通知您。', send_note: '其他公司稍后由 KATACHI 通过咨询表单等发送，送达后会通知您。',
    pend_h: 'KATACHI 已受理您的委托', pend_t: '{names}：KATACHI 稍后会通过邮件或咨询表单为您发送（尚未送达）。送达后会通过此邮箱通知您。', block_t: 'KATACHI 无法送达 {names}（已停止接收委托等）。可在网站候选中选择其他公司重新发送。',
    btn: '打开 KATACHI', foot: '您收到此邮件是因为有人在 KATACHI 的表单中填写了此邮箱。如非本人操作，请回复告知我们。'
  }
};

function esc_(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\n/g, '<br>'); }
function clip_(v, n) { v = String(v || '').trim(); return v.length > n ? v.slice(0, n) + '…' : v; }

function replyUser_(id, email, p, f, ms) {
  var mail = buildReplyMail_(id, p, f || {}, ms);
  MailApp.sendEmail({to: email, subject: mail.subject, body: mail.text, htmlBody: mail.html, name: CONFIG.SERVICE_NAME});
}

function buildReplyMail_(id, p, f, ms) {
  var L = MAIL_TEXT[p.lang] || MAIL_TEXT.ja, rfq = p.type !== 'consult';
  var C = {ink: '#0d1424', mute: '#566176', dim: '#8b94a7', line: '#e3e8f1', bg: '#f5f7fb', ice: '#2350c8', tint: '#eef3fd', mint: '#13845b'};
  var FONT = "-apple-system,BlinkMacSystemFont,'Hiragino Sans','Hiragino Kaku Gothic ProN','Noto Sans JP','Yu Gothic','PingFang SC','Microsoft YaHei',Meiryo,sans-serif";
  var subject = (rfq ? L.subj_rfq : L.subj_consult).replace('{id}', id);
  var title = rfq ? L.title_rfq : L.title_consult;
  var steps = rfq ? L.steps_rfq : L.steps_consult;
  var upN = p.upload && Number(p.upload.count) > 0 ? Math.min(Number(p.upload.count), CONFIG.UPLOAD_MAX_FILES) : 0;
  var attH = upN ? L.att_up_h : L.att_h, attT = upN ? L.att_up.replace('{n}', upN) : L.att;

  // 内容のまとめ
  var rows = [];
  if (rfq) {
    if (f['f-sum']) rows.push([L.k_sum, clip_(f['f-sum'], 400)]);
    else if (p.idea) rows.push([L.k_idea, clip_(p.idea, 400)]);
    if (f['f-qty']) rows.push([L.k_qty, clip_(f['f-qty'], 200)]);
    if (f['f-due']) rows.push([L.k_due, clip_(f['f-due'], 200)]);
  } else {
    if (p.topic) rows.push([L.k_topic, clip_(p.topic, 200)]);
    if (p.idea) rows.push([L.k_idea, clip_(p.idea, 400)]);
    if ((p.to || []).length) rows.push([L.k_to, clip_((p.to || []).join(', '), 200)]);
  }
  var team = rfq ? (p.team || []).slice(0, 12) : [];

  // ---- HTML ----
  // 工程の線の形（塗り→実線→破線→点線）はサイトの「確かさ」の表し方と同じ
  var marks = [
    'background:' + C.ice + ';border:2px solid ' + C.ice + ';color:#fff;',
    'background:#fff;border:2px solid ' + C.ice + ';color:' + C.ice + ';',
    'background:#fff;border:2px dashed ' + C.ice + ';color:' + C.ice + ';',
    'background:#fff;border:2px dotted ' + C.dim + ';color:' + C.dim + ';'
  ];
  var stepCells = steps.map(function (s, i) {
    return '<td width="25%" valign="top" style="padding:0 4px;text-align:center;">' +
      '<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td width="30" height="30" style="' + marks[i] + 'border-radius:6px;font:700 13px/26px ' + FONT + ';text-align:center;">' + (i === 0 ? '&#10003;' : (i + 1)) + '</td></tr></table>' +
      '<div style="margin-top:8px;font:700 13px/1.4 ' + FONT + ';color:' + (i === 0 ? C.ice : C.ink) + ';">' + esc_(s[0]) + '</div>' +
      '<div style="margin-top:2px;font:12px/1.4 ' + FONT + ';color:' + C.mute + ';">' + esc_(s[1]) + '</div></td>';
  }).join('');

  var sumRows = rows.map(function (r) {
    return '<tr><td style="padding:10px 0;border-top:1px solid ' + C.line + ';">' +
      '<div style="font:12px/1.4 ' + FONT + ';color:' + C.mute + ';">' + esc_(r[0]) + '</div>' +
      '<div style="margin-top:3px;font:14px/1.7 ' + FONT + ';color:' + C.ink + ';">' + esc_(r[1]) + '</div></td></tr>';
  }).join('');
  if (team.length) {
    sumRows += '<tr><td style="padding:10px 0 2px;border-top:1px solid ' + C.line + ';"><div style="font:12px/1.4 ' + FONT + ';color:' + C.mute + ';">' + esc_(L.k_team) + '</div>' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:6px;">' +
      team.map(function (t) {
        var abroad = t.country && t.country !== 'JP';
        return '<tr><td style="padding:5px 0;font:13px/1.5 ' + FONT + ';color:' + C.ink + ';">' +
          '<span style="display:inline-block;padding:1px 8px;margin-right:8px;border:1px solid ' + C.ice + ';border-radius:4px;color:' + C.ice + ';font-size:12px;">' + esc_(t.step) + '</span>' +
          esc_(t.company) + (abroad ? ' <span style="color:' + C.dim + ';font-size:12px;">(' + esc_(t.country) + ')</span>' : '') + '</td></tr>';
      }).join('') + '</table></td></tr>';
  }
  var summary = sumRows ? '<tr><td style="padding:8px 32px 24px;">' +
    '<div style="font:700 15px/1.4 ' + FONT + ';color:' + C.ink + ';margin-bottom:6px;">' + esc_(L.sum_h) + '</div>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">' + sumRows + '</table></td></tr>' : '';

  // KATACHI からメールで送った会社がある（Nori 2026-12-01：送信はボタンを待たずにすぐ）
  // 届いた会社と、まだの会社（担当者が届ける・調べ直し）、届けられない会社（配信停止）を分けて書く。まだの会社を「送った」とは書かない（2026-12-23）
  var msN = ms && ms.names || [], msP = ms && ms.pend || [], msB = ms && ms.block || [];
  var sendT = ms && (msN.length || msP.length || msB.length) ? {
    h: msN.length ? L.send_h.replace('{n}', msN.length) : L.pend_h,
    t: msN.length ? L.send_t.replace('{names}', msN.join('、')) : L.pend_t.replace('{names}', msP.join('、')),
    note: [msN.length && msP.length ? L.pend_t.replace('{names}', msP.join('、')) : '', msB.length ? L.block_t.replace('{names}', msB.join('、')) : ''].filter(String).join(' ') || (msN.length && !ms.pend ? L.send_note : '')
  } : null;
  var sendBlk = sendT ? '<tr><td style="padding:0 32px 24px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:2px solid ' + C.ice + ';border-radius:10px;"><tr><td style="padding:18px 20px;">' +
    '<div style="font:700 15px/1.5 ' + FONT + ';color:' + C.ink + ';">&#9993; ' + esc_(sendT.h) + '</div>' +
    '<div style="margin-top:6px;font:13.5px/1.75 ' + FONT + ';color:' + C.ink + ';">' + esc_(sendT.t) + '</div>' +
    '<div style="margin-top:10px;font:12px/1.6 ' + FONT + ';color:' + C.mute + ';">' + esc_(sendT.note) + '</div>' +
    '</td></tr></table></td></tr>' : '';

  var logo = '<table role="presentation" cellpadding="0" cellspacing="2" border="0" style="display:inline-table;vertical-align:middle;"><tr>' +
    '<td width="9" height="9" style="background:' + C.ice + ';font-size:0;line-height:0;">&nbsp;</td><td width="7" height="7" style="border:1px solid ' + C.ice + ';font-size:0;line-height:0;">&nbsp;</td></tr><tr>' +
    '<td width="7" height="7" style="border:1px dashed ' + C.ice + ';font-size:0;line-height:0;">&nbsp;</td><td width="9" height="9" style="background:#a7b9e9;font-size:0;line-height:0;">&nbsp;</td></tr></table>';

  var html = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>' + esc_(subject) + '</title></head>' +
    '<body style="margin:0;padding:0;background:' + C.bg + ';">' +
    '<div style="display:none;max-height:0;overflow:hidden;">' + esc_(L.ref + ' ' + id + ' · ' + L.lead) + '</div>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:' + C.bg + ';"><tr><td align="center" style="padding:28px 12px;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">' +
    // ヘッダー
    '<tr><td style="padding:0 8px 16px;">' + logo + '<span style="margin-left:10px;vertical-align:middle;font:800 16px/1 ' + FONT + ';letter-spacing:.18em;color:' + C.ink + ';">KATACHI</span></td></tr>' +
    // カード
    '<tr><td style="background:#fff;border:1px solid ' + C.line + ';border-radius:14px;overflow:hidden;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">' +
    '<tr><td height="4" style="background:' + C.ice + ';font-size:0;line-height:0;">&nbsp;</td></tr>' +
    '<tr><td style="padding:30px 32px 8px;">' +
    '<div style="display:inline-block;padding:3px 10px;border-radius:999px;background:#e7f5ee;color:' + C.mint + ';font:700 12px/1.5 ' + FONT + ';">&#10003; ' + esc_(steps[0][0]) + '</div>' +
    '<h1 style="margin:12px 0 10px;font:800 24px/1.35 ' + FONT + ';color:' + C.ink + ';">' + esc_(title) + '</h1>' +
    '<p style="margin:0;font:14px/1.8 ' + FONT + ';color:' + C.mute + ';">' + esc_(L.lead) + '</p></td></tr>' +
    // 受付番号
    '<tr><td style="padding:18px 32px 6px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:' + C.tint + ';border-radius:10px;"><tr><td style="padding:16px 20px;">' +
    '<div style="font:12px/1.4 ' + FONT + ';color:' + C.mute + ';">' + esc_(L.ref) + '</div>' +
    '<div style="margin-top:4px;font:700 26px/1.2 Menlo,Consolas,\'Courier New\',monospace;letter-spacing:.06em;color:' + C.ice + ';">' + esc_(id) + '</div>' +
    '<div style="margin-top:4px;font:12px/1.4 ' + FONT + ';color:' + C.mute + ';">' + esc_(L.ref_note) + '</div></td></tr></table></td></tr>' +
    // ステップ
    '<tr><td style="padding:22px 28px 26px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>' + stepCells + '</tr></table></td></tr>' +
    summary + sendBlk +
    // 添付のお願い
    '<tr><td style="padding:0 32px 24px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1.5px dashed ' + C.ice + ';border-radius:10px;"><tr><td style="padding:16px 20px;">' +
    '<div style="font:700 14px/1.5 ' + FONT + ';color:' + C.ink + ';">&#128206; ' + esc_(attH) + '</div>' +
    '<div style="margin-top:4px;font:13px/1.7 ' + FONT + ';color:' + C.mute + ';">' + esc_(attT) + '</div></td></tr></table></td></tr>' +
    // 注意とボタン
    '<tr><td style="padding:0 32px 30px;">' +
    '<p style="margin:0 0 20px;font:13px/1.8 ' + FONT + ';color:' + C.mute + ';">' + esc_(L.note) + '</p>' +
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="background:' + C.ice + ';border-radius:8px;">' +
    '<a href="' + CONFIG.SITE_URL + '" style="display:inline-block;padding:12px 26px;font:700 14px/1 ' + FONT + ';color:#fff;text-decoration:none;">' + esc_(L.btn) + ' &rarr;</a></td></tr></table></td></tr>' +
    '</table></td></tr>' +
    // フッター
    '<tr><td style="padding:18px 12px 0;font:11.5px/1.7 ' + FONT + ';color:' + C.dim + ';text-align:center;">' + esc_(L.foot) +
    '<br><a href="' + CONFIG.SITE_URL + '" style="color:' + C.dim + ';">katachi.shiokonbu.com</a> · &copy; KATACHI</td></tr>' +
    '</table></td></tr></table></body></html>';

  // ---- テキスト版（HTMLが表示できないメールソフト向け） ----
  var text = [L.lead, '', L.ref + ': ' + id, '',
    steps.map(function (s, i) { return (i === 0 ? '✓ ' : (i + 1) + '. ') + s[0] + '（' + s[1] + '）'; }).join('\n'), '',
    rows.length || team.length ? '■ ' + L.sum_h : '',
    rows.map(function (r) { return r[0] + ': ' + r[1]; }).join('\n'),
    team.length ? L.k_team + ':\n' + team.map(function (t) { return '  - ' + t.step + ': ' + t.company; }).join('\n') : '', '',
    sendT ? '■ ' + sendT.h + '\n' + sendT.t + '\n' + sendT.note : '', '',
    '■ ' + attH, attT, '', L.note, '', CONFIG.SITE_URL].filter(function (x, i, a) { return !(x === '' && a[i - 1] === ''); }).join('\n');

  return {subject: subject, html: html, text: text};
}

// 見た目の確認用: エディタでこの関数を実行すると、自分宛てに見本（日本語）が届く
function previewReplyMail() {
  var p = {type: 'rfq', lang: 'ja', idea: '犬の首輪に小さなGPSを入れたい',
    team: [{step: '筐体の成形', company: '（見本）樹脂成形の会社', country: 'JP'}, {step: '回路基板', company: '（見本）基板実装の会社', country: 'CN'}]};
  var f = {'f-sum': '小型犬向けのGPS付き首輪。防水で、充電は1週間に1回程度。', 'f-qty': '試作 3個 → 小ロット 300個', 'f-due': '3か月以内に試作'};
  var to = Session.getEffectiveUser().getEmail();
  var mail = buildReplyMail_('K000000-TEST', p, f);
  MailApp.sendEmail({to: to, subject: '[見本] ' + mail.subject, body: mail.text, htmlBody: mail.html, name: CONFIG.SERVICE_NAME});
}

function sheet_() {
  var props = PropertiesService.getScriptProperties();
  var sid = props.getProperty('SHEET_ID');
  var ss = sid ? SpreadsheetApp.openById(sid) : null;
  if (!ss) {
    ss = SpreadsheetApp.create('KATACHI 受付');
    props.setProperty('SHEET_ID', ss.getId());
    var s0 = ss.getSheets()[0];
    s0.setName('受付');
    s0.appendRow(HEAD);
    s0.setFrozenRows(1);
  }
  var sh = ss.getSheetByName('受付');
  if (sh.getLastColumn() < HEAD.length) sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]);  // 列が増えたときの見出し
  return sh;
}

function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k); }

// 時間のかかる処理を同時に2つ動かさない目印（スクリプトの鍵を長く持つと、写真の受け取りやメール送信が「busy」になる）
function runGuard_(name, sec) {
  var c = CacheService.getScriptCache(), k = 'run_' + name, lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return null;
  try { if (c.get(k)) return null; c.put(k, '1', sec); } finally { lock.releaseLock(); }
  return {done: function () { c.remove(k); }};
}

function limit_(prefix, max) {
  var c = CacheService.getScriptCache();
  var k = (prefix || 'n') + Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyyMMdd');
  var n = Number(c.get(k) || 0);
  if (n >= (max || CONFIG.DAILY_LIMIT)) return false;
  c.put(k, String(n + 1), 21600);
  return true;
}

// 表計算の式として解釈されないようにする
function safe_(v) { return (typeof v === 'string' && /^[=+\-@]/.test(v)) ? "'" + v : v; }

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

// 依頼の送り直しの目印（サイトが依頼ごとに作る rk）。キャッシュ（6時間）と、受付の「その他の項目」の最後の行で探す
var RK_MARK = '受付キー: ';
function rkSave_(rk, out) { try { CacheService.getScriptCache().put('rk_' + rk, JSON.stringify(out), 21600); } catch (err) { console.error(err); } }
function rkFind_(rk) {
  var c = null; try { c = CacheService.getScriptCache().get('rk_' + rk); } catch (err) { console.error(err); }
  if (c) { try { var o = JSON.parse(c); o.dup = true; return o; } catch (err) { console.error(err); } }
  var sh = sheet_(), n = sh.getLastRow() - 1;
  if (n < 1) return null;
  var from = Math.max(2, n - 400 + 2), v = sh.getRange(from, 1, sh.getLastRow() - from + 1, 15).getValues();
  for (var i = v.length - 1; i >= 0; i--) if (String(v[i][14] || '').indexOf(RK_MARK + rk) >= 0) return {ok: true, id: String(v[i][0]), dup: true};
  return null;
}

// ---------- 写真・動画などのアップロード ----------
// サイトは見積の依頼・相談と一緒に upload = {key, count, bytes} を送り、続けてファイルを小分け（4MBずつ）で type:'file' として送る。
// key は送った本人のブラウザだけが知っている使い捨ての合言葉（6時間有効）。宣言した数と大きさを超えるものは受け付けない。
// ファイルは「KATACHI 受付ファイル / 受付番号」の非公開フォルダに入る（共有しない限り、このGoogleアカウントの人しか見られない）。
function openUpload_(id, up) {
  try {
    if (!up || !/^[A-Za-z0-9]{24,64}$/.test(String(up.key || ''))) return '';
    var n = Math.floor(Number(up.count) || 0), bytes = Math.floor(Number(up.bytes) || 0);
    if (n < 1 || n > CONFIG.UPLOAD_MAX_FILES || bytes < 1 || bytes > CONFIG.UPLOAD_MAX_BYTES) return '';
    var folder = uploadRoot_().createFolder(id);
    CacheService.getScriptCache().put('up_' + up.key, JSON.stringify({id: id, folder: folder.getId(), n: n, bytes: bytes, used: 0, done: []}), 21600);
    return folder.getUrl() + '\n（' + n + '件を送信中）';
  } catch (err) {
    console.error(err);
    return '';
  }
}

function uploadRoot_() {
  var props = PropertiesService.getScriptProperties();
  var fid = props.getProperty('UPLOAD_FOLDER_ID'), f = null;
  if (fid) { try { f = DriveApp.getFolderById(fid); } catch (e) { f = null; } }
  if (!f) {
    f = DriveApp.createFolder(CONFIG.UPLOAD_FOLDER_NAME);
    props.setProperty('UPLOAD_FOLDER_ID', f.getId());
  }
  return f;
}

function saveChunk_(p) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return {ok: false, error: 'busy'};
  try {
    var key = String(p.key || '');
    if (!/^[A-Za-z0-9]{24,64}$/.test(key)) return {ok: false, error: 'key'};
    var cache = CacheService.getScriptCache();
    var st = JSON.parse(cache.get('up_' + key) || 'null');
    if (!st) return {ok: false, error: 'expired'};
    var idx = Math.floor(Number(p.index)), size = Math.floor(Number(p.size)), off = Math.floor(Number(p.offset)) || 0;
    if (!(idx >= 0 && idx < st.n) || st.done.indexOf(idx) >= 0) return {ok: false, error: 'index'};
    if (!(size > 0 && size <= CONFIG.UPLOAD_FILE_MAX)) return {ok: false, error: 'size'};
    var bytes = Utilities.base64Decode(String(p.data || ''));
    var len = bytes.length;
    if (!len || off + len > size || st.used + len > st.bytes + 1048576) return {ok: false, error: 'size'};
    var name = (idx < 9 ? '0' : '') + (idx + 1) + '_' + String(p.name || 'file').replace(/[\\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 120);
    var mime = /^[\w.+-]+\/[\w.+-]+$/.test(String(p.mime || '')) ? String(p.mime) : 'application/octet-stream';
    var finished = false;
    if (off === 0 && len === size) {
      DriveApp.getFolderById(st.folder).createFile(Utilities.newBlob(bytes, mime, name));
      finished = true;
    } else {
      // 大きいファイルは Google ドライブの「再開可能なアップロード」で小分けに書き足す
      var sk = 'us_' + key + '_' + idx, token = ScriptApp.getOAuthToken();
      var session = cache.get(sk);
      if (off === 0) {
        var start = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable', {
          method: 'post', contentType: 'application/json; charset=UTF-8',
          headers: {Authorization: 'Bearer ' + token, 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(size)},
          payload: JSON.stringify({name: name, parents: [st.folder]}), muteHttpExceptions: true
        });
        var hd = start.getAllHeaders();
        session = hd['Location'] || hd['location'];
        if (!session) { console.error(start.getResponseCode() + ' ' + start.getContentText()); return {ok: false, error: 'drive'}; }
        cache.put(sk, session, 21600);
      }
      if (!session) return {ok: false, error: 'expired'};
      var res = UrlFetchApp.fetch(session, {
        method: 'put', contentType: mime, payload: bytes, muteHttpExceptions: true,
        headers: {'Content-Range': 'bytes ' + off + '-' + (off + len - 1) + '/' + size}
      });
      var code = res.getResponseCode();
      if (code === 200 || code === 201) finished = true;
      else if (code !== 308) { console.error(code + ' ' + res.getContentText()); return {ok: false, error: 'drive'}; }
    }
    st.used += len;
    if (finished) {
      st.done.push(idx);
      noteUpload_(st, name);
    }
    cache.put('up_' + key, JSON.stringify(st), 21600);
    return {ok: true, done: finished};
  } catch (err) {
    console.error(err);
    return {ok: false, error: 'unavailable'};
  } finally {
    lock.releaseLock();
  }
}

// 受付の行の「アップロードしたファイル」に、届いたファイル名を書き足す
function noteUpload_(st, name) {
  var partner = String(st.id).charAt(0) === 'P';  // 提携申込み（P…）は「提携申込」タブ
  var sh = partner ? partnerSheet_() : sheet_();
  var hit = sh.getRange(1, 1, sh.getLastRow(), 1).createTextFinder(st.id).matchEntireCell(true).findNext();
  if (!hit) return;
  var cell = sh.getRange(hit.getRow(), partner ? PARTNER_HEAD.indexOf('アップロードしたファイル') + 1 : HEAD.length);
  var url = 'https://drive.google.com/drive/folders/' + st.folder;
  var names = String(cell.getValue() || '').split('\n').filter(function (x) { return x && x.indexOf('https://') !== 0 && !/^（.*）$/.test(x); });
  names.push(name);
  cell.setValue([url, '（' + st.done.length + '/' + st.n + '件 届いた）'].concat(names).join('\n'));
}

// ---------- 工場・開発企業の提携申込み（/partner/ のフォーム） ----------
// 「提携申込」タブに1行追加 → 運営者に通知 → 申し込んだ会社に受付メール。
// 最後の列「取り込み用JSON」は企業DB（katachi-matching）の company_record の形。
// 確認して承認の連絡（規約・料金表つき）→ 相手が同意したら「状態」を「提携成立」にし、
// katachi-matching の `python -m katachi.cli load-partners <このタブのCSV>` で企業DBに取り込んで「取り込み済み」にする。
var PARTNER_HEAD = ['受付番号', '受付日時', '言語', '会社名', '国', '都道府県・市区町村', '法人番号', '公式サイト', '事業の形', '従業員数',
  '担当者', '役職・部署', 'メール', '電話', '得意な工程', '対応できる工程', '受けられる数量', '会社の紹介', '解決してきた課題',
  '掲載の充実度', '口コミ掲載への同意', '状態', 'メモ', 'アップロードしたファイル', '取り込み用JSON'];

function partner_(p) {
  if (!limit_('p', 100)) return {ok: false, error: 'busy'};
  var r = p.record || {};
  var c = r.contact || {};
  var email = String(c.email || '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return {ok: false, error: 'email'};
  var name = String(r.name || '').trim();
  if (!name || !String(r.website || '').trim()) return {ok: false, error: 'fields'};
  var id = 'P' + Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyMMdd') + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
  r.source = r.source || {};
  r.source.application_id = id;
  var s = function (v, n) { return String(v == null ? '' : v).slice(0, n || 500); };
  var caps = r.capabilities || [];
  var codes = function (lv) { return caps.filter(function (x) { return x && x.level === lv; }).map(function (x) { return s(x.code, 80); }).join('\n'); };
  var probs = (r.solved_problems || []).map(function (x) { return '・' + s(x.problem, 300) + (x.approach ? ' → ' + s(x.approach, 500) : ''); }).join('\n');
  var prof = r.profile || {};
  var json = JSON.stringify(r);
  if (json.length > 45000) return {ok: false, error: 'size'};
  var row = [id, new Date(), s(p.lang, 5), s(name, 200), s(r.country, 5), [r.prefecture, r.city].filter(String).join(' '),
    s(r.corporate_number, 20), s(r.website, 300), s(r.business_type, 40), r.employees || '',
    s(c.person, 100), s(c.role, 100), email, s(c.tel, 40), codes('specialty'), codes('capable'),
    s([].concat(prof.quantity_bands || []).join(', '), 200), s(r.summary, 2000), probs.slice(0, 4000),
    (prof.completeness != null ? prof.completeness + '%' : ''), (r.agreements || {}).reviews_publish ? 'はい' : 'いいえ', '未確認', '', openUpload_(id, p.upload), json];
  var sh = partnerSheet_();
  sh.appendRow(row.map(safe_));
  try { slotPartner_(id, name, prof); } catch (err) { console.error(err); }
  try { notifyPartnerAdmin_(id, row, sh); } catch (err) { console.error(err); }
  try { replyPartner_(id, email, p.lang, name, p.upload); } catch (err) { console.error(err); }
  return {ok: true, id: id};
}

function partnerSheet_() {
  var ss = sheet_().getParent();
  var sh = ss.getSheetByName('提携申込');
  if (!sh) {
    sh = ss.insertSheet('提携申込');
    sh.appendRow(PARTNER_HEAD);
    sh.setFrozenRows(1);
    // 状態は選んで入れる（未確認 → 確認中 → 提携成立 / 見送り、DBに入れたら取り込み済み）
    sh.getRange(2, PARTNER_HEAD.indexOf('状態') + 1, 999, 1).setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInList(['未確認', '確認中', '提携成立', '見送り', '取り込み済み'], true).build());
  }
  return sh;
}

function notifyPartnerAdmin_(id, row, sh) {
  var to = CONFIG.ADMIN_EMAIL || Session.getEffectiveUser().getEmail();
  var body = PARTNER_HEAD.slice(0, -1).map(function (h, i) { return '■ ' + h + '\n' + (row[i] instanceof Date ? Utilities.formatDate(row[i], 'Asia/Tokyo', 'yyyy-MM-dd HH:mm') : row[i]); }).join('\n\n');
  MailApp.sendEmail({to: to, subject: '[KATACHI] 新しい提携申込み ' + id + ' ' + row[3],
    body: '確認すること: 法人番号・公式サイト・連絡先。目安は3営業日以内に返事。\n\n' + body + '\n\n一覧（「提携申込」タブ）: ' + sh.getParent().getUrl()});
}

var PARTNER_MAIL = {
  ja: {subj: '【KATACHI】提携のお申込みを受け付けました（{id}）',
    files: '写真・証明書を{n}件お預かりしました（運営者だけが見られる場所に保存します）。追加や差し替えは、このメールへの返信で送れます。',
    nofiles: '認証の証明書や、工場・設備・製品の写真は、あとからでも提出できます。このメールへの返信で送ってください。',
    body: '{name} ご担当者様\n\nKATACHI への提携のお申込み、ありがとうございます。\n\n受付番号: {id}\n\nこのあと次の順に進みます。\n1. KATACHI が法人番号・公式サイト・連絡先を確認します。\n2. 3営業日以内を目安に、提携の可否と、正式な規約・料金表をメールでお送りします。\n3. 規約と料金表にご同意いただいた時点で提携が成立し、掲載が始まります。確認が済むまで、工程は「自己申告」の印で表示されます。\n\n{files}\n\nお申込みの内容を直したいときも、このメールに返信してお知らせください。\n\nKATACHI\n{site}'},
  en: {subj: '[KATACHI] We received your partner application ({id})',
    files: 'We received {n} photo/certificate file(s). They are stored where only our staff can see them. To add or replace files, just reply to this email.',
    nofiles: 'You can send certificates and photos of your factory, equipment and products later by replying to this email.',
    body: 'Dear {name},\n\nThank you for applying to partner with KATACHI.\n\nReference: {id}\n\nWhat happens next:\n1. KATACHI checks your corporate number, website and contact details.\n2. Usually within 3 business days, we email you our decision together with the full terms and fee schedule.\n3. The partnership begins when you accept the terms and fee schedule, and your listing goes live. Until we verify them, your processes are shown as "self-reported".\n\n{files}\n\nTo correct anything in your application, just reply to this email.\n\nKATACHI\n{site}'},
  zh: {subj: '[KATACHI] 已收到贵公司的合作申请（{id}）',
    files: '已收到{n}个照片・证书文件（保存在只有工作人员能查看的位置）。如需补充或替换，请直接回复本邮件。',
    nofiles: '认证证书以及工厂・设备・产品照片可以之后提交，请回复本邮件发送。',
    body: '{name} 负责人您好：\n\n感谢贵公司申请与 KATACHI 合作。\n\n受理编号：{id}\n\n接下来的流程：\n1. KATACHI 确认法人编号、官方网站和联系方式。\n2. 一般在3个工作日内，通过邮件告知审核结果，并附上正式条款和收费表。\n3. 贵公司同意条款和收费表后合作成立，开始刊登。确认完成前，工序会标注为“自行申报”。\n\n{files}\n\n如需修改申请内容，也请直接回复本邮件。\n\nKATACHI\n{site}'}
};

function replyPartner_(id, email, lang, name, up) {
  var L = PARTNER_MAIL[lang] || PARTNER_MAIL.ja;
  var n = up && Number(up.count) > 0 ? Math.min(Number(up.count), CONFIG.UPLOAD_MAX_FILES) : 0;
  var f = function (t) { return t.replace(/\{files\}/g, n ? L.files.replace('{n}', n) : L.nofiles).replace(/\{id\}/g, id).replace(/\{name\}/g, name).replace(/\{site\}/g, CONFIG.SITE_URL); };
  MailApp.sendEmail({to: email, subject: f(L.subj), body: f(L.body), name: CONFIG.SERVICE_NAME});
}

// ---------- Googleの口コミ（ペットサイト pet.shiokonbu.com と同じ方式） ----------
// サイトの「Googleの口コミを見る」を押したときだけ、その会社の星・件数・口コミ（地図サービスが関連度の高い順に返す最大5件）を取り寄せて返す。
// 規約により、口コミ・星は保存しない（毎回取り寄せる）。保存するのは場所のIDだけ（見つからなければ '-'）。
// 書いた人（名前・アイコン・プロフィールへのリンク）と、口コミそれぞれの元のページへのリンクを一緒に返し、サイトは「Google Maps」の表示を付ける。
function reviews_(p) {
  var props = PropertiesService.getScriptProperties(), apiKey = props.getProperty('PLACES_API_KEY');
  if (!apiKey) return {ok: false, error: 'off'};
  var name = String(p.name || '').trim().slice(0, 80), pref = String(p.pref || '').trim().slice(0, 20), city = String(p.city || '').trim().slice(0, 40);
  var jp = !p.country || p.country === 'JP';
  var lang = {en: 'en', zh: 'zh-CN'}[p.lang] || 'ja';
  if (!name) return {ok: false, error: 'name'};
  if (!limit_('rv', CONFIG.REVIEW_DAILY_LIMIT)) return {ok: false, error: 'busy'};
  var ym = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyyMM');
  var key = 'PLACE_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, [name, pref, city].join('|'), Utilities.Charset.UTF_8)).slice(0, 16);
  var placeId = props.getProperty(key);
  if (placeId === '-') return {ok: false, error: 'notfound'};
  try {
    if (!placeId) {
      var sk = 'REVIEW_SEARCH_' + ym, su = Number(props.getProperty(sk)) || 0;
      if (su >= CONFIG.REVIEW_SEARCH_MONTHLY_LIMIT) return {ok: false, error: 'limit'};
      props.setProperty(sk, String(su + 1));
      var body = {textQuery: [name, jp ? pref : '', city].filter(String).join(' ')};
      if (jp) body.regionCode = 'JP';
      body.languageCode = lang;
      var res = UrlFetchApp.fetch('https://places.googleapis.com/v1/places:searchText', {method: 'post', contentType: 'application/json', muteHttpExceptions: true,
        headers: {'X-Goog-Api-Key': apiKey, 'X-Goog-FieldMask': 'places.id,places.displayName'}, payload: JSON.stringify(body)});
      var found = {};
      try { found = JSON.parse(res.getContentText()) || {}; } catch (e) {}
      if (res.getResponseCode() !== 200) { Logger.log('口コミ：検索エラー ' + res.getResponseCode()); return {ok: false, error: 'unavailable'}; }
      // 所在地が分からない会社は、同じ名前の別の会社を拾わないよう、名前が同じときだけにする
      var core = placeNorm_(name), strict = !pref && !city;
      var hit = (found.places || []).filter(function (x) {
        var dn = placeNorm_((x.displayName || {}).text || '');
        return dn && core && (strict ? dn === core : (dn.indexOf(core) >= 0 || core.indexOf(dn) >= 0));
      })[0];
      placeId = hit && hit.id ? hit.id : '-';
      props.setProperty(key, placeId);
      if (placeId === '-') return {ok: false, error: 'notfound'};
    }
    var mk = 'REVIEW_COUNT_' + ym, used = Number(props.getProperty(mk)) || 0;
    if (used >= CONFIG.REVIEW_MONTHLY_LIMIT) return {ok: false, error: 'limit'};
    props.setProperty(mk, String(used + 1));
    var d = UrlFetchApp.fetch('https://places.googleapis.com/v1/places/' + encodeURIComponent(placeId) + '?languageCode=' + lang, {muteHttpExceptions: true,
      headers: {'X-Goog-Api-Key': apiKey, 'X-Goog-FieldMask': 'displayName,formattedAddress,rating,userRatingCount,reviews,googleMapsUri'}});
    if (d.getResponseCode() !== 200) { Logger.log('口コミ：取り寄せ失敗 ' + d.getResponseCode()); return {ok: false, error: 'unavailable'}; }
    var v = JSON.parse(d.getContentText());
    return {ok: true, rating: v.rating || 0, count: Number(v.userRatingCount) || 0, maps: v.googleMapsUri || '', place: (v.displayName || {}).text || '', address: v.formattedAddress || '', reviews: (v.reviews || []).slice(0, 5).map(function (x) {
      var a = x.authorAttribution || {};
      return {rating: x.rating || 0, when: x.relativePublishTimeDescription || '', text: ((x.text || x.originalText || {}).text || '').slice(0, 2000),
        author: a.displayName || '', authorUrl: a.uri || '', photo: a.photoUri || '', url: x.googleMapsUri || ''};
    })};
  } catch (e) {
    Logger.log('口コミ：エラー ' + e);
    return {ok: false, error: 'unavailable'};
  }
}

// 社名の照合用（全角・半角、空白、「株式会社」などの違いは気にしない）
function placeNorm_(x) {
  return String(x).normalize('NFKC').replace(/\s/g, '').toLowerCase()
    .replace(/株式会社|有限会社|合同会社|合資会社|合名会社|\(株\)|\(有\)|co\.,?ltd\.?|inc\.?|corp(oration)?\.?|limited|ltd\.?|,/g, '');
}


// ---------- 部品の参考価格・在庫（DigiKey Product Information API v4） ----------
// 利用者が入れた部品名・型番だけを DigiKey に送り、上位5件の型番・メーカー・説明・単価（1個）・在庫・製品ページを返す。
// キーはスクリプトのプロパティ DIGIKEY_CLIENT_ID / DIGIKEY_CLIENT_SECRET（無ければ error:'off'）。結果は保存しない（同じ語は6時間だけ覚えておく）。
function parts_(p) {
  var q = String(p.q || '').normalize('NFKC').replace(/[\s　]+/g, ' ').trim().slice(0, 80);
  if (q.length < 2) return {ok: false, error: 'short'};
  var id = prop_('DIGIKEY_CLIENT_ID'), secret = prop_('DIGIKEY_CLIENT_SECRET');
  if (!id || !secret) return {ok: false, error: 'off'};
  var cache = CacheService.getScriptCache(), ck = 'dk_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, q, Utilities.Charset.UTF_8)).slice(0, 22);
  var hit = cache.get(ck);
  if (hit) return JSON.parse(hit);
  if (!limit_('dk', CONFIG.PARTS_DAILY_LIMIT)) return {ok: false, error: 'busy'};
  try {
    var tok = cache.get('dk_token');
    if (!tok) {
      var t = UrlFetchApp.fetch('https://api.digikey.com/v1/oauth2/token', {method: 'post', muteHttpExceptions: true,
        payload: {client_id: id, client_secret: secret, grant_type: 'client_credentials'}});
      if (t.getResponseCode() !== 200) { Logger.log('DigiKey token ' + t.getResponseCode() + ' ' + t.getContentText().slice(0, 300)); return {ok: false, error: 'auth'}; }
      var tj = JSON.parse(t.getContentText());
      tok = tj.access_token;
      cache.put('dk_token', tok, Math.max(60, Math.min(540, (Number(tj.expires_in) || 600) - 60)));
    }
    var r = UrlFetchApp.fetch('https://api.digikey.com/products/v4/search/keyword', {method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: {'X-DIGIKEY-Client-Id': id, 'Authorization': 'Bearer ' + tok, 'X-DIGIKEY-Locale-Site': 'JP', 'X-DIGIKEY-Locale-Language': 'ja', 'X-DIGIKEY-Locale-Currency': 'JPY'},
      payload: JSON.stringify({Keywords: q, Limit: 5, Offset: 0})});
    var code = r.getResponseCode();
    if (code === 401) cache.remove('dk_token');
    if (code !== 200) { Logger.log('DigiKey search ' + code + ' ' + r.getContentText().slice(0, 300)); return {ok: false, error: 'http' + code}; }
    var o = JSON.parse(r.getContentText()), list = (o.ExactMatches && o.ExactMatches.length ? o.ExactMatches : []).concat(o.Products || []);
    var seen = {}, rows = [];
    list.forEach(function (x) {
      var mpn = String(x.ManufacturerProductNumber || '');
      if (!mpn || seen[mpn] || rows.length >= 5) return;
      seen[mpn] = 1;
      rows.push({mpn: mpn.slice(0, 80), maker: String((x.Manufacturer || {}).Name || '').slice(0, 60),
        desc: String((x.Description || {}).ProductDescription || '').slice(0, 120), price: Number(x.UnitPrice) || 0,
        stock: Number(x.QuantityAvailable) || 0, status: String((x.ProductStatus || {}).Status || '').slice(0, 30), url: String(x.ProductUrl || '').slice(0, 300)});
    });
    var out = {ok: true, total: Number(o.ProductsCount) || rows.length, currency: 'JPY', at: Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd'), rows: rows};
    try { cache.put(ck, JSON.stringify(out), 21600); } catch (e) {}
    return out;
  } catch (err) { Logger.log('DigiKey error ' + err); return {ok: false, error: 'fetch'}; }
}


// ---------- 技適の検索（総務省「技術基準適合証明等を受けた機器の検索」Web-API、無料・登録不要） ----------
// 利用者が入れた無線モジュール・機器の型式（例：ESP32-WROOM-32E）だけを総務省に送り、件数と上位5件の
// 型式・名称・番号・日付・種類を返す。保存はしない（同じ型式は6時間だけ覚えておく）。
// ※2026-11-14 時点で総務省側が Google のサーバーからの接続を 403 で断るため、サイトからは使っていない（template.html の GITEKI=false）。
function giteki_(p) {
  var tn = String(p.tn || '').normalize('NFKC').replace(/[\s　]+/g, ' ').trim().slice(0, 80);
  if (tn.length < 3) return {ok: false, error: 'short'};
  var cache = CacheService.getScriptCache(), ck = 'gk_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, tn, Utilities.Charset.UTF_8)).slice(0, 22);
  var hit = cache.get(ck);
  if (hit) return JSON.parse(hit);
  if (!limit_('gk', CONFIG.GITEKI_DAILY_LIMIT)) return {ok: false, error: 'busy'};
  var res;
  try {
    res = UrlFetchApp.fetch('https://www.tele.soumu.go.jp/giteki/list?SC=1&DC=1&OF=2&TN=' + encodeURIComponent(tn), {muteHttpExceptions: true});
  } catch (err) { return {ok: false, error: 'fetch'}; }
  if (res.getResponseCode() !== 200) return {ok: false, error: 'http' + res.getResponseCode()};
  var o;
  try { o = JSON.parse(res.getContentText('UTF-8')); } catch (e) { return {ok: false, error: 'parse'}; }
  var head = o.gitekiInformation || {}, list = o.giteki || [];
  if (!Array.isArray(list)) list = [list];
  var rows = list.map(function (x) { return x.gitekiInfo || x; }).slice(0, 5).map(function (g) {
    return {type: String(g.typeName || '').slice(0, 120), name: String(g.name || '').replace(/\s*法人番号\d{13}$/, '').slice(0, 80),
      number: String(g.number || '').slice(0, 40), date: String(g.date || '').slice(0, 10), tech: String(g.techCode || '').slice(0, 60),
      equip: String(g.radioEquipmentCode || '').slice(0, 80)};
  });
  var out = {ok: true, total: Number(head.totalCount) || rows.length, updated: String(head.lastUpdateDate || ''), rows: rows};
  try { cache.put(ck, JSON.stringify(out), 21600); } catch (e) {}
  return out;
}


// ---------- 参考品のページを読む（既製品をもとに作る） ----------
// 利用者が入れたURLのページを、この受付が1回だけ取りに行き、題名・説明・商品名・パンくずなど「何の製品か」がわかる短い文字だけを返す。
// 画像や本文は返さない・保存しない（同じURLは6時間だけ一時的に覚えておく）。会員ページ・社内のアドレスは読まない。
function peek_(p) {
  var url = String(p.url || '').trim().slice(0, 1000);
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
  var m = url.match(/^https?:\/\/([^\/?#:]+)/i);
  if (!m || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(m[1]) || /^(localhost|.*\.local|.*\.internal)$/i.test(m[1]) || /^\d+\.\d+\.\d+\.\d+$/.test(m[1])) return {ok: false, error: 'url'};
  var cache = CacheService.getScriptCache();
  var ck = 'pk_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, url, Utilities.Charset.UTF_8)).slice(0, 22);
  var hit = cache.get(ck);
  if (hit) return JSON.parse(hit);
  if (!limit_('pk', CONFIG.PEEK_DAILY_LIMIT)) return {ok: false, error: 'busy'};
  var res;
  try {
    res = UrlFetchApp.fetch(url, {muteHttpExceptions: true, followRedirects: true, validateHttpsCertificates: true,
      headers: {'User-Agent': 'Mozilla/5.0 (compatible; KATACHI-preview/1.0; +https://katachi.shiokonbu.com/)', 'Accept-Language': 'ja,en;q=0.8'}});
  } catch (err) { return {ok: false, error: 'fetch'}; }
  var code = res.getResponseCode();
  if (code >= 400) return {ok: false, error: 'http' + code};
  var blob = res.getBlob(), html = blob.getDataAsString('UTF-8');
  var cs = (html.slice(0, 4000).match(/<meta[^>]+charset=["']?([\w-]+)/i) || [])[1] || '';
  if (cs && !/utf-?8/i.test(cs)) { try { html = blob.getDataAsString(cs); } catch (e) {} }
  html = html.slice(0, 800000);
  var dec = function (t) {
    return String(t || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
      .replace(/&#(\d+);/g, function (a, n) { return String.fromCharCode(Number(n)); }).replace(/\s+/g, ' ').trim();
  };
  var meta = function (name) {
    var re = new RegExp('<meta[^>]+(?:name|property)=["\']' + name + '["\'][^>]*>', 'i'), t = (html.match(re) || [])[0] || '';
    return dec((t.match(/content=["']([^"']*)["']/i) || [])[1] || '').slice(0, 300);
  };
  var out = {ok: true, title: dec((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]).slice(0, 200),
    desc: meta('description') || meta('og:description'), ogtitle: meta('og:title'), site: meta('og:site_name'), keywords: meta('keywords').slice(0, 200),
    h1: dec((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1]).slice(0, 120), product: {}, crumbs: []};
  (html.match(/<script[^>]+application\/ld\+json[^>]*>[\s\S]*?<\/script>/gi) || []).slice(0, 8).forEach(function (blk) {
    try {
      var j = JSON.parse(blk.replace(/^<script[^>]*>|<\/script>$/gi, ''));
      var all = [].concat(j['@graph'] || j);
      all.forEach(function (o) {
        var ty = [].concat(o['@type'] || []).join(',');
        if (/Product/.test(ty) && !out.product.name) out.product = {name: dec(o.name).slice(0, 150), desc: dec(o.description).slice(0, 300), category: dec(o.category).slice(0, 100), material: dec(o.material).slice(0, 100)};
        if (/BreadcrumbList/.test(ty)) out.crumbs = (o.itemListElement || []).map(function (x) { return dec(x.name || (x.item && x.item.name)).slice(0, 40); }).filter(String).slice(0, 6);
      });
    } catch (e) {}
  });
  if (!out.title && !out.desc && !out.ogtitle && !out.product.name) out = {ok: false, error: 'empty'};
  cache.put(ck, JSON.stringify(out), 21600);
  return out;
}

/**
 * 依頼の文章（長い仕様文）を項目に整理した結果の保存と読み出し（AIのAPIは使わない＝費用ゼロ）
 * - 整理は利用者が自分の ChatGPT・Claude・Gemini で行い、決まった形の JSON を KATACHI に貼り戻す。
 * - type:'specsave' … 依頼文と JSON を受け取り、根拠の原文（quote）が依頼文に見つからない値を「要確認」にしてから、シート「仕様読み取り」に保存。
 * - type:'spec' … 同じ依頼文（ハッシュ）の保存済みの結果があれば返す。
 * - 「DBの一致」が空の行は、製品仕様DB（tools/product_db.py）にない新しい製品。見直してDBに足して育てる。
 */
var SPEC_HEAD = ['日時', 'ハッシュ', '保存した回数', 'DBの一致', '文字数', '製品名', '種類', '結果（JSON）'];

function specHash_(text) {
  var norm = String(text || '').replace(/\r\n?/g, '\n').trim().replace(/\s+/g, ' ');
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, norm, Utilities.Charset.UTF_8)).replace(/=+$/, '');
}

function spec_(p) {
  var text = String(p.text || '').trim().slice(0, CONFIG.SPEC_MAX_CHARS);
  if (text.length < 20) return {ok: false, error: 'short'};
  var hash = specHash_(text), cache = CacheService.getScriptCache(), ck = 'sp_' + hash;
  var hit = cache.get(ck);
  if (hit) return {ok: true, spec: JSON.parse(hit)};
  if (!limit_('sp', CONFIG.SPEC_DAILY_LIMIT)) return {ok: false, error: 'busy'};
  var sh = specSheet_(), found = sh.getRange('B:B').createTextFinder(hash).matchEntireCell(true).findNext();
  if (!found) return {ok: false, error: 'none'};
  try { var js = sh.getRange(found.getRow(), 8).getValue(), o = JSON.parse(js); if (js.length < 90000) cache.put(ck, js, 21600); return {ok: true, spec: o}; } catch (e) { return {ok: false, error: 'parse'}; }
}

function specSave_(p) {
  var text = String(p.text || '').trim().slice(0, CONFIG.SPEC_MAX_CHARS);
  if (text.length < 20 || !p.spec || typeof p.spec !== 'object') return {ok: false, error: 'bad'};
  if (!limit_('ss', CONFIG.SPEC_DAILY_LIMIT)) return {ok: false, error: 'busy'};
  var ids = (p.kinds || []).filter(function (k) { return /^[a-z_]{1,30}$/.test(k); }).slice(0, 80).concat(['other']);
  var out = specCheck_(p.spec, text, ids), js = JSON.stringify(out);
  if (js.length > 45000) return {ok: false, error: 'big'};
  var hash = specHash_(text), sh = specSheet_(), lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var found = sh.getRange('B:B').createTextFinder(hash).matchEntireCell(true).findNext();
    var db = String(p.db || '').replace(/[^a-z0-9_]/g, '').slice(0, 60);
    var row = [new Date(), hash, 1, db, text.length, out.product_name.value, out.kind.value, js].map(safe_);
    if (found) { row[2] = (Number(sh.getRange(found.getRow(), 3).getValue()) || 1) + 1; sh.getRange(found.getRow(), 1, 1, row.length).setValues([row]); }
    else sh.appendRow(row);
  } finally { lock.releaseLock(); }
  CacheService.getScriptCache().put('sp_' + hash, js, 21600);
  return {ok: true, spec: out};
}

// 根拠の原文が依頼文に見つからない値は捨てる。数字の値は、その数字が根拠の原文に入っているものだけ残す
function specCheck_(o, text, ids) {
  var sq = function (s) { return String(s || '').replace(/[\s　]+/g, ''); };
  var T = sq(text), NA = '要確認';
  var ok1 = function (f) {
    var v = String((f && f.value) || '').trim().slice(0, 200), q = String((f && f.quote) || '').trim().slice(0, 120);
    if (!v || v === NA || !q || T.indexOf(sq(q)) < 0) return {value: NA, quote: ''};
    var nums = v.match(/\d+(?:\.\d+)?/g) || [];
    for (var i = 0; i < nums.length; i++) if (sq(q).indexOf(nums[i]) < 0) return {value: NA, quote: ''};
    return {value: v, quote: q};
  };
  var list = function (a) { return (a || []).map(ok1).filter(function (f) { return f.value !== NA; }).slice(0, 8); };
  var r = {};
  ['product_name', 'purpose', 'shape', 'width', 'length', 'height', 'weight', 'load', 'power', 'quantity_proto', 'quantity_mass'].forEach(function (k) { r[k] = ok1(o[k]); });
  ['components', 'processes', 'regulations', 'environment', 'open_items'].forEach(function (k) { r[k] = list(o[k]); });
  r.materials = (o.materials || []).map(function (m) { var f = ok1(m); return {part: f.value === NA ? '' : String(m.part || '').slice(0, 30), value: f.value, quote: f.quote}; })
    .filter(function (m) { return m.value !== NA; }).slice(0, 8);
  var kd = o.kind || {};
  r.kind = {value: ids.indexOf(kd.value) >= 0 ? kd.value : 'other', quote: ''};
  if (r.kind.value !== 'other') { var kq = ok1({value: 'x', quote: kd.quote}); r.kind.quote = kq.quote; if (!kq.quote) r.kind.value = 'other'; }
  return r;
}

function specSheet_() {
  var ss = sheet_().getParent();
  var sh = ss.getSheetByName('仕様読み取り');
  if (!sh) {
    sh = ss.insertSheet('仕様読み取り');
    sh.appendRow(SPEC_HEAD);
    sh.setFrozenRows(1);
  }
  return sh;
}

// ---------- 空き枠と時期の幅（小口の依頼を工場の空き時期に合わせる） ----------
// 依頼: 見積の依頼の slot = {flex, from, to, due, bundle, codes, mat, qty} を「依頼の時期」タブに1行。
//   flex は時期の幅（fixed=この日までに必要／m1=1か月ほど前後してよい／m3=2〜3か月のうちいつでも／any=急がない／''=選ばない）
// 工場: 提携申込みの profile.idle_slots = [{code, material, qty_min, qty_max, from, to, discount}] を「空き枠」タブに1行ずつ。
// 照らし合わせ: 関数 matchSlots（毎朝。setupSlots を1回実行すると時間の引き金が入る）が
//   工程が同じ・材料が合う（どちらかが空なら通す）・個数が幅に入る・期間が重なる組を「空き枠に合う」タブに、
//   まとめてよいと答えた同じ工程・材料の依頼で期間が重なるものを「まとめ候補」タブに書き、新しく見つかった組を運営者にメールする。
// 工場への連絡は担当者が内容を確認してから手で行う（自動では送らない）。値引きは工場が入れた場合だけ表示する。
var SLOT_REQ_HEAD = ['受付番号', '受付日時', '工程コード', '工程', '材料', '数量', '時期の幅', '作り始めてよい月', '遅くとも受け取りたい月', '希望の時期（入力）', 'まとめてよいか', '状態'];
var SLOT_HEAD = ['申込番号', '登録日時', '会社名', '工程コード', '材料', '個数の下限', '個数の上限', '空く月（から）', '空く月（まで）', '空き時期の値引き', '小口をまとめて受けられる', '状態'];
var SLOT_FLEX = {fixed: 'この日までに必要', m1: '1か月ほど前後してよい', m3: '2〜3か月のうちいつでも', any: '急がない（空き時期でよい）'};
var SLOT_DISC = {none: '値引きなし', ask: '値引きは相談可', '5': '目安 5%', '10': '目安 10%', '15': '目安 15%以上'};

function slotTab_(name, head) {
  var ss = sheet_().getParent(), sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.appendRow(head); sh.setFrozenRows(1); }
  return sh;
}

function slotRequest_(id, sl, f) {
  if (!sl || typeof sl !== 'object') return;
  var s = function (v, n) { return String(v == null ? '' : v).slice(0, n || 200); };
  var codes = [].concat(sl.codes || []).map(function (c) { return s(c, 80); }).filter(String).slice(0, 12);
  slotTab_('依頼の時期', SLOT_REQ_HEAD).appendRow([id, new Date(), codes.join('\n'), [].concat(sl.names || []).slice(0, 12).map(function (x) { return s(x, 60); }).join('\n'), s(sl.mat), s(sl.qty), SLOT_FLEX[sl.flex] || '',
    slotMonth_(sl.from), slotMonth_(sl.to), s(sl.due || f['f-due'], 100), sl.bundle === 1 ? 'まとめてよい' : sl.bundle === -1 ? 'まとめない' : '', '未対応'].map(safe_));
}

function slotPartner_(id, name, prof) {
  var list = [].concat((prof || {}).idle_slots || []).slice(0, 8);
  if (!list.length) return;
  var sh = slotTab_('空き枠', SLOT_HEAD), now = new Date();
  list.forEach(function (x) {
    if (!x || !x.code) return;
    var n = function (v) { v = Number(v); return v > 0 && v < 1e9 ? Math.round(v) : ''; };
    sh.appendRow([id, now, String(name).slice(0, 200), String(x.code).slice(0, 80), String(x.material || '').slice(0, 200), n(x.qty_min), n(x.qty_max),
      slotMonth_(x.from), slotMonth_(x.to), SLOT_DISC[x.discount] || '', prof.bundle_ok ? 'はい' : '', '未確認'].map(safe_));
  });
}

// 'YYYY-MM' だけ通す（それ以外は空）
function slotMonth_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, 'Asia/Tokyo', 'yyyy-MM');
  var m = String(v || '').match(/^(\d{4})-(\d{1,2})/);
  return m && +m[2] >= 1 && +m[2] <= 12 ? m[1] + '-' + ('0' + +m[2]).slice(-2) : '';
}
// 月を数に（年*12+月-1）と、その逆
function slotN_(ym) { var m = String(ym || '').match(/^(\d{4})-(\d{2})/); return m ? +m[1] * 12 + +m[2] - 1 : null; }
function slotYm_(n) { return Math.floor(n / 12) + '-' + ('0' + (n % 12 + 1)).slice(-2); }

// 希望の時期の文から、受け取りたい月を読む（読めなければ null）。now は受付の月（数）
function slotDue_(t, now) {
  t = String(t || '').replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); });
  var m = t.match(/(\d{4})\s*[年\/.-]\s*(\d{1,2})\s*月?/);
  if (m && +m[2] >= 1 && +m[2] <= 12) return +m[1] * 12 + +m[2] - 1;
  m = t.match(/(\d{1,2})\s*月/);
  if (m && +m[1] >= 1 && +m[1] <= 12) { var y = Math.floor(now / 12), n = y * 12 + +m[1] - 1; return n < now ? n + 12 : n; }
  m = t.match(/(\d+)\s*(か月|ヶ月|カ月|ケ月|month)/i); if (m) return now + Math.min(+m[1], 36);
  m = t.match(/(\d+)\s*(週間|週|week)/i); if (m) return now + Math.ceil(+m[1] / 4.3);
  if (/年内/.test(t)) return Math.floor(now / 12) * 12 + 11;
  if (/来年/.test(t)) return Math.floor(now / 12) * 12 + 14;  // 来年3月ごろを目安
  return null;
}

// 依頼の期間 [from, to]（月の数）。作り始めてよい月・遅くとも受け取りたい月が入っていればそれを使う
function slotWin_(r, now) {
  var due = slotDue_(r.due, now), from = slotN_(r.from), to = slotN_(r.to);
  var fx = r.flex;
  if (from == null) from = fx === 'm1' && due != null ? Math.max(now, due - 1) : now;
  if (to == null) {
    if (fx === 'fixed') to = due != null ? due : from + 1;
    else if (fx === 'm1') to = (due != null ? due : from + 1) + 1;
    else if (fx === 'm3') to = Math.max(due != null ? due : 0, from + 3);
    else if (fx === 'any') to = Math.max(due != null ? due : 0, from + 6);
    else to = due != null ? due : from + 3;
  }
  if (to < from) to = from;
  return [from, to];
}

function slotQty_(t) {
  var ns = String(t || '').replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); }).replace(/(\d),(\d{3})/g, '$1$2').match(/\d+(\.\d+)?\s*(万)?/g) || [];
  var v = ns.map(function (x) { return parseFloat(x) * (/万/.test(x) ? 10000 : 1); }).filter(function (x) { return x > 0 && x < 1e8; });
  return v.length ? Math.max.apply(null, v) : null;
}

function slotMatNorm_(t) {
  return String(t || '').toLowerCase().replace(/[Ａ-Ｚａ-ｚ０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
    .replace(/樹脂|素材|材質|材料|わからない|未定|要確認|おまかせ|工場に任せる/g, '').replace(/\s+/g, '');
}
function slotMatOk_(a, b) {
  a = slotMatNorm_(a); b = slotMatNorm_(b);
  if (!a || !b) return true;
  if (a.indexOf(b) >= 0 || b.indexOf(a) >= 0) return true;
  var ta = a.split(/[、,\/・+＋]+/).filter(String), tb = b.split(/[、,\/・+＋]+/).filter(String);
  return ta.some(function (x) { return tb.some(function (y) { return x.indexOf(y) >= 0 || y.indexOf(x) >= 0; }); });
}

// 依頼 reqs = [{id, codes:[], mat, qty, flex, from, to, due, bundle, recv（受付の月の数）}]、空き枠 slots = [{pid, company, code, mat, qmin, qmax, from, to, disc, bundleOk}]
// 戻り値 {pairs:[{req, slot, code, win:[a,b], over:[a,b]}], bundles:[{code, mat, reqs:[...], win:[a,b], qty, slots:[...]}]}
function slotMatch_(reqs, slots, now) {
  var pairs = [], bundles = [];
  reqs.forEach(function (r) {
    r.win = slotWin_(r, r.recv != null ? r.recv : now); r.q = slotQty_(r.qty);  // 期間は受付の月から（古い「急がない」が伸び続けないように）
    if (r.win[1] < now) return;
    slots.forEach(function (sl) {
      if (r.codes.indexOf(sl.code) < 0) return;
      var a = slotN_(sl.from), b = slotN_(sl.to);
      if (a == null) a = b; if (b == null) b = a; if (a == null) return;
      if (b < a) { var t = a; a = b; b = t; }
      var lo = Math.max(a, r.win[0]), hi = Math.min(b, r.win[1]);
      if (lo > hi || hi < now) return;
      if (!slotMatOk_(r.mat, sl.mat)) return;
      if (r.q != null && ((sl.qmin && r.q < sl.qmin) || (sl.qmax && r.q > sl.qmax))) return;
      pairs.push({req: r, slot: sl, code: sl.code, over: [lo, hi]});
    });
  });
  // まとめ候補: まとめてよいと答えた依頼を、工程×材料で分け、期間の重なる順につなぐ
  var groups = {};
  reqs.forEach(function (r) {
    if (r.bundle !== 1 || r.win[1] < now) return;
    r.codes.forEach(function (c) { var k = c + '|' + slotMatNorm_(r.mat); (groups[k] = groups[k] || []).push(r); });
  });
  Object.keys(groups).forEach(function (k) {
    var list = groups[k].slice().sort(function (x, y) { return x.win[0] - y.win[0]; }), cur = null;
    var flush = function () {
      if (cur && cur.reqs.length >= 2) {
        cur.slots = slots.filter(function (sl) {
          var a = slotN_(sl.from), b = slotN_(sl.to); if (a == null) a = b; if (b == null) b = a;
          return sl.code === cur.code && a != null && Math.max(a, cur.win[0]) <= Math.min(b, cur.win[1]) && slotMatOk_(cur.mat, sl.mat) &&
            (!sl.qmax || cur.qty == null || cur.qty <= sl.qmax);
        });
        bundles.push(cur);
      }
    };
    list.forEach(function (r) {
      if (cur && r.win[0] <= cur.win[1]) {
        cur.reqs.push(r); cur.win = [Math.max(cur.win[0], r.win[0]), Math.min(cur.win[1], r.win[1])];
        cur.qty = cur.qty != null && r.q != null ? cur.qty + r.q : null;
      } else { flush(); cur = {code: k.split('|')[0], mat: r.mat, reqs: [r], win: r.win.slice(), qty: r.q}; }
    });
    flush();
  });
  return {pairs: pairs, bundles: bundles};
}

// 時間の引き金（毎朝8時台）を入れる。はじめの1回だけ実行する
function setupSlots() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'matchSlots') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('matchSlots').timeBased().everyDays(1).atHour(8).inTimezone('Asia/Tokyo').create();
  setupOffers();
  slotTab_('依頼の時期', SLOT_REQ_HEAD); slotTab_('空き枠', SLOT_HEAD);
  matchSlots();
}

function matchSlots() {
  var ss = sheet_().getParent(), tz = 'Asia/Tokyo';
  var now = slotN_(Utilities.formatDate(new Date(), tz, 'yyyy-MM'));
  var rows = function (name) { var sh = ss.getSheetByName(name); return sh && sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).getValues() : []; };
  var flexK = {}; Object.keys(SLOT_FLEX).forEach(function (k) { flexK[SLOT_FLEX[k]] = k; });
  var ended = /完了|見送り|取り下げ|対応済み/;
  var reqs = rows('依頼の時期').filter(function (r) { return r[0] && !ended.test(r[11]); }).map(function (r) {
    return {id: String(r[0]), codes: String(r[2]).split(/\s+/).filter(String), mat: r[4], qty: r[5], flex: flexK[r[6]] || '',
      from: slotMonth_(r[7]), to: slotMonth_(r[8]), due: r[9], bundle: r[10] === 'まとめてよい' ? 1 : 0,
      recv: r[1] instanceof Date ? slotN_(Utilities.formatDate(r[1], tz, 'yyyy-MM')) : now};
  });
  var pst = {}; rows('提携申込').forEach(function (r) { pst[String(r[0])] = String(r[PARTNER_HEAD.indexOf('状態')] || ''); });
  var slots = rows('空き枠').filter(function (r) { return r[0] && !/見送り|終了/.test(r[11]) && !/見送り/.test(pst[String(r[0])] || ''); }).map(function (r) {
    return {pid: String(r[0]), company: String(r[2]), code: String(r[3]), mat: r[4], qmin: Number(r[5]) || 0, qmax: Number(r[6]) || 0,
      from: slotMonth_(r[7]), to: slotMonth_(r[8]), disc: String(r[9] || ''), bundleOk: r[10] === 'はい', pstate: pst[String(r[0])] || ''};
  });
  var res = slotMatch_(reqs, slots, now);

  var span = function (w) { return slotYm_(w[0]) + ' 〜 ' + slotYm_(w[1]); };
  var PH = ['見つけた日', '受付番号', '申込番号', '会社名', '提携の状態', '工程コード', '依頼の材料', '空き枠の材料', '依頼の数量', '依頼の期間', '空き枠と重なる期間', '空き時期の値引き', '小口をまとめて受けられる', '打診リンク（工場に送ると、受ける・質問・断るを押せる）'];
  var outP = slotTab_('空き枠に合う', PH);
  outP.getRange(1, 1, 1, PH.length).setValues([PH]);
  var old = {}; if (outP.getLastRow() > 1) outP.getRange(2, 1, outP.getLastRow() - 1, 6).getValues().forEach(function (r) { old[r[1] + '|' + r[2] + '|' + r[5]] = r[0]; });
  var today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd'), fresh = [];
  var body = res.pairs.map(function (x) {
    var k = x.req.id + '|' + x.slot.pid + '|' + x.code, first = old[k] || today;
    if (!old[k]) fresh.push(x);
    return [first, x.req.id, x.slot.pid, x.slot.company, x.slot.pstate, x.code, String(x.req.mat || ''), String(x.slot.mat || ''), String(x.req.qty || ''),
      span(x.req.win), span(x.over), x.slot.disc, x.slot.bundleOk ? 'はい' : '', offerEnsure_(x.req.id, x.slot.company, x.slot.pid)];
  });
  outP.getRange(2, 1, Math.max(outP.getLastRow() - 1, 1), 14).clearContent();
  if (body.length) outP.getRange(2, 1, body.length, 14).setValues(body.map(function (r) { return r.map(safe_); }));

  var outB = slotTab_('まとめ候補', ['工程コード', '材料', '依頼の件数', '受付番号', '合計の数量（読めた分）', '全員が受けられる期間', '合う空き枠（まとめて受けられる会社に★）']);
  var bb = res.bundles.map(function (g) {
    return [g.code, String(g.mat || '（材料は未記入）'), g.reqs.length, g.reqs.map(function (r) { return r.id; }).join('\n'), g.qty == null ? '' : g.qty, span(g.win),
      g.slots.map(function (sl) { return (sl.bundleOk ? '★' : '') + sl.company + '（' + sl.pid + '）'; }).join('\n')];
  });
  outB.getRange(2, 1, Math.max(outB.getLastRow() - 1, 1), 7).clearContent();
  if (bb.length) outB.getRange(2, 1, bb.length, 7).setValues(bb.map(function (r) { return r.map(safe_); }));

  if (fresh.length) {
    var to = CONFIG.ADMIN_EMAIL || Session.getEffectiveUser().getEmail();
    var lines = fresh.map(function (x) { return '・' + x.req.id + ' × ' + x.slot.company + '（' + x.code + '、' + span(x.over) + (x.slot.disc ? '、' + x.slot.disc : '') + '）'; });
    MailApp.sendEmail({to: to, subject: '[KATACHI] 空き枠に合う依頼 ' + fresh.length + '件',
      body: '工場の空き枠と時期が合う依頼が新しく見つかりました。工場への連絡は、内容を確かめてから手で行ってください。\n\n' + lines.join('\n') +
        (bb.length ? '\n\nまとめ候補: ' + bb.length + '組（「まとめ候補」タブ）' : '') + '\n\n一覧（「空き枠に合う」タブ）: ' + ss.getUrl()});
  }
}

// ---------- 工場への打診と返事（受ける／質問する／断る） ----------
// 「工場への打診」タブに 受付番号・会社名 を書くと（申込番号は任意）、打診リンクが自動で入る（setupOffers で編集の引き金を入れる）。
// 「空き枠に合う」の組には、matchSlots が自動で打診リンクを作る。リンクを工場に送るのは担当者（自動では送らない）。
// 工場はリンク（/reply/?k=鍵）で依頼の要点を見て、受ける・質問する・断るを押す。答えはこのタブに入り、運営者にメールが届く。
// 工場に見せるのは依頼の要点だけ。依頼者の名前・メール・電話・会社名・納品先は見せない。
var OFFER_HEAD = ['受付番号', '会社名', '申込番号', '打診リンク', '状態', '回答日時', '着手できる時期', '見積の目安', 'メッセージ・質問・断る理由', '最後に開いた日時', '作成日時', '鍵', '履歴'];
var OFFER_STATE = {accept: '受ける', question: '質問', decline: '断る'};
var OFFER_URL = CONFIG.SITE_URL + 'reply/?k=';

function offerTab_() {
  var sh = slotTab_('工場への打診', OFFER_HEAD);
  return sh;
}

function setupOffers() {
  var sh = offerTab_(), ss = sh.getParent();
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'onOfferEdit') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('onOfferEdit').forSpreadsheet(ss).onEdit().create();
  offerFill_();
}

function onOfferEdit(e) {
  try { if (e && e.range && e.range.getSheet().getName() !== '工場への打診') return; } catch (err) { return; }
  offerFill_();
}

function offerKey_() {
  var A = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789', b = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''), k = '';
  for (var i = 0; i < 24; i++) k += A[parseInt(b.substr(i * 2, 2), 16) % A.length];
  return k;
}

// 受付番号と会社名があって鍵のない行に、鍵と打診リンクを入れる
function offerFill_() {
  var sh = offerTab_(), n = sh.getLastRow() - 1;
  if (n < 1) return;
  var rg = sh.getRange(2, 1, n, OFFER_HEAD.length), v = rg.getValues(), ch = false;
  v.forEach(function (r) {
    if (String(r[0]).trim() && String(r[1]).trim() && !r[11]) {
      r[11] = offerKey_(); r[3] = OFFER_URL + r[11]; r[4] = r[4] || '未回答'; r[10] = new Date(); ch = true;
    }
  });
  if (ch) rg.setValues(v);
}

// 受付番号×申込番号（なければ会社名）の打診リンクを返す。なければ行を足す
function offerEnsure_(id, company, pid) {
  var sh = offerTab_(), n = sh.getLastRow() - 1;
  if (n > 0) {
    var v = sh.getRange(2, 1, n, 12).getValues();
    for (var i = 0; i < v.length; i++) {
      if (String(v[i][0]) === String(id) && (pid ? String(v[i][2]) === String(pid) : String(v[i][1]) === String(company)) && v[i][11]) return OFFER_URL + v[i][11];
    }
  }
  var k = offerKey_();
  sh.appendRow([id, company, pid || '', OFFER_URL + k, '未回答', '', '', '', '', '', new Date(), k, ''].map(safe_));
  return OFFER_URL + k;
}

function offerFind_(k) {
  k = String(k || '');
  if (!/^[A-Za-z0-9]{24}$/.test(k)) return null;
  var sh = offerTab_(), n = sh.getLastRow() - 1;
  if (n < 1) return null;
  var keys = sh.getRange(2, 12, n, 1).getValues();
  for (var i = 0; i < keys.length; i++) if (String(keys[i][0]) === k) return {sh: sh, row: i + 2, v: sh.getRange(i + 2, 1, 1, OFFER_HEAD.length).getValues()[0]};
  return null;
}

// 工場に見せてよい依頼の要点（依頼者を特定できる項目は出さない）
var OFFER_HIDE = /メール|電話|会社名|屋号|担当者|お名前|名前|依頼者|納品先|住所|海外への提供|写真・動画・図面|ファイル/;
function offerSummary_(id) {
  var ss = sheet_().getParent(), out = {id: String(id)};
  var find = function (sh, col) {
    if (!sh || sh.getLastRow() < 2) return null;
    var ids = sh.getRange(2, col, sh.getLastRow() - 1, 1).getValues();
    for (var i = ids.length - 1; i >= 0; i--) if (String(ids[i][0]) === String(id)) return sh.getRange(i + 2, 1, 1, sh.getLastColumn()).getValues()[0];
    return null;
  };
  var r = find(sheet_(), 1);
  if (r) {
    out.kind = r[2]; out.summary = String(r[9] || '').slice(0, 2000); out.qty = String(r[10] || '').slice(0, 300); out.due = (r[11] instanceof Date ? Utilities.formatDate(r[11], 'Asia/Tokyo', 'yyyy-MM-dd') : String(r[11] || '')).slice(0, 200);
    out.files = String(r[15] || '') || /\d+件/.test(String(r[17] || '')) ? 1 : 0;
    var items = [], cur = null;
    String(r[14] || '').split('\n').forEach(function (line) {
      var m = line.match(/^([^:\n]{1,40}): ?(.*)$/);
      if (m && !/^\s/.test(line)) { cur = [m[1], m[2]]; items.push(cur); } else if (cur) cur[1] += '\n' + line;
    });
    out.items = items.filter(function (x) { return x[1] && !OFFER_HIDE.test(x[0]); }).slice(0, 40)
      .map(function (x) { return [x[0].slice(0, 60), x[1].slice(0, 3000)]; });
  }
  var t = find(ss.getSheetByName('依頼の時期'), 1);
  if (t) { out.steps = String(t[3] || '').split('\n').filter(String); out.mat = String(t[4] || ''); out.flex = String(t[6] || ''); out.from = slotMonth_(t[7]); out.to = slotMonth_(t[8]); out.bundle = t[10] === 'まとめてよい'; }
  return out;
}

function offerView_(p) {
  if (!limit_('o', 2000)) return {ok: false, error: 'busy'};
  var f = offerFind_(p.k);
  if (!f) return {ok: false, error: 'key'};
  f.sh.getRange(f.row, 10).setValue(new Date());
  var v = f.v, st = String(v[4] || '未回答'), ans = null;
  Object.keys(OFFER_STATE).forEach(function (a) { if (OFFER_STATE[a] === st) ans = a; });
  return {ok: true, company: String(v[1]), state: ans, when: String(v[6] || ''), price: String(v[7] || ''), msg: String(v[8] || ''),
    answered: v[5] instanceof Date ? Utilities.formatDate(v[5], 'Asia/Tokyo', 'yyyy-MM-dd HH:mm') : '', req: offerSummary_(v[0])};
}

function offerReply_(p) {
  if (!limit_('or', 500)) return {ok: false, error: 'busy'};
  var f = offerFind_(p.k);
  if (!f) return {ok: false, error: 'key'};
  var a = String(p.answer || '');
  if (a === 'stop') return mailStop_(f);
  if (!OFFER_STATE[a]) return {ok: false, error: 'answer'};
  var s = function (v, n) { return String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b-\u001f]/g, '').slice(0, n); };
  var msg = s(p.msg, 3000), why = [].concat(p.reasons || []).map(function (x) { return s(x, 40); }).slice(0, 6);
  if (a === 'question' && !msg.trim()) return {ok: false, error: 'msg'};
  if (a === 'decline' && why.length) msg = '理由: ' + why.join('、') + (msg ? '\n' + msg : '');
  var now = new Date(), v = f.v, hist = String(v[12] || '');
  if (v[4] && v[4] !== '未回答') hist = (Utilities.formatDate(v[5] instanceof Date ? v[5] : now, 'Asia/Tokyo', 'MM-dd HH:mm') + ' ' + v[4] + (v[8] ? '：' + String(v[8]).slice(0, 200) : '') + '\n' + hist).slice(0, 5000);
  f.sh.getRange(f.row, 5, 1, 5).setValues([[OFFER_STATE[a], now, s(p.when, 100), s(p.price, 200), msg].map(safe_)]);
  f.sh.getRange(f.row, 13).setValue(safe_(hist));
  try {
    var to = CONFIG.ADMIN_EMAIL || Session.getEffectiveUser().getEmail();
    MailApp.sendEmail({to: to, subject: '[KATACHI] 工場の返事：' + OFFER_STATE[a] + ' ' + v[1] + '（' + v[0] + '）',
      body: v[1] + ' から、受付 ' + v[0] + ' の打診に返事がありました。\n\n■ 答え\n' + OFFER_STATE[a] +
        (p.when ? '\n\n■ 着手できる時期\n' + s(p.when, 100) : '') + (p.price ? '\n\n■ 見積の目安\n' + s(p.price, 200) : '') + (msg ? '\n\n■ メッセージ\n' + msg : '') +
        '\n\n一覧（「工場への打診」タブ）: ' + f.sh.getParent().getUrl()});
  } catch (err) { console.error(err); }
  if (a === 'accept') { try { offerShare_(f, {when: s(p.when, 100), price: s(p.price, 200), msg: msg}); } catch (err) { console.error(err); } }
  if (a === 'question' || a === 'decline') { try { offerTell_(f, a, msg); } catch (err) { console.error(err); } }
  return {ok: true, state: a};
}

// 工場の「質問」「断る」も依頼者に知らせる（2026-12-23、工場の返事が依頼者に届かず止まらないように）。
// 質問は依頼者がこのメールに返信すれば、KATACHI の担当者が会社に伝える（依頼者の連絡先は会社に伝えない）
var ASK_TEXT = {
  ja: {q: '【KATACHI】{co} から質問が届きました（{id}）', d: '【KATACHI】{co} から返事が届きました（{id}）', hi: 'KATACHI をご利用いただきありがとうございます。',
    ql: '受付 {id} の見積の依頼について、{co} から質問が届きました。', qa: 'このメールに返信してお答えください。KATACHI の担当者が {co} にお伝えします（あなたのお名前・連絡先は伝えません）。',
    dl: '受付 {id} の見積の依頼について、{co} から「今回はお受けできない」と返事がありました。', da: 'ほかにお届けしている会社の返事をお待ちください。ほかの会社にも頼みたいときは、このメールに返信してお知らせください。担当者が候補をご提案します。'},
  en: {q: '[KATACHI] {co} has a question ({id})', d: '[KATACHI] Reply from {co} ({id})', hi: 'Thank you for using KATACHI.',
    ql: '{co} has a question about your quote request {id}.', qa: 'Please reply to this email with your answer. Our staff will pass it to {co} (your name and contact details are not shared).',
    dl: '{co} has replied that they cannot take on your quote request {id} this time.', da: 'Please wait for replies from the other companies. If you would like to ask more companies, reply to this email and our staff will suggest some.'},
  zh: {q: '【KATACHI】{co} 发来了问题（{id}）', d: '【KATACHI】{co} 的回复（{id}）', hi: '感谢您使用 KATACHI。',
    ql: '关于受理编号 {id} 的报价委托，{co} 发来了问题。', qa: '请直接回复本邮件作答。KATACHI 的工作人员会转达给 {co}（不会告知您的姓名和联系方式）。',
    dl: '关于受理编号 {id} 的报价委托，{co} 回复「这次无法承接」。', da: '请等待其他公司的回复。如想委托更多公司，请回复本邮件，工作人员会为您推荐。'}
};
function offerTell_(f, a, msg) {
  var v = f.v, id = String(v[0]), co = String(v[1]), q = reqRow_(id);
  if (!q) return {ok: false, error: 'request'};
  var email = String(q.r[4] || '').trim(), L = ASK_TEXT[q.r[3]] || ASK_TEXT.ja;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return {ok: false, error: 'email'};
  var r = function (t) { return String(t).replace(/\{co\}/g, co).replace(/\{id\}/g, id); };
  var body = [L.hi, '', r(a === 'question' ? L.ql : L.dl), '', msg ? msg : '', msg ? '' : null, r(a === 'question' ? L.qa : L.da), '', CONFIG.SITE_URL].filter(function (x) { return x !== null; }).join('\n');
  MailApp.sendEmail({to: email, name: CONFIG.SERVICE_NAME, subject: r(a === 'question' ? L.q : L.d), body: body});
  offerNote_(String(v[11]), (a === 'question' ? '質問を依頼者に転送 ' : '断りを依頼者に知らせた ') + Utilities.formatDate(new Date(), 'Asia/Tokyo', 'MM-dd HH:mm'));
  return {ok: true};
}

// 工場が「受ける」を選んだとき：その工場に依頼者のお名前・メール・電話を送り、依頼者に知らせる（Nori 2026-12-01「事業者が受ける場合のみ個人情報を共有する」）。
// 1つの打診につき1回だけ（「履歴」に「連絡先を共有」）。工場のメールが分からない打診（人が送ったリンク）は、運営者に手で伝えてもらう。
var SHARE_TEXT = {
  ja: {subj: '【KATACHI】{co} が依頼を受けると返事しました（{id}）', hi: 'KATACHI をご利用いただきありがとうございます。', lead: '受付 {id} の見積の依頼に、{co} から「受ける」と返事がありました。',
    when: '着手できる時期', price: '見積の目安', msg: 'メッセージ', mail: 'あなたのお名前・メール・電話を {co} にお伝えしました。このあとは {co} からこのメールアドレスに直接ご連絡が届きます。',
    hand: '{co} へは、KATACHI の担当者があなたのお名前・ご連絡先をお伝えします。', note: 'まだ発注は決まっていません。見積の内容をご覧になってから決めてください。届かないときや困ったときは、このメールにご返信ください。'},
  en: {subj: '[KATACHI] {co} has accepted your request ({id})', hi: 'Thank you for using KATACHI.', lead: '{co} has answered "Accept" to your quote request {id}.',
    when: 'Can start', price: 'Estimate', msg: 'Message', mail: 'We have shared your name, email and phone number with {co}. {co} will contact you directly at this email address.',
    hand: 'Our staff will pass your name and contact details to {co}.', note: 'Nothing is ordered yet. Please decide after you see the quote. If you hear nothing or need help, reply to this email.'},
  zh: {subj: '【KATACHI】{co} 已回复接单（{id}）', hi: '感谢您使用 KATACHI。', lead: '{co} 已对您的报价委托 {id} 回复「接单」。',
    when: '可开始时间', price: '报价参考', msg: '留言', mail: '我们已将您的姓名、邮箱和电话告知 {co}。之后 {co} 会直接联系此邮箱。',
    hand: 'KATACHI 的工作人员会将您的姓名和联系方式告知 {co}。', note: '尚未下单。请看过报价后再决定。如未收到联系或有疑问，请回复此邮件。'}
};
function offerShare_(f, ans) {
  var v = f.v, id = String(v[0]), co = String(v[1]), k = String(v[11]);
  if (/連絡先を共有/.test(String(v[12] || ''))) return {ok: true, already: true};
  var main = sheet_(), n = main.getLastRow() - 1, req = null;
  if (n > 0) { var ids = main.getRange(2, 1, n, 1).getValues(); for (var i = ids.length - 1; i >= 0; i--) if (String(ids[i][0]) === id) { req = main.getRange(i + 2, 1, 1, HEAD.length).getValues()[0]; break; } }
  if (!req) return {ok: false, error: 'request'};
  var who = {name: String(req[5] || '').trim(), kind: String(req[6] || '').trim(), email: String(req[4] || '').trim(), tel: String(req[7] || '').trim(), lang: SHARE_TEXT[req[3]] ? String(req[3]) : 'ja'};
  var files = String(req[15] || '') || /\d+件/.test(String(req[17] || ''));
  var m = mailMap_()[co], to = m && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m.email) ? m.email : '';
  var now = new Date(), admin = CONFIG.ADMIN_EMAIL || Session.getEffectiveUser().getEmail();
  var body = [co + ' ご担当者さま', '',
    '「受ける」を選んでいただき、ありがとうございます。受付番号 ' + id + ' の依頼者のご連絡先をお送りします。',
    'このあとは、依頼者に直接ご連絡ください（見積の内容・発注の条件は、貴社と依頼者で決めてください）。', '',
    '■ 依頼者', 'お名前・会社名: ' + (who.name || '（記入なし）'), who.kind ? '区分: ' + who.kind : '', 'メール: ' + who.email, who.tel ? '電話: ' + who.tel : '',
    '', '■ 依頼の要点', OFFER_URL + k,
    files ? '\n写真・図面などの添付は、KATACHI から追ってお送りします。' : '', '',
    '――――――――――', '送信者: KATACHI（' + MAIL_FROM_NAME + '）', (senderAddr_() ? '住所: ' + senderAddr_() : ''), '運営者の情報: ' + CONFIG.SITE_URL + 'privacy/#operator', 'お問い合わせ: このメールにご返信ください'
  ].filter(function (x, i, a) { return x !== '' || a[i - 1] !== ''; }).join('\n');
  var sentCo = false;
  if (to && who.email) { try { factorySend_(to, '【KATACHI】ご依頼者の連絡先（受付番号 ' + id + '）', body); sentCo = true; } catch (err) { console.error(err); } }
  var L = SHARE_TEXT[who.lang], r = function (t) { return String(t).replace(/\{co\}/g, co).replace(/\{id\}/g, id); };
  if (who.email) {
    try {
      MailApp.sendEmail({to: who.email, name: CONFIG.SERVICE_NAME, subject: r(L.subj), body: [L.hi, '', r(L.lead), '',
        ans.when ? L.when + ': ' + ans.when : '', ans.price ? L.price + ': ' + ans.price : '', ans.msg ? L.msg + ': ' + ans.msg : '', '',
        r(sentCo ? L.mail : L.hand), '', L.note, '', CONFIG.SITE_URL].filter(function (x, i, a) { return x !== '' || a[i - 1] !== ''; }).join('\n')});
    } catch (err) { console.error(err); }
  }
  offerNote_(k, '連絡先を共有 ' + Utilities.formatDate(now, 'Asia/Tokyo', 'MM-dd HH:mm') + (sentCo ? '（' + to + ' にメール）' : '（工場のメールが無い：手で伝える）'));
  try {
    MailApp.sendEmail({to: admin, subject: '[KATACHI] 連絡先を共有' + (sentCo ? 'しました' : 'してください') + '：' + co + '（' + id + '）',
      body: sentCo ? co + ' が受ける返事をしたので、依頼者のお名前・メール・電話をその会社（' + to + '）に送り、依頼者にも知らせました。' + (files ? '\n添付ファイルがあります。受付ファイルのフォルダを ' + co + ' に共有してください。' : '') + '\n\n---- 送った本文 ----\n' + body
        : co + ' が受ける返事をしましたが、工場のメールが分かりません。依頼者のご連絡先を手で伝えてください（依頼者には「担当者がお伝えします」と知らせました）。\n\n' + body});
  } catch (err) { console.error(err); }
  return {ok: true, sent: sentCo};
}

// ---------- 見積の依頼を工場へメールで届ける（Nori 2026-11-15「依頼をメールで出せるところは、依頼を出せる作りにしてほしい」） ----------
// 1. 会社の公開メールを集める: 関数 setupMail を1回実行すると、collectMail が10分ごとに動き、サイトの data/companies.json の
//    国内の会社の公式サイト（トップと「お問い合わせ」「会社概要」のページ）を読み、掲載されたメールアドレスを「工場のメール」タブに入れる。
//    公式サイトと同じドメインか、フリーメール・プロバイダ（.ne.jp）のアドレスだけ使う。採用・個人情報の窓口などは使わない。
//    「営業・広告のメールはお断り」のような表示があるページの会社には送らない（状態「営業お断りの表示」）。
//    アドレスは公開リポジトリやサイトには載せない（このシートの中だけ）。状態を手で「送らない（手で止める）」にすれば送らない。
// 2. 依頼者は見積の依頼で「メールのわかる会社にはKATACHIから届ける」を選んで送る（サイトは type:'mailable' で、届けられる会社名だけを聞く）。
//    受付は送られたらすぐ、KATACHI の見積窓口（MAIL_FROM）からその会社に送る（Nori 2026-12-01「ペットと同じように、申し込みをうちのメールベースで送りつけよう」）。
//    前の形（確認メールの「◯社に送る」ボタン ?send=鍵 → type:'rfqsend'）の鍵は、届いている確認メールのために残す。
// 3. 工場に送るのは依頼の要点と打診リンク（/reply/）だけ。依頼者の名前・メール・電話・会社名・納品先は送らない（offerSummary_ と同じ）。
//    工場が打診ページで「受ける」を選んだときだけ、その工場に依頼者のお名前・メール・電話を送り、依頼者にも知らせる（offerShare_。Nori 2026-12-01「事業者が受ける場合のみ個人情報を共有する」）。
//    送った記録は「メール送信」タブと「工場への打診」タブに入り、運営者に控えが届く。工場が配信停止を押すと、その会社には以後送らない。
// 4. 特定電子メール法の表示：送信者は KATACHI。名前と住所（スクリプトのプロパティ MAIL_SENDER_ADDR。リポジトリには書かない）・配信停止のリンクを末尾に載せる。
//    住所は MAIL_SENDER_ADDR が入っていれば載せる。空でも送る（Nori 2026-12-14「住所なしでメールを送る」。それまでは空だと全部止まり、依頼が工場に届かなかった）。
//    止めたいときは MAIL_SEND を off にする。Gmail の1日の送信数（無料のアカウントは100通）を超えないよう、残りが少ないときは送らない。
var MAIL_HEAD = ['会社名', '都道府県', '公式サイト', 'メール', '見つけたページ', '状態', '確認日', 'メモ',
  'フォーム', 'フォームのページ', 'フォームの項目', '外部フォーム', '連絡手段', 'カテゴリ'];
// 連絡手段（Nori 2026-11-15「フォームの会社はどこで、メールで送れるのはどこで、両方可能なのはどこで」）
var CONTACT_KINDS = ['両方', 'メールのみ', 'フォームのみ', 'どちらも見つからない', '読めない'];
var MAIL_OK = '送れる';
var SEND_HEAD = ['受付番号', '会社名', '宛先', '状態', '確認の鍵', '作成日時', '送信日時', '打診リンク', 'メモ', '届け方', '依頼者の同意'];
var MAIL_CFG = {
  PER_REQUEST: 10,        // 1件の依頼でメールを送る会社の上限
  DAILY: 60,              // 1日に工場へ送るメールの上限
  PER_COMPANY_DAY: 2,     // 同じ会社に1日に送る上限
  PER_REQUESTER_DAY: 3,   // 同じ依頼者（メール）が1日に送れる依頼の数
  RESERVE: 20,            // Gmail の残り送信数がこれ以下なら送らない（受付・控えのメールのため）
  KEY_DAYS: 7,            // 確認メールのボタンが使える日数
  BATCH: 20,              // 集めるとき、一度に読むサイトの数
  RUN_MS: 180000          // 1回の実行で使う時間（6分の上限より十分短く。最後のまとまりの読み込みで上限を超えないように）
};
var MAIL_FREE = /(^|\.)(gmail\.com|googlemail\.com|yahoo\.co\.jp|ymail\.ne\.jp|icloud\.com|me\.com|outlook\.com|outlook\.jp|hotmail\.com|hotmail\.co\.jp|live\.jp|msn\.com|nifty\.com|ocn\.ne\.jp|biglobe\.ne\.jp|so-net\.ne\.jp|plala\.or\.jp|dion\.ne\.jp|ezweb\.ne\.jp|docomo\.ne\.jp|softbank\.ne\.jp|[a-z0-9-]+\.ne\.jp)$/i;
var MAIL_BAD_LOCAL = /^(recruit|recruiting|saiyo|saiyou|jinji|career|careers|job|jobs|entry|privacy|kojinjoho|personal|noreply|no-reply|donotreply|do-not-reply|postmaster|abuse|mailer-daemon|ir|press|kouhou|koho|hr|newsletter|magazine|mag|unsubscribe|test|sample|example|xxx|yourname|name|email|mail-address)$/i;
var MAIL_BAD_DOMAIN = /(^|\.)(example\.(com|jp|co\.jp|net|org)|sentry\.io|sentry-next\.wixpress\.com|wixpress\.com|domain\.com|xxx\.(com|jp|co\.jp)|sample\.(com|jp))$|\.(png|jpe?g|gif|webp|svg|css|js|ico)$/i;
var MAIL_GOOD_LOCAL = /^(info|information|contact|contacts|sales|eigyo|eigyou|eigyoubu|otoiawase|toiawase|inquiry|inquiries|enquiry|mail|office|order|orders|support|shop|customer|soudan|webinfo|honsha|honbu|seisan|seizo|seizou|kojo|koujou|factory)\b/i;
var MAIL_REFUSE = /((営業|広告|宣伝|セールス|勧誘|売り込み)(目的)?[^。\n<>]{0,25}(メール|ご連絡|連絡|お問い?合わ?せ|問合せ|電話)[^。\n<>]{0,25}(お断り|ご遠慮|遠慮|拒否|受け付けて(お|い)りません|お受けして(お|い)りません|控え)|特定電子メール[^。\n<>]{0,40}(拒否|お断り|同意しない)|未承諾広告)/;

function mailHost_(u) { var m = String(u || '').match(/^https?:\/\/([^\/?#:]+)/i); return m ? m[1].toLowerCase().replace(/^www\d?\./, '') : ''; }
function mailSameDomain_(dom, host) {
  dom = String(dom || '').toLowerCase(); host = String(host || '').toLowerCase();
  if (!dom || !host) return false;
  if (dom === host || host.slice(-dom.length - 1) === '.' + dom || dom.slice(-host.length - 1) === '.' + host) return true;
  // 「会社名.co.jp」と「会社名.jp」のように、名前の部分が同じ
  var core = function (h) { var p = h.split('.'); var n = /^(co|or|ne|ac|go|lg|ed|gr)$/.test(p[p.length - 2] || '') && p.length >= 3 ? p[p.length - 3] : p[p.length - 2]; return n || ''; };
  var a = core(dom), b = core(host);
  return a.length >= 4 && a === b;
}

// ページの文字からメールアドレスを拾う。戻り値 [{email, score}]（よい順）
function mailFind_(html, host, isContact) {
  var s = String(html || '');
  var t = s.replace(/<!--[\s\S]*?-->/g, ' ');
  var raw = [];
  (t.match(/mailto:([^"'?\s>]+)/gi) || []).forEach(function (m) { try { raw.push([decodeURIComponent(m.slice(7)), 2]); } catch (e) { raw.push([m.slice(7), 2]); } });
  var txt = t.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&#64;|&#x40;|＠/g, '@').replace(/&nbsp;/g, ' ');
  (txt.match(/[A-Za-z0-9._%+-]+\s?@\s?[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g) || []).forEach(function (m) { raw.push([m.replace(/\s/g, ''), 0]); });
  var seen = {}, out = [];
  raw.forEach(function (x) {
    var e = String(x[0]).trim().replace(/^[.\-]+|[.\-]+$/g, '').toLowerCase();
    var m = e.match(/^([a-z0-9._%+-]+)@([a-z0-9.-]+\.[a-z]{2,})$/);
    if (!m || e.length > 80) return;
    var local = m[1], dom = m[2];
    if (MAIL_BAD_LOCAL.test(local) || MAIL_BAD_DOMAIN.test(dom)) return;
    var same = mailSameDomain_(dom, host), free = !same && MAIL_FREE.test(dom);
    if (!same && !free) return;
    var sc = (same ? 4 : 1) + (MAIL_GOOD_LOCAL.test(local) ? 2 : 0) + (isContact ? 1 : 0) + x[1];
    if (seen[e] == null || sc > out[seen[e]].score) { if (seen[e] == null) { seen[e] = out.length; out.push({email: e, score: sc}); } else out[seen[e]].score = sc; }
  });
  return out.sort(function (a, b) { return b.score - a.score; });
}

// 「営業メールお断り」のような表示があるか
function mailRefuses_(html) {
  var txt = String(html || '').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, '').replace(/[\s　]+/g, '');
  return MAIL_REFUSE.test(txt);
}

// 「お問い合わせ」「会社概要」のページのURL（同じサイトの中だけ、よい順に2つまで）
function mailLinks_(html, base) {
  var bm = String(base || '').match(/^(https?:\/\/[^\/?#]+)(\/[^?#]*)?/i);
  if (!bm) return [];
  var origin = bm[1], dir = (bm[2] || '/').replace(/[^\/]*$/, ''), host = mailHost_(base), list = [], seen = {};
  var re = /<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]{0,300}?)<\/a>/gi, m;
  while ((m = re.exec(String(html || ''))) && list.length < 200) {
    var href = m[1].trim(), text = m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, '') + ' ' + ((m[0].match(/alt\s*=\s*["']([^"']*)["']/i) || [])[1] || '');
    if (/^(mailto:|tel:|javascript:|#)/i.test(href) || /\.(pdf|jpe?g|png|gif|zip|docx?|xlsx?)(\?|$)/i.test(href)) continue;
    var u = /^https?:\/\//i.test(href) ? href : /^\/\//.test(href) ? 'https:' + href : href.charAt(0) === '/' ? origin + href : origin + dir + href.replace(/^\.\//, '');
    u = u.replace(/#.*$/, '');
    if (mailHost_(u) !== host || seen[u]) continue;
    var key = (text + ' ' + href).toLowerCase(), sc = 0;
    if (/見積|estimate|mitsumori|quote|quotation/.test(key)) sc = 4;
    else if (/お問い?合わ?せ|問合|問い合|contact|inquiry|enquiry|toiawase|otoiawase|ご相談/.test(key)) sc = 3;
    else if (/会社概要|会社案内|企業情報|会社情報|company|about|corporate|profile|outline|gaiyou|gaiyo|アクセス|access/.test(key)) sc = 1;
    if (!sc) continue;
    seen[u] = 1; list.push([u, sc]);
  }
  return list.sort(function (a, b) { return b[1] - a[1]; }).slice(0, 2).map(function (x) { return x[0]; });
}

// 文字コード（Shift_JIS・EUC-JP のサイトも読む）
function mailText_(res) {
  var ct = String((res.getHeaders() || {})['Content-Type'] || (res.getHeaders() || {})['content-type'] || '');
  var head = res.getContentText('ISO-8859-1').slice(0, 3000);
  var cs = ((ct.match(/charset=([\w-]+)/i) || head.match(/charset=["']?([\w-]+)/i) || [])[1] || 'UTF-8').toLowerCase();
  cs = /s(hift)?[-_]?jis|x-sjis|windows-31j|cp932|ms932/.test(cs) ? 'Shift_JIS' : /euc-?jp/.test(cs) ? 'EUC-JP' : /iso-2022-jp/.test(cs) ? 'ISO-2022-JP' : 'UTF-8';
  try { return res.getContentText(cs); } catch (e) { return res.getContentText(); }
}

function mailFetch_(urls) {
  var req = urls.map(function (u) { return {url: u, muteHttpExceptions: true, followRedirects: true, headers: {'User-Agent': 'Mozilla/5.0 (compatible; KATACHI-contact-check; +' + CONFIG.SITE_URL + ')'}}; });
  var res;
  try { res = UrlFetchApp.fetchAll(req); } catch (e) {
    res = req.map(function (r) { try { return UrlFetchApp.fetch(r.url, r); } catch (err) { return null; } });
  }
  return res.map(function (r) {
    if (!r || r.getResponseCode() >= 400) return null;
    var ct = String((r.getHeaders() || {})['Content-Type'] || '');
    if (ct && !/html|text/i.test(ct)) return null;
    // 埋め込み画像（data:）や長い符号の並びは読む前に外す（正規表現が長く止まらないように）
    try { return mailText_(r).slice(0, 400000).replace(/data:[^"'\s)]{80,}/g, 'data:').replace(/[A-Za-z0-9+\/=_%.-]{300,}/g, ' '); } catch (e) { return null; }
  });
}

// 1社ぶんの結果。pages = [{url, html, contact}]
function mailDecide_(web, pages) {
  var host = mailHost_(web), best = null, refuse = '', others = [];
  pages.forEach(function (p) {
    if (!p.html) return;
    if (!refuse && mailRefuses_(p.html)) refuse = p.url;
    mailFind_(p.html, host, p.contact).forEach(function (x) { if (!best || x.score > best.score) best = {email: x.email, score: x.score, page: p.url}; });
    if (!best) (String(p.html).match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || []).slice(0, 2).forEach(function (e) { if (others.indexOf(e) < 0) others.push(e); });
  });
  if (!pages.some(function (p) { return p.html; })) return {state: '読めない', email: '', page: '', memo: ''};
  if (!best) return {state: '見つからない', email: '', page: '', memo: others.length ? '別のドメインのアドレスだけ: ' + others.join(' ') : ''};
  if (refuse) return {state: '営業お断りの表示', email: best.email, page: best.page, memo: '表示のあるページ: ' + refuse};
  return {state: MAIL_OK, email: best.email, page: best.page, memo: ''};
}

function mailTab_() {
  var sh = slotTab_('工場のメール', MAIL_HEAD);
  if (sh.getLastColumn() < MAIL_HEAD.length) sh.getRange(1, 1, 1, MAIL_HEAD.length).setValues([MAIL_HEAD]);
  return sh;
}

// 問い合わせ・見積のフォーム。pages = [{url, html, contact}]。戻り値 {form:'あり'|'なし'|'', page, items, ext}
var FORM_EXT = /(docs\.google\.com\/forms|forms\.gle|form\.run|formrun|formzu|formmailer|form-mailer|tayori|hubspot|hsforms|mktoweb|pardot|kintone|jotform|questant|typeform|tally\.so|ssl\.form-mailer)/i;
function mailForm_(pages) {
  var hit = null, ext = '', link = '';
  pages.slice().sort(function (a, b) { return (b.contact ? 1 : 0) - (a.contact ? 1 : 0); }).forEach(function (p) {
    if (!p.html) return;
    var e = String(p.html).match(FORM_EXT);
    if (e && !ext) { ext = e[1].toLowerCase(); link = p.url; }
    if (!hit) { var t = surveyFormText_(p.html); if (t) hit = {url: p.url, text: t}; }
  });
  if (!pages.some(function (p) { return p.html; })) return {form: '', page: '', items: '', ext: ''};
  if (hit) return {form: 'あり', page: hit.url, items: SURVEY_ITEMS.filter(function (it) { return it[1].test(hit.text); }).map(function (it) { return it[0]; }).join('、'), ext: ext};
  if (ext) return {form: 'あり', page: link, items: '（外部のフォームのため項目は読めない）', ext: ext};
  return {form: 'なし', page: '', items: '', ext: ''};
}
function contactKind_(state, form) {
  if (state === '読めない') return '読めない';
  var m = state === MAIL_OK, f = form === 'あり';
  return m && f ? '両方' : m ? 'メールのみ' : f ? 'フォームのみ' : 'どちらも見つからない';
}
// 会社の主な工程から、見積フォーム調査と同じカテゴリ
function contactCat_(data, r) {
  var first = (data.caps || [])[(r[5] || [])[0]], c = SURVEY_CATS.filter(function (x) { return x[1].indexOf(first) >= 0; })[0];
  return c ? c[0] : 'その他';
}
function sendTab_() {
  var sh = slotTab_('メール送信', SEND_HEAD);
  if (sh.getLastColumn && sh.getLastColumn() < SEND_HEAD.length) sh.getRange(1, 1, 1, SEND_HEAD.length).setValues([SEND_HEAD]);  // 「届け方」の列を足した（2026-12-23）
  return sh;
}

// 10分ごとに集める（はじめの1回だけ実行する）。全部読み終わると止まり、運営者にメールが届く
function setupMail() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'collectMail') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('collectMail').timeBased().everyMinutes(10).create();
  mailTab_(); sendTab_();
  collectMail();
}

// もう一度はじめから集め直す（新しい会社が増えたとき。すでにある会社は上書きしない）
function restartMail() { PropertiesService.getScriptProperties().setProperty('MAIL_CURSOR', '0'); setupMail(); }

function collectMail() {
  // 長く動くので、受付（写真の受け取り・メール送信）と同じ鍵は使わない。同時に2つ動かないようにだけする
  var run = runGuard_('collectMail', 360); if (!run) return;
  try {
    var t0 = Date.now(), props = PropertiesService.getScriptProperties();
    var data = siteCompanies_();
    var list = (data.c || []).filter(function (r) { return (r[1] || 'JP') === 'JP' && /^https?:\/\//i.test(String(r[4] || '')); });
    var byName = {}; list.forEach(function (r) { if (!byName[r[0]]) byName[r[0]] = r; });
    var sh = mailTab_(), have = {}, redo = [];
    // 前に読んだ会社で、まだフォームと連絡手段を見ていない行（2026-11-15 より前の行）
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 13).getValues().forEach(function (r, i) {
      have[String(r[0])] = 1;
      if (!r[12] && r[2]) redo.push({row: i + 2, r: byName[r[0]] || [r[0], 'JP', r[1], '', r[2], []]});
    });
    var cur = Number(props.getProperty('MAIL_CURSOR') || 0);
    var readOne = function (items) { return mailRead_(data, items); };
    // 前の実行が同じまとまりの途中で時間切れになっていたら、そのまとまりは「読めない（時間切れ）」にして先へ進む（同じ所で止まり続けないように）
    var stuck = props.getProperty('MAIL_INFLIGHT') || '', stuckRow = function (x) {
      var r = x.r; return [r[0], r[2] || '', r[4], '', '', '読めない', Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd'), '時間切れ（サイトが重い）', '', '', '', '', '読めない', contactCat_(data, r)].map(safe_);
    };
    while (redo.length && Date.now() - t0 < MAIL_CFG.RUN_MS) {
      var part = redo.splice(0, MAIL_CFG.BATCH), tag = 'r' + part[0].row;
      var rows = stuck === tag ? part.map(stuckRow) : (props.setProperty('MAIL_INFLIGHT', tag), readOne(part));
      part.forEach(function (x, i) { sh.getRange(x.row, 1, 1, MAIL_HEAD.length).setValues([rows[i]]); });
      props.deleteProperty('MAIL_INFLIGHT'); stuck = '';
    }
    while (!redo.length && cur < list.length && Date.now() - t0 < MAIL_CFG.RUN_MS) {
      var batch = list.slice(cur, cur + MAIL_CFG.BATCH).filter(function (r) { return !have[r[0]]; }).map(function (r) { return {r: r}; });
      cur += MAIL_CFG.BATCH;
      if (batch.length) {
        batch.forEach(function (x) { have[x.r[0]] = 1; });
        var tg = 'c' + (cur - MAIL_CFG.BATCH);
        var add = stuck === tg ? batch.map(stuckRow) : (props.setProperty('MAIL_INFLIGHT', tg), readOne(batch));
        sh.getRange(sh.getLastRow() + 1, 1, add.length, MAIL_HEAD.length).setValues(add);
      }
      props.setProperty('MAIL_CURSOR', String(cur));
      props.deleteProperty('MAIL_INFLIGHT'); stuck = '';
    }
    if (!redo.length && cur >= list.length) {
      ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'collectMail') ScriptApp.deleteTrigger(t); });
      var sum = contactTally();
      MailApp.sendEmail({to: CONFIG.ADMIN_EMAIL || Session.getEffectiveUser().getEmail(), subject: '[KATACHI] 工場のメール・フォームを集め終わりました',
        body: sum + '\n\n「工場のメール」「連絡手段まとめ」タブ: ' + sh.getParent().getUrl()});
    }
  } finally { run.done(); }
}

// 「工場のメール」タブから「連絡手段まとめ」タブを作る（集め終わると自動。途中でも実行できる）。戻り値は件数の文
function contactTally() {
  var sh = mailTab_(), n = sh.getLastRow() - 1;
  if (n < 1) return '';
  var v = sh.getRange(2, 1, n, MAIL_HEAD.length).getValues().filter(function (r) { return r[12]; });
  var cats = [], by = {}, all = {n: 0, k: {}, form: 0, hit: SURVEY_ITEMS.map(function () { return 0; }), ext: 0};
  var add = function (o, r) {
    o.n++; o.k[r[12]] = (o.k[r[12]] || 0) + 1;
    if (r[8] === 'あり') { if (/外部のフォーム/.test(r[10])) o.ext++; else { o.form++; var it = String(r[10]).split('、'); SURVEY_ITEMS.forEach(function (x, i) { if (it.indexOf(x[0]) >= 0) o.hit[i]++; }); } }
  };
  v.forEach(function (r) {
    var c = String(r[13] || 'その他');
    if (!by[c]) { by[c] = {n: 0, k: {}, form: 0, hit: SURVEY_ITEMS.map(function () { return 0; }), ext: 0}; cats.push(c); }
    add(by[c], r); add(all, r);
  });
  cats.sort(function (a, b) { return by[b].n - by[a].n; });
  var cols = cats.map(function (c) { return by[c]; }).concat([all]), head = ['項目'].concat(cats).concat(['全体']);
  var rows = [['読んだ会社'].concat(cols.map(function (o) { return o.n; }))];
  CONTACT_KINDS.forEach(function (k) { rows.push([k].concat(cols.map(function (o) { return o.k[k] || 0; }))); });
  rows.push(['（フォームの項目：読めたフォームのうち、その項目がある割合 %）'].concat(cols.map(function () { return ''; })));
  rows.push(['項目を読めたフォーム'].concat(cols.map(function (o) { return o.form; })));
  rows.push(['外部サービスのフォーム（項目は読めない）'].concat(cols.map(function (o) { return o.ext; })));
  SURVEY_ITEMS.forEach(function (x, i) { rows.push([x[0]].concat(cols.map(function (o) { return o.form ? Math.round(o.hit[i] * 100 / o.form) : ''; }))); });
  var out = slotTab_('連絡手段まとめ', head);
  out.clear(); out.getRange(1, 1, 1, head.length).setValues([head]);
  out.getRange(2, 1, rows.length, head.length).setValues(rows);
  return '読んだ会社 ' + all.n + '社\n' + CONTACT_KINDS.map(function (k) { return k + ': ' + (all.k[k] || 0) + '社'; }).join('\n');
}

// 送信者の表示（特定電子メール法）が入っていて、止めていないときだけ送る
// 2026-12-14 Nori「住所なしでメールを送る」：住所（MAIL_SENDER_ADDR）が空でも送る。入っていれば末尾に載せる
function mailOn_() { return prop_('MAIL_SEND') !== 'off'; }
// 特定電子メール法の送信者の住所（KATACHI の運営者）。スクリプトのプロパティ MAIL_SENDER_ADDR
function senderAddr_() { return String(prop_('MAIL_SENDER_ADDR') || '').trim(); }
// 会社名 → {row, email, state, page, date, form}
function mailMap_() {
  var sh = mailTab_(), n = sh.getLastRow() - 1, out = {};
  if (n < 1) return out;
  sh.getRange(2, 1, n, 11).getValues().forEach(function (r, i) {
    var k = String(r[0]);
    if (k && !out[k]) out[k] = {row: i + 2, email: String(r[3] || '').trim(), state: String(r[5] || ''), page: String(r[4] || ''), site: String(r[2] || ''), date: r[6], form: String(r[8] || '') === 'あり' ? String(r[9] || '') : '', items: String(r[10] || '')};
  });
  return out;
}
function mailUsable_(m) { return !!(m && m.state === MAIL_OK && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m.email)); }
function mailStopped_(m) { return !!(m && /配信停止/.test(m.state)); }

// サイトが「メールで届けられる会社」を聞く。アドレスは返さない。stop は KATACHI からの依頼の受け付けを止めた会社（配信停止）
function mailable_(p) {
  if (!limit_('m', 3000)) return {ok: false, error: 'busy'};
  var map = mailMap_(), names = [].concat(p.names || []).slice(0, 40).map(function (x) { return String(x).slice(0, 120); });
  var stop = names.filter(function (n) { return mailStopped_(map[n]); });
  // 問い合わせフォームで届ける会社のうち、フォームに電話番号・住所の欄がある会社（必須なら依頼者の電話番号・住所を記入する）
  var pii = formOn_() ? names.filter(function (n) { var m = map[n]; return m && !mailUsable_(m) && m.form && m.state !== '営業お断りの表示' && !mailStopped_(m) && /電話|住所/.test(m.items); }) : [];
  if (!mailOn_()) return {ok: true, on: false, names: [], stop: stop, pii: pii, terms: PII_TERMS};
  return {ok: true, on: true, names: names.filter(function (n) { return mailUsable_(map[n]); }), stop: stop, pii: pii, terms: PII_TERMS, max: MAIL_CFG.PER_REQUEST};
}

// ---------- 申し込みを必ず届ける（Nori 2026-12-23「申し込みが受け付けられない状態を撲滅してね。事業者の連絡先が分からないとかも含めて」） ----------
// 依頼の送り先の会社ごとに「メール送信」タブへ1行入れ、状態で届け方を決める。依頼者にはまだ届いていない会社を「届いた」と言わない。
//   送信待ち            … 公開メールのわかる国内の会社。すぐ KATACHI の見積窓口から送る
//   送信待ち（あとで）  … Gmail の1日の上限・同じ会社への上限・送信エラー・MAIL_SEND=off。deliverPending（1時間ごと）が送り直す
//   連絡先を調べ直し    … 「工場のメール」タブに無い／前に読めなかった・見つからなかった（14日より前）。deliverPending が公式サイトを読み直す
//   フォームで送る      … メールが無く問い合わせフォームがある会社。deliverPending が KATACHI としてフォームから送り、送れたら「手で届けた」（届いた）にする（2026-12-23 Nori「あなたでやって」）
//   届けられない        … 営業お断りの表示・運営者が止めた・メールもフォームも無い・フォームが画像認証などで送れない。依頼者にほかの会社を選んで送り直せると知らせる
//   手で届ける          … 海外の会社・依頼者がメールでの送付を外した・上限を超えた。運営者に貼り付ける文を知らせ、届けたら markSent('受付番号', '会社名', 'フォーム')
//   送らない（配信停止）… 会社が KATACHI からの依頼の受け付けを止めた（今までどおり送らない）。依頼者には届けられないと伝える
var DLV = {WAIT: '送信待ち', LATER: '送信待ち（あとで）', RECHECK: '連絡先を調べ直し', HAND: '手で届ける', DONE: '手で届けた', BLOCK: '送らない（配信停止）', SENT: '送信済み'};
var DLV_RECHECK_DAYS = 14;
var DLV_TOLD = '［運営者に連絡済み］';
function dlvAge_(d) { return d instanceof Date ? (Date.now() - d.getTime()) / 864e5 : (d ? (Date.now() - new Date(String(d)).getTime()) / 864e5 : 999); }
// 1社の届け方。o.noRecheck は調べ直したあと
function dlvClass_(name, country, m, o) {
  o = o || {};
  if (country && country !== 'JP') return {st: DLV.HAND, why: '海外の会社（担当者が届ける）'};
  if (mailUsable_(m)) {
    if (o.mailOff) return {st: DLV.HAND, why: '依頼者がメールでの送付を外した（担当者が届ける）'};
    return mailOn_() ? {st: DLV.WAIT, email: m.email} : {st: DLV.LATER, email: m.email, why: 'MAIL_SEND=off のあいだは送らない'};
  }
  if (mailStopped_(m)) return {st: DLV.BLOCK, why: m.state};
  // 営業お断りの表示・運営者が止めた会社には、メールもフォームも送らない（依頼者にはほかの会社を選んで送り直せると知らせる）
  if (m && m.state === '営業お断りの表示') return {st: DLV.NOWAY, why: '営業お断りの表示があるため送らない'};
  if (m && /手で止める/.test(m.state)) return {st: DLV.NOWAY, why: '運営者が止めている（' + m.state + '）'};
  if (m && m.form) return formOn_() ? {st: DLV.FORM, why: 'フォーム: ' + m.form} : {st: DLV.HAND, why: 'フォーム: ' + m.form + '（FORM_SEND=off のため担当者が届ける）'};
  // 公式サイトが分からなかった会社は日付によらず調べ直す（サイト側で公式サイトが足されていれば読める。読まずに済むので軽い）
  if (!o.noRecheck && (!m || (/読めない|見つからない/.test(m.state) && (dlvAge_(m.date) >= DLV_RECHECK_DAYS || (m.state === '見つからない' && !/^https?:\/\//i.test(m.site)))))) return {st: DLV.RECHECK, why: m ? '前の確認: ' + m.state : '連絡先をまだ調べていない'};
  return {st: DLV.NOWAY, why: '公開のメール・問い合わせフォームが見つからない'};
}

// 依頼の送り先を「メール送信」タブに入れ、メールで送れる会社にはすぐ送る。戻り値は dlvStatus_
function dlvPlan_(id, team, email, o) {
  o = o || {};
  var map = mailMap_(), key = offerKey_(), now = new Date(), rows = [], seen = {}, nWait = 0;
  var overReq = null;
  // 依頼者の電話番号・住所（電話番号・住所が必須のフォームの会社に送るときだけ使う）。運営者が送り先を足すときは、同じ依頼の前の行から引き継ぐ
  var pii = piiPack_(o.pii);
  if (!pii) dlvRows_(function (r) { return String(r[0]) === String(id) && piiOf_(r); }).slice(0, 1).forEach(function (x) { pii = String(x.r[10]); });
  [].concat(team || []).forEach(function (t) {
    var name = String(t && t.company || t || '').trim();
    if (!name || seen[name]) return; seen[name] = 1;
    var c = dlvClass_(name, t && t.country, map[name], o);
    if (c.st === DLV.WAIT) {
      if (++nWait > MAIL_CFG.PER_REQUEST) c = {st: DLV.HAND, why: '1件の依頼でメールを送る会社の上限を超えた'};
      else if (!o.admin && email) {
        if (overReq === null) overReq = !limit_('mr' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, String(email).toLowerCase())).slice(0, 12), MAIL_CFG.PER_REQUESTER_DAY);
        if (overReq) c = {st: DLV.HAND, why: '同じ依頼者の1日の上限を超えた（内容を確かめてから届ける）'};
      }
    }
    rows.push([id, name, c.email || '', c.st, key, now, '', '', o.note ? '補足: ' + String(o.note).slice(0, 600) : (o.admin ? '運営者が選んだ送り先' : ''), c.why || '', pii]);
  });
  if (!rows.length) return dlvStatus_(key);
  var sh = sendTab_();
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, SEND_HEAD.length).setValues(rows.map(function (r) { return r.map(safe_); }));
  if (o.defer) return dlvStatus_(key);  // 送るのはあと（rfqAfter_）
  if (nWait) { try { mailDeliver_(key); } catch (err) { console.error(err); } }
  dlvLinks_(key);
  return dlvStatus_(key);
}

// ---------- 受付のあとの送信（2026-12-27 Nori「工場への依頼のサブミットがめっちゃ時間かかる。はやくできないの」） ----------
// 受付（doPost）は依頼を記録して送り先を「メール送信」タブに入れたら、すぐ受付番号を返す。時間のかかる送信はここでまとめて行う：
//   工場へのメール（mailDeliver_）→ 手で届ける会社の打診リンク → 運営者への知らせ → 依頼者の確認メール（届いた会社・まだの会社を分けて）
// 呼ばれ方は3つで、どれか1つが1回だけ送る（預け先から取り出せた1つだけが送る）：
//   1. サイトが受付番号を受け取ってすぐ type:'rfqafter'（受付番号と合言葉）を送る
//   2. 引き金 rfqAfterRun（受付から約2分後。サイトのページが閉じられたとき）
//   3. deliverPending（1時間ごと）
var AFTER_Q = 'AFTER_Q', AFTER_WAIT = 90 * 1000;
function afterList_() { try { return JSON.parse(prop_(AFTER_Q) || '[]'); } catch (err) { return []; } }
function afterQueue_(id, key, email, p, f) {
  var tok = Utilities.getUuid().replace(/-/g, '').slice(0, 20);
  var job = {id: id, key: key, email: email, t: Date.now(), p: {type: p.type, lang: p.lang, idea: String(p.idea || '').slice(0, 4000), upload: p.upload ? {count: p.upload.count} : null,
    team: (p.team || []).slice(0, 20).map(function (t) { return {step: t.step, company: t.company, country: t.country}; })}, f: {'f-sum': f['f-sum'] || '', 'f-qty': f['f-qty'] || '', 'f-due': f['f-due'] || ''}};
  CacheService.getScriptCache().put('aj_' + id, JSON.stringify(job), 21600);
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(8000)) return '';
  try { var q = afterList_().slice(-200); q.push({id: id, tok: tok, t: job.t}); PropertiesService.getScriptProperties().setProperty(AFTER_Q, JSON.stringify(q)); } finally { lock.releaseLock(); }
  try { afterKick_(); } catch (err) { console.error(err); }
  return tok;
}
// ページが閉じられても送れるように、約2分後の引き金を1つだけ用意する
function afterKick_() {
  var c = CacheService.getScriptCache();
  if (c.get('aj_trig')) return;
  c.put('aj_trig', '1', 600);
  ScriptApp.newTrigger('rfqAfterRun').timeBased().after(2 * 60 * 1000).create();
}
// 預け先から取り出す（取り出せた呼び出しだけが送る）。tok を渡したときは合言葉が合うものだけ
function afterTake_(id, tok) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return null;
  try {
    var q = afterList_(), hit = null;
    q = q.filter(function (x) { if (!hit && x.id === id && (tok == null || x.tok === tok)) { hit = x; return false; } return true; });
    if (hit) PropertiesService.getScriptProperties().setProperty(AFTER_Q, JSON.stringify(q));
    return hit;
  } finally { lock.releaseLock(); }
}
function rfqAfter_(p) {
  if (!limit_('ra', 1000)) return {ok: false, error: 'busy'};
  var id = String(p.id || ''), tok = String(p.t || '');
  if (!/^[A-Za-z0-9:\-]{4,40}$/.test(id) || !tok) return {ok: false, error: 'key'};  // 本当の確かめは合言葉（tok）
  var hit = afterTake_(id, tok);
  if (!hit) {  // もう送った（引き金が先に送った・二重に呼ばれた）：いまの届き具合だけ返す
    var s0 = dlvSum_(dlvRows_(function (r) { return String(r[0]) === id; }));
    return {ok: true, id: id, done: true, dlv: {sent: s0.sent, pending: s0.pending, blocked: s0.blocked}};
  }
  var dv = afterRun_(hit);
  return {ok: true, id: id, dlv: dv ? {sent: dv.sent, pending: dv.pending, blocked: dv.blocked} : null};
}
function afterRun_(hit) {
  var job = null; try { job = JSON.parse(CacheService.getScriptCache().get('aj_' + hit.id) || 'null'); } catch (err) { console.error(err); }
  var q = reqRow_(hit.id); if (!q) return null;
  var r = q.r;
  if (!job) {  // キャッシュが消えた：受付の行から組み直す
    var key = (dlvRows_(function (x) { return String(x[0]) === hit.id; })[0] || {r: []}).r[4];
    job = {id: hit.id, key: String(key || ''), email: String(r[4] || ''), p: {type: 'rfq', lang: String(r[3] || 'ja'), idea: String(r[8] || ''),
      team: String(r[12] || '').split('\n').filter(String).map(function (l) { var i = l.indexOf(': '); return {step: i > 0 ? l.slice(0, i) : '', company: i > 0 ? l.slice(i + 2) : l}; })}, f: {'f-sum': String(r[9] || ''), 'f-qty': String(r[10] || ''), 'f-due': String(r[11] || '')}};
  }
  var dv = null, note = '';
  try {
    if (job.key) { try { mailDeliver_(job.key); } catch (err) { console.error(err); } dlvLinks_(job.key); dv = dlvStatus_(job.key); }
  } catch (err) { console.error(err); }
  if (dv) note = dlvAdminNote_(hit.id, dv);
  else note = '■ 届け方の準備でエラー。deliverTo(\'' + hit.id + '\', [\'会社名\']) で届けてください。';
  try { notifyAdmin_(hit.id, r, q.sh, note); } catch (err) { console.error(err); }
  try { replyUser_(hit.id, job.email, job.p, job.f, dv ? {names: dv.sent, pend: dv.pending, block: dv.blocked} : null); } catch (err) { console.error(err); }
  try { CacheService.getScriptCache().remove('aj_' + hit.id); } catch (err) { console.error(err); }
  return dv;
}
// 預けたまま（サイトから呼ばれなかった）依頼を、受付から AFTER_WAIT たったものだけ送る（引き金 rfqAfterRun と deliverPending から）
function afterPending_(t0) {
  var now = Date.now(), n = 0;
  afterList_().filter(function (x) { return now - x.t >= AFTER_WAIT; }).forEach(function (x) {
    if (Date.now() - t0 > 240000) return;
    var hit = afterTake_(x.id, null);
    if (hit) { try { afterRun_(hit); n++; } catch (err) { console.error(err); } }
  });
  return n;
}
function rfqAfterRun() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'rfqAfterRun') ScriptApp.deleteTrigger(t); });
  try { CacheService.getScriptCache().remove('aj_trig'); } catch (err) { console.error(err); }
  var n = afterPending_(Date.now());
  if (afterList_().length) afterKick_();  // まだ早くて送らなかった依頼があれば、もう一度
  return n;
}

// 手で届ける会社に打診リンクを用意する（工場はリンクのページで「受ける・質問・断る」を選べる）
function dlvLinks_(key) {
  var sh = sendTab_(), n = sh.getLastRow() - 1;
  if (n < 1) return;
  sh.getRange(2, 1, n, SEND_HEAD.length).getValues().forEach(function (r, i) {
    if (String(r[4]) === String(key) && r[3] === DLV.HAND && !r[7]) sh.getRange(i + 2, 8).setValue(offerEnsure_(String(r[0]), String(r[1]), ''));
  });
}

// 鍵（または受付番号）ごとの届き具合。pending = まだ届いていない（あとで送る・調べ直し・担当者が届ける）
function dlvRows_(match) {
  var sh = sendTab_(), n = sh.getLastRow() - 1, out = [];
  if (n < 1) return out;
  sh.getRange(2, 1, n, SEND_HEAD.length).getValues().forEach(function (r, i) { if (match(r)) out.push({i: i + 2, r: r}); });
  return out;
}
function dlvSum_(rows) {
  var s = {sent: [], pending: [], blocked: [], done: [], later: [], recheck: [], hand: [], form: [], noway: []}, add = function (a, n) { if (a.indexOf(n) < 0) a.push(n); };
  rows.forEach(function (x) {
    var n = String(x.r[1]), st = String(x.r[3]);
    if (st === DLV.SENT) add(s.sent, n);
    else if (st === DLV.DONE) add(s.done, n);
    else if (st === DLV.BLOCK) add(s.blocked, n);
    else if (MAIL_WAIT.indexOf(st) >= 0) add(s.later, n);
    else if (st === DLV.RECHECK) add(s.recheck, n);
    else if (st === DLV.FORM) add(s.form, n);
    else if (st === DLV.NOWAY) { add(s.noway, n); add(s.blocked, n); }
    else add(s.hand, n);  // 手で届ける・前の形の「送れない：…」
  });
  // 同じ会社に別の行で届いていれば、まだの扱いにしない
  var got = s.sent.concat(s.done);
  ['later', 'recheck', 'hand', 'blocked', 'form', 'noway'].forEach(function (k) { s[k] = s[k].filter(function (n) { return got.indexOf(n) < 0; }); });
  s.pending = s.later.concat(s.recheck, s.form, s.hand).filter(function (n, i, a) { return a.indexOf(n) === i; });
  return s;
}
function dlvStatus_(key) { var s = dlvSum_(dlvRows_(function (r) { return String(r[4]) === String(key); })); s.key = key; return s; }

// 運営者への知らせ（受付のメールの頭に入れる）。手で届ける会社はフォームのページと打診リンクを並べる
function dlvAdminNote_(id, dv) {
  var L = [];
  if (dv.sent.length) L.push('KATACHIからメールで送った会社: ' + dv.sent.join('、'));
  if (dv.later.length) L.push('あとで自動で送る会社（上限・エラー。1時間ごとに送り直す）: ' + dv.later.join('、'));
  if (dv.recheck.length) L.push('連絡先を調べ直す会社（1時間ごとに公式サイトを読み直し、メールがわかれば自動で送る）: ' + dv.recheck.join('、'));
  if (dv.form && dv.form.length) L.push('問い合わせフォームから KATACHI が自動で届ける会社（1時間ごと。送れたら依頼者に知らせる）: ' + dv.form.join('、'));
  var stopped = dv.blocked.filter(function (n) { return (dv.noway || []).indexOf(n) < 0; });
  if (stopped.length) L.push('配信停止の会社（送らない）: ' + stopped.join('、'));
  var nw = dlvRows_(function (r) { return String(r[0]) === id && r[3] === DLV.NOWAY && String(r[9] || '').indexOf(DLV_TOLD) < 0; });
  if (nw.length) { var sh0 = sendTab_(); nw.forEach(function (x) { sh0.getRange(x.i, 10).setValue(safe_(String(x.r[9] || '') + DLV_TOLD)); }); }
  if (nw.length) L.push('届けられなかった会社（依頼者にはほかの会社を選んで送り直せると知らせた。代わりに届けるなら deliverTo(\'' + id + '\', [\'会社名\'])）:\n' + nw.map(function (x) { return '・' + x.r[1] + '：' + String(x.r[9] || '').replace(DLV_TOLD, ''); }).join('\n'));
  var hand = dlvRows_(function (r) { return String(r[0]) === id && r[3] === DLV.HAND && String(r[9] || '').indexOf(DLV_TOLD) < 0; });
  if (hand.length) {
    L.push('■ 手で届けてください（問い合わせフォーム・電話など）。届けたら markSent(\'' + id + '\', \'会社名\', \'フォーム\') を実行すると依頼者に知らせます。');
    hand.forEach(function (x) { L.push('・' + x.r[1] + '：' + String(x.r[9] || '').replace(DLV_TOLD, '') + (x.r[7] ? '\n  打診リンク（本文に貼る）: ' + x.r[7] : '')); });
    var ex = hand[0], mail = null;
    try { mail = factoryMail_(id, String(ex.r[1]), String(ex.r[7] || ''), '', '', String(ex.r[8] || '').indexOf('補足: ') === 0 ? String(ex.r[8]).slice(4) : ''); } catch (err) { console.error(err); }
    if (mail) L.push('---- フォームに貼る文（' + ex.r[1] + ' 宛て。ほかの会社は宛名と打診リンクを差し替え） ----\n件名: ' + mail.subject + '\n\n' + mail.body.split('\n――――――――――')[0] + '\n---- ここまで ----');
    var sh = sendTab_(); hand.forEach(function (x) { sh.getRange(x.i, 10).setValue(safe_(String(x.r[9] || '') + DLV_TOLD)); });
  }
  if (!dv.sent.length && !dv.done.length && !dv.pending.length && dv.blocked.length) L.push('■ どの会社にも届けられません。代わりの会社を選んで deliverTo(\'' + id + '\', [\'会社名\']) を実行してください。');
  return L.join('\n');
}

// 工場に届くメール（日本の会社だけに送るので日本語）
function factoryMail_(id, company, link, stop, page, note, via) {
  var q = offerSummary_(id), L = [];
  var add = function (k, v, n) { v = String(v || '').trim(); if (v) L.push(k + ': ' + clip_(v, n || 300)); };
  // 依頼者が書いた質問・条件を切らない（2026-12-14、12項目の質問が600字で切れていた）
  add('製品の概要', q.summary, 2000); add('段階と数量', q.qty); add('希望の時期', q.due);
  if (q.steps && q.steps.length) add('工程', q.steps.join('、'));
  add('材料', q.mat); if (q.flex) add('時期の幅', q.flex); if (q.from || q.to) add('受け取れる期間', (q.from || '') + ' 〜 ' + (q.to || ''));
  // 「おまかせ」「わからない」の項目は、要点から外して「ご提案ください」にまとめる
  var rest = 0, open = [];
  (q.items || []).forEach(function (x) {
    if (/^(製品の概要|段階と数量|希望の時期)$/.test(x[0])) return;
    if (/おまかせ|わからない|未定/.test(x[1]) && x[1].length < 40) { open.push(x[0].replace(/（.*?）$/, '')); return; }
    var line = x[0] + ': ' + clip_(x[1], /仕様書/.test(x[0]) ? 1500 : 400);
    if (rest < 4000) { rest += line.length; L.push(line); }
  });
  if (q.files) L.push('添付: 写真・図面などがあります（受けていただける場合にお送りします）');
  if (open.length) L.push('', '■ 決まっていない点（ご提案ください）', open.join('、'));
  // 運営者の補足（deliverTo の第3引数。依頼者の文ではなく KATACHI が読み取ったことだと分かるように書く）
  if (note) L.push('', '■ KATACHI からの補足', clip_(note, 600));
  var sum = reqTitle_(q);
  // 回答率を上げる（2026-12-25 Nori「工場からの回答率が悪い」）：開いてすぐ分かる3行・お返事の期限・押すだけの3つのリンクを本文の先頭に置く
  var body = [company + ' ご担当者さま', '',
    'はじめてご連絡いたします。ものづくりの依頼先を探せるサイト「KATACHI」（' + CONFIG.SITE_URL + '）の見積窓口です。',
    'KATACHI で貴社を依頼先に選んだ方から見積のご相談をお預かりしましたので、お届けします。', '',
    '■ ひと目で（受付番号 ' + id + '）', glance_(q).join('\n'),
    'お返事の目安: ' + replyBy_(new Date()) + 'ごろまで（「今回は難しい」だけでも、依頼者がほかの会社を探せるので助かります）', '',
    '■ お返事（押すだけ・1分ほど・登録は不要です）', offerLinks_(link).join('\n'),
    via === 'form' ? 'このお問い合わせへのメールでのご返信でもかまいません（' + (String(prop_('MAIL_FROM') || '').trim() || 'KATACHI 見積窓口') + '）。' : 'このメールへの返信でもかまいません。', '',
    '■ 依頼の要点', L.join('\n'), '',
    '■ ご案内',
    '・依頼者のお名前・メールアドレス・電話番号は、上のページで「受ける」を選んでいただいたときに、' + (via === 'form' ? '貴社のメールアドレス（上のページでご入力いただけます）またはこのお問い合わせへのご返信先へ' : 'このメールアドレスへ') + 'お送りします。',
    '・まだ発注は決まっていません。見積をご覧になってから、依頼者が依頼先を決めます。', '',
    '――――――――――',
    (via === 'form' ? 'このお問い合わせは、貴社のウェブサイトのお問い合わせフォームから、KATACHI の利用者からの見積のご相談をお送りしています。' : 'このメールは、貴社のウェブサイトに掲載されているメールアドレス宛てに、KATACHI の利用者からの見積のご相談をお送りしています。' + (page ? '\n（掲載ページ: ' + page + '）' : '')),
    '今後 KATACHI からの依頼が不要な場合は、こちらからお知らせください。以後はお送りしません。', stop, '',
    '送信者: KATACHI（' + MAIL_FROM_NAME + '）', (senderAddr_() ? '住所: ' + senderAddr_() : ''), '運営者の情報: ' + CONFIG.SITE_URL + 'privacy/#operator', (via === 'form' ? 'お問い合わせ: ' + (String(prop_('MAIL_FROM') || '').trim() || CONFIG.SITE_URL) : 'お問い合わせ: このメールにご返信ください')].join('\n');
  return {subject: '【KATACHI】見積のご相談' + (sum ? '：' + sum : '') + '（受付番号 ' + id + '）', body: body};
}

// ---------- 工場からの回答率を上げる（2026-12-25 Nori「工場からの回答率が悪いです。改善できますか？」） ----------
// 12/15〜12/17 に送った11件のうち、返事は1件・打診ページを開いたのは3件。開かれていない・後回しにされているのが多い。
// 1) 最初のメール：先頭に「ひと目で」の3行・お返事の目安の日・押すだけの3つのリンク（受ける／質問／断る）
// 2) お返事のお願い（nudge）：メールで送って NUDGE.DAYS 日たっても返事がない会社に、短いメールを1回だけ（平日の9〜18時、年末年始は送らない）
// 3) 期限：NUDGE.CLOSE_DAYS 日たっても返事がないときは、依頼者に「返事がない会社」と知らせ、ほかの会社に頼めると伝える（1回だけ）
// 止めるとき：スクリプトのプロパティ NUDGE_SEND=off（MAIL_SEND=off でも止まる）
var NUDGE = {DAYS: 4, CLOSE_DAYS: 10, AFTER: 4, MAX_AGE: 30, PER_RUN: 15, REPLY_DAYS: 7};
// お願いを送ってからの日数（履歴の「お返事のお願いを送信 MM-dd」から。年は今年、先の日付なら去年）
function nudgeAge_(hist, now) {
  var m = String(hist || '').match(/お返事のお願いを送信 (\d\d)-(\d\d)/); if (!m) return -1;
  var y = +Utilities.formatDate(now, 'Asia/Tokyo', 'yyyy'), d = new Date(y, m[1] - 1, +m[2]);
  if (d.getTime() > now.getTime() + 864e5) d = new Date(y - 1, m[1] - 1, +m[2]);
  return (now.getTime() - d.getTime()) / 864e5;
}
function replyBy_(d) { return jstMd_(new Date(d.getTime() + NUDGE.REPLY_DAYS * 864e5)); }
function jstMd_(d) { var j = new Date(d.getTime() + 9 * 36e5); return (j.getUTCMonth() + 1) + '月' + j.getUTCDate() + '日'; }
function offerLinks_(link) {
  return ['・お受けできそう → ' + link + '&a=accept', '・質問がある → ' + link + '&a=question', '・今回は難しい（理由を選ぶだけ） → ' + link + '&a=decline'];
}
// 件名と「ひと目で」の「作るもの」：選んで伝えた文の「◯◯を作りたい。」を先に、なければ概要の1行目
function reqTitle_(q) {
  var lines = String(q.summary || '').split('\n').map(function (x) { return x.replace(/^【[^】]*】/, '').trim(); }).filter(String);
  var w = null; lines.some(function (x) { var m = x.match(/^(.{2,40}?)を作りたい/); if (m) { w = m[1]; return true; } return false; });
  return clip_(w || lines[0] || '', 30);
}
function glance_(q) {
  var L = ['・作るもの: ' + (reqTitle_(q) || '（下の要点をご覧ください）')];
  if (q.qty) L.push('・数量: ' + clip_(q.qty, 60));
  if (q.due) L.push('・希望の時期: ' + clip_(q.due, 60));
  return L;
}
function nudgeOn_() { return mailOn_() && prop_('NUDGE_SEND') !== 'off'; }
// 送ってよい時間か（平日の9〜18時。12/28〜1/4 は送らない）
function nudgeHour_(d) {
  var h = +Utilities.formatDate(d, 'Asia/Tokyo', 'H'), w = +Utilities.formatDate(d, 'Asia/Tokyo', 'u'), md = Utilities.formatDate(d, 'Asia/Tokyo', 'MMdd');
  if (md >= '1228' || md <= '0104') return false;
  return w <= 5 && h >= 9 && h < 18;
}
function nudgeMail_(id, company, link, stop, sentAt) {
  var q = offerSummary_(id), sum = reqTitle_(q);
  var body = [company + ' ご担当者さま', '',
    'KATACHI 見積窓口です。' + jstMd_(sentAt) + 'にお送りした見積のご相談（受付番号 ' + id + '）について、念のため再度ご連絡いたしました。',
    'お忙しいところ恐れ入ります。お受けできるかどうかだけでも、' + replyBy_(sentAt) + 'ごろまでにお知らせいただけると助かります。', '',
    '■ ひと目で', glance_(q).join('\n'), '',
    '■ お返事（押すだけ・1分ほど・登録は不要です）', offerLinks_(link).join('\n'),
    'このメールへの返信でもかまいません。「今回は難しい」だけでも、依頼者がほかの会社を探せるので助かります。', '',
    'このお願いのメールは、この件では今回かぎりです。', '',
    '――――――――――',
    '今後 KATACHI からの依頼が不要な場合は、こちらからお知らせください。以後はお送りしません。', stop, '',
    '送信者: KATACHI（' + MAIL_FROM_NAME + '）', (senderAddr_() ? '住所: ' + senderAddr_() : ''), '運営者の情報: ' + CONFIG.SITE_URL + 'privacy/#operator', 'お問い合わせ: このメールにご返信ください'].join('\n');
  return {subject: '【KATACHI】お返事のお願い：見積のご相談' + (sum ? '：' + sum : '') + '（受付番号 ' + id + '）', body: body};
}
var NUDGE_TEXT = {
  ja: {subj: '【KATACHI】まだ返事のない会社があります（{id}）', hi: 'KATACHI をご利用いただきありがとうございます。',
    lead: '受付 {id} の見積の依頼について、次の会社からは {d} 日たっても返事がありません（お返事のお願いも1回お送りしました）。', tail: 'ほかの会社にも頼むときは、サイトの候補から選んで送り直すか、このメールに返信してお知らせください。担当者が候補をご提案します。あとから返事が届いたときは、またお知らせします。'},
  en: {subj: '[KATACHI] Some companies have not replied yet ({id})', hi: 'Thank you for using KATACHI.',
    lead: 'For your quote request {id}, the following companies have not replied after {d} days (we also sent them one reminder).', tail: 'To ask other companies, choose them from the candidates on the site and send again, or reply to this email and our staff will suggest some. If a reply arrives later, we will let you know.'},
  zh: {subj: '【KATACHI】有公司尚未回复（{id}）', hi: '感谢您使用 KATACHI。',
    lead: '关于受理编号 {id} 的报价委托，以下公司 {d} 天后仍未回复（我们也已发送过一次提醒）。', tail: '如想委托其他公司，请在网站的候选中选择后重新发送，或回复本邮件，工作人员会为您推荐。之后如有回复，我们会再通知您。'}
};
// deliverPending の中で動く。送った数・知らせた数を返す
function factoryNudge_(t0, budget) {
  var log = {nudged: 0, closed: 0};
  var sh = sendTab_(), n = sh.getLastRow() - 1;
  if (n < 1) return log;
  var rows = sh.getRange(2, 1, n, SEND_HEAD.length).getValues(), map = mailMap_(), now = new Date(), copy = [], late = {};
  rows.forEach(function (r) {
    if (Date.now() - t0 > budget) return;
    if (r[3] !== DLV.SENT || !(r[6] instanceof Date)) return;
    var age = (now.getTime() - r[6].getTime()) / 864e5, kk = (String(r[7] || '').split('k=')[1] || '').slice(0, 24);
    if (age < NUDGE.DAYS || age > NUDGE.MAX_AGE || !kk) return;
    var f = offerFind_(kk); if (!f) return;
    var st = String(f.v[4] || '未回答'), hist = String(f.v[12] || '');
    if (st !== '未回答' || /メールで返信|配信停止/.test(hist)) return;
    var name = String(r[1]), m = map[name];
    if (mailStopped_(m)) return;
    if (hist.indexOf('お返事のお願いを送信') < 0) {
      if (log.nudged >= NUDGE.PER_RUN || !nudgeOn_() || !nudgeHour_(now) || !/@/.test(String(r[2]))) return;
      if (MailApp.getRemainingDailyQuota() <= MAIL_CFG.RESERVE || !limit_('md', MAIL_CFG.DAILY)) return;
      var mail = nudgeMail_(String(r[0]), name, OFFER_URL + kk, CONFIG.SITE_URL + 'reply/?k=' + kk + '&stop=1', r[6]);
      try {
        factorySend_(String(r[2]), mail.subject, mail.body);
        offerNote_(kk, 'お返事のお願いを送信 ' + Utilities.formatDate(now, 'Asia/Tokyo', 'MM-dd HH:mm') + '（' + r[2] + '）');
        log.nudged++; copy.push('・' + r[0] + ' ' + name + ' <' + r[2] + '>');
      } catch (err) { console.error(err); }
      return;
    }
    if (age >= NUDGE.CLOSE_DAYS && nudgeAge_(hist, now) >= NUDGE.AFTER && hist.indexOf('返事なしを依頼者に知らせた') < 0) (late[String(r[0])] = late[String(r[0])] || []).push({k: kk, name: name});
  });
  Object.keys(late).forEach(function (id) {
    var q = reqRow_(id); if (!q) return;
    var email = String(q.r[4] || '').trim(), T = NUDGE_TEXT[q.r[3]] || NUDGE_TEXT.ja, names = late[id].map(function (x) { return x.name; });
    var r = function (t) { return String(t).replace(/\{id\}/g, id).replace(/\{d\}/g, NUDGE.CLOSE_DAYS); };
    try {
      if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) MailApp.sendEmail({to: email, name: CONFIG.SERVICE_NAME, subject: r(T.subj), body: [T.hi, '', r(T.lead), names.map(function (x) { return '・' + x; }).join('\n'), '', T.tail, '', CONFIG.SITE_URL].join('\n')});
      late[id].forEach(function (x) { offerNote_(x.k, '返事なしを依頼者に知らせた ' + Utilities.formatDate(now, 'Asia/Tokyo', 'MM-dd HH:mm')); });
      log.closed++; copy.push('（期限）' + id + '：返事なし ' + names.join('、') + ' → 依頼者に知らせた');
    } catch (err) { console.error(err); }
  });
  if (copy.length) {
    try {
      MailApp.sendEmail({to: CONFIG.ADMIN_EMAIL || Session.getEffectiveUser().getEmail(), subject: '[KATACHI] 返事のない工場へのお願い・依頼者への知らせ（' + copy.length + '件）',
        body: '返事のない工場に「お返事のお願い」を1回送り、期限を過ぎた依頼は依頼者に知らせました（控え）。止めるときはスクリプトのプロパティ NUDGE_SEND=off。\n\n' + copy.join('\n') + '\n\n記録（「工場への打診」タブの履歴）: ' + sh.getParent().getUrl()});
    } catch (err) { console.error(err); }
  }
  return log;
}

// 工場へのメールの差出人（Nori 2026-11-15「katachi.factoryのメールつくったよ、これ使って」）。
// スクリプトのプロパティ MAIL_FROM に工場とのやり取り用のアドレスを入れる（リポジトリには書かない）。
// そのアドレスを受付を動かすアカウントの Gmail に「別のアドレスから送信」で足してあれば、差出人も返信先もそのアドレスになる。
// まだ足していないときは返信先だけそのアドレスにする。
var MAIL_FROM_NAME = 'KATACHI 見積窓口';
function factorySend_(to, subject, body) {
  var from = String(prop_('MAIL_FROM') || '').trim(), alias = false;
  if (from) { try { alias = GmailApp.getAliases().indexOf(from) >= 0; } catch (err) { console.error(err); } }
  if (alias) return GmailApp.sendEmail(to, subject, body, {from: from, name: MAIL_FROM_NAME, replyTo: from});
  var o = {to: to, subject: subject, body: body, name: MAIL_FROM_NAME};
  if (from) o.replyTo = from;
  return MailApp.sendEmail(o);
}

// 前の形：依頼者が確認メールのボタンを押したとき（2026-12-01 より前の確認メール。いまは送られたらすぐ mailDeliver_）
function rfqSend_(p) {
  if (!limit_('rs', 500)) return {ok: false, error: 'busy'};
  return mailDeliver_(p.k);
}

// 「送信待ち」「送信待ち（あとで）」（前の形は「依頼者の確認待ち」）の会社にメールを送る。
// 送れないときは捨てずに「送信待ち（あとで）」にして deliverPending が送り直す。メールで送れなくなった会社は「手で届ける」に回す
var MAIL_WAIT = [DLV.WAIT, '依頼者の確認待ち', DLV.LATER];
var MAIL_TRIES = 3;
function mailDeliver_(k) {
  k = String(k || '');
  if (!/^[A-Za-z0-9]{24}$/.test(k)) return {ok: false, error: 'key'};
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return {ok: false, error: 'busy'};
  try {
    var sh = sendTab_(), n = sh.getLastRow() - 1;
    if (n < 1) return {ok: false, error: 'key'};
    var v = sh.getRange(2, 1, n, SEND_HEAD.length).getValues(), rows = [];
    v.forEach(function (r, i) { if (String(r[4]) === k) rows.push({i: i + 2, r: r}); });
    if (!rows.length) return {ok: false, error: 'key'};
    var id = String(rows[0].r[0]);
    var done = rows.filter(function (x) { return x.r[3] === DLV.SENT; }).map(function (x) { return String(x.r[1]); });
    var wait = rows.filter(function (x) { return MAIL_WAIT.indexOf(x.r[3]) >= 0; });
    if (!wait.length) return {ok: true, id: id, sent: done, already: true, skipped: rows.filter(function (x) { return x.r[3] !== DLV.SENT; }).map(function (x) { return String(x.r[1]); })};
    if (!mailOn_()) return {ok: false, error: 'off'};
    var made = rows[0].r[5] instanceof Date ? rows[0].r[5].getTime() : 0;
    if (wait[0].r[3] === '依頼者の確認待ち' && Date.now() - made > MAIL_CFG.KEY_DAYS * 864e5) return {ok: false, error: 'expired', id: id};
    var map = mailMap_(), sent = [], skipped = [], later = [], now = new Date(), copy = [];
    var put = function (x, st, why) { sh.getRange(x.i, 4).setValue(st); sh.getRange(x.i, 10).setValue(safe_(String(why || ''))); if (st === DLV.HAND && !x.r[7]) sh.getRange(x.i, 8).setValue(offerEnsure_(id, String(x.r[1]), '')); };
    wait.forEach(function (x) {
      var name = String(x.r[1]), m = map[name], why = '';
      if (!mailUsable_(m)) { var c = dlvClass_(name, 'JP', m, {noRecheck: true}); put(x, c.st, 'メールで送れなくなった：' + (m ? m.state : '工場のメールに無い') + '／' + (c.why || '')); skipped.push(name); return; }
      if (m.email !== String(x.r[2])) sh.getRange(x.i, 3).setValue(m.email);  // アドレスが変わった：今の公開アドレスに送る
      if (MailApp.getRemainingDailyQuota() <= MAIL_CFG.RESERVE) why = 'Gmail の今日の送信数の上限';
      else if (!limit_('md', MAIL_CFG.DAILY)) why = '今日の工場へのメールの上限';
      else if (!limit_('mc' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, name)).slice(0, 12), MAIL_CFG.PER_COMPANY_DAY)) why = 'この会社に今日は送った';
      var errTag = (String(x.r[9] || '').match(/送信エラー\d+/) || [''])[0];  // 続いた送信エラーの数は上限で待つあいだも残す
      if (why) { put(x, DLV.LATER, why + '（あとで自動で送る）' + (errTag ? '／' + errTag : '')); later.push(name); return; }
      var link = offerEnsure_(id, name, ''), kk = link.split('k=')[1];
      var memo = String(x.r[8] || ''), note = memo.indexOf('補足: ') === 0 ? memo.slice(4) : '';
      var mail = factoryMail_(id, name, link, CONFIG.SITE_URL + 'reply/?k=' + kk + '&stop=1', m.page, note);
      try {
        factorySend_(m.email, mail.subject, mail.body);
        sh.getRange(x.i, 4, 1, 5).setValues([[DLV.SENT, k, x.r[5], now, link]]);
        offerNote_(kk, 'メールで送信 ' + Utilities.formatDate(now, 'Asia/Tokyo', 'MM-dd HH:mm') + '（' + m.email + '）');
        sent.push(name); copy.push('・' + name + ' <' + m.email + '>\n  ' + link);
        if (copy.length === 1) copy.unshift('---- 1社目に送った本文 ----\n件名: ' + mail.subject + '\n\n' + mail.body + '\n---- ここまで ----\n');
      } catch (err) {
        console.error(err);
        var tries = (String(x.r[9] || '').match(/送信エラー(\d+)/) || [0, 0])[1] * 1 + 1;
        if (tries < MAIL_TRIES) { put(x, DLV.LATER, '送信エラー' + tries + '：' + String(err).slice(0, 80)); later.push(name); }
        else { put(x, m.form && formOn_() ? DLV.FORM : DLV.HAND, '送信エラー' + tries + '（メールで届かない' + (m.form && formOn_() ? '。フォームから届ける' : '。フォーム等で') + '）：' + String(err).slice(0, 80)); skipped.push(name); }
      }
    });
    if (sent.length) {
      try {
        MailApp.sendEmail({to: CONFIG.ADMIN_EMAIL || Session.getEffectiveUser().getEmail(), subject: '[KATACHI] 工場へメールで送りました ' + id + '（' + sent.length + '社）',
          body: '受付 ' + id + ' の依頼を、KATACHI から次の会社にメールで送りました（控え）。依頼者のお名前・連絡先は、会社が「受ける」を選んだときだけ自動でその会社に送ります。\n\n' + copy.join('\n') +
            (skipped.length ? '\n\nメールで送れなかった会社（手で届ける）: ' + skipped.join('、') : '') + (later.length ? '\n\nあとで自動で送る会社: ' + later.join('、') : '') + '\n\n記録（「メール送信」「工場への打診」タブ）: ' + sh.getParent().getUrl()});
      } catch (err) { console.error(err); }
    }
    return {ok: true, id: id, sent: done.concat(sent), skipped: skipped, later: later};
  } finally { lock.releaseLock(); }
}

// ---------- 送り先を運営者が決めて届ける・止まっている依頼を動かす（Nori 2026-12-14「依頼が止まらないように」、2026-12-23「撲滅」） ----------
// deliverTo('受付番号', ['会社名', …], '補足（任意）') … 運営者が選んだ会社に、依頼者の送り先と同じ届け方（dlvPlan_）で届け、依頼者に知らせる
// markSent('受付番号', '会社名', 'フォーム') … 担当者がフォーム・電話などで届けた記録。依頼者に知らせる
// setupDeliver() を1回 … deliverPending が1時間ごとに、あとで送る会社を送り、連絡先を調べ直し、手で届ける会社を運営者に知らせる
// setupRemind() を1回 … remindPending が毎朝9時に、まだ届いていない依頼を運営者に知らせる
function reqRow_(id) {
  var sh = sheet_(), n = sh.getLastRow() - 1;
  if (n < 1) return null;
  var ids = sh.getRange(2, 1, n, 1).getValues();
  for (var i = ids.length - 1; i >= 0; i--) if (String(ids[i][0]) === String(id)) return {sh: sh, row: i + 2, r: sh.getRange(i + 2, 1, 1, HEAD.length).getValues()[0]};
  return null;
}
function deliverTo(id, names, note) {
  id = String(id || '').trim();
  names = [].concat(names || []).map(function (n) { return String(n).trim(); }).filter(String).slice(0, 20);
  if (!names.length) throw new Error('会社名を1つ以上入れてください');
  var q = reqRow_(id);
  if (!q) throw new Error('受付番号が見つかりません: ' + id);
  var rec = q.r, sh = q.sh, row = q.row;
  var dv = dlvPlan_(id, names.map(function (x) { return {company: x, country: 'JP'}; }), String(rec[4] || ''), {admin: true, note: note});
  var colTo = HEAD.indexOf('送り先（工程: 会社）') + 1, colSt = HEAD.indexOf('状態') + 1;
  var old = String(rec[colTo - 1] || '');
  var add = names.filter(function (x) { return old.indexOf(x) < 0; }).map(function (x) { return '運営者が選定: ' + x; });
  if (add.length) sh.getRange(row, colTo).setValue(safe_((old ? old + '\n' : '') + add.join('\n')));
  sh.getRange(row, colSt).setValue(dv.sent.length ? 'メールで送信済み' + (dv.pending.length ? '・一部はこれから届ける' : '') : '届け方を手配中');
  try { tellRequester_(id, String(rec[4] || ''), String(rec[3] || 'ja'), dv.sent, dv.hand, {later: dv.later.concat(dv.recheck, dv.form), blocked: dv.blocked}); } catch (err) { console.error(err); }
  var note2 = dlvAdminNote_(id, dv);
  var out = {id: id, sent: dv.sent, hand: dlvRows_(function (r) { return String(r[0]) === id && r[3] === DLV.HAND; }).map(function (x) { return {company: String(x.r[1]), link: String(x.r[7] || ''), how: String(x.r[9] || '').replace(DLV_TOLD, '')}; }), later: dv.later, recheck: dv.recheck, form: dv.form, blocked: dv.blocked, note: note2};
  Logger.log(JSON.stringify(out));
  return out;
}

// 担当者がフォーム・電話などで届けたとき
function markSent(id, company, how) {
  id = String(id || '').trim(); company = String(company || '').trim(); how = String(how || 'フォーム').trim();
  var q = reqRow_(id);
  if (!q || !company) throw new Error('受付番号と会社名を入れてください');
  var now = new Date(), stamp = Utilities.formatDate(now, 'Asia/Tokyo', 'MM-dd HH:mm'), sh = sendTab_();
  var rows = dlvRows_(function (r) { return String(r[0]) === id && String(r[1]) === company && r[3] !== DLV.SENT; });
  var link = rows.length && rows[0].r[7] ? String(rows[0].r[7]) : offerEnsure_(id, company, '');
  if (rows.length) rows.forEach(function (x) { sh.getRange(x.i, 4).setValue(DLV.DONE); sh.getRange(x.i, 7, 1, 2).setValues([[now, link]]); sh.getRange(x.i, 10).setValue(safe_(String(x.r[9] || '') + '／' + how + 'で届けた ' + stamp)); });
  else sh.appendRow([id, company, '', DLV.DONE, '', now, now, link, '運営者が届けた', how + 'で届けた ' + stamp].map(safe_));
  var kk = link.split('k=')[1]; if (kk) offerNote_(kk, how + 'で届けた ' + stamp);
  try { tellRequester_(id, String(q.r[4] || ''), String(q.r[3] || 'ja'), [], [], {done: [company]}); } catch (err) { console.error(err); }
  return {id: id, company: company, link: link};
}

// 依頼者に、どこに届けたか・まだのものはどうなるかを知らせる（差出人は工場とのやり取りと同じ見積窓口）。まだ届いていない会社を「届けた」とは書かない
var TELL_TEXT = {
  ja: {s: '【KATACHI】見積の依頼の届け先のお知らせ（{id}）', h: 'KATACHI をご利用いただきありがとうございます。受付番号 {id} の見積の依頼の、届け先のお知らせです。',
    m: 'KATACHI からメールでお届けした会社', f: 'KATACHI の担当者がお問い合わせ窓口から届ける会社（まだ届いていません。届けたらお知らせします）',
    d: 'KATACHI がお問い合わせ窓口（フォームなど）から届けた会社', l: 'このあと KATACHI がメールかお問い合わせフォームからお届けする会社（まだ届いていません）',
    b: 'KATACHI からお届けできなかった会社（受け付けを止めている・フォームが画像認証で送れないなど）。サイトの候補からほかの会社を選んで、もう一度お送りいただけます: ' + CONFIG.SITE_URL,
    t: 'お名前・メールアドレス・電話番号は、会社が「受ける」を選んだときだけその会社に伝え、このアドレスにもお知らせします（問い合わせフォームで電話番号・住所が必須の会社には、送るときにその欄だけ記入します。上に「電話番号・住所を記入」と書いた会社です）。\n返事や質問が届いたら、このアドレスにご連絡します。ふつう1〜2週間ほどかかります。\nまだ発注は決まっていません。見積をご覧になってから依頼するかどうかをお決めください。追加の資料や変更は、このメールへの返信でどうぞ。'},
  en: {s: '[KATACHI] Where your quote request has been sent ({id})', h: 'Thank you for using KATACHI. Here is where your quote request {id} has been sent.',
    m: 'Emailed by KATACHI', f: 'Our staff will contact via their inquiry form (not sent yet; we will let you know)',
    d: 'Sent by KATACHI via their inquiry form', l: 'KATACHI will send it shortly by email or their inquiry form (not sent yet)',
    b: 'Could not be sent by KATACHI (not accepting requests, or their form has a CAPTCHA, etc.). You can pick other companies on the site and send again: ' + CONFIG.SITE_URL,
    t: 'Your name, email and phone number are shared with a company only when it chooses to accept, and we will let you know (for companies whose inquiry form requires a phone number and address, we enter only those fields when sending; they are marked above).\nWe will email you when replies arrive, usually within 1–2 weeks. Nothing has been ordered yet. To add files or changes, just reply to this email.'},
  zh: {s: '[KATACHI] 报价委托的发送情况（{id}）', h: '感谢您使用 KATACHI。以下是受理编号 {id} 的报价委托的发送情况。',
    m: 'KATACHI 已通过邮件发送', f: '工作人员将通过咨询表单联系（尚未送达，送达后通知您）',
    d: 'KATACHI 已通过咨询表单送达', l: '稍后由 KATACHI 通过邮件或咨询表单发送（尚未送达）',
    b: 'KATACHI 无法送达的公司（已停止接收委托、表单有图片验证等）。可在网站候选中选择其他公司重新发送：' + CONFIG.SITE_URL,
    t: '您的姓名、邮箱和电话只有在公司选择「接单」时才会告知该公司，并通知您（对于咨询表单必须填写电话和地址的公司，发送时只填写这两栏，已在上方注明）。\n收到回复后会通过此邮箱联系您，通常需要1〜2周。目前尚未下单。如需补充资料或修改，请直接回复本邮件。'}
};
function tellRequester_(id, email, lang, sent, hand, o) {
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return;
  o = o || {};
  var L = TELL_TEXT[lang] || TELL_TEXT.ja, r = function (t) { return t.replace(/\{id\}/g, id); };
  var sec = function (title, list) { return list && list.length ? ['■ ' + title].concat(list.map(function (x) { return '・' + x; })).concat(['']) : []; };
  var body = [r(L.h), ''].concat(sec(L.m, sent), sec(L.d, o.done), sec(L.l, o.later), sec(L.f, hand), sec(L.b, o.blocked))
    .concat([L.t, '', 'KATACHI（' + MAIL_FROM_NAME + '）', CONFIG.SITE_URL]).join('\n');
  factorySend_(email, r(L.s), body);
}

function setupDeliver() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'deliverPending') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('deliverPending').timeBased().everyHours(1).create();
  sendTab_();
  return deliverPending();
}

// 1時間ごと：連絡先を調べ直す → あとで送る会社に送る → 新しく届いた会社を依頼者に知らせる → 新しく手で届ける会社を運営者に知らせる
function deliverPending() {
  var run = runGuard_('deliverPending', 330); if (!run) return null;
  var t0 = Date.now(), log = {rechecked: 0, sent: 0, told: 0};
  try {
    // 00. 受付のあとの送信がまだの依頼（サイトからも引き金からも送られなかった）
    try { log.after = afterPending_(t0); } catch (err) { console.error(err); }
    // 0. 前の形の「送れない：…」（2026-12-23 より前）でアドレスのある行は、あとで送るに戻す
    dlvRows_(function (r) { return /^送れない：/.test(String(r[3])) && /@/.test(String(r[2])); }).forEach(function (x) { var s0 = sendTab_(); s0.getRange(x.i, 4).setValue(DLV.LATER); s0.getRange(x.i, 10).setValue(safe_('前の形で止まっていた（' + x.r[3] + '）→ あとで送る')); });
    var all = dlvRows_(function (r) { return !!r[0]; });
    var before = {}; all.forEach(function (x) { before[x.r[0] + '\t' + x.r[1]] = x.r[3]; });
    // 1. 連絡先を調べ直す（1回に8社まで）
    var names = []; all.forEach(function (x) { if (x.r[3] === DLV.RECHECK && names.indexOf(String(x.r[1])) < 0) names.push(String(x.r[1])); });
    if (names.length) {
      var data = null; try { data = siteCompanies_(); } catch (err) { console.error(err); }
      if (data) {
        names.slice(0, 8).forEach(function (nm) { if (Date.now() - t0 < 200000) { mailRecheck_(data, nm); log.rechecked++; } });
        var map = mailMap_(), sh = sendTab_();
        dlvRows_(function (r) { return r[3] === DLV.RECHECK; }).forEach(function (x) {
          var m = map[String(x.r[1])];
          if (!m || dlvAge_(m.date) >= DLV_RECHECK_DAYS) return;  // まだ読み直していない
          var c = dlvClass_(String(x.r[1]), 'JP', m, {noRecheck: true});
          sh.getRange(x.i, 3, 1, 2).setValues([[c.email || '', c.st]]); sh.getRange(x.i, 10).setValue(safe_('調べ直し: ' + (m.state || '') + (c.why ? '／' + c.why : '')));
          if (c.st === DLV.HAND) sh.getRange(x.i, 8).setValue(offerEnsure_(String(x.r[0]), String(x.r[1]), ''));
        });
      }
    }
    // 2. 送信待ちの会社に送る（受付のときに送れなかった・調べ直してメールがわかった）
    var fresh = {}; afterList_().forEach(function (x) { fresh[x.id] = 1; });  // 受付したばかりの依頼は rfqAfter_ が送る（確認メールを二重にしない）
    var keys = {}; dlvRows_(function (r) { return MAIL_WAIT.indexOf(r[3]) >= 0 && r[3] !== '依頼者の確認待ち' && !fresh[String(r[0])]; }).forEach(function (x) { keys[String(x.r[4])] = 1; });
    Object.keys(keys).forEach(function (k) { if (Date.now() - t0 < 200000 && mailOn_()) { try { mailDeliver_(k); } catch (err) { console.error(err); } } });
    // 2b. 問い合わせフォームから届ける
    try { log.form = formDeliver_(t0, 270000); } catch (err) { console.error(err); }
    // 2c. 返事のない会社に「お返事のお願い」を1回、期限を過ぎたら依頼者に知らせる（2026-12-25）
    try { log.nudge = factoryNudge_(t0, 300000); } catch (err) { console.error(err); }
    // 3. 状態が変わった会社を依頼者に知らせる（受付のときに知らせた「このあと届ける」の続き）
    var ch = {};
    dlvRows_(function (r) { return !!r[0]; }).forEach(function (x) {
      var b = before[x.r[0] + '\t' + x.r[1]], st = x.r[3];
      if (!b || b === st) return;
      var id = String(x.r[0]), c = ch[id] = ch[id] || {sent: [], hand: [], blocked: [], done: []};
      if (st === DLV.SENT) { c.sent.push(String(x.r[1])); log.sent++; }
      else if (st === DLV.DONE) c.done.push(String(x.r[1]) + (/^フォームで送信.*依頼者の(電話番号|住所)/.test(String(x.r[9] || '')) ? '（フォームで必須のため電話番号・住所を記入）' : ''));
      else if (st === DLV.HAND && b === DLV.RECHECK) c.hand.push(String(x.r[1]));
      else if (st === DLV.BLOCK || st === DLV.NOWAY) c.blocked.push(String(x.r[1]));
    });
    Object.keys(ch).forEach(function (id) {
      var c = ch[id], q = reqRow_(id);
      if (!q || !(c.sent.length || c.hand.length || c.blocked.length || c.done.length)) return;
      try { tellRequester_(id, String(q.r[4] || ''), String(q.r[3] || 'ja'), c.sent, c.hand, {blocked: c.blocked, done: c.done}); log.told++; } catch (err) { console.error(err); }
    });
    // 4. 新しく「手で届ける」になった会社を運営者に知らせる
    var ids = {}; dlvRows_(function (r) { return (r[3] === DLV.HAND || r[3] === DLV.NOWAY) && String(r[9] || '').indexOf(DLV_TOLD) < 0; }).forEach(function (x) { ids[String(x.r[0])] = 1; });
    var notes = Object.keys(ids).map(function (id) { var rows = dlvRows_(function (r) { return String(r[0]) === id; }); return '■ 受付 ' + id + '\n' + dlvAdminNote_(id, dlvSum_(rows)); });
    if (notes.length) {
      MailApp.sendEmail({to: CONFIG.ADMIN_EMAIL || Session.getEffectiveUser().getEmail(), subject: '[KATACHI] KATACHI から届けられない会社があります（' + notes.length + '件の依頼）',
        body: '次の依頼に、メールでもフォームでも KATACHI から届けられない会社があります（依頼者には、ほかの会社を選んで送り直せると知らせました）。代わりに届けるときは deliverTo(\'受付番号\', [\'会社名\'])、手で届けたら markSent(\'受付番号\', \'会社名\', \'フォーム\')。\n\n' + notes.join('\n\n') + '\n\n一覧（「メール送信」タブ）: ' + sheet_().getParent().getUrl()});
    }
  } finally { run.done(); }
  return log;
}

// サイトで選べる会社の一覧（data/companies.json）に、設計の相談先・完成品メーカーの手で集めた会社（data/sel.json）を足す。
// sel.json が無い・読めないときは companies.json だけ（2026-12-30：設計の相談先が companies.json に無く「公式サイトが分からない」で届かなかった）
function siteCompanies_() {
  var data = JSON.parse(UrlFetchApp.fetch(CONFIG.SITE_URL + 'data/companies.json').getContentText());
  try {
    var res = UrlFetchApp.fetch(CONFIG.SITE_URL + 'data/sel.json', {muteHttpExceptions: true});
    if (res.getResponseCode() === 200) {
      var have = {}; (data.c || []).forEach(function (r) { have[r[0]] = 1; });
      data.c = (data.c || []).concat((JSON.parse(res.getContentText()).c || []).filter(function (r) { return r && r[0] && !have[r[0]]; }));
    }
  } catch (err) { console.error(err); }
  return data;
}

// 1社の公式サイトを読み直し、「工場のメール」タブを書き直す（読む前に日付を入れ、時間切れで止まっても同じ会社を繰り返し読まない）
function mailRecheck_(data, name) {
  var tab = mailTab_(), map = mailMap_(), m = map[name], today = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd');
  var r = null; (data.c || []).some(function (x) { if (x[0] === name) { r = x; return true; } return false; });
  var row = m ? m.row : tab.getLastRow() + 1;
  if (!r || !/^https?:\/\//i.test(String(r[4] || ''))) {
    tab.getRange(row, 1, 1, MAIL_HEAD.length).setValues([[name, r ? r[2] || '' : '', r ? r[4] || '' : '', '', '', '見つからない', today, '公式サイトが分からない（調べ直し）', '', '', '', '', 'どちらも見つからない', r ? contactCat_(data, r) : 'その他'].map(safe_)]);
    return;
  }
  tab.getRange(row, 1, 1, 8).setValues([[name, r[2] || '', r[4], m ? m.email : '', m ? m.page : '', m ? m.state || '読めない' : '読めない', today, '調べ直し中'].map(safe_)]);
  var out = mailRead_(data, [{r: r}])[0];
  tab.getRange(row, 1, 1, MAIL_HEAD.length).setValues([out]);
}

// 会社の公式サイト（トップと「お問い合わせ」「会社概要」のページ）を読んで、「工場のメール」タブの1行にする
function mailRead_(data, items) {
  var tops = mailFetch_(items.map(function (x) { return x.r[4]; }));
  var next = [], owner = [];
  items.forEach(function (x, i) { if (tops[i]) mailLinks_(tops[i], x.r[4]).forEach(function (u) { next.push(u); owner.push(i); }); });
  var subs = next.length ? mailFetch_(next) : [];
  var today = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd');
  return items.map(function (x, i) {
    var r = x.r, pages = [{url: r[4], html: tops[i], contact: false}];
    next.forEach(function (u, j) { if (owner[j] === i) pages.push({url: u, html: subs[j], contact: true}); });
    var d = mailDecide_(r[4], pages), f = mailForm_(pages);
    return [r[0], r[2] || '', r[4], d.email, d.page, d.state, today, d.memo, f.form, f.page, f.items, f.ext, contactKind_(d.state, f.form), contactCat_(data, r)].map(safe_);
  });
}

// ---------- 問い合わせフォームから届ける（Nori 2026-12-23「あなたでやって」） ----------
// メールのわからない国内の会社（フォームだけ）には、KATACHI が会社の問い合わせフォームから依頼の要点と打診リンクを送る。
// deliverPending（1時間ごと）が「フォームで送る」の行を送り、送れたことを確かめてから「手で届けた」と同じ「届けた」にして依頼者に知らせる。
// ・送るのは KATACHI の名前・見積窓口のメール（MAIL_FROM）・住所（MAIL_SENDER_ADDR、あれば）・電話（MAIL_SENDER_TEL、あれば）だけ。依頼者の名前・連絡先は入れない
// ・画像認証（reCAPTCHA など）・必須の欄を埋められない・送れたか確かめられない・営業お断りの表示 → 無理に送らず「届けられない」にして、依頼者にほかの会社を選んで送り直せると知らせる
// ・スクリプトのプロパティ FORM_SEND=off で止まる、FORM_SEND=dry で送らずに記録だけ（何を入れるかを「メモ」に残す）
var FORM_CFG = {PER_RUN: 6, DAILY: 30, TRIES: 3};
// 電話番号・住所が必須の問い合わせフォームの会社に送るときだけ、依頼者の電話番号・住所を記入する（Nori 2026-12-23「住所と電話番号が必要な会社の場合のみ使う。あとは、決まった時に渡す」）。
// 依頼者は送るときに、この扱いを書いた利用規約・プライバシーポリシー（この日付の版）に同意している。前の版で受け付けた依頼には当てはめない。
var PII_TERMS = '2026-12-23';
function piiPack_(p) {
  var x = p && typeof p === 'object' ? p : null;
  if (!x || String(x.v) !== PII_TERMS) return '';
  var tel = String(x.tel || '').replace(/[^\d+\-() ]/g, '').slice(0, 20), addr = String(x.addr || '').replace(/[\r\n]+/g, ' ').slice(0, 160);
  return tel || addr ? JSON.stringify({v: PII_TERMS, tel: tel, addr: addr}) : '';
}
function piiOf_(r) { try { var j = JSON.parse(String(r[10] || '')); return j && j.v === PII_TERMS ? j : null; } catch (e) { return null; } }
DLV.FORM = 'フォームで送る';
DLV.NOWAY = '届けられない';
function formOn_() { return prop_('FORM_SEND') !== 'off' && !!String(prop_('MAIL_FROM') || '').trim(); }
var FORM_CAPTCHA = /(g-recaptcha|recaptcha\/(api|enterprise)|grecaptcha|h-captcha|hcaptcha\.com|cf-turnstile|challenges\.cloudflare\.com\/turnstile|captcha|画像認証|認証コード|画像の(文字|数字)|表示されている(文字|数字))/i;
var FORM_OK = /(送信(が)?(完了|されました|しました|いたしました)|送信を?完了|ありがとうございま(す|した)|受け?付けました|受付(が)?完了|承りました|お問い?合わ?せ(を)?(受け付け|承り)|thank\s*you|has been sent|successfully sent|was sent)/i;
var FORM_ERR = /(入力してください|入力されていません|必須項目|正しく入力|正しくありません|形式が(正しく|違い)|誤りがあります|エラーが(あります|発生)|選択してください|チェックしてください|同意してください|invalid|is required|please (enter|fill|select))/i;
var FORM_CONFIRM = /(確認画面|入力内容(の|を)?(ご)?確認|以下の内容|よろしければ|内容をご確認|confirm)/i;
var FORM_PREFS = '北海道 青森県 岩手県 宮城県 秋田県 山形県 福島県 茨城県 栃木県 群馬県 埼玉県 千葉県 東京都 神奈川県 新潟県 富山県 石川県 福井県 山梨県 長野県 岐阜県 静岡県 愛知県 三重県 滋賀県 京都府 大阪府 兵庫県 奈良県 和歌山県 鳥取県 島根県 岡山県 広島県 山口県 徳島県 香川県 愛媛県 高知県 福岡県 佐賀県 長崎県 熊本県 大分県 宮崎県 鹿児島県 沖縄県'.split(' ');

function fEnt_(v) {
  return String(v == null ? '' : v).replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, function (a, d) { return String.fromCharCode(+d); }).replace(/&#x([0-9a-f]+);/gi, function (a, h) { return String.fromCharCode(parseInt(h, 16)); }).replace(/&amp;/g, '&');
}
function fTxt_(h) { return fEnt_(String(h || '').replace(/<[^>]+>/g, ' ')).replace(/[\s　]+/g, ' ').trim(); }
function fAttr_(tag, n) {
  var m = String(tag).match(new RegExp('\\s' + n + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i'));
  return m ? fEnt_(m[1] != null ? m[1] : m[2] != null ? m[2] : m[3]) : null;
}
function fHas_(tag, n) { return new RegExp('\\s' + n + '(?=[\\s=/>]|$)', 'i').test(String(tag).replace(/=\s*("[^"]*"|'[^']*')/g, '=""')); }
function fUrl_(href, base) {
  href = String(href || '').trim();
  var bm = String(base).match(/^(https?:)\/\/([^\/?#]+)([^?#]*)/i);
  if (!bm) return href;
  if (!href) return String(base).replace(/#.*$/, '');
  if (/^https?:\/\//i.test(href)) return href;
  if (/^\/\//.test(href)) return bm[1] + href;
  if (href.charAt(0) === '/') return bm[1] + '//' + bm[2] + href;
  if (href.charAt(0) === '?') return bm[1] + '//' + bm[2] + bm[3] + href;
  var dir = bm[3].replace(/[^\/]*$/, '') || '/', p = (dir + href).split('/'), out = [];
  p.forEach(function (s, i) { if (s === '..') { if (out.length > 1) out.pop(); } else if (s !== '.' || i === p.length - 1) out.push(s === '.' ? '' : s); });
  return bm[1] + '//' + bm[2] + out.join('/');
}

// ページのいちばん大きい問い合わせフォームを読む。戻り値 {action, method, fields:[…], submit, cf7} または {error}
function formParse_(html, url) {
  var s = String(html || '').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi, ' ');
  var forms = [], re = /<form\b([^>]*)>([\s\S]*?)<\/form>/gi, m;
  while ((m = re.exec(s))) forms.push({tag: '<form' + m[1] + '>', inner: m[2]});
  var big = forms.filter(function (f) { return /<textarea\b/i.test(f.inner); }).sort(function (a, b) { return b.inner.length - a.inner.length; })[0];
  if (!big) return {error: FORM_EXT.test(String(html)) ? '外部サービスのフォーム（自動では送れない）' : '入力できるフォームが見つからない'};
  var act = fAttr_(big.tag, 'action') || '';
  if (/^javascript:/i.test(act)) return {error: 'スクリプトで送るフォーム（自動では送れない）'};
  var inner = big.inner, labels = {}, lre = /<label\b([^>]*)>([\s\S]*?)<\/label>/gi;
  while ((m = lre.exec(inner))) { var fr = fAttr_(m[1], 'for'); if (fr) labels[fr] = fTxt_(m[2]); }
  var fields = [], tre = /<(input|button)\b[^>]*>|<textarea\b[^>]*>([\s\S]*?)<\/textarea>|<select\b[^>]*>([\s\S]*?)<\/select>/gi, last = 0, groups = {};
  while ((m = tre.exec(inner))) {
    var tag = m[0].match(/^<[^>]*>/)[0], el = (m[1] || (/^<textarea/i.test(tag) ? 'textarea' : 'select')).toLowerCase();
    var type = el === 'input' ? String(fAttr_(tag, 'type') || 'text').toLowerCase() : el === 'button' ? String(fAttr_(tag, 'type') || 'submit').toLowerCase() : el;
    var name = fAttr_(tag, 'name'), id = fAttr_(tag, 'id') || '';
    var before = fTxt_(inner.slice(Math.max(last, m.index - 700), m.index)).slice(-60);
    var after = fTxt_(inner.slice(m.index + m[0].length, m.index + m[0].length + 300).split(/<(input|select|textarea|br|\/label|\/li|\/td|\/dd|\/p|\/div)\b/i)[0]).slice(0, 40);
    var f = {el: el, type: type, name: name, id: id, value: el === 'textarea' ? fEnt_(m[2] || '') : fAttr_(tag, 'value'), tag: tag,
      label: (labels[id] || '') + ' ' + before, own: labels[id] || after, ph: fAttr_(tag, 'placeholder') || '', max: +(fAttr_(tag, 'maxlength') || 0),
      checked: fHas_(tag, 'checked'), hidden: type === 'hidden', disabled: fHas_(tag, 'disabled'),
      req: fHas_(tag, 'required') || /aria-required\s*=\s*["']?true/i.test(tag) || /(^|[\s_-])(required|validate\[required|hissu|must)/i.test(fAttr_(tag, 'class') || '') || /wpcf7-validates-as-required/i.test(tag)};
    if (el === 'select') {
      f.options = []; var ore = /<option\b([^>]*)>([\s\S]*?)(?=<option\b|<\/option>|$)/gi, o;
      while ((o = ore.exec(m[3] || ''))) { var t = fTxt_(o[2]), v = fAttr_(o[1], 'value'); f.options.push({value: v == null ? t : v, text: t, sel: fHas_(o[1], 'selected')}); }
    }
    if (/^(radio|checkbox)$/.test(type) && name) { var g = groups[name]; if (g) { f.label = g.label; f.req = f.req || g.req; } else groups[name] = f; }
    if (!f.req && /必須|[*＊]|required/i.test(fTxt_(f.label).slice(-25))) f.req = true;
    if (name && !f.disabled) fields.push(f);
    last = m.index + m[0].length;
  }
  var cf7 = fields.filter(function (f) { return f.name === '_wpcf7'; })[0];
  return {action: fUrl_(act, url), method: String(fAttr_(big.tag, 'method') || 'get').toLowerCase(), fields: fields, cf7: cf7 ? cf7.value : '', charset: String(fAttr_(big.tag, 'accept-charset') || '').split(/[\s,]/)[0]};
}

// 1つの欄が何か
function formKind_(f) {
  var k = (fTxt_(f.label) + ' ' + f.own + ' ' + (f.name || '') + ' ' + f.id + ' ' + f.ph).toLowerCase();
  var opts = (f.options || []).map(function (o) { return o.text; }).join(' ');
  if (f.hidden) return 'hidden';
  if (/^(submit|button|image|reset)$/.test(f.type)) return 'submit';
  if (f.type === 'file') return 'file';
  if (/honey|hpot|_hp\b|^hp_|leave.*(empty|blank)|do.?not.?fill|ak_hp|nospam|trap/i.test((f.name || '') + ' ' + f.id + ' ' + (fAttr_(f.tag, 'class') || ''))) return 'honey';
  if (/同意|承諾|個人情報の(取り?扱|保護)|プライバシー|privacy|agree|accept|規約|policy/i.test(k + ' ' + f.own) && /^(checkbox|radio)$/.test(f.type)) return 'consent';
  if (f.el === 'select' && /東京都/.test(opts) && /大阪府/.test(opts)) return 'pref';
  if (/(確認|再入力|もう一度|confirm|again|re_?mail|mail_?(2|conf|check|chk)|email_?(2|conf)|_check\b)/i.test(k) && /mail|メール/i.test(k)) return 'email2';
  if (f.type === 'email' || /e-?mail|メール/i.test(k)) return 'email';
  if (/fax|ファックス|ファクス/i.test(k)) return 'fax';
  if (f.type === 'tel' || /電話|\btel|phone|携帯/i.test(k)) return 'tel';
  if (/郵便|\bzip|postal|〒|post_?code|yubin/i.test(k)) return 'zip';
  if (/都道府県|\bpref/i.test(k)) return 'pref';
  if (/住所|所在地|address|\baddr|市区町村|番地|\bcity|street|jusho/i.test(k)) return 'addr';
  if (/url|ホームページ|ウェブサイト|website|homepage/i.test(k) && f.el === 'input') return 'url';
  if (/フリガナ|ふりがな|カナ|かな|\bkana|furi|ruby|yomi/i.test(k)) return 'kana';
  if (/件名|題名|subject|タイトル|kenmei/i.test(k) && f.el === 'input') return 'subject';
  if (/会社|御社|貴社|法人名|団体|社名|屋号|company|corp|organi[sz]ation|kaisha|shamei|所属/i.test(k) && f.el === 'input') return 'company';
  if (/部署|役職|部門|department|division|position|busho/i.test(k) && f.el === 'input') return 'dept';
  if (/名前|氏名|担当者|芳名|\bname|shimei|onamae|^\s*(姓|名)\b|お名|\bsei\b|\bmei\b/i.test(k) && f.el === 'input') return 'name';
  if (f.el === 'textarea') return /内容|詳細|質問|相談|メッセージ|message|inquiry|enquiry|comment|要望|本文|content|body|naiyou|toiawase|問い?合わ?せ|問合|依頼|備考|note|text/i.test(k) ? 'body' : 'note';
  if (/^(select|radio|checkbox)$/.test(f.type)) return 'choice';
  return 'other';
}

// 選択肢から選ぶ（見積・製作の依頼 → 相談 → お問い合わせ → その他）。選べないときは null
function formPick_(opts, label) {
  var ok = opts.filter(function (o) { return o.value !== '' && !/選択して|選んで|please select|^[-ー―\s]*$/i.test(o.text + ' '); });
  var lab = fTxt_(label);
  var order = /法人|個人|区分|種別.*(法人|個人)/.test(lab + ' ' + ok.map(function (o) { return o.text; }).join(' ')) && ok.some(function (o) { return /法人|企業/.test(o.text); }) ? [/法人|企業|会社/] :
    /連絡方法|ご希望の連絡|返信方法|連絡手段/.test(lab) ? [/メール|mail/i] :
    /きっかけ|知った|どこで|how did/i.test(lab) ? [/インターネット|ウェブ|web|検索|ネット/i, /その他|other/i] :
    /業種|industry/i.test(lab) ? [/サービス|その他|other/i] :
    [/見積|estimate|quote/i, /製作|製造|加工|生産|発注|ご依頼|依頼|試作|oem/i, /ご相談|相談/, /製品|商品|サービス/, /お問い?合わ?せ|問合|inquiry/i, /その他|other/i];
  for (var i = 0; i < order.length; i++) { var hit = ok.filter(function (o) { return order[i].test(o.text) && !/採用|求人|応募|recruit|取材|営業|セールス|苦情|IR|株主|見学/i.test(o.text); })[0]; if (hit) return hit; }
  return null;
}

// KATACHI として入れる値。依頼者の名前・連絡先は入れない
function formSender_(consent) {  // consent = {tel, addr, use:['tel','addr']}
  var me = {company: 'KATACHI', name: 'KATACHI 見積窓口', last: 'KATACHI', first: '見積窓口', kana: 'カタチ ミツモリマドグチ', klast: 'カタチ', kfirst: 'ミツモリマドグチ',
    email: String(prop_('MAIL_FROM') || '').trim(), tel: String(prop_('MAIL_SENDER_TEL') || '').trim(), dept: '見積窓口', url: CONFIG.SITE_URL};
  var a = formAddr_(senderAddr_());
  // 電話番号・住所が必須のフォームの会社に送るときだけ：依頼者が入れた電話番号・住所を使う（お名前・メールは KATACHI のまま。利用規約 2026-12-23）
  if (consent && consent.use.indexOf('tel') >= 0) me.tel = String(consent.tel || '');
  if (consent && consent.use.indexOf('addr') >= 0) a = formAddr_(consent.addr);
  me.zip = a.zip; me.pref = a.pref; me.addr = a.addr;
  return me;
}
function formAddr_(addr) {
  addr = String(addr || '').trim();
  var z = addr.match(/〒?\s*(\d{3})\s*[-‐－ー−]?\s*(\d{4})/);
  return {zip: z ? z[1] + '-' + z[2] : '', pref: (addr.match(new RegExp(FORM_PREFS.join('|'))) || [''])[0], addr: addr.replace(/〒?\s*\d{3}\s*[-‐－ー−]?\s*\d{4}\s*/, '').trim()};
}
function formHira_(s) { return String(s).replace(/[ァ-ン]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0x60); }); }

// 欄を埋める。戻り値 {pairs:[[name,value]], missing:[欄の名前], plan:[説明]}
function formFill_(form, mail, me) {
  var pairs = [], missing = [], miss = [], plan = [], seen = {}, F = form.fields;
  var all = function (kind) { return F.filter(function (f) { return f.kind === kind; }); };
  F.forEach(function (f) { f.kind = formKind_(f); });
  // 本文の欄が2つ以上なら、いちばん大きい（必須の）ものを本文に
  var bodies = all('body').concat(all('note'));
  if (!all('body').length && bodies.length) bodies[0].kind = 'body';
  if (all('body').length > 1) all('body').slice(1).forEach(function (f) { f.kind = 'note'; });
  var split = function (kind) { return all(kind).filter(function (f) { return f.el === 'input'; }); };
  var tels = split('tel'), zips = split('zip'), names = split('name'), kanas = split('kana');
  var val = function (f) {
    var nm = function (list, full, a, b) { if (list.length >= 2) { var i = list.indexOf(f); return i === 0 ? a : i === 1 ? b : ''; } return full; };
    switch (f.kind) {
      case 'hidden': return f.value || '';
      case 'honey': return '';
      case 'email': case 'email2': return me.email;
      case 'tel': if (!me.tel) return ''; var tp = me.tel.split(/[-‐－ー−\s]/); return tels.length === 3 ? (tp[tels.indexOf(f)] || '') : me.tel;
      case 'fax': return '';
      case 'zip': if (!me.zip) return ''; return zips.length === 2 ? me.zip.split('-')[zips.indexOf(f)] : me.zip;
      case 'pref': return me.pref;
      case 'addr': return me.addr ? (all('pref').length ? me.addr.replace(me.pref, '') : me.addr) : '';
      case 'url': return me.url;
      case 'kana': var kv = nm(kanas, me.kana, me.klast, me.kfirst); return /ふりがな|ひらがな|かな(?!.*カナ)/.test(fTxt_(f.label) + f.own) && !/カナ/.test(fTxt_(f.label) + f.own) ? formHira_(kv) : kv;
      case 'subject': return f.max ? mail.subject.slice(0, f.max) : mail.subject;
      case 'company': return me.company;
      case 'dept': return me.dept;
      case 'name': return nm(names, me.name, me.last, me.first);
      case 'body': return f.max && mail.body.length > f.max ? mail.short.slice(0, f.max) : mail.body;
      default: return '';
    }
  };
  F.forEach(function (f) {
    if (f.kind === 'submit') return;
    var lab = fTxt_(f.label).slice(-30) || f.name;
    if (f.type === 'radio' || f.type === 'checkbox') {
      if (seen[f.name]) return; seen[f.name] = 1;
      var grp = F.filter(function (x) { return x.name === f.name && x.type === f.type; });
      if (f.kind === 'consent' || grp.some(function (x) { return x.kind === 'consent'; })) { grp.forEach(function (x) { pairs.push([x.name, x.value == null ? 'on' : x.value]); }); plan.push('同意: ' + lab); return; }
      var pre = grp.filter(function (x) { return x.checked; });
      if (pre.length) { pre.forEach(function (x) { pairs.push([x.name, x.value == null ? 'on' : x.value]); }); return; }
      if (!f.req && f.type === 'checkbox') return;
      var pk = formPick_(grp.map(function (x) { return {value: x.value == null ? 'on' : x.value, text: x.own || x.value || ''}; }), f.label);
      if (pk) { pairs.push([f.name, pk.value]); plan.push(lab + ': ' + pk.text); } else if (f.req) { missing.push(lab); miss.push('other'); }
      return;
    }
    if (f.el === 'select') {
      var sel = f.options.filter(function (o) { return o.sel; })[0], v;
      if (f.kind === 'pref') v = (f.options.filter(function (o) { return me.pref && (o.text === me.pref || o.value === me.pref); })[0] || {}).value || '';
      else { var p = (f.req || !sel || sel.value === '') ? formPick_(f.options, f.label) : null; v = p ? p.value : sel ? sel.value : (f.options[0] || {}).value || ''; if (p) plan.push(lab + ': ' + p.text); }
      if (!v && f.req) { missing.push(lab); miss.push(f.kind === 'pref' ? 'pref' : 'other'); }
      pairs.push([f.name, v || '']);
      return;
    }
    var x = val(f);
    if (!x && f.req) { missing.push(lab + (f.kind === 'tel' ? '（電話番号）' : /^(zip|pref|addr)$/.test(f.kind) ? '（住所）' : '')); miss.push(f.kind); }
    if (x && !/^(hidden|honey)$/.test(f.kind)) plan.push(f.kind + ': ' + String(x).split('\n')[0].slice(0, 30));
    pairs.push([f.name, x]);
  });
  if (!all('body').length) { missing.push('本文の欄'); miss.push('body'); }
  if (!all('email').length) { missing.push('メールの欄'); miss.push('email'); }
  var btn = F.filter(function (f) { return f.kind === 'submit' && /^(submit|image)$/.test(f.type) && f.name; });
  var b = btn.filter(function (f) { return /確認|送信|送る|send|submit|次へ|進む|confirm/i.test((f.value || '') + ' ' + f.own); })[0] || btn[0];
  if (b) { if (b.type === 'image') { pairs.push([b.name + '.x', '10'], [b.name + '.y', '10']); } else pairs.push([b.name, b.value || '']); }
  // 依頼者の同意があれば埋められる欄（電話番号・住所）だけが足りない
  var need = [];
  miss.forEach(function (k) { var n = k === 'tel' ? 'tel' : /^(zip|pref|addr)$/.test(k) ? 'addr' : ''; if (n && need.indexOf(n) < 0) need.push(n); });
  return {pairs: pairs, missing: missing, plan: plan, need: miss.length && miss.every(function (k) { return /^(tel|zip|pref|addr)$/.test(k); }) ? need : null};
}

// x-www-form-urlencoded（Shift_JIS・EUC-JP のフォームはその文字コードで）
function formEnc_(pairs, cs) {
  var enc = function (s) {
    s = String(s == null ? '' : s);
    if (!cs || /utf-?8/i.test(cs)) return encodeURIComponent(s).replace(/%20/g, '+');
    var b = Utilities.newBlob('').setDataFromString(s, cs).getBytes(), o = '';
    b.forEach(function (x) { x = x & 255; o += /[A-Za-z0-9*\-._]/.test(String.fromCharCode(x)) && x < 128 ? String.fromCharCode(x) : x === 32 ? '+' : '%' + (x < 16 ? '0' : '') + x.toString(16).toUpperCase(); });
    return o;
  };
  return pairs.map(function (p) { return enc(p[0]) + '=' + enc(p[1]); }).join('&');
}
function formCs_(cs) { cs = String(cs || '').toLowerCase(); return /s(hift)?[-_]?jis|sjis|windows-31j|cp932|ms932/.test(cs) ? 'Shift_JIS' : /euc-?jp/.test(cs) ? 'EUC-JP' : 'UTF-8'; }

// Cookie を持ち回って読む・送る（リダイレクトも自分で追う）
function formHttp_(jar, url, o) {
  o = o || {};
  var hops = 0, res, method = o.post != null ? 'post' : 'get', ref = o.ref || url;
  while (hops++ < 6) {
    var ck = Object.keys(jar).map(function (k) { return k + '=' + jar[k]; }).join('; ');
    var opt = {method: method, muteHttpExceptions: true, followRedirects: false, validateHttpsCertificates: true,
      headers: {'User-Agent': 'Mozilla/5.0 (compatible; KATACHI-inquiry; +' + CONFIG.SITE_URL + ')', 'Referer': ref, 'Accept-Language': 'ja,en;q=0.5'}};
    if (ck) opt.headers.Cookie = ck;
    if (method === 'post') { opt.payload = o.post; opt.contentType = o.type || 'application/x-www-form-urlencoded'; }
    res = UrlFetchApp.fetch(url, opt);
    var h = res.getAllHeaders ? res.getAllHeaders() : res.getHeaders(), sc = h['Set-Cookie'] || h['set-cookie'] || [];
    [].concat(sc).forEach(function (c) { var kv = String(c).split(';')[0], i = kv.indexOf('='); if (i > 0) jar[kv.slice(0, i).trim()] = kv.slice(i + 1).trim(); });
    var code = res.getResponseCode(), loc = h.Location || h.location;
    if (code >= 300 && code < 400 && loc) { ref = url; url = fUrl_([].concat(loc)[0], url); if (code !== 307 && code !== 308) { method = 'get'; delete o.post; } continue; }
    var text = ''; try { text = mailText_(res); } catch (e) { text = res.getContentText(); }
    var ct = String(h['Content-Type'] || h['content-type'] || '');
    return {code: code, url: url, html: text, cs: formCs_((ct.match(/charset=([\w-]+)/i) || text.slice(0, 3000).match(/charset=["']?([\w-]+)/i) || [])[1])};
  }
  return {code: 0, url: url, html: '', cs: 'UTF-8'};
}

// 送ったあとのページ：done（送れた）／confirm（確認画面）／error（入力エラー）／unknown
function formResult_(html, sentBody) {
  var s = String(html || '').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ');
  var txt = fTxt_(s), again = formParse_(s, '');
  var stillForm = !again.error && again.fields.some(function (f) { return f.el === 'textarea'; });
  var confirmForm = (/<form\b/i.test(s) && !stillForm && FORM_CONFIRM.test(txt)) || (!stillForm && /<form\b[\s\S]*?(送信|送る|send|submit|確定)[\s\S]*?<\/form>/i.test(s) && /type\s*=\s*["']?hidden/i.test(s) && FORM_CONFIRM.test(txt));
  if (stillForm && FORM_ERR.test(txt)) return {st: 'error', why: (txt.match(new RegExp('.{0,30}' + FORM_ERR.source + '.{0,20}', 'i')) || [''])[0]};
  if (confirmForm) return {st: 'confirm'};
  if (!stillForm && FORM_OK.test(txt)) return {st: 'done', why: (txt.match(new RegExp('.{0,20}' + FORM_OK.source + '.{0,20}', 'i')) || [''])[0]};
  if (stillForm && FORM_OK.test(txt) && !FORM_ERR.test(txt) && txt.indexOf(String(sentBody || '').slice(0, 20)) < 0 && /送信(が)?(完了|されました|しました)|受け?付けました|thank you/i.test(txt)) return {st: 'done', why: '完了の表示'};
  return {st: stillForm ? 'error' : 'unknown', why: clip_(txt.replace(/\s+/g, ' ').slice(0, 120), 120)};
}

// 確認画面のフォーム（隠し欄と送信ボタン）
function formConfirmPairs_(html, url) {
  var s = String(html || '').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' '), forms = [], re = /<form\b([^>]*)>([\s\S]*?)<\/form>/gi, m;
  while ((m = re.exec(s))) forms.push({tag: '<form' + m[1] + '>', inner: m[2]});
  var f = forms.filter(function (x) { return /(送信|送る|send|submit|確定|完了)/i.test(x.inner) && !/type\s*=\s*["']?search/i.test(x.inner); }).sort(function (a, b) { return b.inner.length - a.inner.length; })[0];
  if (!f) return null;
  var p = formParse_('<form' + f.tag.slice(5) + f.inner + '<textarea name="__x"></textarea></form>', url);  // textarea を足して読む
  if (p.error) return null;
  var pairs = [], btns = [];
  p.fields.forEach(function (x) {
    if (x.name === '__x') return;
    if (/^(submit|image)$/.test(x.type)) { btns.push(x); return; }
    if (x.type === 'button' || x.type === 'reset') return;
    if ((x.type === 'radio' || x.type === 'checkbox') && !x.checked) return;
    if (x.el === 'select') { var o = x.options.filter(function (y) { return y.sel; })[0] || x.options[0]; pairs.push([x.name, o ? o.value : '']); return; }
    pairs.push([x.name, x.value || '']);
  });
  var b = btns.filter(function (x) { return /送信|送る|send|submit|確定|完了/i.test((x.value || '') + ' ' + x.own) && !/戻る|修正|back/i.test((x.value || '') + ' ' + x.own); })[0];
  if (b && b.name) { if (b.type === 'image') pairs.push([b.name + '.x', '10'], [b.name + '.y', '10']); else pairs.push([b.name, b.value || '']); }
  return {action: p.action, method: p.method, pairs: pairs, charset: p.charset};
}

// フォームに入れる文（本文の欄の文字数に上限があるとき用の短い文つき）
function formMail_(id, company, link, stop, note) {
  var mail = factoryMail_(id, company, link, stop, '', note, 'form');
  var q = offerSummary_(id);
  mail.short = [company + ' ご担当者さま', 'ものづくりの依頼先を探せるサイト「KATACHI」（' + CONFIG.SITE_URL + '）です。KATACHI で貴社を依頼先に選んだ方からの見積のご相談をお届けします（受付番号 ' + id + '）。',
    '■ 依頼の要点: ' + clip_(String(q.summary || '').replace(/\s+/g, ' '), 300) + (q.qty ? '／数量: ' + clip_(q.qty, 60) : '') + (q.due ? '／時期: ' + clip_(q.due, 60) : ''),
    '■ 詳しい内容とお返事（受ける・質問・断る）: ' + link, '今後不要な場合: ' + stop, '送信者: KATACHI（' + MAIL_FROM_NAME + '）'].join('\n');
  return mail;
}

// フォームのページを開く。そのページに入力欄が無ければ、同じサイトの「フォーム」へのリンク・iframe を2つまでたどる
function formFind_(jar, page) {
  var g = formHttp_(jar, page);
  if (!g.html || g.code >= 400) return {g: g, form: {error: 'フォームのページが開けない（' + g.code + '）'}, pages: [g.html]};
  var form = formParse_(g.html, g.url), pages = [g.html];
  if (!form.error || !/見つからない/.test(form.error)) return {g: g, form: form, pages: pages};
  var host = mailHost_(g.url), cand = [], seen = {}, m;
  var re = /<(a|iframe)\b([^>]*)>([\s\S]{0,300}?)(?=<\/a>|<\/iframe>|<a\b|$)/gi;
  var s = String(g.html).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ');
  while ((m = re.exec(s)) && cand.length < 300) {
    var href = fAttr_(m[2], m[1].toLowerCase() === 'a' ? 'href' : 'src');
    if (!href || /^(mailto:|tel:|javascript:|#)/i.test(href) || /\.(pdf|jpe?g|png|gif|zip|docx?|xlsx?)(\?|$)/i.test(href)) continue;
    var u = fUrl_(href, g.url).replace(/#.*$/, '');
    if (mailHost_(u) !== host || u === g.url || seen[u]) continue;
    var key = (fTxt_(m[3]) + ' ' + href).toLowerCase(), sc = m[1].toLowerCase() === 'iframe' ? 5 : 0;
    if (/見積|estimate|quote/.test(key)) sc += 4;
    if (/フォーム|form|入力|inquiry|enquiry|contact|お問い?合わ?せ|問合|toiawase|ご相談|依頼/.test(key)) sc += 3;
    if (/採用|recruit|求人|entry|ir\b|privacy|プライバシー|個人情報|サイトマップ|sitemap/.test(key)) sc = 0;
    if (sc) { seen[u] = 1; cand.push([u, sc]); }
  }
  cand.sort(function (a, b) { return b[1] - a[1]; });
  for (var i = 0; i < Math.min(2, cand.length); i++) {
    var g2 = formHttp_(jar, cand[i][0]);
    if (!g2.html || g2.code >= 400) continue;
    pages.push(g2.html);
    var f2 = formParse_(g2.html, g2.url);
    if (!f2.error) return {g: g2, form: f2, pages: pages};
  }
  return {g: g, form: form, pages: pages};
}

// 1社のフォームに送る。戻り値 {ok, st:'done'|'noway'|'retry'|'dry', why}
function formDeliverOne_(id, company, page, link, note, pii, gate) {
  var jar = {}, g, fd;
  try { fd = formFind_(jar, page); } catch (err) { return {st: 'retry', why: '読めない: ' + String(err).slice(0, 80)}; }
  g = fd.g;
  if (!g.html || g.code >= 400) return {st: g.code >= 500 || !g.code ? 'retry' : 'noway', why: 'フォームのページが開けない（' + g.code + '）'};
  if (fd.pages.some(mailRefuses_)) return {st: 'noway', why: '営業お断りの表示（フォームでも送らない）'};
  if (FORM_CAPTCHA.test(g.html)) return {st: 'noway', why: '画像認証などがあり自動では送れない'};
  var form = fd.form;
  if (form.error) return {st: 'noway', why: form.error};
  var kk = String(link).split('k=')[1] || '', mail = formMail_(id, company, link, CONFIG.SITE_URL + 'reply/?k=' + kk + '&stop=1', note);
  var fill = formFill_(form, mail, formSender_()), used = '';
  // 電話番号・住所の欄だけが埋められないとき：依頼者が送るときに同意した電話番号・住所を、必要な欄にだけ入れる
  if (fill.missing.length && fill.need && pii) {
    var have = fill.need.filter(function (k) { return k === 'tel' ? /\d{2,}/.test(pii.tel || '') : formAddr_(pii.addr).pref && formAddr_(pii.addr).addr.length > 2; });
    if (have.length === fill.need.length) {
      var cn = '\n\n※ 貴社のフォームで必須のため、電話番号・住所の欄には依頼者の' + fill.need.map(function (k) { return k === 'tel' ? '電話番号' : '住所'; }).join('・') + 'を記入しています（依頼の送信時に依頼者の同意を得ています。お名前・メールは KATACHI 見積窓口です）。';
      mail.body += cn; mail.short += cn;
      fill = formFill_(form, mail, formSender_({tel: pii.tel, addr: pii.addr, use: fill.need}));
      if (!fill.missing.length) used = have.map(function (k) { return k === 'tel' ? '電話番号' : '住所'; }).join('・');
    } else return {st: 'noway', why: '電話番号・住所が必須（依頼者の' + fill.need.filter(function (k) { return have.indexOf(k) < 0; }).map(function (k) { return k === 'tel' ? '電話番号' : '住所'; }).join('・') + 'が入っていない）: ' + fill.missing.slice(0, 3).join('、'), need: fill.need};
  }
  if (fill.missing.length) return {st: 'noway', why: (fill.need ? '電話番号・住所が必須: ' : '必須の欄を埋められない: ') + fill.missing.slice(0, 4).join('、'), need: fill.need};
  if (prop_('FORM_SEND') === 'dry') return {st: 'dry', why: '（送らずに確認）' + form.action + ' ← ' + fill.plan.join('／').slice(0, 300)};
  if (gate && !gate()) return {st: 'later', why: '今日はこの会社に送った'};
  var R = formSubmit_(form, fill, g, jar, mail);
  if (used && R.st === 'done') R.why = '依頼者の' + used + 'を記入／' + R.why;
  return R;
}

function formSubmit_(form, fill, g, jar, mail) {
  var cs = formCs_(form.charset || g.cs), r;
  try {
    if (form.cf7) {  // Contact Form 7 は送った結果を JSON で返す道を使う
      var api = form.action.replace(/^(https?:\/\/[^\/]+).*$/, '$1') + '/wp-json/contact-form-7/v1/contact-forms/' + encodeURIComponent(form.cf7) + '/feedback';
      var jr = formHttp_(jar, api, {post: formEnc_(fill.pairs, 'UTF-8'), ref: g.url}), j = null;
      try { j = JSON.parse(jr.html); } catch (e) { j = null; }
      if (j && j.status) {
        if (j.status === 'mail_sent') return {st: 'done', why: 'Contact Form 7: mail_sent'};
        if (j.status === 'spam') return {st: 'noway', why: 'フォームがスパム判定で受け付けない'};
        if (j.status === 'validation_failed') return {st: 'noway', why: '入力エラー: ' + (j.invalid_fields || []).map(function (x) { return fTxt_(x.message || x.into); }).join('、').slice(0, 120)};
        return {st: 'noway', why: 'Contact Form 7: ' + j.status};
      }
    }
    var body = formEnc_(fill.pairs, cs), url = form.action;
    r = form.method === 'post' ? formHttp_(jar, url, {post: body, ref: g.url}) : formHttp_(jar, url + (url.indexOf('?') < 0 ? '?' : '&') + body, {ref: g.url});
    for (var step = 0; step < 3; step++) {
      if (!r.code || r.code >= 500) return {st: 'retry', why: '送信先のエラー（' + r.code + '）'};
      if (r.code >= 400) return {st: 'noway', why: '送信先が受け付けない（' + r.code + '）'};
      var res = formResult_(r.html, mail.body);
      if (res.st === 'done') return {st: 'done', why: res.why};
      if (res.st === 'error') return {st: 'noway', why: '入力エラー: ' + res.why};
      if (res.st !== 'confirm') return {st: 'noway', why: '送れたか確かめられない: ' + res.why};
      var c = formConfirmPairs_(r.html, r.url);
      if (!c) return {st: 'noway', why: '確認画面の送信ボタンが見つからない'};
      var cb = formEnc_(c.pairs, formCs_(c.charset || r.cs));
      r = c.method === 'post' ? formHttp_(jar, c.action, {post: cb, ref: r.url}) : formHttp_(jar, c.action + (c.action.indexOf('?') < 0 ? '?' : '&') + cb, {ref: r.url});
    }
    return {st: 'noway', why: '確認画面が続いて送れたか確かめられない'};
  } catch (err) { return {st: 'retry', why: '送信エラー: ' + String(err).slice(0, 80)}; }
}

// 「フォームで送る」の行を送る（deliverPending から。1回に FORM_CFG.PER_RUN 社まで）
function formDeliver_(t0, budget) {
  var out = {done: 0, noway: 0, retry: 0, dry: 0};
  if (!formOn_()) return out;
  var map = mailMap_(), sh = sendTab_(), n = 0;
  dlvRows_(function (r) { return r[3] === DLV.FORM; }).forEach(function (x) {
    if (n >= FORM_CFG.PER_RUN || Date.now() - t0 > budget) return;
    var id = String(x.r[0]), name = String(x.r[1]), m = map[name], page = m && m.form;
    var stamp = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'MM-dd HH:mm');
    var put = function (st, why) { sh.getRange(x.i, 4).setValue(st); sh.getRange(x.i, 10).setValue(safe_(String(why || '').slice(0, 400))); };
    if (!page) { put(DLV.NOWAY, '問い合わせフォームのページが分からない'); out.noway++; return; }
    if (!limit_('fd', FORM_CFG.DAILY)) return;  // 今日のフォーム送信の上限：次の回に
    n++;
    var link = String(x.r[7] || '') || offerEnsure_(id, name, ''), memo = String(x.r[8] || ''), note = memo.indexOf('補足: ') === 0 ? memo.slice(4) : '';
    if (!x.r[7]) sh.getRange(x.i, 8).setValue(link);
    var ok = piiOf_(x.r);
    var gate = function () { return limit_('fc' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, name)).slice(0, 12), 1); };  // 同じ会社には1日1回（実際に送るときだけ数える）
    var r = formDeliverOne_(id, name, page, link, note, ok, gate), kk = link.split('k=')[1];
    if (r.st === 'later') return;
    if (r.st === 'done') {
      sh.getRange(x.i, 4).setValue(DLV.DONE); sh.getRange(x.i, 7).setValue(new Date()); sh.getRange(x.i, 10).setValue(safe_('フォームで送信 ' + stamp + '（' + page + '）／' + r.why));
      if (kk) offerNote_(kk, 'フォームで送信 ' + stamp + '（' + page + '）' + (/^依頼者の/.test(r.why) ? '・' + r.why.split('／')[0] : ''));
      out.done++;
    } else if (r.st === 'dry') { sh.getRange(x.i, 10).setValue(safe_(r.why.slice(0, 400))); out.dry++; }
    else if (r.st === 'retry') {
      var tries = (String(x.r[9] || '').match(/フォームエラー(\d+)/) || [0, 0])[1] * 1 + 1;
      if (tries < FORM_CFG.TRIES) { put(DLV.FORM, 'フォームエラー' + tries + '：' + r.why); out.retry++; }
      else { put(DLV.NOWAY, 'フォームエラー' + tries + '（届けられない）：' + r.why); out.noway++; }
    } else { put(DLV.NOWAY, 'フォームで送れない：' + r.why); out.noway++; }
  });
  return out;
}

// 送らずに、フォームを読めるか・埋められるかだけ試す（エディタで formDryRun(20) を実行。フォームだけの会社から順に）
function formDryRun(n) {
  n = Math.min(+n || 30, 40);
  var sh = mailTab_(), rows = sh.getRange(2, 1, sh.getLastRow() - 1, 13).getValues().filter(function (r) { return r[8] === 'あり' && r[9] && r[12] === 'フォームのみ'; });
  var start = Math.floor(Math.random() * Math.max(1, rows.length - n)), t0 = Date.now(), tally = {}, lines = [];
  rows.slice(start, start + n).forEach(function (r) {
    if (Date.now() - t0 > 300000) return;
    var jar = {}, why = '', st = '';
    try {
      var fd = formFind_(jar, String(r[9])), g = fd.g;
      if (!g.html || g.code >= 400) { st = 'noway'; why = '開けない ' + g.code; }
      else if (fd.pages.some(mailRefuses_)) { st = 'noway'; why = '営業お断り'; }
      else if (FORM_CAPTCHA.test(g.html)) { st = 'noway'; why = '画像認証'; }
      else {
        var form = fd.form;
        if (form.error) { st = 'noway'; why = form.error; }
        else {
          var fill = formFill_(form, {subject: '【KATACHI】見積のご相談（受付番号 TEST）', body: 'テスト', short: 'テスト'}, formSender_());
          if (fill.missing.length) { st = 'noway'; why = '必須: ' + fill.missing.join('、'); } else { st = 'ok'; why = (form.cf7 ? 'CF7 ' : '') + fill.plan.join('／').slice(0, 160); }
        }
      }
    } catch (err) { st = 'retry'; why = String(err).slice(0, 80); }
    why = String(why).replace(/\s+/g, ' ');
    var key = st === 'ok' ? '送れそう' : /^必須: /.test(why) ? '必須: ' + [/電話番号/.test(why) ? '電話' : '', /住所/.test(why) ? '住所' : '', why.replace(/[^、]*(電話番号|住所)[^、]*/g, '').replace(/^必須: |、/g, '').trim() ? 'ほか' : ''].filter(String).join('・') : why.replace(/^開けない.*$/, '開けない');
    tally[key] = (tally[key] || 0) + 1; lines.push(r[0] + '\t' + st + '\t' + why + '\t' + r[9]);
  });
  Logger.log(JSON.stringify(tally)); Logger.log(lines.join('\n'));
  return {tally: tally, lines: lines};
}

function setupRemind() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'remindPending') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('remindPending').timeBased().everyDays(1).atHour(9).create();
  return remindPending();
}

// まだ届いていない依頼を運営者に知らせる（受付から12時間以上）：
// ・送り先が選ばれていない（メール送信・打診の記録がない、状態が「未対応」）
// ・手で届ける会社がまだ届けられていない／あとで送る・調べ直しが続いている／配信停止でどこにも届けられない
function remindPending() {
  var sh = sheet_(), n = sh.getLastRow() - 1;
  if (n < 1) return 0;
  var me = String(Session.getEffectiveUser().getEmail() || '').toLowerCase(), touched = {};
  var ids = function (tab) { var t = SpreadsheetApp.openById(prop_('SHEET_ID')).getSheetByName(tab); if (t && t.getLastRow() > 1) t.getRange(2, 1, t.getLastRow() - 1, 1).getValues().forEach(function (r) { touched[String(r[0])] = 1; }); };
  ids('メール送信'); ids('工場への打診');
  var colSt = HEAD.indexOf('状態'), now = Date.now(), recs = sh.getRange(2, 1, n, HEAD.length).getValues(), byId = {};
  recs.forEach(function (r) { byId[String(r[0])] = r; });
  var old = function (r) { var t = r && r[1] instanceof Date ? r[1].getTime() : now; return now - t > 12 * 36e5; };
  var list = recs.filter(function (r) { return r[0] && String(r[colSt]) === '未対応' && !touched[String(r[0])] && old(r) && String(r[4]).toLowerCase() !== me; });
  var open = {};
  var st = SpreadsheetApp.openById(prop_('SHEET_ID')).getSheetByName('メール送信');
  if (st && st.getLastRow() > 1) {
    var rows = st.getRange(2, 1, st.getLastRow() - 1, SEND_HEAD.length).getValues().map(function (r, i) { return {i: i + 2, r: r}; }), per = {};
    rows.forEach(function (x) { var id = String(x.r[0]); (per[id] = per[id] || []).push(x); });
    Object.keys(per).forEach(function (id) {
      var r = byId[id]; if (!r || !old(r) || String(r[4]).toLowerCase() === me) return;
      var s = dlvSum_(per[id]), lines = [];
      if (s.hand.length) lines.push('手で届ける: ' + s.hand.join('、'));
      if (s.later.length) lines.push('メールの送り直し待ち: ' + s.later.join('、'));
      if (s.recheck.length) lines.push('連絡先の調べ直し待ち: ' + s.recheck.join('、'));
      if (s.form.length) lines.push('フォームからの送信待ち（自動）: ' + s.form.join('、'));
      if (!s.sent.length && !s.done.length && !s.pending.length && s.blocked.length) lines.push('どこにも届けられない（依頼者には送り直せると知らせた。代わりの会社を deliverTo で）: ' + s.blocked.join('、'));
      if (lines.length) open[id] = lines;
    });
  }
  var keys = Object.keys(open);
  if (!list.length && !keys.length) return 0;
  var head = function (r) { return '・' + r[0] + '（' + Utilities.formatDate(r[1], 'Asia/Tokyo', 'MM/dd HH:mm') + '、' + clip_(String(r[9] || r[8]).split('\n')[0], 40) + '）'; };
  var body = [];
  if (list.length) body.push('■ 送り先が決まっていない依頼（まだどの会社にも送っていません）\n' + list.map(function (r) { return head(r) + '\n  送り先: ' + (String(r[12] || '').replace(/\n/g, '、') || '選ばれていません'); }).join('\n') +
    '\n送り先を決めたら、Apps Script のエディタで deliverTo(\'受付番号\', [\'会社名\', …]) を実行すると、メールで送れる会社には KATACHI から送り、依頼者にも知らせます。');
  if (keys.length) body.push('■ まだ届いていない会社がある依頼\n' + keys.map(function (id) { return head(byId[id]) + '\n  ' + open[id].join('\n  '); }).join('\n') +
    '\nフォーム・電話で届けたら markSent(\'受付番号\', \'会社名\', \'フォーム\') を実行してください（依頼者に知らせます）。');
  MailApp.sendEmail({to: CONFIG.ADMIN_EMAIL || Session.getEffectiveUser().getEmail(), subject: '[KATACHI] まだ工場に届いていない依頼が ' + (list.length + keys.length) + ' 件あります',
    body: body.join('\n\n') + (mailOn_() ? '' : '\n\n※ いまは MAIL_SEND=off のため、工場へのメールは送れません。') + '\n\n一覧: ' + sh.getParent().getUrl()});
  return list.length + keys.length;
}

// ---------- 工場からのメールの返信を記録する（2026-12-23） ----------
// 工場は見積窓口（MAIL_FROM）に返信する。見積窓口の Gmail で、受付を動かすアカウント（運営者）の Gmail へ自動転送を設定しておくと、
// collectReplies（setupReplies で1時間ごと）が運営者の Gmail から見積窓口あての返信を探し、「工場からの返信」タブに1行ずつ入れ、
// 送った打診の「履歴」に「メールで返信」と書き足す。受付番号は件名・本文から、会社は打診の履歴にある送り先のアドレスから当てる。
var REPLY_HEAD = ['受け取り日時', '受付番号', '会社名', '差出人', '件名', '本文（冒頭）', 'メールID'];
function setupReplies() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'collectReplies') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('collectReplies').timeBased().everyHours(1).create();
  return collectReplies();
}

function replyAddr_(v) { var m = String(v || '').match(/[\w.+\-]+@[\w\-]+(\.[\w\-]+)+/); return m ? m[0].toLowerCase() : ''; }

// threads は GmailApp.search の結果（テストでは差し替える）。戻り値は新しく入れた行の数
function collectReplies(threads) {
  var from = String(prop_('MAIL_FROM') || '').trim().toLowerCase();
  if (!from) return 0;
  var me = String(Session.getEffectiveUser().getEmail() || '').toLowerCase();
  // 時間の引き金は第1引数にイベントを渡すので、配列のときだけテスト用の差し替えとみなす
  threads = Array.isArray(threads) ? threads : GmailApp.search('to:' + from + ' -from:me newer_than:30d', 0, 100);
  var sh = slotTab_('工場からの返信', REPLY_HEAD), seen = {};
  if (sh.getLastRow() > 1) sh.getRange(2, 7, sh.getLastRow() - 1, 1).getValues().forEach(function (r) { seen[String(r[0])] = 1; });
  // 打診の行：送り先アドレス → [{row, id, company}]
  var of = offerTab_(), offers = of.getLastRow() > 1 ? of.getRange(2, 1, of.getLastRow() - 1, 13).getValues() : [], byAddr = {};
  offers.forEach(function (v, i) { var a = replyAddr_((String(v[12]).match(/メールで送信[^（]*（([^）]+)）/) || [])[1]); if (a) (byAddr[a] = byAddr[a] || []).push({row: i + 2, id: String(v[0]), company: String(v[1])}); });
  var add = [];
  threads.forEach(function (t) {
    t.getMessages().forEach(function (m) {
      var mid = String(m.getId()), sender = replyAddr_(m.getFrom());
      if (seen[mid] || !sender || sender === from || sender === me) return;
      var to = String(m.getTo() || '') + ' ' + String(m.getCc() || '');
      if (to.toLowerCase().indexOf(from) < 0) return;
      var subj = String(m.getSubject() || ''), body = String(m.getPlainBody() || '');
      var ids = (subj + ' ' + body).match(/K\d{6}-[A-Z0-9]{4}/g) || [], hit = byAddr[sender] || [];
      var pick = hit.filter(function (o) { return ids.indexOf(o.id) >= 0; });
      if (!pick.length) pick = hit.length === 1 ? hit : [];
      var id = pick.length ? pick[0].id : (ids[0] || ''), company = pick.length ? pick[0].company : '';
      add.push([m.getDate(), id, company, safe_(String(m.getFrom())), safe_(clip_(subj, 200)), safe_(clip_(body.split(/\n>|\n-----|\nOn .+wrote:|\n\d{4}年.+:$/m)[0], 1500)), mid]);
      seen[mid] = 1;
      pick.forEach(function (o) { of.getRange(o.row, 13).setValue(safe_(('メールで返信 ' + Utilities.formatDate(m.getDate(), 'Asia/Tokyo', 'MM-dd HH:mm') + '\n' + String(offers[o.row - 2][12] || '')).slice(0, 5000))); });
    });
  });
  if (add.length) sh.getRange(sh.getLastRow() + 1, 1, add.length, REPLY_HEAD.length).setValues(add);
  return add.length;
}

// 打診の行の「履歴」に書き足す
function offerNote_(k, note) {
  var f = offerFind_(k);
  if (f) f.sh.getRange(f.row, 13).setValue(safe_((note + '\n' + String(f.v[12] || '')).slice(0, 5000)));
}

// 工場が「今後のメールは不要」を押したとき
function mailStop_(f) {
  var name = String(f.v[1]), map = mailMap_(), m = map[name], now = new Date();
  if (m) { var sh = mailTab_(); sh.getRange(m.row, 6).setValue('送らない（配信停止）'); sh.getRange(m.row, 8).setValue('配信停止 ' + Utilities.formatDate(now, 'Asia/Tokyo', 'yyyy-MM-dd HH:mm')); }
  offerNote_(String(f.v[11]), '配信停止 ' + Utilities.formatDate(now, 'Asia/Tokyo', 'MM-dd HH:mm'));
  try {
    MailApp.sendEmail({to: CONFIG.ADMIN_EMAIL || Session.getEffectiveUser().getEmail(), subject: '[KATACHI] 配信停止：' + name,
      body: name + ' が、KATACHI からの依頼のメールの配信停止を選びました。以後この会社にはメールで送りません（「工場のメール」タブの状態を「送らない（配信停止）」にしました）。'});
  } catch (err) { console.error(err); }
  return {ok: true, state: 'stop'};
}

// ---------- 見積フォームの調査（Nori 2026-11-15「まずは、国内の工場から共通項見いだしてね」） ----------
// 関数 setupSurvey を1回実行すると、surveyForms が5分ごとに動き、カテゴリごとに国内の会社（公式サイトのある会社から名前の順に依らず選ぶ）の
// 「お見積り」「お問い合わせ」のページを読み、フォームの項目名・選択肢の文字を「見積フォーム調査」タブに入れる。読み終わると止まる。
// 集計（何%のフォームが聞いているか）は、このタブを読んで別に行う。送信はしない（ページを読むだけ）。
var SURVEY_CATS = [
  ['金属切削', ['manufacturing.cnc']], ['板金・溶接', ['manufacturing.sheet_metal', 'manufacturing.welding']], ['金属製品・雑貨', ['crafts.metal_goods']],
  ['樹脂成形', ['manufacturing.injection_molding']], ['シリコーン・ゴム', ['manufacturing.silicone_molding']], ['試作・3Dプリント', ['manufacturing.rapid_proto']],
  ['電子・基板', ['electronics.pcba', 'electronics.pcb_design']], ['縫製・アパレル', ['apparel.garment_oem', 'manufacturing.textile', 'apparel.knit', 'apparel.leather']],
  ['化粧品', ['cosmetics.oem']], ['食品・飲料', ['food.processed_oem', 'food.beverage_oem']], ['木工・家具', ['crafts.wood_furniture']],
  ['印刷・パッケージ', ['packaging.label_print', 'packaging.box', 'packaging.container']], ['ノベルティ・雑貨', ['cosmetics.household']]
];
var SURVEY_PER_CAT = 60;
var SURVEY_HEAD = ['会社名', 'カテゴリ', '公式サイト', '読んだページ', 'フォームの有無', 'フォームの文字（項目名・選択肢）', '外部フォーム', '日時'];

function setupSurvey() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'surveyForms') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('surveyForms').timeBased().everyMinutes(5).create();
  surveyForms();
}

// 名前から決まる並び（毎回同じ順で選ぶ）
function surveyHash_(s) { var h = 0; s = String(s); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h; }

function surveyList_(data) {
  var caps = data.caps || [], out = [], used = {};
  SURVEY_CATS.forEach(function (c) {
    var rows = (data.c || []).filter(function (r) {
      if ((r[1] || 'JP') !== 'JP' || !/^https?:\/\//i.test(String(r[4] || '')) || used[r[0]]) return false;
      var first = caps[(r[5] || [])[0]];  // 主な工程がこのカテゴリの会社
      return c[1].indexOf(first) >= 0;
    }).sort(function (a, b) { return surveyHash_(a[0]) - surveyHash_(b[0]); }).slice(0, SURVEY_PER_CAT);
    rows.forEach(function (r) { used[r[0]] = 1; out.push([r[0], c[0], r[4]]); });
  });
  return out;
}

// フォームの中の文字（ラベル・見出し・選択肢・入力欄の説明）を取り出す
function surveyFormText_(html) {
  var s = String(html || '').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/gi, ' ');
  var forms = s.match(/<form\b[\s\S]*?<\/form>/gi) || [];
  forms = forms.filter(function (f) { return /<(input|textarea|select)\b/i.test(f) && !/type\s*=\s*["']?search/i.test(f) || /<textarea\b/i.test(f); });
  if (!forms.length) return '';
  var f = forms.sort(function (a, b) { return b.length - a.length; })[0];
  var ph = (f.match(/placeholder\s*=\s*["'][^"']{1,80}["']/gi) || []).map(function (x) { return '［例］' + x.replace(/^placeholder\s*=\s*["']|["']$/gi, ''); });
  var txt = f.replace(/<(br|p|div|tr|li|dt|dd|th|td|label|option|h\d|span)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/[ \t　]+/g, ' ');
  var lines = txt.split('\n').map(function (x) { return x.trim(); }).filter(function (x) { return x && x.length <= 80; });
  return lines.concat(ph).join(' | ').slice(0, 6000);
}

function surveyForms() {
  // 長く動くので、受付（写真の受け取り・メール送信）と同じ鍵は使わない。同時に2つ動かないようにだけする
  var run = runGuard_('surveyForms', 330); if (!run) return;
  try {
    var t0 = Date.now(), props = PropertiesService.getScriptProperties();
    var data = JSON.parse(UrlFetchApp.fetch(CONFIG.SITE_URL + 'data/companies.json').getContentText());
    var list = surveyList_(data), sh = slotTab_('見積フォーム調査', SURVEY_HEAD);
    var cur = Number(props.getProperty('SURVEY_CURSOR') || 0), B = 40;
    while (cur < list.length && Date.now() - t0 < 200000) {
      var batch = list.slice(cur, cur + B); cur += B;
      var tops = mailFetch_(batch.map(function (r) { return r[2]; }));
      var next = [], owner = [];
      batch.forEach(function (r, i) {
        if (!tops[i]) return;
        // 見積のページを先に、なければお問い合わせ
        var bm = String(r[2]).match(/^(https?:\/\/[^\/?#]+)(\/[^?#]*)?/i), origin = bm[1], dir = (bm[2] || '/').replace(/[^\/]*$/, ''), host = mailHost_(r[2]);
        var re = /<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]{0,300}?)<\/a>/gi, m, best = [];
        while ((m = re.exec(tops[i]))) {
          var href = m[1].trim(), text = m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, '') + ' ' + ((m[0].match(/alt\s*=\s*["']([^"']*)["']/i) || [])[1] || '');
          if (/^(mailto:|tel:|javascript:|#)/i.test(href) || /\.(pdf|jpe?g|png|gif|zip|docx?|xlsx?)(\?|$)/i.test(href)) continue;
          var u = (/^https?:\/\//i.test(href) ? href : /^\/\//.test(href) ? 'https:' + href : href.charAt(0) === '/' ? origin + href : origin + dir + href.replace(/^\.\//, '')).replace(/#.*$/, '');
          if (mailHost_(u) !== host) continue;
          var key = (text + ' ' + href).toLowerCase(), sc = /見積|estimate|mitsumori|quote|quotation/.test(key) ? 4 : /お問い?合わ?せ|問合|contact|inquiry|toiawase|ご相談|ご依頼/.test(key) ? 3 : 0;
          if (sc && !best.some(function (b) { return b[0] === u; })) best.push([u, sc]);
        }
        best.sort(function (a, b) { return b[1] - a[1]; }).slice(0, 2).forEach(function (b) { next.push(b[0]); owner.push(i); });
      });
      var subs = next.length ? mailFetch_(next) : [];
      var now = new Date();
      var rows = batch.map(function (r, i) {
        var pages = [[r[2], tops[i]]];
        next.forEach(function (u, j) { if (owner[j] === i) pages.unshift([u, subs[j]]); });
        var hit = null, ext = '';
        pages.forEach(function (p) {
          if (!p[1]) return;
          var e = String(p[1]).match(/(docs\.google\.com\/forms|form\.run|formrun|formzu|formmailer|form-mailer|tayori|hubspot|mktoweb|pardot|kintone|jotform|questant|ssl\.form-mailer)/i);
          if (e && !ext) ext = e[1];
          if (!hit) { var t = surveyFormText_(p[1]); if (t) hit = [p[0], t]; }
        });
        if (!tops[i]) return [r[0], r[1], r[2], '', '読めない', '', '', now];
        return [r[0], r[1], r[2], hit ? hit[0] : next.filter(function (u, j) { return owner[j] === i; }).join('\n'), hit ? 'あり' : 'なし', hit ? hit[1] : '', ext, now];
      });
      sh.getRange(sh.getLastRow() + 1, 1, rows.length, SURVEY_HEAD.length).setValues(rows.map(function (x) { return x.map(safe_); }));
      props.setProperty('SURVEY_CURSOR', String(cur));
    }
    if (cur >= list.length) ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'surveyForms') ScriptApp.deleteTrigger(t); });
  } finally { run.done(); }
}

// 「見積フォーム調査」の集計：フォームの文字に、どの項目が出てくるかを数え、「見積フォーム集計」タブにカテゴリごとの割合を書く（関数 surveyTally を実行）
var SURVEY_ITEMS = [
  ['会社名', /会社名|御社名|貴社名|法人名|団体名|社名|屋号/], ['お名前', /お名前|氏名|ご担当者|担当者名|名前/], ['メール', /メール|e-?mail/i], ['電話', /電話|tel/i],
  ['住所', /住所|所在地|郵便番号|都道府県/], ['FAX', /fax/i], ['部署・役職', /部署|役職/], ['業種', /業種|業態|事業内容/],
  ['問い合わせの種類', /種別|ご用件|お問い?合わ?せ(の)?項目|お問い?合わ?せ(の)?種類|件名|カテゴリ|区分/], ['自由記述', /お問い?合わ?せ内容|ご相談内容|ご依頼内容|内容|詳細|ご質問|ご要望|備考|メッセージ/],
  ['添付ファイル', /添付|ファイル|アップロード|upload/i], ['図面の有無', /図面/], ['品名・製品名', /品名|製品名|商品名|部品名|アイテム|品目|製品の種類/],
  ['数量・ロット', /数量|個数|ロット|枚数|本数|台数|生産数|発注数|lot/i], ['希望納期', /納期|納品日|希望日|納品希望|いつまで|発売予定|スケジュール/],
  ['材質・素材', /材質|材料|素材|生地|樹脂|鋼種|原料|成分/], ['大きさ・寸法', /サイズ|寸法|大きさ|外形|板厚|容量|重量|重さ/],
  ['表面処理・仕上げ', /表面処理|仕上げ|塗装|メッキ|めっき|アルマイト|熱処理|研磨|印刷|刺繍|プリント/], ['精度・公差', /公差|精度/],
  ['予算・単価', /予算|単価|価格|金額|費用/], ['用途・目的', /用途|使用目的|使い道|目的|使用環境/], ['試作か量産か', /試作|量産|サンプル/],
  ['加工・工程の種類', /加工内容|加工方法|加工の種類|工程|製法|加工品目/], ['支給品', /支給|持ち込み|持込/], ['検査・成績書', /検査|成績書|ミルシート/],
  ['知ったきっかけ', /知った|きっかけ|どこで|何で知/], ['連絡方法の希望', /連絡方法|ご希望の連絡|連絡手段/], ['個人情報の同意', /個人情報|プライバシー/],
  ['「見積」の欄・選択肢がある', /見積|見積り|見積もり|お見積/]
];
function surveyTally() {
  var ss = sheet_().getParent(), sh = ss.getSheetByName('見積フォーム調査');
  if (!sh || sh.getLastRow() < 2) return;
  var v = sh.getRange(2, 1, sh.getLastRow() - 1, 6).getValues(), cat = {}, flags = [];
  v.forEach(function (r) {
    var c = String(r[1]), has = r[4] === 'あり', txt = String(r[5] || ''), f = [];
    var k = cat[c] = cat[c] || {n: 0, read: 0, form: 0, hit: SURVEY_ITEMS.map(function () { return 0; })};
    k.n++; if (r[4] !== '読めない') k.read++;
    if (has) { k.form++; SURVEY_ITEMS.forEach(function (it, i) { if (it[1].test(txt)) { k.hit[i]++; f.push(it[0]); } }); }
    flags.push([f.join('、')]);
  });
  sh.getRange(1, 9).setValue('見つけた項目');
  sh.getRange(2, 9, flags.length, 1).setValues(flags);
  var out = slotTab_('見積フォーム集計', ['項目'].concat(Object.keys(cat)).concat(['全体']));
  var tot = {n: 0, read: 0, form: 0, hit: SURVEY_ITEMS.map(function () { return 0; })};
  Object.keys(cat).forEach(function (c) { tot.n += cat[c].n; tot.read += cat[c].read; tot.form += cat[c].form; cat[c].hit.forEach(function (h, i) { tot.hit[i] += h; }); });
  var cols = Object.keys(cat).map(function (c) { return cat[c]; }).concat([tot]);
  var rows = [['調べた会社'].concat(cols.map(function (k) { return k.n; })), ['サイトを読めた'].concat(cols.map(function (k) { return k.read; })), ['フォームがあった'].concat(cols.map(function (k) { return k.form; }))];
  SURVEY_ITEMS.forEach(function (it, i) { rows.push([it[0] + '（%）'].concat(cols.map(function (k) { return k.form ? Math.round(k.hit[i] * 100 / k.form) : ''; }))); });
  out.clear(); out.getRange(1, 1, 1, cols.length + 1).setValues([['項目'].concat(Object.keys(cat)).concat(['全体'])]);
  out.getRange(2, 1, rows.length, cols.length + 1).setValues(rows);
}
