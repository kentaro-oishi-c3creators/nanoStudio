'use client';

import { useEffect } from 'react';
import { assetBase } from '../src/asset-base.js';
import { mountStudio } from '../src/main.js';

export default function Studio() {
  useEffect(() => mountStudio(), []);
  return (
    <>
      <header className="topbar">
    <div className="topbar-inner">
      <div className="brand"><span className="brand-mark" aria-hidden="true">▦</span><span>nano<span className="brand-light">Studio</span></span></div>
      <p lang="en">Imagine digitally. Build physically.</p>
      <div className="file-actions">
        <button id="new" type="button">＋ 新規</button>
        <button id="import" type="button">読込</button>
        <button id="save-work" type="button">マイ作品に保存</button>
        <button id="export" type="button" className="primary">↓ JSON保存</button>
      </div>
    </div>
  </header>
  <main>
    <a className="voyage-banner" href={assetBase+'voyage/'}><img src={assetBase+'gallery/whale-voyager.webp'} width="76" height="44" alt="" /><span><strong>星渡りクジラの航海誌</strong><small>245 → 800 → 2,000ピース</small></span><b>旅に出る →</b></a>
    <p id="challenge-note" className="challenge-note" hidden></p>
    <section className="intro" aria-label="作品名とモード">
      <div>
        <p className="eyebrow">ちいさなブロック工房</p>
        <h1><label className="sr-only" htmlFor="name">作品名</label><input id="name" maxLength="100" size="22" autoComplete="off" spellCheck={false} title="作品名を編集" defaultValue="ミント・ローバー" /><span aria-hidden="true" className="edit-name">✎</span></h1>
      </div>
      <div className="mode-tabs" role="group" aria-label="遊び方">
        <button type="button" id="edit" aria-pressed="true">✦ じゆうに作る</button>
        <button type="button" id="guide" aria-pressed="false">お手本を見る</button>
      </div>
    </section>
    <div className="workspace">
      <section className="viewer" aria-label="3D作業台">
        <div id="viewport"></div>
        <div className="viewer-top">
          <span className="piece-counter"><span aria-hidden="true"></span><strong id="count">0</strong> ピース</span>
          <div className="history" role="group" aria-label="編集履歴">
            <button type="button" id="undo" title="元に戻す" aria-label="元に戻す">↶</button>
            <button type="button" id="redo" title="やり直す" aria-label="やり直す">↷</button>
          </div>
        </div>
        <div className="viewer-bottom">
          <div className="view-help" id="view-help">ドラッグで回転 · スクロール／ピンチで拡大</div>
          <div className="camera" role="group" aria-label="視点">
            <button type="button" id="orbit-left" title="左に回す" aria-label="視点を左に回す">⟲</button>
            <button type="button" id="orbit-right" title="右に回す" aria-label="視点を右に回す">⟳</button>
            <button type="button" id="zoom-out" title="縮小" aria-label="縮小">−</button>
            <button type="button" id="zoom-in" title="拡大" aria-label="拡大">＋</button>
            <button type="button" id="frame" title="全体を表示" aria-label="全体を表示">⌖</button>
          </div>
        </div>
        <p id="render-notice" className="render-notice" role="status" hidden></p>
        <img id="fallback-preview" className="fallback-preview" alt="" hidden />
        <p id="scene-error" className="scene-error" hidden>このブラウザで3Dを表示できません。ピース一覧から編集したり、座標を指定して追加したりできます。</p>
      </section>
      <aside className="controls" aria-label="作業台の操作">
        <div id="edit-panel">
          <div className="panel-heading"><h2>つくる道具</h2><span className="tool-mark" aria-hidden="true">✦</span></div>
          <div className="tools" role="group" aria-label="工具">
            <button type="button" data-tool="add" aria-pressed="true"><span aria-hidden="true">＋</span>置く</button>
            <button type="button" data-tool="select" aria-pressed="false"><span aria-hidden="true">◇</span>選ぶ</button>
            <button type="button" data-tool="erase" aria-pressed="false"><span aria-hidden="true">×</span>消す</button>
          </div>
          <p id="tool-hint" className="tool-hint">ボードかピースの上をクリック。</p>
          <div className="section-line"><h3>ピース</h3><button id="rotate" type="button" title="ピースを90度回す" aria-label="ピースを90度回す">↻ <span id="angle">0°</span></button></div>
          <div id="part-groups" className="part-groups" role="group" aria-label="パーツの種類"></div>
          <div id="parts" className="parts" role="group" aria-label="ピースの形"></div>
          <div className="section-line"><h3>色</h3><span id="color-name" className="color-name">ミント</span></div>
          <div id="colors" className="colors" role="group" aria-label="ピースの色"></div>
          <div id="selection" className="selection" hidden>
            <div className="section-line"><h3>選んだピース</h3><button type="button" id="remove">削除</button></div>
            <p id="selection-coordinates"></p>
            <div id="moves" className="moves" role="group" aria-label="ピースを移動"></div>
          </div>
          <details className="coordinates"><summary>座標で置く・選ぶ</summary>
            <form id="place-form"><label>X <input name="x" type="number" min="-60" max="60" defaultValue="0" required /></label><label>Y <input name="y" type="number" min="-60" max="60" defaultValue="0" required /></label><label>Z <input name="z" type="number" min="0" max="60" defaultValue="0" required /></label><button type="submit">置く</button></form>
            <label className="picker">ピース一覧 <select id="block-picker"><option value="">ピースを選ぶ</option></select></label>
          </details>
        </div>
        <div id="guide-panel" hidden>
          <div className="panel-heading"><h2>組み立てガイド</h2><span className="tool-mark" aria-hidden="true">✦</span></div>
          <div className="guide-granularity" role="group" aria-label="組み立ての進み方">
            <button type="button" id="by-piece" aria-pressed="true">1ピースずつ</button>
            <button type="button" id="by-layer" aria-pressed="false">1段ずつ</button>
          </div>
          <div id="evolution" className="evolution" hidden><h3>クジラの進化</h3><div><button id="evo-prev">← 前の姿</button><button id="evo-next">次の姿へ →</button></div></div>
          <div className="step-card" id="step-card"><p id="step-count"></p><h3 id="step-title"></h3><p id="step-detail"></p></div>
          <label className="sr-only" htmlFor="step-slider">組み立てステップ</label>
          <input id="step-slider" type="range" min="0" max="0" defaultValue="0" />
          <div className="step-buttons"><button type="button" id="prev">← 前へ</button><button type="button" id="next" className="primary">次へ →</button></div>
          <div className="guide-actions">
            <button type="button" id="play" aria-pressed="false">▶ 自動再生</button>
            <button type="button" id="remix">この作品をアレンジ</button>
          </div>
          <label className="explode" id="explode-control">段を離して観察 <output id="spread-value">0%</output><input type="range" id="spread" min="0" max="100" defaultValue="0" /></label>
          <p id="guide-warning" className="guide-warning" hidden></p>
          <details className="inventory"><summary>必要なピース</summary><ul id="inventory"></ul></details>
        </div>
        <details className="display-settings" id="display-settings">
          <summary>表示モード <span id="render-mode-badge" className="render-badge">標準3D</span></summary>
          <div id="render-modes" className="render-modes" role="group" aria-label="描画モード">
            <button type="button" data-render-mode="auto" aria-pressed="true">自動</button>
            <button type="button" data-render-mode="standard" aria-pressed="false">標準3D</button>
            <button type="button" data-render-mode="light" aria-pressed="false">軽量3D</button>
            <button type="button" data-render-mode="compat" aria-pressed="false">互換立体</button>
          </div>
          <p id="render-status" className="render-status"></p>
          <div className="diagnostics-actions">
            <button type="button" id="copy-diagnostics">診断情報をコピー</button>
            <small className="privacy-note">操作なしに外部へ送信されません</small>
          </div>
          <textarea id="diagnostics-output" className="diagnostics-output" rows="4" readOnly hidden aria-label="診断情報"></textarea>
        </details>
        <div className="panel-footer"><p id="validation"></p><p id="announcement" role="status"></p></div>
      </aside>
    </div>
    <section className="samples" aria-labelledby="sample-heading">
      <div className="sample-heading"><h2 id="sample-heading">お手本ギャラリー</h2><button type="button" id="ai">✦ AIにお題を渡す</button></div>
      <div className="gallery-toolbar">
        <div id="sample-filters" className="sample-filters" role="group" aria-label="作例のカテゴリ"></div>
        <div className="sample-search">
          <label className="sr-only" htmlFor="sample-search">作例を検索</label>
          <input type="search" id="sample-search" placeholder="名前やキーワードで検索" autoComplete="off" />
          <button type="button" id="clear-search" aria-label="検索をクリア">×</button>
        </div>
        <label className="large-filter"><input type="checkbox" id="sample-large" /> 大型作品</label>
        <label className="large-filter">ピース数 <select id="sample-tier">
          <option value="">すべて</option><option value="0-79">80未満</option>
          <option value="80-149">100前後</option><option value="150-249">200前後</option>
          <option value="250-399">300前後</option><option value="400-599">500前後</option>
          <option value="600-2000">600以上</option>
        </select></label>
        <p className="sample-results" id="sample-results" role="status"></p>
      </div>
      <p className="sample-empty" id="sample-empty" hidden>見つかりませんでした。キーワードやカテゴリを変えてみてね。</p>
      <div className="sample-list" id="samples"></div>
    </section>
    <footer>nanoStudio は非公式の創作ツールです。市販ブロックとの寸法・接続互換、実物の強度、名称の商標・権利は未確認です。</footer>
  </main>
  <dialog id="dialog">
    <div className="panel-heading"><h2 id="dialog-title"></h2><button id="close" type="button" aria-label="閉じる">×</button></div>
    <p id="dialog-help" role="status"></p>
    <label id="file-label">JSONファイルを選ぶ <input id="file" type="file" accept=".json,application/json" /></label>
    <textarea id="json" aria-label="JSONまたはAIへの指示" rows="10" spellCheck={false}></textarea>
    <div className="dialog-actions">
      <div id="spec"><a href={assetBase + "skills/SKILL.md"}>SKILL.md</a><a href={assetBase + "schema/model.schema.json"}>JSON Schema</a><a href={assetBase + "catalog/blocks.json"}>カタログ</a></div>
      <button id="apply" className="primary" type="button">読み込む</button>
      <button id="copy" className="primary" type="button">指示をコピー</button>
    </div>
  </dialog>
    </>
  );
}
