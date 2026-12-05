"""最初の画面の選択式（Nori 2026-12-01「基本選択式にして。自由記述はベータとしてタブ切り替えで使える程度にして」）。

- 押すだけで、会社選びに要る点（何を作るか・数量・用途・材料・大きさ・電子部品・時期）を伝えられるようにする。
- 選んだ答えは「◯◯を作りたい。」と「数量：…」などの行（最初の画面のガイドと同じ形）の文章にして、
  文章で書いたときと同じ読み取り・会社の並び（rankFor）に渡す。並べ方は変えない（tools/tests/pick_cases.js で全品目を確かめる）。
- 品目は特定の製品に合わせず、よく頼まれる物を種類ごとに並べたもの。どれにも当たらなければ「ほかのもの」に一言で書ける。
- 種類の分け方は工場に依頼するときの必要情報の定義表（tools/fspec.py の CATS）と同じ10種。②の前の質問（cqBox）が、
  種類ごとの残りの必須の点（犬の大きさ・服のサイズ・印刷の色数など）を聞く。
- 文言は (日本語, 英語, 中国語)。assemble.py が日本語を __PICK__ に入れ、i18n.py が英中を辞書に足す。
  画面に出すのは翻訳した文言、依頼の文章は日本語のまま（読み取りが日本語でいちばん確かなため）。
"""
import json

