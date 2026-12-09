import { createDiagnostics, detectEnvironment } from './diagnostics.js';
import { createScene } from './scene.js';
import { createCanvas2DScene } from './scene-canvas2d.js';

export const RENDER_MODE_STORAGE_KEY = 'nanostudio-render-mode';
export const REQUESTED_MODES = ['auto', 'standard', 'light', 'compat', 'static'];
export const ACTIVE_MODE_LABELS = {
  'standard-3d': '標準3D',
  'light-3d': '軽量3D',
  'compat-2d': '互換立体',
  static: '静止画',
};

export function resolveEngineOrder(requestedMode, capabilities) {
  if (requestedMode === 'static') return ['static'];
  if (requestedMode === 'compat') return ['compat-2d', 'static'];
  if (requestedMode === 'light') return ['light-3d', 'compat-2d', 'static'];
  if (requestedMode === 'standard') return ['standard-3d', 'light-3d', 'compat-2d', 'static'];

  // Auto mode selects based on probed capabilities, never OS/browser name strings
  if (!capabilities?.webgl2) return ['compat-2d', 'static'];
  if (!capabilities.webgl2Antialias || capabilities.isSoftwareWebGL) {
    return ['light-3d', 'compat-2d', 'static'];
  }
  return ['standard-3d', 'light-3d', 'compat-2d', 'static'];
}

function readInitialMode(locationSearch, storage) {
  try {
    const param = new URLSearchParams(locationSearch || '').get('render');
    if (REQUESTED_MODES.includes(param)) return param;
  } catch {
    // Ignore malformed query strings
  }
  try {
    const saved = storage?.getItem?.(RENDER_MODE_STORAGE_KEY);
    if (REQUESTED_MODES.includes(saved)) return saved;
  } catch {
    // Ignore storage access restrictions
  }
  return 'auto';
}

