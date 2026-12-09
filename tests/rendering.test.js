import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createDiagnostics, detectEnvironment } from '../src/diagnostics.js';
import { computeCameraBasis, pickFromRay, sortBlocksForView } from '../src/scene-canvas2d.js';
import { createSceneController, resolveEngineOrder } from '../src/scene-controller.js';

function mockDocument(contexts) {
  const created = [];
  return {
    created,
    createElement(tag) {
      assert.equal(tag, 'canvas');
      const listeners = new Map();
      const canvas = {
        addEventListener(type, fn) { listeners.set(type, fn); },
        removeEventListener(type) { listeners.delete(type); },
        getContext(type, attrs) {
          const handler = contexts[type];
          const result = typeof handler === 'function' ? handler(attrs, listeners) : null;
          created.push({ type, attrs, result });
          return result;
        },
      };
      return canvas;
    },
  };
}

test('detectEnvironment distinguishes WebGL2, WebGL1-only, software WebGL, and releases probe contexts', () => {
  let lostCount = 0;
  const docStandard = mockDocument({
    '2d': () => ({}),
    webgl2: () => ({
      RENDERER: 1,
      VENDOR: 2,
      MAX_TEXTURE_SIZE: 3,
      MAX_VERTEX_UNIFORM_VECTORS: 4,
      getParameter: key => ({ 1: 'Apple GPU', 2: 'Apple', 3: 16384, 4: 1024 }[key]),
      getExtension: name => name === 'WEBGL_lose_context' ? { loseContext: () => { lostCount++; } } : null,
    }),
  });
  const envOk = detectEnvironment(docStandard, { devicePixelRatio: 2 });
  assert.equal(envOk.webgl2, true);
  assert.equal(envOk.webgl2Antialias, true);
  assert.equal(envOk.canvas2d, true);
  assert.equal(envOk.isSoftwareWebGL, false);
  assert.equal(lostCount, 1);

  const docWebGL1Only = mockDocument({
    '2d': () => ({}),
    webgl2: (_attrs, listeners) => {
      listeners.get('webglcontextcreationerror')?.({ statusMessage: 'WebGL2 disabled' });
      return null;
    },
    webgl: () => ({
      RENDERER: 1,
      VENDOR: 2,
      MAX_TEXTURE_SIZE: 3,
      MAX_VERTEX_UNIFORM_VECTORS: 4,
      getParameter: key => ({ 1: 'Legacy GPU', 2: 'Vendor', 3: 4096, 4: 256 }[key]),
      getExtension: () => null,
    }),
  });
  const envLegacy = detectEnvironment(docWebGL1Only, { devicePixelRatio: 1 });
  assert.equal(envLegacy.webgl2, false);
  assert.equal(envLegacy.webgl1Only, true);
  assert.equal(envLegacy.canvas2d, true);
  assert.match(envLegacy.creationError, /WebGL2 disabled/);

  const docSoftware = mockDocument({
    '2d': () => ({}),
    webgl2: attrs => attrs?.antialias ? null : ({
      RENDERER: 1,
      VENDOR: 2,
      MAX_TEXTURE_SIZE: 3,
      MAX_VERTEX_UNIFORM_VECTORS: 4,
      getParameter: key => ({ 1: 'Google SwiftShader', 2: 'Google', 3: 8192, 4: 512 }[key]),
      getExtension: () => null,
    }),
  });
  const envSoft = detectEnvironment(docSoftware, { devicePixelRatio: 1 });
  assert.equal(envSoft.webgl2, true);
  assert.equal(envSoft.webgl2Antialias, false);
  assert.equal(envSoft.isSoftwareWebGL, true);
});

test('createDiagnostics formats local report without leaking user model blocks or sync secrets', () => {
  const diag = createDiagnostics({
    version: '0.7.0',
    capabilities: {
      webgl2: false,
      webgl2Antialias: false,
      webgl1Only: false,
      canvas2d: true,
      isSoftwareWebGL: false,
      maxTextureSize: 0,
      maxVertexUniformVectors: 0,
      renderer: '',
      vendor: '',
      creationError: 'blocked',
      dpr: 2,
      reducedMotion: false,
    },
    nav: { userAgent: 'TestAgent', platform: 'MacIntel' },
    win: { screen: { width: 1440, height: 900 } },
  });
  diag.setModes({ requestedMode: 'auto', activeMode: 'compat-2d' });
  diag.record('webgl2-unavailable', 'No WebGL2');
  const text = diag.formatReport({ pieceCount: 23, mode: 'edit', sampleId: 'rover' });
  const parsed = JSON.parse(text);
  assert.equal(parsed.activeMode, 'compat-2d');
  assert.equal(parsed.pieceCount, 23);
  assert.equal('blocks' in parsed, false);
  assert.equal('syncCode' in parsed, false);
});

