# 技術調査レポート：WebGL 2・クロスプラットフォーム描画障害と堅牢化の知見（2026-12-09 〜 12-10）

> 専門用語を使わずに読みたい場合は、[専門用語なしで読む：今回の3D表示トラブルの原因と、nanoStudioの仕組み](2026-12-09-plain-language-guide.md) をご覧ください。

「MacBook の Chrome で nanoStudio の 3D モデルが表示されない」という報告を発端に、v0.6.0 の実コード・Three.js r187 内部実装・公開サイト挙動・Playwright テスト条件を調査・実測して判明した技術的課題と解決設計の記録です。

---

## 1. Three.js r187 の WebGL 2 専用化と MSAA コンテキスト属性の単一試行

### 調査で確認した事実
- `three@0.187.0`（`node_modules/three/src/renderers/WebGLRenderer.js`）は `canvas.getContext('webgl2', contextAttributes)` のみを呼び出し、WebGL 1 へのフォールバックを持たない（Three.js r163 以降で WebGL 1 サポートが削除されている）。
- v0.6.0 の `src/scene.js` は `new THREE.WebGLRenderer({ alpha: true, antialias: true })` の1通りのみ試行しており、`antialias: true` のマルチサンプルバックバッファ確保に失敗した環境（`THREE.WebGLRenderer: Error creating WebGL context with your selected attributes.`）で `{ antialias: false, powerPreference: 'low-power' }` の再試行を行っていなかった。

### 教訓・対策
- 事前プローブと初期化において、`{ alpha: true, antialias: true }` と `{ alpha: true, antialias: false, powerPreference: 'low-power' }` を段階的に確認し、かつ WebGL 1 のみ利用可能かも区別する。
- さらに WebGL 2 自体が使えない環境は Three.js の軽量化だけでは解決できないため、WebGL に一切依存しない Canvas 2D 互換立体エンジン（`src/scene-canvas2d.js`）を別系統として用意した。

---

## 2. Chrome の自動 SwiftShader 廃止と MacBook Chrome 特有の失敗条件

### 調査で確認した事実
- 近年の Chrome はセキュリティ／安定性方針により、起動フラグ `--enable-unsafe-swiftshader` を付けない状態での自動 SwiftShader（ソフトウェア WebGL）フォールバックを無効化している。
- 一方、v0.6.0 の `playwright.config.js` は全テストへ `launchOptions: { args: ['--enable-webgl', '--enable-unsafe-swiftshader'] }` を一律指定していたため、一般ユーザーの素の Chrome で WebGL 2 が `null` になるケースを自動テストで再現・検知できていなかった。
- 実サイト（`https://kentaro-oishi-c3creators.github.io/nanoStudio/studio/`）を `--disable-webgl` 付き Chrome で検証したところ、`webglcontextcreationerror`（`disabled by enterprise policy or commandline switch`）を出しつつ `src/main.js` の空 `catch {}` に握りつぶされ、エラー原因がどこにも残らないことを確認した。

### MacBook Chrome で `getContext('webgl2')` が失敗しやすい代表的パターン（一般知見＋環境要因）
開発者が MacBook 実機を持たず、友人にも設定変更や DevTools 操作を求めない前提で、ブラウザ側に特殊設定を要求しない設計が必要となる典型要因：
1. **macOS Chrome のバックグラウンド自動更新待ち**: Chrome が更新をダウンロード済みで再起動待ちになると、実行中のブラウザプロセスと GPU プロセスのバージョン不整合により GPU プロセスが起動せず、そのタブで WebGL が使えなくなることがある。
2. **ハードウェアアクセラレーション無効化・外部ドック（DisplayLink 等）**: 画面共有時の黒画面回避や外部マルチモニター環境でユーザーが「グラフィックアクセラレーション」をオフにしている場合、自動 SwiftShader なしでは WebGL 2 が完全に無効となる。
3. **GPU ブロックリスト／省電力切替／WebGL コンテキスト上限**: 16 コンテキスト上限付近のタブ多重起動やデュアル GPU 切替直後。