# 種類。noun＝品目を選ばなかったときの「◯◯を作りたい」、hint＝「ほかのもの」に書いたときに足す種類の言葉、
# mats＝材料の選択肢（None は聞かない）、size＝'s'（手に持てる物から）/'b'（大きな物）/None（聞かない）、elec＝1 なら電子部品は「使う」と決まっている、None は聞かない
CATS = [
    dict(k='elec', t=('電子機器・IoT', 'Electronics / IoT', '电子设备・IoT'), d=('センサー・ライト・充電式の機器', 'Sensors, lights, rechargeable devices', '传感器、灯具、充电式设备'),
         noun=('電子機器（センサー・電池を使う機器）', 'electronic device', '电子设备'), hint='電子機器（センサー・電池を使う）',
         items=[('見守りセンサー', 'Monitoring sensor', '看护传感器'), ('温度・湿度センサー', 'Temperature / humidity sensor', '温湿度传感器'),
                ('LEDライト', 'LED light', 'LED灯'), ('Bluetoothでスマホとつながる機器', 'Bluetooth device linked to a phone', '通过蓝牙连接手机的设备'),
                ('GPSトラッカー', 'GPS tracker', 'GPS定位器'), ('充電式の小型家電', 'Small rechargeable appliance', '充电式小家电'),
                ('ウェアラブル機器', 'Wearable device', '可穿戴设备'), ('基板の実装（電子回路の基板）', 'PCB assembly', '电路板贴装')],
         mats=[('樹脂（プラスチック）のケース', 'Plastic case', '塑料外壳'), ('金属のケース', 'Metal case', '金属外壳')], size='s', elec=1),
    dict(k='metal', t=('金属の部品・製品', 'Metal parts / products', '金属零件・制品'), d=('金具、機械の部品、板金のカバー', 'Brackets, machine parts, sheet-metal covers', '五金件、机械零件、钣金罩'),
         noun=('金属の部品', 'metal part', '金属零件'), hint='金属の製品',
         items=[('金具・ブラケット', 'Bracket / fitting', '五金件・支架'), ('機械の部品（削り出し）', 'Machined part', '机械零件（切削）'),
                ('板金のカバー・箱', 'Sheet-metal cover / box', '钣金罩・箱'), ('ステンレスの製品', 'Stainless-steel product', '不锈钢制品'),
                ('アルミの部品', 'Aluminium part', '铝零件'), ('廃番になった部品の作り直し', 'Remake of a discontinued part', '停产零件的复制'),
                ('金属のアクセサリー', 'Metal accessory', '金属饰品'), ('金属の銘板（ネームプレート）', 'Metal nameplate', '金属铭牌')],
         mats=[('ステンレス', 'Stainless steel', '不锈钢'), ('アルミ', 'Aluminium', '铝'), ('鉄', 'Steel', '钢'), ('真鍮・銅', 'Brass / copper', '黄铜・铜')], size='s', elec=0),
    dict(k='resin', t=('プラスチック・ゴム', 'Plastic / rubber', '塑料・橡胶'), d=('ケース、樹脂の部品、アクリル、シリコーン', 'Cases, plastic parts, acrylic, silicone', '外壳、树脂零件、亚克力、硅胶'),
         noun=('プラスチックの部品', 'plastic part', '塑料零件'), hint='プラスチック（樹脂）の製品',
         items=[('機器のケース・筐体', 'Device case / housing', '设备外壳'), ('プラスチックの部品', 'Plastic part', '塑料零件'),
                ('アクリルのスタンド・ケース', 'Acrylic stand / case', '亚克力支架・盒'), ('シリコーンの製品', 'Silicone product', '硅胶制品'),
                ('ゴムのパッキン・部品', 'Rubber seal / part', '橡胶密封件・零件'), ('3Dプリントの試作品', '3D-printed prototype', '3D打印样品'),
                ('フィギュア・模型', 'Figure / model', '手办・模型')],
         mats=[('ABS', 'ABS', 'ABS'), ('PP（ポリプロピレン）', 'PP (polypropylene)', 'PP（聚丙烯）'), ('アクリル', 'Acrylic', '亚克力'),
               ('ポリカーボネート', 'Polycarbonate', '聚碳酸酯'), ('シリコーン・ゴム', 'Silicone / rubber', '硅胶・橡胶')], size='s', elec=0),
    dict(k='apparel', t=('服・布製品・バッグ', 'Clothing / fabric / bags', '服装・布制品・包'), d=('Tシャツ、ユニフォーム、トートバッグ、革小物', 'T-shirts, uniforms, tote bags, leather goods', 'T恤、制服、托特包、皮具'),
         noun=('布の製品', 'fabric product', '布制品'), hint='布の製品（縫製）',
         items=[('Tシャツ', 'T-shirt', 'T恤'), ('ユニフォーム・作業着', 'Uniform / workwear', '制服・工作服'), ('パーカー・スウェット', 'Hoodie / sweatshirt', '卫衣'),
                ('トートバッグ', 'Tote bag', '托特包'), ('ポーチ・小物入れ', 'Pouch', '收纳包'), ('エプロン', 'Apron', '围裙'),
                ('タオル・ハンカチ', 'Towel / handkerchief', '毛巾・手帕'), ('帽子・キャップ', 'Hat / cap', '帽子'),
                ('革の財布・小物', 'Leather wallet / small goods', '皮革钱包・小物'), ('ぬいぐるみ', 'Plush toy', '毛绒玩具'),
                ('シャツ・ブラウス', 'Shirt / blouse', '衬衫'), ('オーバーシャツ・シャツジャケット', 'Overshirt / shirt jacket', '衬衫外套'),
                ('ジャケット・ブルゾン', 'Jacket / blouson', '夹克'), ('パンツ・スカート', 'Pants / skirt', '裤子・裙子')],
         mats=[('綿（コットン）', 'Cotton', '棉'), ('ポリエステル', 'Polyester', '涤纶'), ('帆布', 'Canvas', '帆布'), ('革・合皮', 'Leather / faux leather', '皮革・人造革'), ('ニット・ウール', 'Knit / wool', '针织・羊毛')], size='a', elec=None),
    dict(k='pet', t=('ペット用品', 'Pet products', '宠物用品'), d=('首輪、服、ベッド、車椅子、スロープ', 'Collars, clothes, beds, wheelchairs, ramps', '项圈、衣服、窝、轮椅、坡道'),
         noun=('ペット用品', 'pet product', '宠物用品'), hint='ペット用品',
         items=[('犬・猫の首輪・リード', 'Dog / cat collar or leash', '猫狗项圈・牵引绳'), ('犬の服', 'Dog clothes', '狗衣服'), ('ペットのベッド・クッション', 'Pet bed / cushion', '宠物窝・垫子'),
                ('ペットのキャリーバッグ', 'Pet carrier bag', '宠物外出包'), ('犬の車椅子', 'Dog wheelchair', '狗轮椅'), ('犬・猫のスロープ・ステップ', 'Pet ramp / steps', '宠物坡道・台阶'),
                ('ペットのおもちゃ', 'Pet toy', '宠物玩具'), ('ペットの食器', 'Pet bowl', '宠物食盆')],
         mats=[('布', 'Fabric', '布'), ('革', 'Leather', '皮革'), ('金属', 'Metal', '金属'), ('プラスチック（樹脂）', 'Plastic', '塑料'), ('木', 'Wood', '木')], size='s', elec=0),
    dict(k='food', t=('食品・飲料', 'Food / drinks', '食品・饮料'), d=('お菓子、調味料、飲料、ペットのおやつ', 'Sweets, seasonings, drinks, pet treats', '点心、调味料、饮料、宠物零食'),
         noun=('食品', 'food product', '食品'), hint='食品',
         items=[('焼き菓子・クッキー', 'Baked sweets / cookies', '烘焙点心・饼干'), ('チョコレート', 'Chocolate', '巧克力'), ('調味料・ソース', 'Seasoning / sauce', '调味料・酱汁'),
                ('ドレッシング', 'Dressing', '沙拉酱'), ('レトルト食品', 'Retort pouch food', '蒸煮袋食品'), ('冷凍食品', 'Frozen food', '冷冻食品'),
                ('ジュース・清涼飲料', 'Juice / soft drink', '果汁・清凉饮料'), ('お茶・コーヒー', 'Tea / coffee', '茶・咖啡'), ('サプリメント', 'Supplement', '营养补充剂'),
                ('ペットのおやつ・フード', 'Pet treats / food', '宠物零食・食品')],
         mats=None, size=None, elec=None),
    dict(k='cosme', t=('化粧品・日用品', 'Cosmetics / toiletries', '化妆品・日用品'), d=('スキンケア、シャンプー、石けん、キャンドル', 'Skincare, shampoo, soap, candles', '护肤品、洗发水、肥皂、蜡烛'),
         noun=('化粧品', 'cosmetic product', '化妆品'), hint='化粧品・日用品',
         items=[('化粧水・美容液', 'Lotion / serum', '化妆水・精华液'), ('クリーム・乳液', 'Cream / milk lotion', '面霜・乳液'), ('シャンプー・トリートメント', 'Shampoo / conditioner', '洗发水・护发素'),
                ('石けん', 'Soap', '肥皂'), ('入浴剤', 'Bath salts', '入浴剂'), ('ハンドクリーム', 'Hand cream', '护手霜'),
                ('キャンドル・アロマ', 'Candle / aroma', '蜡烛・香薰'), ('洗剤', 'Detergent', '洗涤剂')],
         mats=None, size=None, elec=None),
    dict(k='wood', t=('木工・家具', 'Woodwork / furniture', '木工・家具'), d=('机、棚、店舗の什器、木のおもちゃ', 'Desks, shelves, shop fixtures, wooden toys', '桌子、架子、店铺货架、木制玩具'),
         noun=('木の製品', 'wooden product', '木制品'), hint='木工・家具',
         items=[('テーブル・机', 'Table / desk', '桌子'), ('椅子', 'Chair', '椅子'), ('棚・収納家具', 'Shelf / storage', '架子・收纳家具'),
                ('店舗の什器・ディスプレイ', 'Shop fixture / display', '店铺货架・陈列'), ('木のおもちゃ', 'Wooden toy', '木制玩具'),
                ('まな板・木の食器', 'Cutting board / wooden tableware', '砧板・木制餐具'), ('木の看板・プレート', 'Wooden sign / plate', '木制招牌・牌子')],
         mats=[('無垢材', 'Solid wood', '实木'), ('合板', 'Plywood', '胶合板'), ('木と金属の組み合わせ', 'Wood and metal', '木与金属组合')], size='b', elec=0),
    dict(k='goods', t=('雑貨・ノベルティ・パッケージ', 'Goods / novelties / packaging', '杂货・赠品・包装'), d=('アクリルグッズ、シール、マグカップ、箱', 'Acrylic goods, stickers, mugs, boxes', '亚克力周边、贴纸、马克杯、盒子'),
         noun=('オリジナルグッズ', 'original merchandise', '原创周边'), hint='オリジナルグッズ',
         items=[('アクリルキーホルダー', 'Acrylic keychain', '亚克力钥匙扣'), ('缶バッジ', 'Button badge', '徽章'), ('ステッカー・シール', 'Sticker', '贴纸'),
                ('マグカップ', 'Mug', '马克杯'), ('化粧箱・パッケージ', 'Gift box / packaging', '礼盒・包装'), ('紙袋', 'Paper bag', '纸袋'),
                ('ラベル', 'Label', '标签'), ('ノベルティのグッズ', 'Promotional giveaway', '宣传赠品')],
         mats=[('紙', 'Paper', '纸'), ('プラスチック・アクリル', 'Plastic / acrylic', '塑料・亚克力'), ('陶器・ガラス', 'Ceramic / glass', '陶瓷・玻璃'), ('布', 'Fabric', '布'), ('金属', 'Metal', '金属')], size='s', elec=0),
    dict(k='struct', t=('大きな物・設備', 'Large items / equipment', '大型物品・设备'), d=('作業台、架台、看板、台車、装置', 'Workbenches, frames, signs, carts, machines', '工作台、架子、招牌、推车、装置'),
         noun=('大きな物（設備）', 'large item', '大型物品'), hint='大きな物・設備',
         items=[('作業台・架台', 'Workbench / frame', '工作台・支架'), ('屋外の物置・小屋', 'Outdoor shed', '户外储物间・小屋'), ('スロープ・階段', 'Ramp / stairs', '坡道・楼梯'),
                ('看板・サイン', 'Signboard', '招牌・标识'), ('展示ブース', 'Exhibition booth', '展位'), ('機械・装置', 'Machine / equipment', '机械・装置'),
                ('台車・カート', 'Trolley / cart', '推车'), ('柵・ゲート', 'Fence / gate', '栅栏・门')],
         mats=[('鉄・ステンレス', 'Steel / stainless', '钢・不锈钢'), ('アルミ', 'Aluminium', '铝'), ('木', 'Wood', '木')], size='b', elec=0),
]

