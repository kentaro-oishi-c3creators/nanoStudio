import { expect, test } from '@playwright/test';

async function sampleCanvasColors(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector('#viewport canvas');
    if (!canvas) return { hasCanvas: false, opaque: 0, distinctBuckets: 0, hash: 0 };
    // Trigger a synchronous redraw in the current frame so preserveDrawingBuffer=false WebGL contexts are readable
    document.querySelector('#orbit-right')?.click();
    document.querySelector('#orbit-left')?.click();
    const snap = document.createElement('canvas');
    snap.width = 120;
    snap.height = 120;
    const ctx = snap.getContext('2d');
    ctx.drawImage(canvas, 0, 0, 120, 120);
    const data = ctx.getImageData(0, 0, 120, 120).data;
    let opaque = 0;
    let hash = 2166136261;
    const buckets = new Set();
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] > 20) {
        opaque++;
        buckets.add(`${data[i] >> 3},${data[i + 1] >> 3},${data[i + 2] >> 3}`);
      }
      hash = Math.imul(hash ^ data[i] ^ (data[i + 1] << 1) ^ (data[i + 2] << 2), 16777619) >>> 0;
    }
    return { hasCanvas: true, width: canvas.width, height: canvas.height, opaque, distinctBuckets: buckets.size, hash };
  });
}

test('default studio renders visible model pixels and responds to camera controls without special flags', async ({ page }) => {
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));

  await page.goto('./studio/');
  await expect(page.locator('#count')).toHaveText('23');
  await expect(page.locator('#scene-error')).toBeHidden();

  const sample = await sampleCanvasColors(page);
  expect(sample.hasCanvas).toBe(true);
  expect(sample.opaque).toBeGreaterThan(200);
  expect(sample.distinctBuckets).toBeGreaterThan(8);

  const beforeOrbit = await page.locator('#viewport canvas').screenshot();
  await page.locator('#orbit-right').click();
  await page.waitForTimeout(100);
  const afterOrbit = await page.locator('#viewport canvas').screenshot();
  expect(Buffer.compare(beforeOrbit, afterOrbit)).not.toBe(0);
  expect(errors).toEqual([]);
});

test('disabling WebGL2 automatically activates interactive Compatibility Mode across small and large models', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type, ...args) {
      if (String(type).startsWith('webgl')) return null;
      return original.call(this, type, ...args);
    };
  });

  const errors = [];
  page.on('pageerror', err => errors.push(err.message));

  await page.goto('./studio/');
  await expect(page.locator('#count')).toHaveText('23');
  await expect(page.locator('#scene-error')).toBeHidden();
  await expect(page.locator('#fallback-preview')).toBeHidden();
  await expect(page.locator('#render-mode-badge')).toHaveText('互換立体');
  await expect(page.locator('#render-notice')).toContainText('互換立体');

  const diag = await page.evaluate(() => window.__NANOSTUDIO_DIAGNOSTICS__());
  expect(diag.activeMode).toBe('compat-2d');
  expect(diag.capabilities.webgl2).toBe(false);

  const roverSample = await sampleCanvasColors(page);
  expect(roverSample.opaque).toBeGreaterThan(200);
  expect(roverSample.distinctBuckets).toBeGreaterThan(8);

  // Camera orbit and zoom visibly change the Canvas 2D render
  const beforeShot = await page.locator('#viewport canvas').screenshot();
  await page.locator('#orbit-right').click();
  const afterOrbitShot = await page.locator('#viewport canvas').screenshot();
  expect(Buffer.compare(beforeShot, afterOrbitShot)).not.toBe(0);

  await page.locator('#zoom-in').click();
  const afterZoomShot = await page.locator('#viewport canvas').screenshot();
  expect(Buffer.compare(afterOrbitShot, afterZoomShot)).not.toBe(0);

  // Canvas picking works in Compatibility Mode
  await page.getByRole('button', { name: '＋ 新規' }).click();
  await expect(page.locator('#count')).toHaveText('0');
  const emptySample = await sampleCanvasColors(page);
  const canvas = page.locator('#viewport canvas');
  const bounds = await canvas.boundingBox();
  await canvas.click({ position: { x: bounds.width / 2, y: bounds.height / 2 } });
  await expect(page.locator('#count')).toHaveText('1');
  const placedSample = await sampleCanvasColors(page);
  expect(placedSample.hash).not.toBe(emptySample.hash);

  // Large 800-piece and 2,000-piece models render, explode, and step in Compatibility Mode
  await page.goto('./studio/?exhibit=whale-voyager');
  await expect(page.locator('#count')).toHaveText('800');
  const whale800 = await sampleCanvasColors(page);
  expect(whale800.opaque).toBeGreaterThan(300);
  const beforeExplode = await page.locator('#viewport canvas').screenshot();
  await page.locator('#spread').fill('80');
  await page.locator('#spread').dispatchEvent('input');
  const afterExplode = await page.locator('#viewport canvas').screenshot();
  expect(Buffer.compare(beforeExplode, afterExplode)).not.toBe(0);

  await page.goto('./studio/?exhibit=whale-aurora');
  await expect(page.locator('#count')).toHaveText('2000');
  const whale2000 = await sampleCanvasColors(page);
  expect(whale2000.opaque).toBeGreaterThan(300);

  // 1-click diagnostics stays local and works cleanly
  await page.locator('#display-settings summary').click();
  await page.locator('#copy-diagnostics').click();
  await expect(page.locator('#announcement')).toContainText(/コピー|選択/);
  const reportText = await page.evaluate(() => {
    const fallback = document.querySelector('#diagnostics-output');
    return fallback && !fallback.hidden ? fallback.value : null;
  });
  if (reportText) {
    expect(reportText).toContain('"activeMode": "compat-2d"');
    expect(reportText).toContain('webgl2-unavailable');
    expect(reportText).not.toContain('"blocks"');
  }
  expect(errors).toEqual([]);
});

