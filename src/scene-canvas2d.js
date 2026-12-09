import { dimensions, partGroup, parts } from './model.js';

const LAYER_HEIGHT = 0.68;
const FACE_HEIGHT = 0.63;
const INSET = 0.027;
const STUD_TOP = 0.14;
const DEFAULT_AZIMUTH = Math.atan2(8, 11);
const DEFAULT_ELEVATION = Math.asin(7 / Math.hypot(8, 7, 11));
const MIN_ELEVATION = 0.08;
const MAX_ELEVATION = Math.PI / 2 - 0.02;
const MIN_ZOOM = 0.35;
const MAX_ZOOM = 4;

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function computeCameraBasis(azimuth, elevation) {
  const cosEl = Math.cos(elevation);
  const sinEl = Math.sin(elevation);
  const sinAz = Math.sin(azimuth);
  const cosAz = Math.cos(azimuth);
  return {
    view: [cosEl * sinAz, sinEl, cosEl * cosAz],
    right: [cosAz, 0, -sinAz],
    up: [-sinEl * sinAz, cosEl, -sinEl * cosAz],
  };
}

function projectPoint(wx, wy, wz, target, basis, cx, cy, scale) {
  const dx = wx - target[0];
  const dy = wy - target[1];
  const dz = wz - target[2];
  return [
    cx + (dx * basis.right[0] + dy * basis.right[1] + dz * basis.right[2]) * scale,
    cy - (dx * basis.up[0] + dy * basis.up[1] + dz * basis.up[2]) * scale,
  ];
}

function shadeHex(hex, delta) {
  const value = parseInt(hex.slice(1), 16);
  const r = clamp(((value >> 16) & 255) + delta, 0, 255);
  const g = clamp(((value >> 8) & 255) + delta, 0, 255);
  const b = clamp((value & 255) + delta, 0, 255);
  return `rgb(${r},${g},${b})`;
}

export function sortBlocksForView(blocks, view, stepHeight = LAYER_HEIGHT, liftedId = null, liftY = 0) {
  if (blocks.length <= 1) return blocks.slice();
  const [vx, vy, vz] = view;
  const eps = 1e-5;
  const items = blocks.map((block, idx) => {
    const [x, y, z] = block.position;
    const [w, d] = dimensions(block);
    const y0 = z * stepHeight + (block.id === liftedId ? liftY : 0);
    const y1 = y0 + FACE_HEIGHT;
    const xMin = x;
    const xMax = x + w;
    const zMin = y;
    const zMax = y + d;
    const cx = x + w / 2;
    const cy = (y0 + y1) / 2;
    const cz = y + d / 2;
    return {
      block,
      idx,
      xMin,
      xMax,
      yMin: y0,
      yMax: y1,
      zMin,
      zMax,
      depth: cx * vx + cy * vy + cz * vz,
    };
  });

  items.sort((a, b) => a.depth - b.depth || a.idx - b.idx);
  const count = items.length;
  const adj = Array.from({ length: count }, () => []);
  const indeg = new Int32Array(count);

  const seenPairs = new Set();
  function comparePair(i, j) {
    if (i === j) return;
    const lo = i < j ? i : j;
    const hi = i < j ? j : i;
    const key = lo * count + hi;
    if (seenPairs.has(key)) return;
    seenPairs.add(key);

    const a = items[lo];
    const b = items[hi];

    // Check strict ordering along camera-facing axes: a behind b vs b behind a
    const aBehindX = vx > eps ? a.xMax <= b.xMin + eps : vx < -eps ? b.xMax <= a.xMin + eps : false;
    const bBehindX = vx > eps ? b.xMax <= a.xMin + eps : vx < -eps ? a.xMax <= b.xMin + eps : false;
    const aBehindY = vy > eps ? a.yMax <= b.yMin + eps : false;
    const bBehindY = vy > eps ? b.yMax <= a.yMin + eps : false;
    const aBehindZ = vz > eps ? a.zMax <= b.zMin + eps : vz < -eps ? b.zMax <= a.zMin + eps : false;
    const bBehindZ = vz > eps ? b.zMax <= a.zMin + eps : vz < -eps ? a.zMax <= b.zMin + eps : false;

    const aBeforeB = (aBehindX || aBehindY || aBehindZ) && !bBehindX && !bBehindY && !bBehindZ;
    const bBeforeA = (bBehindX || bBehindY || bBehindZ) && !aBehindX && !aBehindY && !aBehindZ;
    if (aBeforeB && !bBeforeA) {
      adj[lo].push(hi);
      indeg[hi]++;
    } else if (bBeforeA && !aBeforeB) {
      adj[hi].push(lo);
      indeg[lo]++;
    }
  }

  if (count <= 140) {
    for (let i = 0; i < count; i++) {
      for (let j = i + 1; j < count; j++) comparePair(i, j);
    }
  } else {
    // Project each block's 3D bounds along view onto the y=0 plane to bucket all potentially overlapping ray pairs
    const diagBuckets = new Map();
    const invVy = vy > 0.05 ? 1 / vy : 0;
    for (let i = 0; i < count; i++) {
      const it = items[i];
      const s0 = it.yMin * invVy;
      const s1 = it.yMax * invVy;
      const px0 = it.xMin - s0 * vx;
      const px1 = it.xMax - s0 * vx;
      const px2 = it.xMin - s1 * vx;
      const px3 = it.xMax - s1 * vx;
      const pz0 = it.zMin - s0 * vz;
      const pz1 = it.zMax - s0 * vz;
      const pz2 = it.zMin - s1 * vz;
      const pz3 = it.zMax - s1 * vz;
      const gx0 = Math.floor(Math.min(px0, px1, px2, px3) / 2);
      const gx1 = Math.floor(Math.max(px0, px1, px2, px3) / 2);
      const gz0 = Math.floor(Math.min(pz0, pz1, pz2, pz3) / 2);
      const gz1 = Math.floor(Math.max(pz0, pz1, pz2, pz3) / 2);
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gz = gz0; gz <= gz1; gz++) {
          const k = (gx + 512) * 1024 + (gz + 512);
          let list = diagBuckets.get(k);
          if (!list) {
            list = [];
            diagBuckets.set(k, list);
          }
          list.push(i);
        }
      }
    }
    for (const list of diagBuckets.values()) {
      if (list.length > 1) {
        for (let a = 0; a < list.length; a++) {
          for (let b = a + 1; b < list.length; b++) comparePair(list[a], list[b]);
        }
      }
    }
  }

  // Kahn's topological sort using a binary min-heap on depth index
  const heap = [];
  function heapPush(val) {
    heap.push(val);
    let idx = heap.length - 1;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (heap[parent] <= heap[idx]) break;
      const tmp = heap[parent];
      heap[parent] = heap[idx];
      heap[idx] = tmp;
      idx = parent;
    }
  }
  function heapPop() {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length > 0) {
      heap[0] = last;
      let idx = 0;
      const len = heap.length;
      while (true) {
        const left = idx * 2 + 1;
        const right = left + 1;
        let smallest = idx;
        if (left < len && heap[left] < heap[smallest]) smallest = left;
        if (right < len && heap[right] < heap[smallest]) smallest = right;
        if (smallest === idx) break;
        const tmp = heap[idx];
        heap[idx] = heap[smallest];
        heap[smallest] = tmp;
        idx = smallest;
      }
    }
    return top;
  }

  const result = [];
  const emitted = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    if (indeg[i] === 0) heapPush(i);
  }

  let cursor = 0;
  while (result.length < count) {
    if (heap.length === 0) {
      while (cursor < count && emitted[cursor]) cursor++;
      if (cursor >= count) break;
      heapPush(cursor);
    }
    const next = heapPop();
    if (emitted[next]) continue;
    emitted[next] = 1;
    result.push(items[next].block);
    const neighbors = adj[next];
    for (let k = 0; k < neighbors.length; k++) {
      const target = neighbors[k];
      indeg[target]--;
      if (indeg[target] <= 0 && !emitted[target]) heapPush(target);
    }
  }

  return result;
}