# 共通の質問。v＝依頼の文章に入る行の見出し（最初の画面のガイド GUIDE と同じ）
OMAKASE = ('おまかせ（相談したい）', 'Leave it to them (I want advice)', '交给对方（想咨询）')
UNK = ('わからない', "I don't know", '不清楚')
QTY = [('1個（まず試作）', '1 (a prototype first)', '1个（先做样品）'), ('10個くらい', 'About 10', '10个左右'), ('100個くらい', 'About 100', '100个左右'),
       ('1,000個くらい', 'About 1,000', '1,000个左右'), ('10,000個以上', '10,000 or more', '10,000个以上')]
USE = [('お店・ネットで売る', 'Sell it in a shop or online', '在店铺、网上销售'), ('会社・お店で使う', 'Use it at work or in a shop', '在公司、店铺使用'),
       ('配る（ノベルティ・記念品）', 'Give it away (novelty, souvenir)', '赠送（赠品、纪念品）'), ('自分・家族で使う', 'Use it myself / with family', '自己、家人使用')]
SIZE_S = [('手のひらくらい（約10cm）', 'Palm-sized (about 10 cm)', '手掌大小（约10cm）'), ('両手で持てるくらい（約30cm）', 'Two-hand size (about 30 cm)', '双手可拿（约30cm）'),
          ('机に置けるくらい（約60cm）', 'Desk size (about 60 cm)', '可放桌上（约60cm）'), ('それより大きい（1m以上）', 'Larger (1 m or more)', '更大（1m以上）')]
