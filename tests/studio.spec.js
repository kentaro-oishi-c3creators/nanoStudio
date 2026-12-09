import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('desktop WebGL editing, JSON round-trip and guide', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('./studio/');
  await expect(page.locator('#count')).toHaveText('23');
  await expect(page.locator('#viewport canvas')).toBeVisible();
  await expect(page.locator('#scene-error')).toBeHidden();
  const canvas = page.locator('#viewport canvas');
  const activeMode = await page.evaluate(() => window.__NANOSTUDIO_DIAGNOSTICS__?.().activeMode);
  expect(['standard-3d', 'light-3d', 'compat-2d']).toContain(activeMode);
  if (activeMode === 'compat-2d') {
    expect(await canvas.evaluate(element => Boolean(element.getContext('2d')))).toBe(true);
  } else {
    expect(await canvas.evaluate(element => Boolean(element.getContext('webgl2')))).toBe(true);
  }
  const bounds = await canvas.boundingBox();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width / 2 + 60, bounds.y + bounds.height / 2 + 35, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator('#count')).toHaveText('23');

  await page.getByRole('button', { name: '＋ 新規' }).click();
  await expect(page.locator('#count')).toHaveText('0');
  await canvas.click({ position: { x: bounds.width / 2, y: bounds.height / 2 } });
  await expect(page.locator('#count')).toHaveText('1');
  await page.getByText('座標で置く・選ぶ').click();
  await page.locator('#block-picker').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'レモン', exact: true }).click();
  await page.getByRole('button', { name: '2 × 3', exact: true }).click();
  await page.getByRole('button', { name: 'ピースを90度回す' }).click();
  await page.getByRole('button', { name: '右 →', exact: true }).click();
  await page.getByRole('button', { name: '削除', exact: true }).click();
  await expect(page.locator('#count')).toHaveText('0');
  await page.getByRole('button', { name: '元に戻す' }).click();
  await expect(page.locator('#count')).toHaveText('1');
  await page.getByRole('button', { name: 'やり直す' }).click();
  await expect(page.locator('#count')).toHaveText('0');
  await page.getByRole('button', { name: '元に戻す' }).click();
  await page.reload();
  await expect(page.locator('#count')).toHaveText('1');

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: '↓ JSON保存' }).click();
  const download = await downloadPromise;
  const data = JSON.parse(await readFile(await download.path(), 'utf8'));
  expect(data.blocks[0]).toMatchObject({ color: '#F4C04D', type: 'brick_2x3', rotation: 90 });
  const input = {
    version: '1.0', name: '逆順の作品', buildOrder: ['upper', 'lower'], blocks: [
      { id: 'upper', type: 'brick_1x1', color: '#F4C04D', position: [0, 0, 1], rotation: 0 },
      { id: 'lower', type: 'brick_1x1', color: '#53B9A3', position: [0, 0, 0], rotation: 0 },
    ],
  };
  await page.getByRole('button', { name: '読込', exact: true }).click();
  await page.locator('#json').fill('{');
  await page.getByRole('button', { name: '読み込む', exact: true }).click();
  await expect(page.locator('#dialog-help')).toContainText('書式');
  await page.locator('#file').setInputFiles({ name: 'model.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(input)) });
  await expect(page.locator('#json')).toHaveValue(JSON.stringify(input));
  await page.getByRole('button', { name: '読み込む', exact: true }).click();
  await expect(page.locator('#name')).toHaveValue('逆順の作品');
  await page.getByRole('button', { name: 'お手本を見る' }).click();
  await expect(page.locator('#guide-warning')).toContainText('組み直し');
  await page.getByRole('button', { name: '次へ →' }).click();
  await expect(page.locator('#step-detail')).toContainText('高さ 0');
  await page.getByRole('button', { name: '次へ →' }).click();
  await expect(page.locator('#step-detail')).toContainText('高さ 1');
  await page.getByText('必要なピース').click();
  await expect(page.locator('#inventory li')).toHaveCount(2);
  expect(errors).toEqual([]);
});

