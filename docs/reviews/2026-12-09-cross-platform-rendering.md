# nanoStudio 3D描画のクロスプラットフォーム対応・堅牢化（v0.7.0）

実施日: 2026-12-09 〜 2026-12-10  
対象: `nanoStudio` (`src/diagnostics.js`, `src/scene.js`, `src/scene-canvas2d.js`, `src/scene-controller.js`, `src/main.js`, `app/studio.jsx`, `.github/workflows/pages.yml`)  
技術調査詳細: [2026-12-09 WebGL・クロスプラットフォーム描画障害の技術調査](../investigations/2026-12-09-webgl-cross-platform-issues.md)

## 1. 原因調査と検証で確認した事実

「MacBook の Chrome で 3D モデルが表示されない」という事象について、最新ソースコード・依存ライブラリ・ライブサイトを調査した結果、単一要因ではなく以下の構造的原因とバグを確認した。

1. **WebGL 2 + MSAA への単一路線依存と Chrome の仕様変化**
   - `three@0.187.0` の `WebGLRenderer` は `canvas.getContext('webgl2', ...)` のみを試行し、WebGL 1 をサポートしない。
   - `src/scene.js` は `{ alpha: true, antialias: true }` 固定で初期化し、MSAA バックバッファ生成失敗時に `{ antialias: false, powerPreference: 'low-power' }` で再試行していなかった。
   - 近年の Chrome では `--enable-unsafe-swiftshader` なしでの自動 SwiftShader フォールバックが無効化されており、macOS で「ハードウェアアクセラレーション OFF（DisplayLink ドック利用時など）」「バックグラウンド自動更新待ちによる GPU プロセス不一致」「ブロックリスト GPU」「コンテキスト上限超過」のいずれかが起きると `getContext('webgl2')` が `null` を返す。
   - 一方、従来の `playwright.config.js` は全テストへ `--enable-webgl --enable-unsafe-swiftshader` を付与していたため、一般ユーザーの Chrome と同じ失敗条件を検知できていなかった。
2. **初期化後エラー・シェーダーエラーの未捕捉と 600 ピース境界のシェーダーバグ**
   - `src/main.js` の `try { createScene(...) } catch` は具体エラーを記録しておらず、また `createScene()` 時点では `bricks` が空のため、`InstancedMesh` + `instanceColor` + `PCFShadowMap` のシェーダーコンパイル失敗（`renderer.debug.onShaderError`）や描画時例外が起きても画面が空白になるだけでエラー通知やフォールバックへ遷移しなかった。
   - `src/scene.js` の 600 ピース以上で `renderer.shadowMap.enabled = !simplified` を切り替える際、`brickMaterial.needsUpdate = true` / `board.material.needsUpdate = true` と `renderer.setSize(..., false)` が呼ばれておらず、古い `USE_SHADOWMAP` シェーダーと解像度が残る不具合があった（また `window.devicePixelRatio` ではなく裸の `devicePixelRatio` を参照していた）。
3. **WebGL コンテキスト復旧時の無描画バグ**
   - 公開サイトに対して `WEBGL_lose_context` で検証した結果、`restoreContext()` 直後の `render()` では `#scene-error` が消える一方、マテリアル・シャドウマップ・インスタンスバッファの再アップロードが行われず、次のカメラ操作まで **描画ピクセルが 0（無描画）** になる現象を確認した。

## 2. 実装したアーキテクチャと機能

OS・端末名による固定分岐は一切行わず、実測の描画能力とランタイム挙動に基づいて段階的に適応する構成とした。

### A. 実行時プローブとローカル診断（`src/diagnostics.js`）
- `detectEnvironment()` で WebGL 2（MSAA あり／なし）、WebGL 1 のみ、Canvas 2D、ソフトウェアラスタライザ（SwiftShader 等）、`creationError`（`webglcontextcreationerror` の `statusMessage`）、`MAX_TEXTURE_SIZE`、DPR をプローブし、プローブ用コンテキストは即座に `WEBGL_lose_context` で解放してスロットを消費しない。
- `createDiagnostics()` で初期化失敗・シェーダーエラー・描画例外・コンテキスト喪失/復旧・フレーム負荷を最大30件記録。
- **表示モード → 診断情報をコピー** で JSON 診断レポートを1クリックコピー可能（クリップボード API 不可時はテキストエリアに表示）。**ユーザーの操作なしに外部送信しない**設計で、作品ブロック配列や同期キーは含まない。

### B. 3段階描画モード + 静止画フォールバック（`src/scene.js`, `src/scene-canvas2d.js`, `src/scene-controller.js`）

