const MAX_EVENTS = 30;
const SOFTWARE_RENDERER_PATTERN = /swiftshader|llvmpipe|software|basic render|mesa offscreen|angle.*warp/i;

function safeReleaseContext(gl) {
  try {
    gl?.getExtension?.('WEBGL_lose_context')?.loseContext?.();
  } catch {
    // Ignore probe cleanup errors
  }
}

function readRendererInfo(gl) {
  let renderer = '';
  let vendor = '';
  let maxTextureSize = 0;
  let maxVertexUniformVectors = 0;
  try {
    const debug = gl.getExtension?.('WEBGL_debug_renderer_info');
    renderer = String(
      (debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : '') ||
      gl.getParameter(gl.RENDERER) ||
      '',
    );
    vendor = String(
      (debug ? gl.getParameter(debug.UNMASKED_VENDOR_WEBGL) : '') ||
      gl.getParameter(gl.VENDOR) ||
      '',
    );
    maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0;
    maxVertexUniformVectors = Number(gl.getParameter(gl.MAX_VERTEX_UNIFORM_VECTORS)) || 0;
  } catch {
    // Keep partial metadata on restricted drivers
  }
  return { renderer, vendor, maxTextureSize, maxVertexUniformVectors };
}

function probeWebGLContext(doc, contextType, attributes, errors) {
  let canvas;
  let gl = null;
  let statusMessage = '';
  const onCreationError = event => {
    statusMessage = event?.statusMessage || 'webglcontextcreationerror';
    errors.push(statusMessage);
  };
  try {
    canvas = doc.createElement('canvas');
    canvas.addEventListener?.('webglcontextcreationerror', onCreationError, { once: true });
    gl = attributes ? canvas.getContext(contextType, attributes) : canvas.getContext(contextType);
  } catch (error) {
    statusMessage = error?.message || String(error);
    errors.push(statusMessage);
  } finally {
    canvas?.removeEventListener?.('webglcontextcreationerror', onCreationError);
  }
  return { gl, statusMessage };
}

export function detectEnvironment(doc = globalThis.document, win = globalThis.window) {
  const dpr = Number(win?.devicePixelRatio) || 1;
  const reducedMotion = Boolean(win?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);

  if (!doc?.createElement) {
    return {
      webgl2: false,
      webgl2Antialias: false,
      webgl1Only: false,
      canvas2d: false,
      isSoftwareWebGL: false,
      maxTextureSize: 0,
      maxVertexUniformVectors: 0,
      renderer: '',
      vendor: '',
      creationError: 'DOM unavailable',
      dpr,
      reducedMotion,
    };
  }

  let canvas2d = false;
  try {
    canvas2d = Boolean(doc.createElement('canvas').getContext('2d'));
  } catch {
    canvas2d = false;
  }

  const errors = [];
  let webgl2 = false;
  let webgl2Antialias = false;
  let webgl1Only = false;
  let info = { renderer: '', vendor: '', maxTextureSize: 0, maxVertexUniformVectors: 0 };

  const standardProbe = probeWebGLContext(doc, 'webgl2', { alpha: true, antialias: true }, errors);
  if (standardProbe.gl) {
    webgl2 = true;
    webgl2Antialias = true;
    info = readRendererInfo(standardProbe.gl);
    safeReleaseContext(standardProbe.gl);
  } else {
    const lowProbe = probeWebGLContext(
      doc,
      'webgl2',
      { alpha: true, antialias: false, powerPreference: 'low-power' },
      errors,
    );
    if (lowProbe.gl) {
      webgl2 = true;
      webgl2Antialias = false;
      info = readRendererInfo(lowProbe.gl);
      safeReleaseContext(lowProbe.gl);
    } else {
      const legacyProbe = probeWebGLContext(doc, 'webgl', { alpha: true }, errors);
      if (legacyProbe.gl) {
        webgl1Only = true;
        info = readRendererInfo(legacyProbe.gl);
        safeReleaseContext(legacyProbe.gl);
      }
    }
  }

  const isSoftwareWebGL = Boolean(webgl2 && SOFTWARE_RENDERER_PATTERN.test(`${info.renderer} ${info.vendor}`));
  const creationError = errors.filter(Boolean).join(' | ');

  return {
    webgl2,
    webgl2Antialias,
    webgl1Only,
    canvas2d,
    isSoftwareWebGL,
    maxTextureSize: info.maxTextureSize,
    maxVertexUniformVectors: info.maxVertexUniformVectors,
    renderer: info.renderer,
    vendor: info.vendor,
    creationError,
    dpr,
    reducedMotion,
  };
}