test('manual mode switching preserves edited model, name, undo history, and rendered pixels', async ({ page }) => {
  await page.goto('./studio/');
  await expect(page.locator('#count')).toHaveText('23');
  await page.locator('#name').fill('モード切替テスト');
  await page.locator('#name').press('Tab');
  await page.getByRole('button', { name: '＋ 新規' }).click();
  await expect(page.locator('#count')).toHaveText('0');
  const canvas = page.locator('#viewport canvas');
  const bounds = await canvas.boundingBox();
  await canvas.click({ position: { x: bounds.width / 2, y: bounds.height / 2 } });
  await expect(page.locator('#count')).toHaveText('1');

  await page.locator('#display-settings summary').click();
  await page.getByRole('button', { name: '互換立体' }).click();
  await expect(page.locator('#render-mode-badge')).toHaveText('互換立体');
  await expect(page.locator('#count')).toHaveText('1');
  expect((await sampleCanvasColors(page)).opaque).toBeGreaterThan(100);

  await page.getByRole('button', { name: '軽量3D' }).click();
  await expect(page.locator('#count')).toHaveText('1');
  expect((await sampleCanvasColors(page)).opaque).toBeGreaterThan(100);

  await page.getByRole('button', { name: '自動' }).click();
  await expect(page.locator('#count')).toHaveText('1');
  await page.getByRole('button', { name: '元に戻す' }).click();
  await expect(page.locator('#count')).toHaveText('0');
});

test('WebGL context loss repaints on restore and falls back to Compatibility Mode if unrecovered', async ({ page }) => {
  await page.goto('./studio/');
  await expect(page.locator('#count')).toHaveText('23');

  const activeMode = await page.evaluate(() => window.__NANOSTUDIO_DIAGNOSTICS__().activeMode);
  test.skip(activeMode === 'compat-2d', 'Requires an active WebGL2 browser context');

  const box = await page.locator('#viewport canvas').boundingBox();
  const centerClip = {
    x: Math.round(box.x + box.width / 2 - 100),
    y: Math.round(box.y + box.height / 2 - 90),
    width: 200,
    height: 180,
  };
  await page.getByRole('button', { name: '＋ 新規' }).click();
  await expect(page.locator('#count')).toHaveText('0');
  const emptyCenter = await page.screenshot({ clip: centerClip });
  await page.getByRole('button', { name: '元に戻す' }).click();
  await expect(page.locator('#count')).toHaveText('23');

  // Case 1: Temporary loss -> restore repaints the actual model without user interaction
  await page.evaluate(() => {
    const gl = document.querySelector('#viewport canvas').getContext('webgl2');
    window.__loseExt = gl.getExtension('WEBGL_lose_context');
    window.__loseExt.loseContext();
  });
  await page.waitForTimeout(200);
  await page.evaluate(() => window.__loseExt.restoreContext());
  await expect(page.locator('#render-notice')).toContainText('復旧しました');

  await expect(page.locator('#scene-error')).toBeHidden();
  const afterRestore = await page.screenshot({ clip: centerClip });
  expect(Buffer.compare(emptyCenter, afterRestore)).not.toBe(0);
  const restoredPixels = await sampleCanvasColors(page);
  expect(restoredPixels.opaque).toBeGreaterThan(200);

  // Case 2: Permanent loss -> automatic fallback to compat-2d without losing the model
  await page.evaluate(() => {
    const gl = document.querySelector('#viewport canvas').getContext('webgl2');
    gl.getExtension('WEBGL_lose_context').loseContext();
  });
  await expect(page.locator('#render-mode-badge')).toHaveText('互換立体', { timeout: 4000 });
  await expect(page.locator('#scene-error')).toBeHidden();
  await expect(page.locator('#count')).toHaveText('23');
  const compatPixels = await sampleCanvasColors(page);
  expect(compatPixels.opaque).toBeGreaterThan(200);
});

test('high-DPI desktop and mobile touch viewport stay crisp with zero horizontal overflow', async ({ browser, browserName }) => {
  const highDpi = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  try {
    const page = await highDpi.newPage();
    await page.goto('./studio/');
    await expect(page.locator('#count')).toHaveText('23');
    const activeMode = await page.evaluate(() => window.__NANOSTUDIO_DIAGNOSTICS__().activeMode);
    const info = await sampleCanvasColors(page);
    if (activeMode === 'light-3d') expect(info.width).toBeGreaterThan(700);
    else expect(info.width).toBeGreaterThan(1000);
    expect(info.opaque).toBeGreaterThan(200);

    await page.goto('./studio/?render=compat');
    await expect(page.locator('#count')).toHaveText('23');
    const compatInfo = await sampleCanvasColors(page);
    expect(compatInfo.width).toBeGreaterThan(1000);
    expect(compatInfo.opaque).toBeGreaterThan(200);
  } finally {
    await highDpi.close();
  }

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: browserName !== 'webkit' });
  try {
    const page = await mobile.newPage();
    await page.goto('./studio/');
    await expect(page.locator('#count')).toHaveText('23');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    const info = await sampleCanvasColors(page);
    expect(info.opaque).toBeGreaterThan(150);
  } finally {
    await mobile.close();
  }
});