export function createSceneController(container, {
  onPick,
  onHover,
  hoverEnabled,
  onModeChange,
  version = '0.7.0',
  storage = globalThis.localStorage,
  locationSearch = globalThis.location?.search || '',
  capabilities = detectEnvironment(),
  diagnostics = createDiagnostics({ version, capabilities }),
  engines = { createWebGL: createScene, createCompat: createCanvas2DScene },
  contextLossTimeoutMs = 1200,
} = {}) {
  let requestedMode = readInitialMode(locationSearch, storage);
  let activeMode = 'static';
  let activeEngine = null;
  let lastCamera = null;
  let lossTimer = 0;
  let disposed = false;
  const failedEngines = new Set();

  const modelState = {
    blocks: [],
    highlight: null,
    spread: 0,
    ghostBlock: null,
    ghostValid: true,
    framed: false,
  };

  if (!capabilities.webgl2) {
    diagnostics.record(
      'webgl2-unavailable',
      capabilities.webgl1Only ? 'WebGL 1 only; WebGL 2 required for Three.js' : 'WebGL 2 context unavailable',
      capabilities.creationError || '',
    );
  } else if (!capabilities.webgl2Antialias) {
    diagnostics.record('probe', 'WebGL 2 requires antialias=false fallback', capabilities.creationError || '');
  } else if (capabilities.isSoftwareWebGL) {
    diagnostics.record('probe', 'Software WebGL detected', capabilities.renderer);
  }

  function notify(reason = '') {
    diagnostics.setModes({ requestedMode, activeMode });
    onModeChange?.({
      requestedMode,
      activeMode,
      reason,
      diagnostics: diagnostics.snapshot(),
    });
  }

  function mountFromOrder(candidates, initialReason = '') {
    if (disposed) return activeMode;
    clearTimeout(lossTimer);
    lossTimer = 0;

    if (activeEngine) {
      lastCamera = activeEngine.getCameraState?.() || lastCamera;
      try {
        activeEngine.dispose?.();
      } catch {
        // Ignore cleanup errors from broken GL contexts
      }
      activeEngine = null;
    }
    container?.replaceChildren?.();

    let reason = initialReason;
    for (const candidate of candidates) {
      if (failedEngines.has(candidate)) continue;
      if (candidate === 'static') {
        activeMode = 'static';
        diagnostics.record('mode-change', 'Switched to static fallback', reason || 'No interactive renderer');
        notify(reason || '3D・互換立体を利用できないため、完成イメージを表示しています。');
        return activeMode;
      }

      try {
        const engine = candidate === 'compat-2d'
          ? engines.createCompat(container, {
              onPick,
              onHover,
              hoverEnabled,
              initialCamera: lastCamera,
              diagnostics,
            })
          : engines.createWebGL(container, {
              onPick,
              onHover,
              hoverEnabled,
              quality: candidate === 'light-3d' ? 'light' : 'standard',
              initialCamera: lastCamera,
              diagnostics,
              onFatalError({ category, message, detail }) {
                if (disposed) return;
                failedEngines.add(candidate);
                const fallbackReason = category === 'shader-error'
                  ? 'シェーダーエラーにより描画モードを切り替えました。'
                  : '3D描画エラーにより描画モードを切り替えました。';
                diagnostics.record(category || 'render-error', message, detail);
                const remaining = resolveEngineOrder(requestedMode, capabilities);
                mountFromOrder(remaining, fallbackReason);
              },
              onPerformanceLag() {
                if (disposed || requestedMode !== 'auto' || activeMode !== 'standard-3d') return;
                failedEngines.add('standard-3d');
                mountFromOrder(['light-3d', 'compat-2d', 'static'], '描画負荷が高いため軽量3Dへ切り替えました。');
              },
              onContextLost() {
                if (disposed) return;
                diagnostics.incrementContextLoss();
                const losses = diagnostics.snapshot().stats.contextLossCount;
                diagnostics.record('context-lost', `WebGL context lost (#${losses})`);
                if (losses >= 2) {
                  failedEngines.add('standard-3d');
                  failedEngines.add('light-3d');
                  mountFromOrder(['compat-2d', 'static'], '3Dコンテキストが繰り返し失われたため互換立体へ切り替えました。');
                  return;
                }
                clearTimeout(lossTimer);
                lossTimer = setTimeout(() => {
                  if (disposed) return;
                  failedEngines.add('standard-3d');
                  failedEngines.add('light-3d');
                  diagnostics.record('context-lost', 'WebGL context restore timed out');
                  mountFromOrder(['compat-2d', 'static'], '3Dコンテキストが復旧しないため互換立体へ切り替えました。');
                }, contextLossTimeoutMs);
              },
              onContextRestored() {
                if (disposed) return;
                clearTimeout(lossTimer);
                lossTimer = 0;
                diagnostics.record('context-restored', 'WebGL context restored');
                activeEngine?.show(modelState.blocks, modelState.highlight, false, modelState.spread);
                if (modelState.ghostBlock) activeEngine?.preview(modelState.ghostBlock, modelState.ghostValid);
                notify('3D表示を復旧しました。');
              },
            });

        activeEngine = engine;
        activeMode = candidate;
        if (modelState.framed) activeEngine.frame(modelState.blocks);
        if (lastCamera) activeEngine.applyCameraState?.(lastCamera);
        activeEngine.show(modelState.blocks, modelState.highlight, false, modelState.spread);
        if (modelState.ghostBlock) activeEngine.preview(modelState.ghostBlock, modelState.ghostValid);
        diagnostics.record('mode-change', `Active mode: ${activeMode}`, reason);
        notify(reason);
        return activeMode;
      } catch (error) {
        failedEngines.add(candidate);
        const category = candidate === 'compat-2d' ? 'render-error' : 'webgl-init-failed';
        diagnostics.record(category, `${candidate} initialization failed`, error?.message || String(error));
        if (candidate !== 'compat-2d') {
          reason = !capabilities.webgl2
            ? 'WebGL 2を利用できないため互換立体で表示しています。'
            : 'WebGL 3Dを初期化できないため互換立体へ切り替えました。';
        } else {
          reason = '互換立体を描画できません。';
        }
      }
    }

    activeMode = 'static';
    notify(reason || '表示可能な描画エンジンがありません。');
    return activeMode;
  }

  function initialMountReason(mode) {
    if (mode !== 'auto') return '';
    if (!capabilities.webgl2) return 'WebGL 2を利用できないため互換立体で表示しています。';
    if (!capabilities.webgl2Antialias || capabilities.isSoftwareWebGL) {
      return '端末環境に合わせて軽量3Dで表示しています。';
    }
    return '';
  }

  mountFromOrder(resolveEngineOrder(requestedMode, capabilities), initialMountReason(requestedMode));

  return {
    get requestedMode() {
      return requestedMode;
    },
    get activeMode() {
      return activeMode;
    },
    diagnostics,
    setRequestedMode(nextMode) {
      if (!REQUESTED_MODES.includes(nextMode)) return activeMode;
      requestedMode = nextMode;
      try {
        storage?.setItem?.(RENDER_MODE_STORAGE_KEY, nextMode);
      } catch {
        // Ignore storage write errors
      }
      failedEngines.clear();
      return mountFromOrder(resolveEngineOrder(requestedMode, capabilities), initialMountReason(requestedMode));
    },
    show(blocks, highlight, animate, spread = 0) {
      modelState.blocks = blocks;
      modelState.highlight = highlight;
      modelState.spread = spread;
      modelState.ghostBlock = null;
      activeEngine?.show(blocks, highlight, animate, spread);
    },
    preview(block, valid) {
      modelState.ghostBlock = block;
      modelState.ghostValid = valid;
      activeEngine?.preview(block, valid);
    },
    frame(blocks = []) {
      modelState.blocks = blocks;
      modelState.framed = true;
      activeEngine?.frame(blocks);
      lastCamera = activeEngine?.getCameraState?.() || lastCamera;
    },
    capture() {
      return activeEngine?.capture?.();
    },
    zoom(factor) {
      activeEngine?.zoom(factor);
    },
    orbit(direction) {
      activeEngine?.orbit(direction);
    },
    dispose() {
      disposed = true;
      clearTimeout(lossTimer);
      activeEngine?.dispose?.();
      activeEngine = null;
    },
  };
}