test('small touch viewport has usable controls and opens samples and AI spec', async ({ browser, browserName }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: browserName !== 'webkit' });
  await page.goto('./studio/');
  await expect(page.locator('#count')).toHaveText('23');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.getByRole('button', { name: '＋ 新規' }).tap();
  await expect(page.locator('#count')).toHaveText('0');
  const canvas = page.locator('#viewport canvas');
  const bounds = await canvas.boundingBox();
  await canvas.tap({ position: { x: bounds.width / 2, y: bounds.height / 2 } });
  await expect(page.locator('#count')).toHaveText('1');
  await page.getByRole('button', { name: /まほうの木/ }).tap();
  await expect(page.locator('#name')).toHaveValue('まほうの木');
  await expect(page.locator('#step-count')).toHaveText('7 / 7 ピース');
  await page.getByRole('button', { name: '前へ', exact: false }).tap();
  await expect(page.locator('#step-count')).toHaveText('6 / 7 ピース');
  await page.getByRole('button', { name: 'AIにお題を渡す' }).tap();
  await expect(page.locator('#json')).toHaveValue(/brick_3x3/);
  const href = await page.getByRole('link', { name: 'SKILL.md' }).getAttribute('href');
  const spec = await page.request.get(href);
  expect(spec.ok()).toBe(true);
  expect(await spec.text()).toContain('buildOrder');
  await page.close();
});


test('project-path hosting serves gallery assets and qualified search, playback and remix work', async ({ page }) => {
  await page.goto('./studio/');
  const stylesheet = await page.locator('link[rel="stylesheet"]').getAttribute('href');
  const response = await page.request.get(stylesheet);
  expect(response.headers()['content-type']).toContain('text/css');
  const visibleCards = page.locator('.sample-card:not([hidden])');
  await expect(visibleCards).toHaveCount(34);
  await expect(page.locator('#sample-results')).toHaveText('34 件');
  await page.getByRole('button', { name: '生きもの', exact: true }).click();
  await expect(visibleCards).toHaveCount(11);
  const search = page.getByRole('searchbox', { name: '作例を検索' });
  await search.fill('ぺんぎん 南極');
  await expect(visibleCards).toHaveCount(1);
  const image = visibleCards.locator('img');
  const thumb = await page.request.get(await image.getAttribute('src'));
  expect(thumb.ok()).toBe(true);
  expect(thumb.headers()['content-type']).toContain('image/webp');
  await search.fill('灯台');
  await expect(page.locator('#sample-empty')).toBeVisible();
  await page.getByRole('button', { name: '検索をクリア' }).click();
  await expect(visibleCards).toHaveCount(11);

  await page.getByRole('button', { name: '自然', exact: true }).click();
  await expect(visibleCards).toHaveCount(7);
  await visibleCards.filter({ hasText: 'まほうの木' }).click();
  await expect(page.locator('#step-count')).toHaveText('7 / 7 ピース');
  await page.getByRole('button', { name: /自動再生/ }).click();
  await expect(page.locator('#step-count')).toHaveText('0 / 7 ピース');
  await expect(page.locator('#step-count')).toHaveText('7 / 7 ピース', { timeout: 9000 });
  await expect(page.getByRole('button', { name: /自動再生/ })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('status').filter({hasText:'完成！'})).toBeVisible();
  await page.getByRole('button', { name: 'この作品をアレンジ' }).click();
  await expect(page.getByRole('button', { name: /じゆうに作る/ })).toBeFocused();
  await expect(page.locator('#edit-panel')).toBeVisible();
  await expect(page.locator('#count')).toHaveText('7');
});