export function pickFromRay(origin, dir, blocks, stepHeight = LAYER_HEIGHT, boardCenter = [0, 0], boardSize = 14) {
  let bestT = Infinity;
  let bestBlock = null;
  let bestPoint = null;

  for (const block of blocks) {
    const [x, y, z] = block.position;
    const [w, d] = dimensions(block);
    const min = [x + INSET, z * stepHeight, y + INSET];
    const max = [x + w - INSET, z * stepHeight + FACE_HEIGHT + STUD_TOP, y + d - INSET];

    let tMin = -Infinity;
    let tMax = Infinity;
    let hit = true;
    for (let axis = 0; axis < 3; axis++) {
      if (Math.abs(dir[axis]) < 1e-8) {
        if (origin[axis] < min[axis] || origin[axis] > max[axis]) {
          hit = false;
          break;
        }
      } else {
        let t1 = (min[axis] - origin[axis]) / dir[axis];
        let t2 = (max[axis] - origin[axis]) / dir[axis];
        if (t1 > t2) [t1, t2] = [t2, t1];
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) {
          hit = false;
          break;
        }
      }
    }
    if (hit && tMax >= 0 && tMin < bestT) {
      const tHit = Math.max(0, tMin);
      bestT = tHit;
      bestBlock = block;
      bestPoint = [
        origin[0] + dir[0] * tHit,
        origin[1] + dir[1] * tHit,
        origin[2] + dir[2] * tHit,
      ];
    }
  }

  if (bestBlock && bestPoint) {
    const [x, y, z] = bestBlock.position;
    const [w, d] = dimensions(bestBlock);
    const column = clamp(Math.floor(bestPoint[0]), x, x + w - 1);
    const row = clamp(Math.floor(bestPoint[2]), y, y + d - 1);
    return { block: bestBlock, position: [column, row, z + 1] };
  }

  if (Math.abs(dir[1]) < 1e-8) return {};
  const groundT = -origin[1] / dir[1];
  if (groundT < 0) return {};
  const gx = origin[0] + dir[0] * groundT;
  const gz = origin[2] + dir[2] * groundT;
  if (Math.abs(gx - boardCenter[0]) >= boardSize / 2 || Math.abs(gz - boardCenter[1]) >= boardSize / 2) {
    return {};
  }
  return { position: [Math.floor(gx), Math.floor(gz), 0] };
}