| モード | エンジン | 特徴 | 自動選択条件 |
|---|---|---|---|
| **標準3D** (`standard-3d`) | Three.js WebGL2 | 丸みブロック・影・DPR最大2（600ピース以上で自動軽量化） | WebGL 2 + MSAA 利用可・ハードウェア描画 |
| **軽量3D** (`light-3d`) | Three.js WebGL2 | 影オフ・AAオフ・`low-power`・DPR=1・簡易ジオメトリ | AA不可 / ソフトウェアWebGL / 標準3Dで高負荷（140ms超×3回） |
| **互換立体** (`compat-2d`) | Canvas 2D 独自3D描画 | 同じ `model.js` データを利用し、4形状・ポッチ・陰影・回転・拡大縮小・レイピック配置・段分解・組み立てガイドに対応 | WebGL 2 非対応 / 初期化・シェーダー・描画エラー / コンテキスト未復旧（1.2秒タイムアウトまたは2回以上喪失） |
| **静止画** (`static`) | 完成画像 `.webp` | 作品画像とピース一覧・座標編集・ガイド手順を維持 | WebGL 2・Canvas 2D ともに利用不可時 |

- 失敗したエンジンは `failedEngines` に記録して同一自動サイクルで再試行しないため、**無限リトライしない**。
- モード手動切替（`自動` / `標準3D` / `軽量3D` / `互換立体`）および自動フォールバック時にはカメラ姿勢（方位・仰角・ズーム・注視点）を引き継ぎ、編集中の作品・履歴・ステップ位置は失われない。

## 3. 検証結果

### ユニットテスト（`npm test`）
- `tests/model.test.js`（12件）＋ `tests/rendering.test.js`（6件）＝ **計18件 全合格**
  - `detectEnvironment`（WebGL2 / WebGL1のみ / ソフトウェアWebGL / プローブ解放）
  - `createDiagnostics`（ローカル専用レポート・秘密情報/ブロック非混入）
  - `resolveEngineOrder` 及び `createSceneController`（単調フォールバック・無限ループ防止）
  - `sortBlocksForView`（多グリッドピース・複数段・2,000ピースのソート検証）
  - `pickFromRay`（上面ヒット・ボード地面ヒット）

### ブラウザ E2E テスト（特殊フラグなし実環境＋ソフトウェア環境を分離）
すべてのブラウザテストで Canvas 存在だけでなく **実際の描画ピクセル数・色分布・操作後の画像差分** を検証した。

| 環境 | コマンド / 条件 | 結果 |
|---|---|---|
| Windows 実 Chrome（フラグなし） | `PLAYWRIGHT_CHANNEL=chrome npx playwright test --project=chromium` | 13/13 合格（1件同期サーバー要の既存スキップ） |
| Playwright Chromium（フラグなし） | `npx playwright test --project=chromium --workers=2` | 13/13 合格 |
| Playwright WebKit / Safariエンジン（フラグなし） | `npx playwright test --project=webkit --workers=1` | 13/13 合格 |
| Software WebGL | `npx playwright test --project=software-webgl --workers=2` | 13/13 合格 |
| 本番静的ビルド | `NEXT_PUBLIC_BASE_PATH=/nanoStudio npm run build` | 成功 |

### カバーした主要シナリオ
- WebGL 2 無効環境での自動「互換立体」遷移（23ピース・800ピース・2,000ピース表示、回転・ズーム・段分解・キャンバスクリック配置・1クリック診断コピー）
- WebGL コンテキスト喪失→300ms以内復旧で中央領域ピクセル完全一致（無描画バグ修正確認）、および未復旧時の自動「互換立体」遷移
- 手動モード切替での作品名・ピース数・Undo/Redo 保持
- High-DPI (`deviceScaleFactor: 2`) およびモバイルタッチ (`390×844`, 横スクロール `390`)
- WebGL 2・Canvas 2D 両方不可時の既存静止画フォールバック

## 4. GitHub Actions と残存課題（未検証範囲の明示）

- `.github/workflows/pages.yml` に `test-ubuntu`（`ubuntu-latest`: フラグなし Chromium + Software WebGL）と `test-macos`（`macos-latest`: フラグなし Chromium + WebKit）を追加し、テスト通過後に GitHub Pages へデプロイする構成へ更新した。
- **物理端末との差異（未検証事項）**:
  - GitHub Actions の `macos-latest` は仮想化ランナー上の GPU/ディスプレイ環境であり、**物理 MacBook（Apple Silicon / Intel Mac）の Metal パイプライン、DisplayLink 等の外部ディスプレイ接続時、Chrome 更新保留中の GPU プロセス不整合状態** とは同一ではない。
  - 物理 MacBook Chrome および実機 iPhone / iPad Safari での実機操作感（ピンチ操作・フレームレート・診断コピー結果）は、公開サイト上で実機確認または友人端末からの診断レポート確認によって最終検証する位置づけである。