test('large builds open by layer and new parts can be edited in the real viewport', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('./studio/');
  await page.getByRole('checkbox', { name: '大型作品' }).check();
  const visibleCards = page.locator('.sample-card:not([hidden])');
  await expect(visibleCards).toHaveCount(21);
  await visibleCards.filter({ hasText: '星見の天文台' }).click();
  await expect(page.locator('#step-count')).toHaveText('236 / 236 ピース');
  await expect(page.getByRole('button', { name: '1段ずつ' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('slider', { name: '組み立てステップ' }).focus();
  await page.keyboard.press('Home');
  await page.getByRole('button', { name: '次へ →' }).click();
  const firstLayer = Number((await page.locator('#step-count').textContent()).split('/')[0]);
  expect(firstLayer).toBeGreaterThan(1);
  await page.getByRole('button', { name: '1ピースずつ' }).click();
  await page.getByRole('button', { name: '次へ →' }).click();
  await expect(page.locator('#step-count')).toHaveText(`${firstLayer + 1} / 236 ピース`);
  await page.getByRole('button', { name: '＋ 新規' }).click();
  await page.getByRole('button', { name: '斜め', exact: true }).click();
  await page.getByRole('button', { name: '斜め 1 × 3' }).click();
  await page.getByRole('button', { name: 'ピースを90度回す' }).click();
  const canvas = page.locator('#viewport canvas');
  const bounds = await canvas.boundingBox();
  await canvas.click({ position: { x: bounds.width / 2, y: bounds.height / 2 } });
  await expect(page.locator('#count')).toHaveText('1');
  await page.getByRole('button', { name: '丸型', exact: true }).click();
  await page.getByRole('button', { name: '丸型 1 × 1' }).click();
  await page.getByText('座標で置く・選ぶ').click();
  await page.locator('#place-form input[name="x"]').fill('3');
  await page.locator('#place-form button').click();
  await expect(page.locator('#count')).toHaveText('2');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: '↓ JSON保存' }).click();
  const data = JSON.parse(await readFile(await (await downloadPromise).path(), 'utf8'));
  expect(data.blocks[0]).toMatchObject({ type: 'slope_1x3', rotation: 90 });
  expect(data.blocks[1]).toMatchObject({ type: 'round_1x1' });
  expect(errors).toEqual([]);
});

test('gallery preview preserves the draft across return and reload until explicit remix', async ({ page }) => {
  await page.goto('./studio/');
  const name = page.locator('#name');
  await expect(page.locator('#count')).toHaveText('23');
  await name.fill('プレビュー前の作品');
  await name.press('Tab');
  const openSample = () => page.getByRole('button', { name: /まほうの木/ }).click();
  await openSample();
  await expect(name).toHaveValue('まほうの木');
  await expect(name).toHaveAttribute('readonly', '');
  await page.getByRole('button', { name: /自分の作品に戻る/ }).click();
  await expect(name).toHaveValue('プレビュー前の作品');
  await openSample();
  await expect(name).toHaveValue('まほうの木');
  await page.reload();
  await expect(name).toHaveValue('プレビュー前の作品');
  await openSample();
  await expect(name).toHaveValue('まほうの木');
  await page.getByRole('button', { name: 'この作品をアレンジ' }).click();
  await expect(page.locator('#edit-panel')).toBeVisible();
  await expect(page.locator('#count')).toHaveText('7');
  await page.getByRole('button', { name: '元に戻す' }).click();
  await expect(name).toHaveValue('プレビュー前の作品');
  await page.getByRole('button', { name: 'やり直す' }).click();
  await expect(name).toHaveValue('まほうの木');
  await page.reload();
  await expect(name).toHaveValue('まほうの木');
});

test('a static sample image remains available when both WebGL and Canvas 2D are unavailable', async ({ page }) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type, ...args) {
      if (String(type).startsWith('webgl') || type === '2d') return null;
      return getContext.call(this, type, ...args);
    };
  });
  await page.goto('./studio/');
  await page.getByRole('button', { name: /ちいさなドラゴン/ }).click();
  const image = page.getByRole('img', { name: 'ちいさなドラゴンの完成イメージ' });
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator('#scene-error')).toContainText('完成イメージ');
  await expect(page.getByRole('button', { name: '拡大' })).toBeDisabled();
  await expect(page.locator('#step-count')).toHaveText('14 / 14 ピース');
});