> ※ 実際の友人端末の確定的エラー文字列は未取得（実機アクセスなし）であるため、プローブ用コンテキストは即座に `WEBGL_lose_context` で解放して上限消費を防ぎつつ、利用者が負担なく「診断情報をコピー」できる仕組みで後から事実確認できる状態にした。

---

## 3. 初期化後（遅延）シェーダーコンパイル失敗・描画例外の捕捉漏れ

### 調査で確認した事実
- v0.6.0 の `src/main.js` は `createScene(...)` の呼び出しだけを `try / catch` で囲んでいた。
- しかし `createScene()` 時点では `bricks` グループにメッシュが1つも存在せず、作品 JSON は非同期 `fetch` 後に `show()` で初めて `InstancedMesh`（`instanceColor`・`PCFShadowMap`・`MeshStandardMaterial`）として追加される。
- さらに `three@0.187.0`（`WebGLProgram.js`）はシェーダーコンパイル／リンク失敗時に JS 例外を `throw` せず、`renderer.debug.onShaderError(gl, program, vs, fs)` を呼ぶか `console.error` を出すのみで描画をスキップする。そのため初期化後にシェーダーが失敗すると、画面が空白のまま `#scene-error` も出ない状態になり得た。

### 対策
- `renderer.debug.onShaderError` にフックを仕込み、`getShaderInfoLog` / `getProgramInfoLog` を収集して `shader-error` として即座に上位コントローラへフォールバック通知する。
- `render()` 自体も `try / catch` とフレーム時間計測（140ms 超×3連続で自動軽量化）で保護した。

---

## 4. 600 ピース境界でのシャドウシェーダー未更新・解像度バグ

### 調査で確認した事実
- v0.6.0 の `src/scene.js`（222〜226行目）では `blocks.length >= 600` を跨ぐ際に `renderer.shadowMap.enabled = !simplified;` と `renderer.setPixelRatio(...)` を書き換えていたが、以下の漏れがあった：
  1. `brickMaterial.needsUpdate = true` および `board.material.needsUpdate = true` を設定しておらず、既にコンパイル済みの `USE_SHADOWMAP` シェーダーが更新されない。
  2. `light.castShadow` / `board.receiveShadow` / `mesh.castShadow` が更新されず、`renderer.setSize(width, height, false)` も再実行されないため変更後のピクセル比がキャンバスバッファへ即時反映されない。
  3. `window.devicePixelRatio` ではなく裸のグローバル `devicePixelRatio` を参照していた。

### 対策
- `applyRenderTier(useSimplified)` へ集約し、シャドウ有効フラグ・`light.castShadow`・マテリアル再コンパイル・DPR・`renderer.setSize(width, height, false)` を一括同期するように修正した。

---

## 5. WebGL コンテキスト喪失・復旧直後の「無描画バグ」の実測確認

### 公開サイトでの実測値（修正前 v0.6.0）
Windows Chrome 上の公開サイト（`https://kentaro-oishi-c3creators.github.io/nanoStudio/studio/`）で `WEBGL_lose_context` 拡張を用いて実測した結果：

- 喪失前（通常描画・#orbit操作直後）: `opaque: 3422, distinctBuckets: 188`
- `loseContext()` 中: `#scene-error` 表示・完成イメージ表示（サンプルIDがある場合のみ）
- `restoreContext()` 直後（`webglcontextrestored` 発火後 400ms 時点）:
  - `#scene-error` は `hidden: true` に戻る
  - **しかし実際の描画ピクセルは `{ opaque: 0, distinctBuckets: 0 }`（完全な無描画）**
- 復旧後にユーザーが一度カメラを回した後: `{ opaque: 3422, distinctBuckets: 188 }` に復帰

### 原因と対策
- Three.js の `onContextRestore`（`WebGLRenderer.js`）は内部状態 `initGLContext()` を再生成するが、既存の `light.shadow.map` や `InstancedMesh` の `instanceMatrix` / `instanceColor`・マテリアルの再アップロード、`resize()` 後の `requestAnimationFrame` 再描画が不足していたため、見かけ上エラーが消えたまま真っ白／透明になる状態が発生していた。
- `onRestored` で `light.shadow.map?.dispose()`＋`light.shadow.map = null`、`renderer.shadowMap.needsUpdate = true`、マテリアル／インスタンス属性の `needsUpdate = true`、`resize()`＋`requestAnimationFrame(() => render())` を実行するよう修正し、復旧直後から中央領域ピクセルが即時再描画されることを自動テストで確認した。
- さらに、コンテキスト喪失後 **1.2秒以内に復旧しない場合**、または **喪失が2回以上繰り返される場合** は WebGL が不安定と判断して自動的に「互換立体（Canvas 2D）」へ移行する。

