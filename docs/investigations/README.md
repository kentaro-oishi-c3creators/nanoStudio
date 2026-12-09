# 技術調査・検証アーカイブ (`docs/investigations/`)

nanoStudio のブラウザ／OS／GPU 依存の不具合調査、再現実験、WebGL・描画パイプライン上の技術的課題、および診断レポートの読み方（トリアージ手順）をまとめるフォルダです。

## はじめて読む方へ（専門用語なしの解説）

- **[専門用語なしで読む：今回の3D表示トラブルの原因と、nanoStudioの仕組み](2026-12-09-plain-language-guide.md)**
  - 「なぜ MacBook Chrome で出なかったのか」「4段階の描画切り替えとは何か」「どのソースファイルが何をしているか」を一般向けに噛み砕いてまとめています。

## 調査一覧

- [2026-12-09: WebGL 2 依存・MacBook Chrome 表示不可・コンテキスト復旧・2,000ピース描画の技術調査](2026-12-09-webgl-cross-platform-issues.md)
  - 関連レビュー: [v0.7.0 クロスプラットフォーム対応レビュー](../reviews/2026-12-09-cross-platform-rendering.md)

---

## ユーザー提供「診断情報をコピー」のトリアージガイド

利用者が作業台の **「表示モード → 診断情報をコピー」** から送ってくれた JSON（操作なしには外部送信されない）を読む際の確認ポイントです。

| フィールド | 見方・切り分け |
|---|---|
| `activeMode` | 実際に動いている描画エンジン（`standard-3d` / `light-3d` / `compat-2d` / `static`）。`compat-2d` なら WebGL 2 不可環境でも Canvas 2D で立体表示が継続している状態。 |
| `requestedMode` | ユーザー設定（通常は `auto`）。手動固定されている場合は意図的選択か確認する。 |
| `graphics.webgl2` / `graphics.webgl2Antialias` | `webgl2: false` は WebGL 2 コンテキスト自体が取得不能。`webgl2: true, webgl2Antialias: false` は MSAA（アンチエイリアス）付きコンテキスト生成に失敗し、軽量3Dへ自動適応した状態。 |
| `graphics.webgl1Only` | `true` の場合、古い環境や制限環境で WebGL 1 のみ利用可能（Three.js r187 は WebGL 2 専用のため `compat-2d` が適切にフォールバックしている）。 |
| `graphics.isSoftwareWebGL` / `graphics.renderer` | `SwiftShader` / `llvmpipe` / `Basic Render` 等が出ている場合は CPU ソフトウェア描画。通常負荷が高いため `light-3d` 選択が正常動作。 |
| `graphics.creationError` | ブラウザが返した `webglcontextcreationerror` の生メッセージ（例: `disabled by enterprise policy`, `GPU process crashed`, `Context lost` 等）。原因特定の最重要手がかり。 |
| `stats.contextLossCount` | `1` 以上ならタブ実行中に GPU リセット／コンテキスト喪失が発生。`2` 以上で自動的に `compat-2d` へ退避する。 |
| `stats.lastFrameMs` / `stats.slowFrames` | `140ms` 超のフレームが連続すると `auto` では `standard-3d` → `light-3d` へ自動降格する。 |
| `events` | 時系列イベント（`probe` / `webgl2-unavailable` / `webgl-init-failed` / `shader-error` / `render-error` / `context-lost` / `context-restored` / `performance-degraded` / `mode-change`）。どこで何が起きたかを特定できる。 |
