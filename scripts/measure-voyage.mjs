// Run against a production preview with NANOSTUDIO_TEST_URL set to its project URL.
import { chromium } from 'playwright';
import { performance } from 'node:perf_hooks';
import { readFile } from 'node:fs/promises';

const browser = await chromium.launch({channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  console.log('Chromium',browser.version());
  for (const [id,total] of [['whale-voyager',800],['whale-aurora',2000]]) {
    const context = await browser.newContext({viewport:{width:1180,height:850}, reducedMotion:'reduce'});
    const page = await context.newPage();
    page.on('pageerror', error => console.error(error.message));
    const result = {total};
    async function measure(label, action) {
      const before = performance.now();
      await action();
      await page.evaluate(() => new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
      result[label] = Math.round(performance.now()-before);
    }
    const click = selector => page.locator(selector).evaluate(button=>button.click());
    await measure('openMs',async()=>{
      await page.goto(process.env.NANOSTUDIO_TEST_URL+'studio/?exhibit='+id);
      await page.waitForFunction(n=>document.querySelector('#count')?.textContent===String(n),total);
      if (await page.locator('#scene-error').isVisible()) throw Error('WebGL unavailable');
    });
    result.orbitFps = await page.evaluate(async()=>{
      const start=performance.now();
      for(let i=0;i<24;i++){
        document.querySelector('#orbit-right').click();
        await new Promise(requestAnimationFrame);
      }
      return Math.round(24000/(performance.now()-start)*10)/10;
    });
    await measure('zoomMs',()=>click('#zoom-in'));
    await measure('guideFirstLayerMs',async()=>{
      await click('#play');
      await page.waitForFunction(()=>Number(document.querySelector('#step-slider').value)>0);
      await click('#play');
    });
    await click('#remix');
    await page.locator('.coordinates summary').click();
    await page.locator('#block-picker').selectOption({index:1});
    await measure('editMs',()=>click('[data-color="#E98FB0"]'));
    await measure('undoMs',()=>click('#undo'));
    await measure('redoMs',()=>click('#redo'));
    let data;
    await measure('exportMs',async()=>{
      const downloaded=page.waitForEvent('download');
      await click('#export');
      data=await readFile(await (await downloaded).path(),'utf8');
      if(JSON.parse(data).blocks.length!==total)throw Error('Export count changed');
    });
    await measure('importMs',async()=>{
      await page.locator('#import').click();
      await page.locator('#file').setInputFiles({name:'voyage.json',mimeType:'application/json',buffer:Buffer.from(data)});
      await page.waitForFunction(()=>document.querySelector('#json').value.length>0);
      await click('#apply');
      if(await page.locator('#dialog').isVisible())throw Error('Import failed');
    });
    console.log(JSON.stringify(result));
    await context.close();
  }
} finally { await browser.close(); }
