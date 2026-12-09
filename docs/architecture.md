# 構成

> ソースコード全体をかみ砕いた案内は [専門用語なしで読む：今回の3D表示トラブルの原因と、nanoStudioの仕組み](investigations/2026-12-09-plain-language-guide.md) も参照してください。

- `src/model.js` は JSON 入出力の正規化、占有判定、直下支持、組立順、部品集計を担う（描画方式に依存しない共通モデル層）。
- `src/diagnostics.js` は OS / 端末名ではなく実環境の WebGL 2（アンチエイリアス可否含む）・WebGL 1・Canvas 2D・GPU 情報・フレーム時間を検出し、ローカル専用の診断レポートを生成する。
- `src/scene.js` は Three.js (`WebGLRenderer`) による「標準3D」と「軽量3D」を描画し、コンテキスト生成エラー・シェーダーエラー・描画エラー・コンテキスト喪失/復旧を捕捉する。JSON の高さ z は描画上の Y に対応する。
- `src/scene-canvas2d.js` は WebGL 2 非対応環境やコンテキスト未復旧時に、同じ作品 JSON から Canvas 2D で立体ブロック描画・レイ判定・段分解・組み立てガイドを提供する「互換立体」エンジン。
- `src/scene-controller.js` は描画モード（`auto` / `standard` / `light` / `compat` / `static`）の選択、自動フォールバック（無限リトライ防止）、カメラ状態と作品データの保持を担う。
- `src/main.js` は編集履歴・ダイアログ・端末内保存・表示モード切替 UI・診断情報コピーを扱う。アプリと作例・規格は同じ静的サイトに置く。
- `public` のカタログ、スキーマ、SKILL.md、作品 JSON は AI を問わず参照できる。
- Next.js App Router の静的 HTML に、作業台をブラウザで初期化する。公開物は `out/` に出力し、GitHub Pages のベースパスをビルド時に適用する。
