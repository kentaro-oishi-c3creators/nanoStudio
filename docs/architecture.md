# 構成
- src/model.js は JSON 入出力の正規化、占有判定、直下支持、組立順、部品集計を担う。
- src/scene.js は Three.js で描画し、クリックした面からグリッド座標を返す。JSON の高さ z は描画上の Y に対応する。
- src/main.js は編集履歴・ダイアログ・端末内保存を扱う。アプリと作例・規格は同じ静的サイトに置く。
- public のカタログ、スキーマ、SKILL.md、作品 JSON は AI を問わず参照できる。


- Next.js App Router の静的HTMLに、既存の3D工房をブラウザで初期化する。公開物は out/ に出力し、GitHub Pages のベースパスをビルド時に適用する。
