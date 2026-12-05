import { writeFileSync, readFileSync } from 'node:fs';
import { inspect, buildGuide, cells, readModel } from '../src/model.js';

const clay = '#E87857';
const sand = '#F6E5BB';
const night = '#323C52';
const blue = '#5A91DD';
const iris = '#8E73C9';
const violet = '#6F64B1';
const gold = '#F4C04D';
const mint = '#53B9A3';
const pine = '#4C8266';
const leaf = '#78A64D';
const foam = '#EDF3E9';
const paleBlue = '#9BCADA';
const soil = '#8B563D';
const pink = '#E98FB0';

function design(name, compose) {
  const blocks = [];
  const place = (type, x, y, z, color, rotation = 0) => blocks.push({
    id: `p${blocks.length + 1}`, type, color, position: [x, y, z], rotation,
  });
  const cell = (x, y, z, color) => place('brick_1x1', x, y, z, color);
  function strip(x, y, z, length, color, axis = 'x') {
    for (let built = 0; built < length;) {
      const studs = Math.min(length - built, 6);
      place(`brick_1x${studs}`, x + (axis === 'x' ? built : 0), y + (axis === 'y' ? built : 0),
        z, color, axis === 'x' ? 90 : 0);
      built += studs;
    }
  }
  function weave(x, y, z, width, depth, colors) {
    for (let row = 0; row < depth; row++) {
      for (let col = 0; col < width;) {
        const requested = ((row + z) % 2 === 0 || col > 0) ? 3 : 2;
        const length = Math.min(requested, width - col);
        const color = colors[(row * 7 + col * 3 + z) % colors.length];
        place(`brick_1x${length}`, x + col, y + row, z, color, 90);
        col += length;
      }
    }
  }
  compose({ place, cell, strip, weave });
  blocks.sort((a, b) => a.position[2] - b.position[2]);
  const model = readModel({ version: '1.0', name, blocks, buildOrder: blocks.map(block => block.id) });
  const issues = inspect(model.blocks);
  if (issues.overlapCount || issues.floatingCount || buildGuide(model).reordered) {
    const occupied = new Set();
    for (const block of model.blocks) {
      const points = cells(block);
      if (block.position[2] && !points.some(([x, y, z]) => occupied.has([x, y, z - 1].join()))) {
        console.error(name, 'unsupported', block.id, block.position);
      }
      for (const point of points) {
        if (occupied.has(point.join())) console.error(name, 'overlap', block.id, point);
        occupied.add(point.join());
      }
    }
    throw new Error(`${name}: ${JSON.stringify(issues)}`);
  }
  return model;
}

const observatory = design('星見の天文台', ({ place, cell, strip, weave }) => {
  weave(-8, -6, 0, 16, 12, [night, violet, night, iris]);
  weave(-6, -4, 1, 12, 9, [violet, paleBlue, violet, iris, violet]);
  weave(-5, -3, 2, 10, 7, [sand, sand, foam, gold]);
  strip(-1, 4, 2, 4, sand);
  strip(-1, 5, 1, 3, iris);
  for (let z = 3; z <= 6; z++) {
    for (const y of [-3, 3]) for (const x of [-5, 3]) {
      place('brick_2x2', x, y - (y === 3 ? 1 : 0), z, z === 6 ? clay : sand);
    }
    strip(-3, -3, z, 6, z % 2 ? sand : blue);
    strip(-5, -1, z, 3, z % 2 ? sand : blue, 'y');
    strip(4, -1, z, 3, z % 2 ? sand : blue, 'y');
    for (const x of [-3, 2]) cell(x, 3, z, clay);
  }
  for (let y = -3; y <= 3; y++) {
    place('brick_1x5', -5, y, 7, y % 2 ? night : gold, 90);
    place('brick_1x5', 0, y, 7, y % 2 ? night : clay, 90);
  }
  weave(-4, -2, 8, 8, 5, [iris, blue, blue, paleBlue, iris]);
  weave(-3, -1, 9, 6, 2, [paleBlue, blue, iris, blue]);
  strip(-2, 0, 10, 2, iris);
  cell(1, 0, 10, iris);
  for (const x of [-4, -2, 0, 2]) {
    place('slope_2x2', x, -3, 9, x % 4 ? blue : iris);
    place('slope_2x2', x, 1, 9, x % 4 ? blue : iris, 180);
  }
  for (const x of [-2, 1]) place('slope_1x2', x, 0, 11, violet, x < 0 ? 90 : 270);
  place('round_1x1', 0, 0, 10, gold);
  place('round_1x1', 0, 0, 11, gold);
  place('round_1x1', 0, 0, 12, clay);
  for (const [x, y] of [[-7, -4], [6, -4], [-7, 3], [6, 3]]) {
    place('round_1x1', x, y, 1, gold);
    place('round_1x1', x, y, 2, foam);
  }
});

