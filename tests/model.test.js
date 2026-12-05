import assert from 'node:assert/strict';
import { accessSync, readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { categories, records, searchSamples } from '../src/gallery.js';
import { buildGuide, canPlace, cells, dimensions, emptyModel, inspect, inventory, layerStops, parts, readModel } from '../src/model.js';

const brick = (id, position, rotation = 0) => ({
  id, type: 'brick_1x2', color: '#53b9a3', position, rotation,
});
const model = (...blocks) => ({ ...emptyModel('Test'), blocks, buildOrder: blocks.map(block => block.id) });

test('rotating around the minimum corner swaps width and depth', () => {
  assert.deepEqual(dimensions(brick('a', [0, 0, 0], 90)), [2, 1]);
  assert.deepEqual(cells(brick('a', [3, -1, 1], 270)), [[3, -1, 1], [4, -1, 1]]);
});
test('reads legacy v1 without an order and normalizes color', () => {
  assert.deepEqual(readModel({ version: '1.0', name: 'Test', blocks: [brick('a', [0, 0, 0])] }).buildOrder, ['a']);
  assert.equal(readModel(model(brick('a', [0, 0, 0]))).blocks[0].color, '#53B9A3');
});
test('rejects duplicate IDs, malformed ordering, colors, bounds and prototype keys', () => {
  const first = brick('a', [0, 0, 0]);
  assert.throws(() => readModel(model(first, first)), /2番目/);
  assert.throws(() => readModel({ ...model(first), buildOrder: ['missing'] }), /buildOrder/);
  assert.throws(() => readModel(model({ ...first, color: ['#53B9A3'] })), /1番目/);
  assert.throws(() => readModel(model({ ...first, type: '__proto__' })), /1番目/);
  assert.throws(() => readModel(model(brick('out', [61, 0, 0]))), /1番目/);
  assert.throws(() => readModel(model(brick('under', [0, 0, -1]))), /1番目/);
});
test('reports overlap and floating pieces while allowing an imported model to be repaired', () => {
  const first = brick('a', [0, 0, 0]);
  const second = brick('b', [0, 1, 0]);
  const floating = brick('c', [0, 0, 3]);
  const input = readModel(model(first, second, floating));
  assert.deepEqual(inspect(input.blocks), { overlapCount: 1, floatingCount: 1 });
  assert.equal(canPlace(input.blocks, second), false);
  assert.equal(canPlace(input.blocks, { ...second, position: [1, 1, 0] }), true);
  assert.equal(canPlace(input.blocks, { ...floating, position: [61, 0, 0] }), false);
});
test('guide keeps a valid authored order and repairs an inverted support order', () => {
  const lower = brick('bottom', [0, 0, 0]);
  const upper = brick('top', [0, 1, 1], 90);
  const separate = brick('other', [5, 5, 0]);
  assert.deepEqual(buildGuide(model(lower, upper, separate)), { steps: [lower, upper, separate], reordered: false });
  assert.deepEqual(buildGuide(model(upper, separate, lower)), { steps: [separate, lower, upper], reordered: true });
});
test('inventory groups by piece shape and color', () => {
  assert.deepEqual(inventory([brick('a', [0, 0, 0]), brick('b', [1, 0, 0])]),
    [{ type: 'brick_1x2', color: '#53b9a3', count: 2 }]);
});
test('catalog and schema agree, and all original samples are supported without overlap', () => {
  const schema = JSON.parse(readFileSync(new URL('../public/schema/model.schema.json', import.meta.url)));
  assert.deepEqual(schema.properties.blocks.items.properties.type.enum, Object.keys(parts));
  const samples = new URL('../public/samples/', import.meta.url);
  for (const filename of readdirSync(samples)) {
    const sample = readModel(JSON.parse(readFileSync(new URL(filename, samples))));
    assert.deepEqual(inspect(sample.blocks), { overlapCount: 0, floatingCount: 0 }, filename);
    assert.equal(buildGuide(sample).reordered, false, filename);
  }
});


test('every gallery card has matching JSON, a preview and a category', () => {
  const samples = new URL('../public/samples/', import.meta.url);
  assert.deepEqual(records.map(record => record.id + '.json').sort(), readdirSync(samples).sort());
  for (const record of records) {
    assert.ok(Object.hasOwn(categories, record.category));
    const sample = readModel(JSON.parse(readFileSync(new URL(record.id + '.json', samples))));
    assert.equal(sample.name, record.name);
    assert.equal(sample.blocks.length, record.pieces);
    accessSync(new URL('../public/gallery/' + record.id + '.webp', import.meta.url));
  }
});

test('gallery matches category and every keyword across kana and width variants', () => {
  assert.deepEqual(searchSamples('ﾍﾟﾝｷﾞﾝ 南極', 'creatures').map(sample => sample.id), ['penguin']);
  assert.deepEqual(searchSamples('とうだい', 'machines'), []);
  assert.equal(searchSamples('', 'nature').length, 7);
  assert.equal(searchSamples('', '', true).length, 21);
});


test('sloped, round and flat pieces have a compatible one-layer footprint', () => {
  assert.equal(Object.keys(parts).length, 22);
  assert.deepEqual(cells({ ...brick('slope', [4, 1, 0], 90), type: 'slope_1x3' }), [[4, 1, 0], [5, 1, 0], [6, 1, 0]]);
  assert.equal(cells({ ...brick('round', [0, 0, 0]), type: 'round_2x2' }).length, 4);
  assert.equal(cells({ ...brick('tile', [0, 0, 0]), type: 'tile_1x1' }).length, 1);
});

test('layer navigation preserves the original order of guide steps', () => {
  const steps = [brick('a', [0, 0, 0]), brick('b', [1, 0, 0]), brick('top', [1, 0, 1]), brick('base', [2, 0, 0])];
  assert.deepEqual(layerStops(steps), [0, 2, 3, 4]);
  assert.deepEqual(layerStops([]), [0]);
});

test('every category has a distinct curated work at all four target sizes', () => {
  for (const category of Object.keys(categories)) {
    for (const tier of ['80-149', '150-249', '250-399', '400-599']) {
      assert.equal(searchSamples('', category, false, tier).filter(work => work.curated).length, 1);
    }
  }
});
