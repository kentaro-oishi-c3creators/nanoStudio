import catalog from '../public/catalog/blocks.json' with { type: 'json' };

export const parts = Object.fromEntries(catalog.parts.map(part => [part.id, part]));
export const partGroups = { brick: '基本', tile: 'フラット', slope: '斜め', round: '丸型' };
export const partGroup = id => parts[id].profile ?? 'brick';
export const maxBlocks = 2000;
export const rotations = [0, 90, 180, 270];
export const colorPattern = /^#[0-9a-f]{6}$/i;
export const emptyModel = name => ({ version: '1.0', name, blocks: [], buildOrder: [] });

export function dimensions({ type, rotation }) {
  const { width, depth } = parts[type];
  return rotation % 180 ? [depth, width] : [width, depth];
}

export function cells(block) {
  const [x, y, z] = block.position;
  const [width, depth] = dimensions(block);
  const result = [];
  for (let column = 0; column < width; column++) {
    for (let row = 0; row < depth; row++) result.push([x + column, y + row, z]);
  }
  return result;
}

export function validPosition(position) {
  return Array.isArray(position) && position.length === 3 &&
    [0, 1, 2].every(axis => Number.isInteger(position[axis]) &&
      position[axis] >= (axis === 2 ? 0 : -60) && position[axis] <= 60);
}

export function readModel(input) {
  if (!input || input.version !== '1.0' || typeof input.name !== 'string' ||
      !Array.isArray(input.blocks) || input.blocks.length > maxBlocks) {
    throw new Error('version 1.0 の作品JSONを選んでね。最大2,000ピースです。');
  }
  const ids = new Set();
  const blocks = input.blocks.map((block, index) => {
    const { id, type, color, position, rotation } = block ?? {};
    if (typeof id !== 'string' || !id || ids.has(id) || typeof type !== 'string' ||
        !Object.hasOwn(parts, type) || typeof color !== 'string' || !colorPattern.test(color) ||
        !validPosition(position) || !rotations.includes(rotation)) {
      throw new Error(`${index + 1}番目のピースのID・種類・色・座標・向きを確認してね。`);
    }
    ids.add(id);
    return { id, type, color: color.toUpperCase(), position: [...position], rotation };
  });
  const buildOrder = input.buildOrder === undefined ? [...ids] : input.buildOrder;
  if (!Array.isArray(buildOrder) || buildOrder.length !== ids.size ||
      new Set(buildOrder).size !== ids.size || buildOrder.some(id => !ids.has(id))) {
    throw new Error('buildOrder に全ピースのIDを一度ずつ指定してね。');
  }
  return { version: '1.0', name: input.name.trim().slice(0, 100) || '名前のない作品', blocks, buildOrder: [...buildOrder] };
}

const key = position => position.join(',');
const isSupported = (block, occupied) => block.position[2] === 0 ||
  cells(block).some(([x, y, z]) => occupied.has(key([x, y, z - 1])));

export function inspect(blocks) {
  const occupied = new Set();
  const overlaps = new Set();
  for (const block of blocks) {
    for (const cell of cells(block)) {
      const cellKey = key(cell);
      if (occupied.has(cellKey)) overlaps.add(cellKey);
      occupied.add(cellKey);
    }
  }
  return { overlapCount: overlaps.size, floatingCount: blocks.filter(block => !isSupported(block, occupied)).length };
}

const occupancyCache = new WeakMap();

export function canPlace(blocks, block) {
  if (!validPosition(block.position)) return false;
  let occupied = occupancyCache.get(blocks);
  if (!occupied) {
    occupied = new Map();
    for (const piece of blocks) for (const cell of cells(piece)) {
      const location = key(cell);
      occupied.set(location, occupied.has(location) ? null : piece.id);
    }
    occupancyCache.set(blocks, occupied);
  }
  return cells(block).every(cell => {
    const owner = occupied.get(key(cell));
    return owner === undefined || owner === block.id;
  });
}

export function buildGuide({ blocks, buildOrder }) {
  const byId = new Map(blocks.map(block => [block.id, block]));
  const ordered = buildOrder.map(id => byId.get(id));
  const occupied = new Set();
  const providedOrder = ordered.every(block => {
    const supported = isSupported(block, occupied);
    cells(block).forEach(cell => occupied.add(key(cell)));
    return supported;
  });
  return {
    steps: providedOrder ? ordered : ordered.sort((left, right) => left.position[2] - right.position[2]),
    reordered: !providedOrder,
  };
}

export function inventory(blocks) {
  const items = new Map();
  for (const { type, color } of blocks) {
    const code = `${type}/${color}`;
    if (!items.has(code)) items.set(code, { type, color, count: 0 });
    items.get(code).count++;
  }
  return [...items.values()];
}

export function partLabel(id) {
  const [profile, size] = id.split('_');
  const footprint = size.replace('x', ' × ');
  return profile === 'brick' ? footprint : `${partGroups[profile]} ${footprint}`;
}

export function layerStops(steps) {
  return [0, ...steps.flatMap((block, index) =>
    steps[index + 1]?.position[2] === block.position[2] ? [] : [index + 1])];
}