test('resolveEngineOrder chooses appropriate fallback ladders from capabilities', () => {
  assert.deepEqual(
    resolveEngineOrder('auto', { webgl2: true, webgl2Antialias: true, isSoftwareWebGL: false }),
    ['standard-3d', 'light-3d', 'compat-2d', 'static'],
  );
  assert.deepEqual(
    resolveEngineOrder('auto', { webgl2: true, webgl2Antialias: false, isSoftwareWebGL: false }),
    ['light-3d', 'compat-2d', 'static'],
  );
  assert.deepEqual(
    resolveEngineOrder('auto', { webgl2: false, webgl2Antialias: false, isSoftwareWebGL: false }),
    ['compat-2d', 'static'],
  );
  assert.deepEqual(
    resolveEngineOrder('compat', { webgl2: true, webgl2Antialias: true, isSoftwareWebGL: false }),
    ['compat-2d', 'static'],
  );
});

test('sortBlocksForView orders multi-tile bricks and layers cleanly and scales to 2,000 blocks', () => {
  const longBrick = { id: 'long', type: 'brick_1x6', color: '#53B9A3', position: [0, 0, 0], rotation: 90 };
  const frontBrick = { id: 'front', type: 'brick_1x1', color: '#F4C04D', position: [3, 1, 0], rotation: 0 };
  const upperBrick = { id: 'upper', type: 'brick_1x1', color: '#E87857', position: [2, 0, 1], rotation: 0 };

  for (const azimuth of [0.6, 2.1, -2.1, -0.6]) {
    const { view } = computeCameraBasis(azimuth, 0.5);
    const ordered = sortBlocksForView([frontBrick, upperBrick, longBrick], view, 0.68);
    assert.equal(ordered.length, 3);
    assert.ok(ordered.indexOf(longBrick) < ordered.indexOf(upperBrick), `lower behind upper at az=${azimuth}`);
    if (view[2] > 0) {
      assert.ok(ordered.indexOf(longBrick) < ordered.indexOf(frontBrick), `long behind front at az=${azimuth}`);
    }
  }

  const whale = JSON.parse(readFileSync(new URL('../public/samples/whale-aurora.json', import.meta.url)));
  const { view } = computeCameraBasis(0.62, 0.48);
  const t0 = performance.now();
  const sortedWhale = sortBlocksForView(whale.blocks, view, 0.68);
  const elapsed = performance.now() - t0;
  assert.equal(sortedWhale.length, 2000);
  assert.ok(elapsed < 150, `Expected <150ms sort for 2000 blocks, got ${elapsed.toFixed(1)}ms`);
});

test('pickFromRay hits block top surface or ground plane accurately', () => {
  const { view } = computeCameraBasis(Math.atan2(8, 11), Math.asin(7 / Math.hypot(8, 7, 11)));
  const dir = [-view[0], -view[1], -view[2]];
  const blocks = [{ id: 'b1', type: 'brick_2x2', color: '#53B9A3', position: [1, 2, 0], rotation: 0 }];

  const blockOrigin = [2.2 - dir[0] * 10, 0.77 - dir[1] * 10, 2.5 - dir[2] * 10];
  const hitBlock = pickFromRay(blockOrigin, dir, blocks, 0.68, [0, 0], 14);
  assert.equal(hitBlock.block?.id, 'b1');
  assert.deepEqual(hitBlock.position, [2, 2, 1]);

  const groundOrigin = [0.4 - dir[0] * 10, 0 - dir[1] * 10, 0.6 - dir[2] * 10];
  const hitGround = pickFromRay(groundOrigin, dir, blocks, 0.68, [0, 0], 14);
  assert.equal(hitGround.block, undefined);
  assert.deepEqual(hitGround.position, [0, 0, 0]);
});

test('createSceneController falls back monotonically without infinite retries', () => {
  const attempts = [];
  const fakeContainer = { replaceChildren() {} };
  const fakeEngine = () => ({
    frame() {},
    show() {},
    preview() {},
    dispose() {},
    getCameraState: () => ({ azimuth: 1, elevation: 0.5, zoom: 1, target: [0, 0, 0] }),
    applyCameraState() {},
  });

  let webglCallback = null;
  const controller = createSceneController(fakeContainer, {
    capabilities: { webgl2: true, webgl2Antialias: true, isSoftwareWebGL: false, canvas2d: true },
    storage: null,
    locationSearch: '',
    engines: {
      createWebGL(_c, opts) {
        attempts.push(`webgl:${opts.quality}`);
        if (opts.quality === 'standard') {
          webglCallback = opts;
          return fakeEngine();
        }
        throw new Error('light failed');
      },
      createCompat() {
        attempts.push('compat');
        return fakeEngine();
      },
    },
  });

  assert.equal(controller.activeMode, 'standard-3d');
  assert.deepEqual(attempts, ['webgl:standard']);

  // Fatal shader error during standard-3d skips failed light-3d and lands in compat-2d without looping
  webglCallback.onFatalError({ category: 'shader-error', message: 'Shader failed' });
  assert.equal(controller.activeMode, 'compat-2d');
  assert.deepEqual(attempts, ['webgl:standard', 'webgl:light', 'compat']);
  controller.dispose();
});