---

## 6. Canvas 2D 互換立体エンジンの隠面処理（多グリッド・2,000 ピース対応）

### 技術的課題
- WebGL の Z-buffer がない Canvas 2D でブロックを立体描画する場合、単純にブロック中心と視線ベクトルの内積（Painter's algorithm）だけでソートすると、**`1×6` の長尺ブロックと隣接する `1×1` ブロックや複数段の張り出し** で前後関係が逆転するケースがある。
- また全ペア比較 $O(N^2)$ を 2,000 ピース（`whale-aurora`）で行うと 400 万回の比較となり、ドラッグ回転のたびに数百 ms 以上の遅延が発生する。

### 解決手法（`sortBlocksForView` in `src/scene-canvas2d.js`）
1. **視線オクタントに基づく厳密前後判定**: カメラ視線ベクトル `view = [vx, vy, vz]` の各軸符号に対し、3軸すべてで手前になく、かつ少なくとも1軸で厳密に奥にあるペアだけを依存辺 `A -> B` として張る。
2. **`y = 0` 平面へのレイ射影バケッティング**: 各ブロックの 3D バウンディングボックス（下端・上端）を視線に沿って `y = 0` 平面へ射影し、2×2 グリッド単位のバケットに割り当てることで、同一視線上の重なり得る近傍ペアだけを漏れなく抽出する（140 ピース以下は直接全ペア比較）。
3. **二分ヒープを用いた Kahn のトポロジカルソート**: 初期実装で `ready.sort()` を毎ステップ呼んでいた際は 2,000 ピースのソートに **約 185 ms** かかっていたが、二分最小ヒープへ置換して **約 54 ms**（JSON 読込込みのテスト全体時間）まで短縮し、理論上の循環（風車配置）も奥行き値で安全にブレークする。

---

## 7. クロスプラットフォーム検証・CI 上の技術的知見

1. **`preserveDrawingBuffer: false` 下でのピクセル検証**
   - WebGL の標準設定ではコンポジタへの転送後にバックバッファがクリアされるため、後から `readPixels` や `drawImage(canvas)` しても透明（0）になる。
   - E2E テスト（`tests/rendering.spec.js`）では、同一フレーム内での再描画トリガによる `drawImage` サンプリングと、`page.screenshot({ clip })` による実画面コンポジタ出力の両方を組み合わせて「Canvas の存在だけでなく実際にモデルが描画されていること」を検証した。
   - また Software WebGL（Linux SwiftShader）では復旧前後で 1px 未満のラスタライズ差分で PNG バイナリ完全一致にならないケースがあるため、空盤面（0ピース）スクリーンショットとの非一致＋復旧通知＋不透明ピクセル数検証という決定的な検証方式へ改善した。
2. **Playwright WebKit と `isMobile` オプションの制約**
   - Playwright の Desktop WebKit ビルドは `browser.newContext({ isMobile: true })` をサポートしないため、モバイル検証では `viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: browserName !== 'webkit'` として WebKit でもタッチ・狭幅レイアウトをテストできるようにした。
3. **GitHub Actions `macos-latest` と物理 MacBook の違い（未検証境界）**
   - `.github/workflows/pages.yml` に `test-ubuntu`（フラグなし Chromium + Software WebGL）と `test-macos`（フラグなし Chromium + WebKit）を組み込み、毎回のプッシュで macOS 上のブラウザ動作も自動検証できるようになった。
   - ただし `macos-latest` は仮想化ランナー上の GPU/ディスプレイ環境であり、物理 MacBook（Apple Silicon / Intel）の Metal ドライバ・DisplayLink ドック・Chrome 更新保留状態の完全な代替ではない。物理端末での再現確認には「表示モード → 診断情報をコピー」を運用する。