const garden = design('風の空中庭園', ({ place, cell, weave }) => {
  weave(-8, -6, 0, 16, 12, [paleBlue, blue, blue, mint]);
  for (const x of [-5, 3]) for (const y of [-3, 2]) {
    place('brick_2x2', x, y, 1, soil);
    for (let z = 2; z <= 6; z++) place(z % 2 ? 'round_2x2' : 'brick_2x2', x, y, z, z % 2 ? sand : clay);
  }
  // Beams cantilever from the columns, then support the garden and walkways.
  for (const y of [-3, -2, 2, 3]) {
    place('brick_1x6', -6, y, 7, clay, 90);
    place('brick_1x6', 0, y, 7, clay, 90);
  }
  for (let x = -6; x < 6; x++) {
    place('brick_1x6', x, -2, 8, x % 2 ? sand : clay);
    place('brick_1x2', x, -4, 8, sand);
  }
  weave(-6, -4, 9, 12, 8, [pine, mint, leaf, leaf, pine]);
  for (let x = -6; x < 6; x++) place('tile_1x2', x, -1, 10, (x + 6) % 3 ? sand : gold);
  for (const [x, y] of [[-5, -4], [0, -4], [3, -4], [-4, 2], [0, 2], [3, 2]]) {
    place('round_2x2', x, y, 10, soil);
    place('brick_1x1', x + 1, y, 11, soil);
    place('brick_1x1', x + 1, y, 12, soil);
    place('round_2x2', x, y - 1, 13, pine);
    place('round_2x2', x + 1, y, 14, leaf);
    place('round_1x1', x + 2, y, 15, (x + y) % 2 ? pink : gold);
    place('round_1x1', x, y - 1, 14, mint);
  }
  for (const [x, y] of [[-6, -2], [5, -2], [-6, 1], [5, 1]]) {
    cell(x, y, 10, foam);
    place('round_1x1', x, y, 11, gold);
  }
});

const station = design('深海探査基地', ({ place, strip, weave }) => {
  weave(-8, -6, 0, 16, 12, [night, blue, violet, night, paleBlue]);
  weave(-6, -4, 1, 12, 8, [night, night, pine, violet, blue]);
  for (const x of [-5, 3]) for (const y of [-3, 2]) {
    place('brick_2x2', x, y, 2, night);
    place('round_2x2', x, y, 3, sand);
  }
  for (const y of [-3, -2, 2, 3]) {
    place('brick_1x6', -6, y, 4, clay, 90);
    place('brick_1x6', 0, y, 4, clay, 90);
  }
  for (let x = -6; x < 6; x++) place('brick_1x6', x, -3, 5, x % 2 ? clay : gold);
  for (let z = 6; z <= 8; z++) {
    for (const x of [-5, -3, 2, 4]) {
      place('round_2x2', x, -2, z, z === 7 ? paleBlue : gold);
      place('round_2x2', x, 0, z, z === 7 ? blue : gold);
    }
    for (const x of [-1, 0, 1]) strip(x, -1, z, 2, z === 7 ? night : sand, 'y');
  }
  for (const x of [-5, -3, 2, 4]) {
    place('slope_2x2', x, -2, 9, clay);
    place('slope_2x2', x, 0, 9, clay, 180);
  }
  place('round_2x2', 0, -1, 9, foam);
  place('round_1x1', 0, 0, 10, night);
  place('round_1x1', 0, 0, 11, night);
  place('tile_2x2', -1, -1, 12, paleBlue);
  for (const [x, y] of [[-7, -4], [6, -5], [-7, 4], [6, 3]]) {
    place('round_1x1', x, y, 1, mint);
    place('round_1x1', x, y, 2, pine);
    place('round_1x1', x, y, 3, x < 0 ? violet : pink);
  }
});

const additions = [
  ['observatory', observatory, '金色の回廊と青いドーム', 'buildings', 'ほしみ てんもんだい 星 天文台 ドーム 大型 observatory'],
  ['sky-garden', garden, '柱に支えられた空の花園', 'nature', 'くうちゅう ていえん 花 空中庭園 植物 橋 大型 garden'],
  ['deep-sea', station, '金色の観測ポッドが並ぶ海底基地', 'buildings', 'しんかい かいてい たんさ 海底 海 基地 大型 deep sea'],
];
const dataPath = new URL('../src/gallery-data.json', import.meta.url);
const gallery = JSON.parse(readFileSync(dataPath));
const ids = new Set(additions.map(([id]) => id));
gallery.records = gallery.records.filter(record => !ids.has(record.id));
for (const [id, model, description, category, keywords] of additions) {
  gallery.records.push({ id, name: model.name, description, category, keywords, pieces: model.blocks.length });
  writeFileSync(new URL(`../public/samples/${id}.json`, import.meta.url), JSON.stringify(model, null, 2) + '\n');
  console.log(`${model.name} ${model.blocks.length} pieces`);
}
writeFileSync(dataPath, JSON.stringify(gallery, null, 2) + '\n');