test('voyage stays lightweight, evolves a preview and separates layers without editing the JSON', async ({ page }) => {
  const issues = [];
  page.on('pageerror', error => issues.push(error.message));
  await page.setViewportSize({width:390,height:844});
  await page.goto('./voyage/');
  await expect(page.locator('canvas')).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
  await page.getByRole('button',{name:'お題を引く'}).click();
  const prompt = await page.locator('.challenge p').textContent();
  await page.reload();
  await expect(page.locator('.challenge p')).toHaveText(prompt);
  await page.getByRole('link',{name:'このお題で遊ぶ'}).click();
  await expect(page.locator('#challenge-note')).toHaveText(prompt);
  await page.goto('./voyage/');
  await page.locator('.voyage-cards a').nth(1).click();
  await expect(page.locator('#count')).toHaveText('800');
  await page.locator('#evo-next').click();
  await expect(page.locator('#count')).toHaveText('2000');
  await page.locator('#spread').focus();
  await page.keyboard.press('End');
  await expect(page.locator('#spread-value')).toHaveText('100%');
  const downloadPromise=page.waitForEvent('download');
  await page.locator('#export').click();
  const data=JSON.parse(await readFile(await (await downloadPromise).path(),'utf8'));
  const source=await (await page.request.get('samples/whale-aurora.json')).json();
  expect(data.blocks).toEqual(source.blocks);
  await page.locator('#evo-prev').click();
  await expect(page.locator('#count')).toHaveText('800');
  await expect(page.locator('#spread-value')).toHaveText('0%');
  await page.locator('#edit').click();
  await expect(page.locator('#count')).toHaveText('23');
  expect(issues).toEqual([]);
});


test('portal, slides and the saved guide can be reopened on the same device', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'nanoStudio', exact:true })).toBeVisible();
  await page.getByRole('link',{name:'ガイド',exact:true}).click();
  await page.getByRole('button',{name:'保存と再開',exact:true}).click();
  await expect(page.getByRole('heading',{name:'続きを、別のPCで。'})).toBeVisible();
  await page.getByRole('link',{name:'遊ぶ',exact:true}).click();
  await page.locator('#sample-tier').selectOption('400-599');
  await expect(page.locator('.sample-card:not([hidden])')).toHaveCount(4);
  await page.getByRole('button',{name:/潮待ちの海上城/}).click();
  await expect(page.locator('#count')).toHaveText('498');
  await page.locator('#prev').click();
  const progress = await page.locator('#step-count').textContent();
  await page.locator('#save-work').click();
  await page.getByRole('link',{name:'マイ作品',exact:true}).click();
  await expect(page.getByRole('heading',{name:'潮待ちの海上城'})).toBeVisible();
  await page.getByRole('link',{name:'続きを開く'}).click();
  await expect(page.locator('#step-count')).toHaveText(progress);
});

test('two separate browsers resume the same work through the published sync service', async ({ page, browser }) => {
  test.skip(!process.env.NANOSTUDIO_VERIFY_SYNC,'Requires the real sync service');
  await page.goto('./studio/?exhibit=tree');
  await expect(page.locator('#count')).toHaveText('7');
  await page.locator('#prev').click();
  await page.locator('#save-work').click();
  await page.goto('./works/');
  await page.getByRole('button',{name:'同期キーを作る'}).click();
  await expect(page.getByRole('status')).toContainText('クラウドで同期しました');
  const code=await page.getByRole('textbox',{name:'同期キー',exact:true}).inputValue();
  const second=await browser.newContext();
  try {
    const other=await second.newPage();
    await other.goto(new URL('works/', page.url().replace(/works\/$/,'' )).href);
    await other.getByLabel('既存キー').fill(code);
    await other.getByRole('button',{name:'接続',exact:true}).click();
    await expect(other.getByRole('status')).toContainText('クラウドで同期しました');
    await other.getByRole('link',{name:'続きを開く'}).click();
    await expect(other.locator('#step-count')).toHaveText('6 / 7 ピース');
  } finally { await second.close(); }
});