export function createCanvas2DScene(container, { onPick, onHover, hoverEnabled, initialCamera, diagnostics } = {}) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  container.append(canvas);

  let width = container.clientWidth || 1;
  let height = container.clientHeight || 1;
  let size = 11;
  let azimuth = initialCamera?.azimuth ?? DEFAULT_AZIMUTH;
  let elevation = initialCamera?.elevation ?? DEFAULT_ELEVATION;
  let zoom = clamp(initialCamera?.zoom ?? 1, MIN_ZOOM, MAX_ZOOM);
  let target = initialCamera?.target ? [...initialCamera.target] : [0, 0, 0];

  let currentBlocks = [];
  let currentHighlight = null;
  let currentSpread = 0;
  let displayedSpread = 0;
  let spreadOffset = 0;
  let ghostBlock = null;
  let ghostValid = true;
  let boardSize = 14;
  let boardCenter = [0, 0];
  let animationFrame = 0;
  let motionTimer = 0;
  let isOrbiting = false;
  let dropState = null;
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');

  function currentScale() {
    return (Math.min(width, height) / size) * zoom;
  }

  function resize() {
    width = container.clientWidth || 1;
    height = container.clientHeight || 1;
    const dpr = currentBlocks.length >= 600 ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    diagnostics?.updateViewport?.(width, height);
    render();
  }

  function frame(blocks = []) {
    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;
    for (const block of blocks) {
      const [x, y, z] = block.position;
      const [w, d] = dimensions(block);
      minX = Math.min(minX, x);
      minY = Math.min(minY, 0);
      minZ = Math.min(minZ, y);
      maxX = Math.max(maxX, x + w);
      maxY = Math.max(maxY, (z + 1) * LAYER_HEIGHT);
      maxZ = Math.max(maxZ, y + d);
    }
    if (!blocks.length) {
      minX = -2; minY = 0; minZ = -2;
      maxX = 2; maxY = 1; maxZ = 2;
    }
    const center = [(minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2];
    const extent = Math.hypot(maxX - minX, maxY - minY, maxZ - minZ);
    size = Math.max(10.8, extent * 1.55);
    target = [center[0], center[1] + spreadOffset, center[2]];
    zoom = 1 / (1 + displayedSpread * 0.5);
    boardSize = Math.max(14, Math.ceil(Math.max(maxX - minX, maxZ - minZ)) + 6);
    const originX = Math.floor(center[0] - boardSize / 2);
    const originY = Math.floor(center[2] - boardSize / 2);
    boardCenter = [originX + boardSize / 2, originY + boardSize / 2];
    resize();
  }

  function fillPoly(points, fill, stroke, lineWidth = 0.8) {
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }
  }

  function drawBoard(basis, cx, cy, scale) {
    const half = boardSize / 2;
    const x0 = boardCenter[0] - half;
    const x1 = boardCenter[0] + half;
    const z0 = boardCenter[1] - half;
    const z1 = boardCenter[1] + half;
    const topPts = [
      projectPoint(x0, 0, z0, target, basis, cx, cy, scale),
      projectPoint(x1, 0, z0, target, basis, cx, cy, scale),
      projectPoint(x1, 0, z1, target, basis, cx, cy, scale),
      projectPoint(x0, 0, z1, target, basis, cx, cy, scale),
    ];
    fillPoly(topPts, '#b0c8ba', '#89a396', 1);

    const depthY = -0.26;
    if (basis.view[2] >= 0) {
      fillPoly([
        projectPoint(x0, 0, z1, target, basis, cx, cy, scale),
        projectPoint(x1, 0, z1, target, basis, cx, cy, scale),
        projectPoint(x1, depthY, z1, target, basis, cx, cy, scale),
        projectPoint(x0, depthY, z1, target, basis, cx, cy, scale),
      ], '#89a495', '#769183', 0.8);
    } else {
      fillPoly([
        projectPoint(x0, 0, z0, target, basis, cx, cy, scale),
        projectPoint(x1, 0, z0, target, basis, cx, cy, scale),
        projectPoint(x1, depthY, z0, target, basis, cx, cy, scale),
        projectPoint(x0, depthY, z0, target, basis, cx, cy, scale),
      ], '#89a495', '#769183', 0.8);
    }
    if (basis.view[0] >= 0) {
      fillPoly([
        projectPoint(x1, 0, z0, target, basis, cx, cy, scale),
        projectPoint(x1, 0, z1, target, basis, cx, cy, scale),
        projectPoint(x1, depthY, z1, target, basis, cx, cy, scale),
        projectPoint(x1, depthY, z0, target, basis, cx, cy, scale),
      ], '#9bb5a6', '#769183', 0.8);
    } else {
      fillPoly([
        projectPoint(x0, 0, z0, target, basis, cx, cy, scale),
        projectPoint(x0, 0, z1, target, basis, cx, cy, scale),
        projectPoint(x0, depthY, z1, target, basis, cx, cy, scale),
        projectPoint(x0, depthY, z0, target, basis, cx, cy, scale),
      ], '#9bb5a6', '#769183', 0.8);
    }

    ctx.beginPath();
    for (let i = 0; i <= boardSize; i++) {
      const p1 = projectPoint(x0 + i, 0.001, z0, target, basis, cx, cy, scale);
      const p2 = projectPoint(x0 + i, 0.001, z1, target, basis, cx, cy, scale);
      ctx.moveTo(p1[0], p1[1]);
      ctx.lineTo(p2[0], p2[1]);
      const q1 = projectPoint(x0, 0.001, z0 + i, target, basis, cx, cy, scale);
      const q2 = projectPoint(x1, 0.001, z0 + i, target, basis, cx, cy, scale);
      ctx.moveTo(q1[0], q1[1]);
      ctx.lineTo(q2[0], q2[1]);
    }
    ctx.strokeStyle = 'rgba(135, 159, 148, 0.46)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  function drawStuds(x, y0, z, w, d, profile, rotation, color, basis, cx, cy, scale, simplifiedStuds) {
    if (profile === 'tile') return;
    const topFill = shadeHex(color, 26);
    const sideFill = shadeHex(color, -18);
    const stroke = 'rgba(25,61,56,0.22)';
    const r = 0.24 * scale;
    const h = 0.125 * scale * Math.cos(elevation);

    const drawCellStud = (sx, sz) => {
      const base = projectPoint(sx + 0.5, y0 + FACE_HEIGHT + 0.018, sz + 0.5, target, basis, cx, cy, scale);
      const top = projectPoint(sx + 0.5, y0 + FACE_HEIGHT + 0.135, sz + 0.5, target, basis, cx, cy, scale);
      const ry = Math.max(1.2, r * Math.sin(elevation));
      if (simplifiedStuds) {
        ctx.beginPath();
        ctx.ellipse(top[0], top[1], Math.max(1.5, r), ry, 0, 0, Math.PI * 2);
        ctx.fillStyle = topFill;
        ctx.fill();
        return;
      }
      ctx.fillStyle = sideFill;
      ctx.beginPath();
      ctx.ellipse(base[0], base[1], Math.max(1.5, r), ry, 0, 0, Math.PI);
      ctx.lineTo(top[0] - Math.max(1.5, r), top[1]);
      ctx.ellipse(top[0], top[1], Math.max(1.5, r), ry, 0, Math.PI, Math.PI * 2);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(top[0], top[1], Math.max(1.5, r), ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = topFill;
      ctx.fill();
      if (r > 2.5) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 0.6;
        ctx.stroke();
      }
    };

    if (profile === 'slope') {
      if (rotation === 0) {
        for (let ix = 0; ix < w; ix++) drawCellStud(x + ix, z + d - 1);
      } else if (rotation === 180) {
        for (let ix = 0; ix < w; ix++) drawCellStud(x + ix, z);
      } else if (rotation === 90) {
        for (let iz = 0; iz < d; iz++) drawCellStud(x + w - 1, z + iz);
      } else {
        for (let iz = 0; iz < d; iz++) drawCellStud(x, z + iz);
      }
      return;
    }

    for (let ix = 0; ix < w; ix++) {
      for (let iz = 0; iz < d; iz++) {
        drawCellStud(x + ix, z + iz);
      }
    }
    void h;
  }

  function drawSlopeBlock(block, y0, basis, cx, cy, scale, colors) {
    const [x, z] = block.position;
    const [w, d] = dimensions(block);
    const x0 = x + INSET;
    const x1 = x + w - INSET;
    const z0 = z + INSET;
    const z1 = z + d - INSET;
    const yb = y0 + 0.018;
    const yt = y0 + FACE_HEIGHT + 0.018;
    const yl = y0 + 0.16;

    // Local coordinates before rotation: slope rises from z0 (low=yl) to z1-0.72..z1 (high=yt)
    const rot = block.rotation;
    let ridgePts;
    let rampPts;
    let sideAPts;
    let sideBPts;
    let backPts;

    if (rot === 0) {
      const zr = z + d - 0.72;
      ridgePts = [[x0, yt, zr], [x1, yt, zr], [x1, yt, z1], [x0, yt, z1]];
      rampPts = [[x0, yl, z0], [x1, yl, z0], [x1, yt, zr], [x0, yt, zr]];
      sideAPts = [[x1, yb, z0], [x1, yb, z1], [x1, yt, z1], [x1, yt, zr], [x1, yl, z0]];
      sideBPts = [[x0, yb, z0], [x0, yb, z1], [x0, yt, z1], [x0, yt, zr], [x0, yl, z0]];
      backPts = [[x0, yb, z1], [x1, yb, z1], [x1, yt, z1], [x0, yt, z1]];
    } else if (rot === 180) {
      const zr = z + 0.72;
      ridgePts = [[x0, yt, z0], [x1, yt, z0], [x1, yt, zr], [x0, yt, zr]];
      rampPts = [[x0, yt, zr], [x1, yt, zr], [x1, yl, z1], [x0, yl, z1]];
      sideAPts = [[x1, yb, z0], [x1, yb, z1], [x1, yl, z1], [x1, yt, zr], [x1, yt, z0]];
      sideBPts = [[x0, yb, z0], [x0, yb, z1], [x0, yl, z1], [x0, yt, zr], [x0, yt, z0]];
      backPts = [[x0, yb, z0], [x1, yb, z0], [x1, yt, z0], [x0, yt, z0]];
    } else if (rot === 90) {
      const xr = x + w - 0.72;
      ridgePts = [[xr, yt, z0], [x1, yt, z0], [x1, yt, z1], [xr, yt, z1]];
      rampPts = [[x0, yl, z0], [xr, yt, z0], [xr, yt, z1], [x0, yl, z1]];
      sideAPts = [[x0, yb, z1], [x1, yb, z1], [x1, yt, z1], [xr, yt, z1], [x0, yl, z1]];
      sideBPts = [[x0, yb, z0], [x1, yb, z0], [x1, yt, z0], [xr, yt, z0], [x0, yl, z0]];
      backPts = [[x1, yb, z0], [x1, yb, z1], [x1, yt, z1], [x1, yt, z0]];
    } else {
      const xr = x + 0.72;
      ridgePts = [[x0, yt, z0], [xr, yt, z0], [xr, yt, z1], [x0, yt, z1]];
      rampPts = [[xr, yt, z0], [x1, yl, z0], [x1, yl, z1], [xr, yt, z1]];
      sideAPts = [[x0, yb, z1], [x1, yb, z1], [x1, yl, z1], [xr, yt, z1], [x0, yt, z1]];
      sideBPts = [[x0, yb, z0], [x1, yb, z0], [x1, yl, z0], [xr, yt, z0], [x0, yt, z0]];
      backPts = [[x0, yb, z0], [x0, yb, z1], [x0, yt, z1], [x0, yt, z0]];
    }

    const proj = arr => arr.map(([px, py, pz]) => projectPoint(px, py, pz, target, basis, cx, cy, scale));
    if (rot === 0 || rot === 180) {
      fillPoly(proj(basis.view[0] >= 0 ? sideAPts : sideBPts), colors.xSide, colors.stroke);
      if ((rot === 0 && basis.view[2] >= 0) || (rot === 180 && basis.view[2] < 0)) {
        fillPoly(proj(backPts), colors.zSide, colors.stroke);
      }
    } else {
      fillPoly(proj(basis.view[2] >= 0 ? sideAPts : sideBPts), colors.zSide, colors.stroke);
      if ((rot === 90 && basis.view[0] >= 0) || (rot === 270 && basis.view[0] < 0)) {
        fillPoly(proj(backPts), colors.xSide, colors.stroke);
      }
    }
    fillPoly(proj(rampPts), colors.ramp, colors.stroke);
    fillPoly(proj(ridgePts), colors.top, colors.stroke);
  }

  function drawRoundBlock(block, y0, basis, cx, cy, scale, colors) {
    const [x, z] = block.position;
    const [w, d] = dimensions(block);
    const yb = y0 + 0.018;
    const yt = y0 + FACE_HEIGHT + 0.018;
    if (w === 1 && d === 1) {
      const rx = (0.5 - INSET) * scale;
      const ry = Math.max(2, rx * Math.sin(elevation));
      const base = projectPoint(x + 0.5, yb, z + 0.5, target, basis, cx, cy, scale);
      const top = projectPoint(x + 0.5, yt, z + 0.5, target, basis, cx, cy, scale);
      ctx.fillStyle = colors.zSide;
      ctx.beginPath();
      ctx.ellipse(base[0], base[1], rx, ry, 0, 0, Math.PI);
      ctx.lineTo(top[0] - rx, top[1]);
      ctx.ellipse(top[0], top[1], rx, ry, 0, Math.PI, Math.PI * 2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = colors.stroke;
      ctx.lineWidth = 0.8;
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(top[0], top[1], rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = colors.top;
      ctx.fill();
      ctx.stroke();
      return;
    }

    // Approximate rounded 1x2 / 2x2 polygon in XZ plane (12-gon perimeter)
    const x0 = x + INSET;
    const x1 = x + w - INSET;
    const z0 = z + INSET;
    const z1 = z + d - INSET;
    const radius = Math.min(w, d) / 2 - INSET;
    const corners = [
      [x1 - radius, z0 + radius, -Math.PI / 2, 0],
      [x1 - radius, z1 - radius, 0, Math.PI / 2],
      [x0 + radius, z1 - radius, Math.PI / 2, Math.PI],
      [x0 + radius, z0 + radius, Math.PI, (3 * Math.PI) / 2],
    ];
    const ring = [];
    for (const [ccx, ccz, a0, a1] of corners) {
      for (let s = 0; s <= 3; s++) {
        const a = a0 + ((a1 - a0) * s) / 3;
        ring.push([ccx + Math.cos(a) * radius, ccz + Math.sin(a) * radius]);
      }
    }
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      const nx = b[1] - a[1];
      const nz = -(b[0] - a[0]);
      if (nx * basis.view[0] + nz * basis.view[2] > 0) {
        const quad = [
          projectPoint(a[0], yb, a[1], target, basis, cx, cy, scale),
          projectPoint(b[0], yb, b[1], target, basis, cx, cy, scale),
          projectPoint(b[0], yt, b[1], target, basis, cx, cy, scale),
          projectPoint(a[0], yt, a[1], target, basis, cx, cy, scale),
        ];
        fillPoly(quad, Math.abs(nx) > Math.abs(nz) ? colors.xSide : colors.zSide, null);
      }
    }
    fillPoly(
      ring.map(([px, pz]) => projectPoint(px, yt, pz, target, basis, cx, cy, scale)),
      colors.top,
      colors.stroke,
    );
  }

  function drawBoxBlock(block, y0, basis, cx, cy, scale, colors) {
    const [x, z] = block.position;
    const [w, d] = dimensions(block);
    const x0 = x + INSET;
    const x1 = x + w - INSET;
    const z0 = z + INSET;
    const z1 = z + d - INSET;
    const yb = y0 + 0.018;
    const yt = y0 + FACE_HEIGHT + 0.018;

    const p00t = projectPoint(x0, yt, z0, target, basis, cx, cy, scale);
    const p10t = projectPoint(x1, yt, z0, target, basis, cx, cy, scale);
    const p11t = projectPoint(x1, yt, z1, target, basis, cx, cy, scale);
    const p01t = projectPoint(x0, yt, z1, target, basis, cx, cy, scale);

    if (basis.view[0] >= 0) {
      fillPoly([
        p10t, p11t,
        projectPoint(x1, yb, z1, target, basis, cx, cy, scale),
        projectPoint(x1, yb, z0, target, basis, cx, cy, scale),
      ], colors.xSide, colors.stroke);
    } else {
      fillPoly([
        p00t, p01t,
        projectPoint(x0, yb, z1, target, basis, cx, cy, scale),
        projectPoint(x0, yb, z0, target, basis, cx, cy, scale),
      ], colors.xSide, colors.stroke);
    }

    if (basis.view[2] >= 0) {
      fillPoly([
        p01t, p11t,
        projectPoint(x1, yb, z1, target, basis, cx, cy, scale),
        projectPoint(x0, yb, z1, target, basis, cx, cy, scale),
      ], colors.zSide, colors.stroke);
    } else {
      fillPoly([
        p00t, p10t,
        projectPoint(x1, yb, z0, target, basis, cx, cy, scale),
        projectPoint(x0, yb, z0, target, basis, cx, cy, scale),
      ], colors.zSide, colors.stroke);
    }

    fillPoly([p00t, p10t, p11t, p01t], colors.top, colors.stroke);
  }

  function drawOutline(block, y0, basis, cx, cy, scale) {
    const [x, z] = block.position;
    const [w, d] = dimensions(block);
    const pad = 0.015;
    const x0 = x - pad;
    const x1 = x + w + pad;
    const z0 = z - pad;
    const z1 = z + d + pad;
    const yb = y0 - 0.005;
    const yt = y0 + 0.785;
    const b = [
      projectPoint(x0, yb, z0, target, basis, cx, cy, scale),
      projectPoint(x1, yb, z0, target, basis, cx, cy, scale),
      projectPoint(x1, yb, z1, target, basis, cx, cy, scale),
      projectPoint(x0, yb, z1, target, basis, cx, cy, scale),
    ];
    const t = [
      projectPoint(x0, yt, z0, target, basis, cx, cy, scale),
      projectPoint(x1, yt, z0, target, basis, cx, cy, scale),
      projectPoint(x1, yt, z1, target, basis, cx, cy, scale),
      projectPoint(x0, yt, z1, target, basis, cx, cy, scale),
    ];
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const next = (i + 1) % 4;
      ctx.moveTo(b[i][0], b[i][1]);
      ctx.lineTo(b[next][0], b[next][1]);
      ctx.moveTo(t[i][0], t[i][1]);
      ctx.lineTo(t[next][0], t[next][1]);
      ctx.moveTo(b[i][0], b[i][1]);
      ctx.lineTo(t[i][0], t[i][1]);
    }
    ctx.strokeStyle = '#ffe265';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  function drawBlock(block, liftY, stepHeight, basis, cx, cy, scale, simplifyStuds, alpha = 1) {
    const [x, z, layerZ] = block.position;
    const [w, d] = dimensions(block);
    const y0 = layerZ * stepHeight + liftY;
    const profile = partGroup(block.type);
    const colors = {
      top: shadeHex(block.color, 14),
      ramp: shadeHex(block.color, 4),
      xSide: shadeHex(block.color, -14),
      zSide: shadeHex(block.color, -28),
      stroke: 'rgba(25,61,56,0.22)',
    };
    if (alpha < 1) ctx.globalAlpha = alpha;
    if (profile === 'slope') drawSlopeBlock(block, y0, basis, cx, cy, scale, colors);
    else if (profile === 'round') drawRoundBlock(block, y0, basis, cx, cy, scale, colors);
    else drawBoxBlock(block, y0, basis, cx, cy, scale, colors);

    if (!isOrbiting || currentBlocks.length < 400) {
      drawStuds(x, y0, z, w, d, profile, block.rotation, block.color, basis, cx, cy, scale, simplifyStuds);
    }
    if (alpha < 1) ctx.globalAlpha = 1;
  }

  function render() {
    const t0 = performance.now();
    ctx.clearRect(0, 0, width, height);
    const basis = computeCameraBasis(azimuth, elevation);
    const cx = width / 2;
    const cy = height / 2;
    const scale = currentScale();
    const stepHeight = LAYER_HEIGHT * (1 + currentSpread * 1.5);

    drawBoard(basis, cx, cy, scale);

    const liftedId = dropState?.id ?? null;
    const liftY = dropState?.lift ?? 0;
    const sorted = sortBlocksForView(currentBlocks, basis.view, stepHeight, liftedId, liftY);
    const simplifyStuds = currentBlocks.length >= 450;

    for (const block of sorted) {
      const yLift = block.id === liftedId ? liftY : 0;
      drawBlock(block, yLift, stepHeight, basis, cx, cy, scale, simplifyStuds);
      if (block.id === currentHighlight) {
        drawOutline(block, block.position[2] * stepHeight + yLift, basis, cx, cy, scale);
      }
    }

    if (ghostBlock) {
      const colored = { ...ghostBlock, color: ghostValid ? ghostBlock.color : '#D22C55' };
      drawBlock(colored, 0, LAYER_HEIGHT, basis, cx, cy, scale, true, 0.45);
    }

    diagnostics?.updateFrame?.(performance.now() - t0);
  }

  function show(blocks, highlight, animate, spread = 0) {
    currentBlocks = blocks;
    currentHighlight = highlight;
    currentSpread = spread;
    diagnostics?.updatePieceCount?.(blocks.length);

    const tallest = spread ? blocks.reduce((heightMax, block) => Math.max(heightMax, block.position[2]), 0) : 0;
    const nextOffset = spread * tallest * LAYER_HEIGHT * 0.75;
    if (spread !== displayedSpread || nextOffset !== spreadOffset) {
      target[1] += nextOffset - spreadOffset;
      zoom = clamp((zoom * (1 + displayedSpread * 0.5)) / (1 + spread * 0.5), MIN_ZOOM, MAX_ZOOM);
      displayedSpread = spread;
      spreadOffset = nextOffset;
    }

    cancelAnimationFrame(animationFrame);
    dropState = null;
    ghostBlock = null;

    const targetBlock = highlight ? blocks.find(block => block.id === highlight) : null;
    if (!targetBlock || !animate || reducedMotion?.matches) {
      render();
      return;
    }

    const start = performance.now();
    function stepDrop(now) {
      const progress = Math.min(1, (now - start) / 300);
      dropState = { id: targetBlock.id, lift: 1.45 * (1 - progress) ** 2 };
      render();
      if (progress < 1) {
        animationFrame = requestAnimationFrame(stepDrop);
      } else {
        dropState = null;
      }
    }
    animationFrame = requestAnimationFrame(stepDrop);
  }

  function preview(block, valid = true) {
    ghostBlock = block;
    ghostValid = valid;
    render();
  }

  function pick(event) {
    const rect = canvas.getBoundingClientRect();
    const sx = event.clientX - rect.left;
    const sy = event.clientY - rect.top;
    const scale = currentScale();
    const dx = (sx - width / 2) / scale;
    const dy = -(sy - height / 2) / scale;
    const basis = computeCameraBasis(azimuth, elevation);
    const origin = [
      target[0] + basis.right[0] * dx + basis.up[0] * dy + basis.view[0] * 160,
      target[1] + basis.right[1] * dx + basis.up[1] * dy + basis.view[1] * 160,
      target[2] + basis.right[2] * dx + basis.up[2] * dy + basis.view[2] * 160,
    ];
    const dir = [-basis.view[0], -basis.view[1], -basis.view[2]];
    const stepHeight = LAYER_HEIGHT * (1 + currentSpread * 1.5);
    return pickFromRay(origin, dir, currentBlocks, stepHeight, boardCenter, boardSize);
  }

  function bumpMotion() {
    isOrbiting = true;
    clearTimeout(motionTimer);
    motionTimer = setTimeout(() => {
      isOrbiting = false;
      render();
    }, 180);
  }

  const pointers = new Map();
  let drag = null;
  let pinchStart = null;

  const onPointerDown = event => {
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, button: event.button });
    if (pointers.size === 2) {
      drag = null;
      const [a, b] = [...pointers.values()];
      pinchStart = {
        dist: Math.hypot(b.x - a.x, b.y - a.y) || 1,
        zoom,
        midX: (a.x + b.x) / 2,
        midY: (a.y + b.y) / 2,
      };
      return;
    }
    if (event.isPrimary && (event.button === 0 || event.button === 2)) {
      drag = {
        id: event.pointerId,
        button: event.button,
        startX: event.clientX,
        startY: event.clientY,
        lastX: event.clientX,
        lastY: event.clientY,
        moved: false,
      };
    }
    preview(null);
  };

  const onPointerMove = event => {
    if (pointers.has(event.pointerId)) {
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, button: pointers.get(event.pointerId).button });
    }
    if (pointers.size === 2 && pinchStart) {
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2;
      zoom = clamp(pinchStart.zoom * (dist / pinchStart.dist), MIN_ZOOM, MAX_ZOOM);
      const scale = currentScale();
      const basis = computeCameraBasis(azimuth, elevation);
      const dx = (midX - pinchStart.midX) / scale;
      const dy = (midY - pinchStart.midY) / scale;
      target[0] -= basis.right[0] * dx - basis.up[0] * dy;
      target[1] -= basis.right[1] * dx - basis.up[1] * dy;
      target[2] -= basis.right[2] * dx - basis.up[2] * dy;
      pinchStart.midX = midX;
      pinchStart.midY = midY;
      bumpMotion();
      render();
      return;
    }
    if (drag?.id === event.pointerId) {
      if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 5) drag.moved = true;
      if (drag.moved) {
        const dx = event.clientX - drag.lastX;
        const dy = event.clientY - drag.lastY;
        if (drag.button === 2) {
          const scale = currentScale();
          const basis = computeCameraBasis(azimuth, elevation);
          target[0] -= (basis.right[0] * dx - basis.up[0] * dy) / scale;
          target[1] -= (basis.right[1] * dx - basis.up[1] * dy) / scale;
          target[2] -= (basis.right[2] * dx - basis.up[2] * dy) / scale;
        } else {
          azimuth -= (dx / Math.max(width, 200)) * Math.PI * 1.4;
          elevation = clamp(elevation + (dy / Math.max(height, 200)) * Math.PI * 1.1, MIN_ELEVATION, MAX_ELEVATION);
        }
        bumpMotion();
        render();
      }
      drag.lastX = event.clientX;
      drag.lastY = event.clientY;
      return;
    }
    if (!drag && !pointers.size && hoverEnabled?.() && event.pointerType !== 'touch') {
      onHover?.(pick(event));
    }
  };

  const onPointerUp = event => {
    pointers.delete(event.pointerId);
    if (pointers.size < 2) pinchStart = null;
    if (drag?.id !== event.pointerId) return;
    if (!drag.moved && drag.button === 0) onPick?.(pick(event));
    drag = null;
  };

  const onPointerCancel = event => {
    pointers.delete(event.pointerId);
    if (pointers.size < 2) pinchStart = null;
    if (drag?.id === event.pointerId) drag = null;
  };

  const onPointerLeave = () => {
    preview(null);
  };

  const onWheel = event => {
    event.preventDefault();
    const factor = event.deltaY < 0 ? 1.1 : 0.9;
    zoom = clamp(zoom * factor, MIN_ZOOM, MAX_ZOOM);
    bumpMotion();
    render();
  };

  const onContextMenu = event => event.preventDefault();

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerCancel);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextmenu', onContextMenu);

  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
  observer?.observe(container);
  frame();

  return {
    show,
    preview,
    frame,
    capture() {
      render();
      const image = document.createElement('canvas');
      image.width = 240;
      image.height = 132;
      const imageCtx = image.getContext('2d');
      imageCtx.fillStyle = '#e7efe0';
      imageCtx.fillRect(0, 0, image.width, image.height);
      const scale = Math.min(image.width / canvas.width, image.height / canvas.height);
      const drawW = canvas.width * scale;
      const drawH = canvas.height * scale;
      imageCtx.drawImage(canvas, (image.width - drawW) / 2, (image.height - drawH) / 2, drawW, drawH);
      return image.toDataURL('image/webp', 0.66);
    },
    dispose() {
      cancelAnimationFrame(animationFrame);
      clearTimeout(motionTimer);
      observer?.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerCancel);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onContextMenu);
      canvas.remove();
    },
    zoom(factor) {
      zoom = clamp(zoom * factor, MIN_ZOOM, MAX_ZOOM);
      render();
    },
    orbit(direction) {
      azimuth += direction * (Math.PI / 6);
      render();
    },
    getCameraState() {
      return { azimuth, elevation, zoom, target: [...target] };
    },
    applyCameraState(state) {
      if (!state) return;
      if (Number.isFinite(state.azimuth)) azimuth = state.azimuth;
      if (Number.isFinite(state.elevation)) elevation = clamp(state.elevation, MIN_ELEVATION, MAX_ELEVATION);
      if (Number.isFinite(state.zoom)) zoom = clamp(state.zoom, MIN_ZOOM, MAX_ZOOM);
      if (Array.isArray(state.target) && state.target.length === 3) target = [...state.target];
      render();
    },
  };
}
