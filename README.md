# nanoStudio

**Imagine digitally. Build physically.**

小さな汎用ブロックをブラウザで組む3Dの工房です。作例を見ながら組んだり、自分の作品をJSONで保存したりできます。好きなAIに配置案を頼む場合も、作品の取り込み・編集・組み立てガイドはブラウザ内で動きます。

v0.7.0 · [ブラウザで遊ぶ](https://kentaro-oishi-c3creators.github.io/nanoStudio/)

## ポータルと作品の保存

- [ポータル](https://kentaro-oishi-c3creators.github.io/nanoStudio/)から、[3D作業台](https://kentaro-oishi-c3creators.github.io/nanoStudio/studio/)、[マイ作品](https://kentaro-oishi-c3creators.github.io/nanoStudio/works/)、[取扱説明スライド](https://kentaro-oishi-c3creators.github.io/nanoStudio/guide/)へ移動できます。
- 作業台の「マイ作品に保存」で、作品と開いているガイドの位置を保存します。保存済み作品を開いて編集したり、手順を進めたりすると自動保存します。
- 端末をまたぐには、マイ作品で同期キーを作成し、別のPCで同じキーを入力します。キーを持つ人が作品を読めるため、本人の端末だけで共有してください。作品は端末で暗号化します。同期キーはメールなどで復旧できません。
- JSON保存・読込は作品データと組立順の受け渡しに使えます。

## 星渡りクジラの航海誌

[航海誌を開く](https://kentaro-oishi-c3creators.github.io/nanoStudio/voyage/)。完成画像から好きな段階を選ぶと、245・800・2,000ピースのクジラを3Dで観察できます。「次の姿へ」で進化し、「段を離して観察」で背中の観測塔や胴体の内部を確認できます。「お題くじ」のURLを保存すると、同じ色・ピース予算・工作のお題を再現できます。

## 起動

Node.js 22.12 以上を使用します。

```sh
npm ci
npm run dev
```

ターミナルに表示されるローカルURLをブラウザで開きます。公開用の静的ビルドは `npm run build` で `out/` に作成します。 `npm run preview` でローカル配信できます。リポジトリ配下で配信する場合は、ビルドとプレビューの両方に `NEXT_PUBLIC_BASE_PATH=/nanoStudio` を設定します。公開先の比較と配信設定は [公開メモ](docs/hosting.md) を参照してください。

## 遊び方

- **置く** でパーツと色を選び、ボードかピースをクリック・タップします。ドラッグで上下左右に回し、ホイール・ピンチ・画面のボタンで拡大縮小できます。
- **選ぶ** でピースを選ぶと、色や形の変更、90度回転、6方向の移動、削除ができます。座標とピース一覧からも操作できます。
- **お手本を見る** で、作品から1ピースずつのガイドと必要なパーツ一覧を生成します。作例のカードを開くと完成形が表示されます。1ピースずつと1段ずつを切り替えられます。自動再生で最初から組み上がる様子を見たり、一時停止して手順を確認したりできます。「この作品をアレンジ」ですぐ編集に移れます。
- **お手本ギャラリー** にオリジナル作品を34点収録しています。4カテゴリそれぞれに100・200・300・500ピース前後の異なる題材を追加しています。カテゴリと名前・キーワードで絞り込めます。カタカナとひらがなで検索できます。
- 元に戻す／やり直すで編集履歴をたどれます。現在の作品は同じブラウザに自動保存します。ブラウザや端末を移る際はJSON保存を使います。
- **表示モードと診断機能** を作業台に搭載しています。環境に応じて「標準3D」「軽量3D」「互換立体（Canvas 2D）」を自動選択し、必要に応じて手動で切り替えられます。WebGL 2 が使えない端末でも回転・拡大縮小・組み立てガイド・編集が利用でき、「表示モード → 診断情報をコピー」から端末の描画診断情報をローカルでコピーできます（操作なしに外部送信しません）。
- **AIにお題を渡す** で指示をコピーし、好きなAIの返答を **読込** から貼り付けます。JSONファイルでも受け渡せます。

## JSON規格

[SKILL.md](public/skills/SKILL.md) · [JSON Schema](public/schema/model.schema.json) · [パーツカタログ](public/catalog/blocks.json) · [ローバーの作例](public/samples/rover.json)

試作 v0.1 の JSON version 1.0 に対応。基本・フラット・斜め・丸型の計22種を用意しています。すべて高さ1のグリッドを使い、斜めや丸型の占有・支持は外接する四角形で検査します。書き出しには全ピースのIDを含む組立順が付きます。未指定の旧JSONを読み込む場合は配列順を使います。ガイドでは直下の支持ピースが先に出る作者指定順を尊重し、必要なら段の低い順に組み直します。

重なりと直下支持を表示します。浮きや重なりのある作品は読み込んで修正できます。強度・重心・嵌合や組み立て時の干渉は実物での確認が必要です。

## テスト

```sh
npm test
NEXT_PUBLIC_BASE_PATH=/nanoStudio npm run build
npx playwright install chromium webkit
npx playwright test --project=chromium --project=webkit --project=software-webgl
```

PowerShell では先に `$env:NEXT_PUBLIC_BASE_PATH = "/nanoStudio"` を設定して `npm run build` を実行します。`chromium` と `webkit` プロジェクトは特殊な起動フラグなしで実ブラウザ条件を検証し、`software-webgl` はソフトウェア WebGL 下での動作を検証します。インストール済みの Chrome を使う場合は、実行前に `PLAYWRIGHT_CHANNEL=chrome` を環境変数に設定します。

## 公開状況

GitHub Pagesで公開しています。nanoStudioは仮称の非公式ツールで、市販ブロックとの寸法・接続互換、実物の強度、名称の商標・権利は未確認です。作例はオリジナルです。


パーツのバリエーションはカワダ公式の [斜め・フラット形状の例](https://www.kawada-toys.com/brand/nanoblock/catalog/nbc_396/) と [丸みのある形状の例](https://www.kawada-toys.com/brand/nanoblock/catalog/nbh_199/) を参考にしました。表示形状と寸法単位はこのアプリ独自のものです。