SIZE_A = [('S〜XLの標準サイズ（4サイズくらい）', 'Standard S-XL (about 4 sizes)', '标准S～XL（约4个尺码）'), ('SS〜3Lなど幅広く', 'Wide range, e.g. SS-3L', '范围较广，如SS～3L'),
          ('1サイズだけ（フリーサイズ）', 'One size (free size)', '单一尺码（均码）'), ('レディース・メンズ両方', 'Both women\'s and men\'s', '男女款都要'),
          ('キッズ・子ども用', 'Kids', '儿童款'), ('まだ決めていない', 'Not decided yet', '尚未决定')]
SIZE_A_Q = ('サイズ展開はどうしますか？', 'Which size range do you need?', '需要哪些尺码？')
SIZE_B = [('机くらい（約1m）', 'Desk size (about 1 m)', '桌子大小（约1m）'), ('1〜3mくらい', 'About 1–3 m', '约1～3m'),
          ('3m以上', '3 m or more', '3m以上'), ('手で持てるくらい（1m未満）', 'Hand-held (under 1 m)', '手可拿（不到1m）')]
ELEC = [('使う（センサー・電池・ライトなど）', 'Yes (sensors, batteries, lights, etc.)', '使用（传感器、电池、灯等）'), ('使わない', 'No', '不使用')]
DUE = [('1か月以内', 'Within 1 month', '1个月以内'), ('3か月以内', 'Within 3 months', '3个月以内'), ('半年以内', 'Within 6 months', '半年以内'), ('急がない', 'No rush', '不急')]