export function createDiagnostics({
  version = '0.7.0',
  capabilities = detectEnvironment(),
  now = () => new Date().toISOString(),
  nav = globalThis.navigator,
  win = globalThis.window,
} = {}) {
  const state = {
    version,
    requestedMode: 'auto',
    activeMode: 'standard-3d',
    capabilities,
    events: [],
    stats: {
      lastFrameMs: 0,
      maxFrameMs: 0,
      slowFrames: 0,
      contextLossCount: 0,
      pieceCount: 0,
      viewport: { width: 0, height: 0 },
    },
  };

  function record(category, message, detail = '') {
    state.events.push({
      at: now(),
      category: String(category),
      message: String(message),
      detail: String(detail || '').slice(0, 400),
    });
    if (state.events.length > MAX_EVENTS) {
      state.events.splice(0, state.events.length - MAX_EVENTS);
    }
  }

  record(
    'probe',
    capabilities.webgl2 ? 'WebGL 2 detected' : 'WebGL 2 unavailable',
    [
      capabilities.webgl2 ? `aa=${capabilities.webgl2Antialias}` : `webgl1Only=${capabilities.webgl1Only}`,
      `canvas2d=${capabilities.canvas2d}`,
      capabilities.creationError ? `err=${capabilities.creationError}` : '',
    ].filter(Boolean).join(', '),
  );

  function setModes({ requestedMode, activeMode }) {
    if (requestedMode) state.requestedMode = requestedMode;
    if (activeMode) state.activeMode = activeMode;
  }

  function updateFrame(ms) {
    const rounded = Math.round(ms * 10) / 10;
    state.stats.lastFrameMs = rounded;
    if (rounded > state.stats.maxFrameMs) state.stats.maxFrameMs = rounded;
    if (rounded > 140) state.stats.slowFrames++;
  }

  function updateViewport(width, height) {
    state.stats.viewport = { width: Math.round(width || 0), height: Math.round(height || 0) };
  }

  function updatePieceCount(count) {
    state.stats.pieceCount = Number(count) || 0;
  }

  function incrementContextLoss() {
    state.stats.contextLossCount++;
  }

  function snapshot() {
    return {
      version: state.version,
      requestedMode: state.requestedMode,
      activeMode: state.activeMode,
      capabilities: { ...state.capabilities },
      stats: {
        ...state.stats,
        viewport: { ...state.stats.viewport },
      },
      events: state.events.map(event => ({ ...event })),
    };
  }

  function formatReport(extra = {}) {
    const snap = snapshot();
    const report = {
      app: 'nanoStudio',
      version: snap.version,
      capturedAt: now(),
      requestedMode: snap.requestedMode,
      activeMode: snap.activeMode,
      studioMode: extra.mode || '',
      pieceCount: extra.pieceCount ?? snap.stats.pieceCount,
      sampleId: extra.sampleId || '',
      environment: {
        userAgent: nav?.userAgent || '',
        platform: nav?.platform || '',
        screen: win?.screen ? `${win.screen.width}x${win.screen.height}` : '',
        viewport: `${snap.stats.viewport.width}x${snap.stats.viewport.height}`,
        dpr: snap.capabilities.dpr,
        reducedMotion: snap.capabilities.reducedMotion,
      },
      graphics: {
        webgl2: snap.capabilities.webgl2,
        webgl2Antialias: snap.capabilities.webgl2Antialias,
        webgl1Only: snap.capabilities.webgl1Only,
        canvas2d: snap.capabilities.canvas2d,
        isSoftwareWebGL: snap.capabilities.isSoftwareWebGL,
        renderer: snap.capabilities.renderer,
        vendor: snap.capabilities.vendor,
        maxTextureSize: snap.capabilities.maxTextureSize,
        maxVertexUniformVectors: snap.capabilities.maxVertexUniformVectors,
        creationError: snap.capabilities.creationError,
      },
      stats: snap.stats,
      events: snap.events,
    };
    return JSON.stringify(report, null, 2);
  }

  return {
    record,
    setModes,
    updateFrame,
    updateViewport,
    updatePieceCount,
    incrementContextLoss,
    snapshot,
    formatReport,
  };
}