# 質問の順。cat の mats・size・elec が None の質問は飛ばす
STEPS = [
    dict(k='cat', q=('何を作りますか？', 'What do you want to make?', '想做什么？'), lab=('種類', 'Type', '种类')),
    dict(k='item', q=('どれに近いですか？', 'Which is closest?', '哪个最接近？'), lab=('作る物', 'Item', '物品')),
    dict(k='qty', q=('いくつ作りますか？', 'How many?', '做多少个？'), lab=('数量', 'Quantity', '数量'), v='数量'),
    dict(k='use', q=('何に使いますか？', 'What is it for?', '用来做什么？'), lab=('用途', 'Use', '用途'), v='用途'),
    dict(k='mat', q=('材料の希望はありますか？', 'Any material in mind?', '对材料有要求吗？'), lab=('材料', 'Material', '材料'), v='材料'),
    dict(k='size', q=('大きさはどのくらいですか？', 'About how big is it?', '大概多大？'), lab=('大きさ', 'Size', '尺寸'), v='大きさ'),
    dict(k='elec', q=('電池・センサー・ライトなど、電気で動く部分はありますか？', 'Does it have electric parts (batteries, sensors, lights)?', '有电池、传感器、灯等用电的部分吗？'), lab=('電子部品', 'Electronics', '电子部件'), v='電子部品'),
    dict(k='due', q=('いつまでにほしいですか？', 'When do you need it?', '希望什么时候拿到？'), lab=('希望の時期', 'Timing', '希望时间'), v='希望の時期'),
    dict(k='done', q=('この内容で、合う会社を探します', 'We will look for companies that fit', '按此内容寻找合适的公司'), lab=('確認', 'Check', '确认')),
]

UI = [
    ('選んで伝える', 'Choose', '选择'), ('文章で書く', 'Write', '用文字写'), ('ベータ', 'Beta', '测试版'),
    ('ほかのもの', 'Something else', '其他'), ('ひとことで（例：自転車のライトのケース）', 'In a few words (e.g. a case for a bike light)', '简单写一下（例：自行车灯的外壳）'),
    ('これで決める', 'Use this', '确定'), ('まだ決まっていない（相談したい）', 'Not decided yet (I want advice)', '还没决定（想咨询）'),
    ('← 戻る', '← Back', '← 返回'), ('押すと選び直せます', 'Tap to change', '点击可重新选择'),
    ('補足（任意）', 'Notes (optional)', '补充（可选）'), ('例：黒で、ロゴを1色で入れたい', 'e.g. black, with a one-colour logo', '例：黑色，印单色标志'),
    ('この内容で会社を探す', 'Find companies', '用此内容找公司'),
    ('押して選ぶだけで、合う会社を探せます。わからない点は「わからない」で進めます。', 'Just tap to choose and we will find companies that fit. Pick "I don\'t know" for anything you are unsure of.', '只需点击选择，即可找到合适的公司。不确定的地方选“不清楚”即可。'),
    ('写真・スケッチがあれば添付すると、より正確に伝わります。', 'Attaching photos or sketches helps get it across.', '如有照片、草图，附上会更准确。'),
    ('自由に書いた文章から読み取ります（ベータ）。押して選ぶほうが、合う会社が見つかりやすくなります。', 'We read what you write freely (beta). Choosing by tapping finds better-fitting companies.', '从自由书写的文字中读取（测试版）。点击选择更容易找到合适的公司。'),
    ('種類を選んでください', 'Choose a type', '请选择种类'), ('変更', 'Change', '更改'), ('伝え方', 'How to tell us', '表达方式'),
    ('押して選ぶだけで、合う会社を探せます。わからない点は「わからない」で進めます。', 'Just tap to choose and we will find companies that fit. Pick "I don\'t know" for anything you are unsure of.', '只需点击选择，即可找到合适的公司。不确定的地方选“不清楚”即可。'),
]


def _j(x):
    return x[0] if isinstance(x, tuple) else x


def data():
    def cat(c):
        return dict(k=c['k'], t=_j(c['t']), d=_j(c['d']), noun=_j(c['noun']), hint=c['hint'], items=[_j(i) for i in c['items']],
                    mats=[_j(m) for m in c['mats']] if c['mats'] else None, size=c['size'], elec=c['elec'])
    return dict(cats=[cat(c) for c in CATS], omakase=OMAKASE[0], unk=UNK[0],
                qty=[_j(x) for x in QTY], use=[_j(x) for x in USE], sizeS=[_j(x) for x in SIZE_S], sizeB=[_j(x) for x in SIZE_B], sizeA=[_j(x) for x in SIZE_A], sizeAq=_j(SIZE_A_Q),
                elec=[_j(x) for x in ELEC], due=[_j(x) for x in DUE],
                steps=[dict(k=s['k'], q=_j(s['q']), lab=_j(s['lab']), v=s.get('v', '')) for s in STEPS])


def js():
    return json.dumps(data(), ensure_ascii=False, separators=(',', ':'))


def _pairs():
    out = [OMAKASE, UNK] + QTY + USE + SIZE_S + SIZE_B + SIZE_A + [SIZE_A_Q] + ELEC + DUE + UI
    for c in CATS:
        out += [c['t'], c['d'], c['noun']] + c['items'] + (c['mats'] or [])
    for s in STEPS:
        out += [s['q'], s['lab']]
    return out


T_PICK = {ja: (en, zh) for ja, en, zh in _pairs()}

if __name__ == '__main__':
    d = data()
    print(len(d['cats']), 'cats', sum(len(c['items']) for c in d['cats']), 'items', len(T_PICK), 'strings')
