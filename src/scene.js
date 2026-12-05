import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { dimensions, parts, partGroup } from './model.js';

const layer = 0.68;
const faceHeight = 0.63;
const viewDirection = new THREE.Vector3(8, 7, 11).normalize();

export function createScene(container, { onPick, onHover, hoverEnabled }) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.domElement.setAttribute('aria-hidden', 'true');
  container.append(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-8, 8, 8, -8, 0.1, 400);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.minPolarAngle = 0.08;
  controls.maxPolarAngle = Math.PI / 2 - 0.02;
  controls.minZoom = 0.35;
  controls.maxZoom = 4;
  controls.mouseButtons.RIGHT = THREE.MOUSE.PAN;
  controls.enableDamping = false;

  scene.add(new THREE.HemisphereLight(0xfffcf0, 0x8ba5a0, 2.25));
  const light = new THREE.DirectionalLight(0xfff5db, 2.5);
  light.castShadow = true;
  light.shadow.mapSize.set(1024, 1024);
  light.shadow.camera.near = 1;
  light.shadow.camera.far = 100;
  light.shadow.normalBias = 0.045;
  scene.add(light, light.target);

  const board = new THREE.Mesh(new THREE.BoxGeometry(1, .26, 1),
    new THREE.MeshStandardMaterial({ color: 0xb0c8ba, roughness: .88 }));
  board.receiveShadow = true;
  board.position.y = -.131;
  scene.add(board);

  const bricks = new THREE.Group();
  scene.add(bricks);
  const geometryCache = new Map();
  const brickMaterial = new THREE.MeshStandardMaterial({ roughness: .42 });
  const ghostMaterial = new THREE.MeshStandardMaterial({
    transparent: true, opacity: .43, depthWrite: false, roughness: .65,
  });
  const ghost = new THREE.Mesh(undefined, ghostMaterial);
  ghost.visible = false;
  ghost.renderOrder = 2;
  scene.add(ghost);
  const outline = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
    new THREE.LineBasicMaterial({ color: 0xffe265, depthTest: false }),
  );
  outline.renderOrder = 3;
  outline.visible = false;
  scene.add(outline);

  const matrix = new THREE.Matrix4();
  const ray = new THREE.Raycaster();
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const pointer = new THREE.Vector2();
  let grid;
  let size = 11;
  let animationFrame;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  let simplified = false;
  let displayedSpread = 0;
  let spreadOffset = 0;
  function blockBody(width, depth, profile) {
    const inset = .027;
    if (profile === 'slope') {
      const side = new THREE.Shape();
      side.moveTo(inset, .018);
      side.lineTo(depth - inset, .018);
      side.lineTo(depth - inset, faceHeight + .018);
      side.lineTo(depth - .72, faceHeight + .018);
      side.lineTo(inset, .16);
      side.closePath();
      const body = new THREE.ExtrudeGeometry(side, { depth: width - 2 * inset, bevelEnabled: false });
      body.rotateY(-Math.PI / 2).translate(width - inset, 0, 0);
      return body;
    }
    if (profile === 'round') {
      const right = width - inset;
      const back = depth - inset;
      const radius = Math.min(width, depth) / 2 - inset;
      const footprint = new THREE.Shape();
      footprint.moveTo(inset + radius, inset);
      footprint.lineTo(right - radius, inset);
      footprint.quadraticCurveTo(right, inset, right, inset + radius);
      footprint.lineTo(right, back - radius);
      footprint.quadraticCurveTo(right, back, right - radius, back);
      footprint.lineTo(inset + radius, back);
      footprint.quadraticCurveTo(inset, back, inset, back - radius);
      footprint.lineTo(inset, inset + radius);
      footprint.quadraticCurveTo(inset, inset, inset + radius, inset);
      const body = new THREE.ExtrudeGeometry(footprint, { depth: faceHeight, bevelEnabled: false, curveSegments: simplified ? 3 : 12 });
      body.rotateX(Math.PI / 2).translate(0, faceHeight + .018, 0);
      return body;
    }
    if (simplified) {
      const box = new THREE.BoxGeometry(width - 2 * inset, faceHeight, depth - 2 * inset);
      const body = box.toNonIndexed();
      box.dispose();
      return body.translate(width / 2, faceHeight / 2 + .018, depth / 2);
    }
    return new RoundedBoxGeometry(width - 2 * inset, faceHeight, depth - 2 * inset, 2, .065)
      .translate(width / 2, faceHeight / 2 + .018, depth / 2);
  }

  function geometry({ type, rotation }, cameraMoving = false) {
    const profile = partGroup(type);
    // Only slopes have a front and back. Symmetric profiles can share a mesh at the same dimensions.
    const directional = profile === 'slope';
    const { width, depth } = parts[type];
    const [w, d] = directional ? [width, depth] : dimensions({ type, rotation });
    const key = (cameraMoving ? "orbit/" : "") + (simplified ? "low/" : "full/") + (directional ? `${type}/${rotation}` : `${profile}/${w}x${d}`);
    if (geometryCache.has(key)) return geometryCache.get(key);
    const shapes = [blockBody(w, d, profile)];
    if (profile !== 'tile' && !cameraMoving) {
      for (let x = 0; x < w; x++) {
        for (let y = directional ? d - 1 : 0; y < d; y++) {
          const stud = new THREE.CylinderGeometry(.238, .255, .128, simplified ? 8 : 20);
          stud.translate(x + .5, faceHeight + .075, y + .5);
          shapes.push(stud.toNonIndexed());
          stud.dispose();
        }
      }
    }
    const merged = mergeGeometries(shapes);
    shapes.forEach(shape => shape.dispose());
    if (directional && rotation !== 0) {
      const offsets = { 90: [0, width], 180: [width, depth], 270: [depth, 0] };
      const [x, z] = offsets[rotation];
      merged.rotateY(THREE.MathUtils.degToRad(rotation)).translate(x, 0, z);
    }
    geometryCache.set(key, merged);
    return merged;
  }

  function render() {
    renderer.render(scene, camera);
  }

  function resize() {
    const width = container.clientWidth || 1;
    const height = container.clientHeight || 1;
    const pixelsPerUnit = Math.min(width, height) / size;
    camera.left = -width / pixelsPerUnit / 2;
    camera.right = -camera.left;
    camera.top = height / pixelsPerUnit / 2;
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    render();
  }

  function frame(blocks = []) {
    const bounds = new THREE.Box3();
    for (const block of blocks) {
      const [x, y, z] = block.position;
      const [w, d] = dimensions(block);
      bounds.expandByPoint(new THREE.Vector3(x, 0, y));
      bounds.expandByPoint(new THREE.Vector3(x + w, (z + 1) * layer, y + d));
    }
    if (bounds.isEmpty()) bounds.set(new THREE.Vector3(-2, 0, -2), new THREE.Vector3(2, 1, 2));
    const center = bounds.getCenter(new THREE.Vector3());
    const extent = bounds.getSize(new THREE.Vector3()).length();
    size = Math.max(10.8, extent * 1.55);
    controls.target.copy(center);
    controls.target.y += spreadOffset;
    camera.position.copy(controls.target).addScaledVector(viewDirection, 160);
    camera.zoom = 1 / (1 + displayedSpread * .5);
    controls.update();
    const boardSize = Math.max(14, Math.ceil(Math.max(bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z)) + 6);
    const originX = Math.floor(center.x - boardSize / 2);
    const originY = Math.floor(center.z - boardSize / 2);
    const boardX = originX + boardSize / 2;
    const boardY = originY + boardSize / 2;
    board.scale.set(boardSize, 1, boardSize);
    board.position.set(boardX, -.131, boardY);
    if (grid) {
      scene.remove(grid);
      grid.geometry.dispose();
      grid.material.dispose();
    }
    grid = new THREE.GridHelper(boardSize, boardSize, 0x879f94, 0x879f94);
    grid.material.transparent = true;
    grid.material.opacity = .46;
    grid.position.set(boardX, .001, boardY);
    scene.add(grid);
    const span = Math.max(12, extent + 2);
    light.target.position.copy(center);
    light.position.copy(center).add(new THREE.Vector3(-8, 20, 9));
    Object.assign(light.shadow.camera, { left: -span, right: span, top: span, bottom: -span });
    light.shadow.camera.updateProjectionMatrix();
    resize();
  }

  const pool = new Map();
  let motionTimer;
  function settleCamera() {
    for (const [shape, mesh] of pool) mesh.geometry = shape;
    render();
  }
  function movingCamera() {
    if (!simplified) return;
    for (const mesh of pool.values()) {
      if (mesh.count) mesh.geometry = geometry(mesh.userData.blocks[0], true);
    }
    clearTimeout(motionTimer);
    motionTimer = setTimeout(settleCamera, 180);
  }
  function show(blocks, highlight, animate, spread = 0) {
    clearTimeout(motionTimer);
    if (simplified !== (blocks.length >= 600)) {
      simplified = blocks.length >= 600;
      renderer.shadowMap.enabled = !simplified;
      renderer.setPixelRatio(simplified ? 1 : Math.min(devicePixelRatio, 2));
    }
    const tallest = spread ? blocks.reduce((height, block) => Math.max(height, block.position[2]), 0) : 0;
    const nextOffset = spread * tallest * layer * .75;
    if (spread !== displayedSpread || nextOffset !== spreadOffset) {
      controls.target.y += nextOffset - spreadOffset;
      camera.position.y += nextOffset - spreadOffset;
      camera.zoom *= (1 + displayedSpread * .5) / (1 + spread * .5);
      camera.updateProjectionMatrix();
      displayedSpread = spread;
      spreadOffset = nextOffset;
    }
    const stepHeight = layer * (1 + spread * 1.5);
    cancelAnimationFrame(animationFrame);
    let moving;
    for (const mesh of pool.values()) mesh.count = 0;
    const batches = new Map();
    for (const block of blocks) {
      const shape = geometry(block);
      if (!batches.has(shape)) batches.set(shape, []);
      batches.get(shape).push(block);
    }
    for (const [shape, members] of batches) {
      let mesh = pool.get(shape);
      if (!mesh || mesh.instanceMatrix.count < members.length) {
        if (mesh) { bricks.remove(mesh); mesh.dispose(); }
        mesh = new THREE.InstancedMesh(shape, brickMaterial, 2 ** Math.ceil(Math.log2(members.length)));
        pool.set(shape, mesh);
        bricks.add(mesh);
      }
      mesh.geometry = shape;
      mesh.count = members.length;
      mesh.userData.blocks = members;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      members.forEach((block, index) => {
        const [x, y, z] = block.position;
        mesh.setMatrixAt(index, matrix.makeTranslation(x, z * stepHeight, y));
        mesh.setColorAt(index, new THREE.Color(block.color));
        if (block.id === highlight && animate && !reducedMotion.matches) moving = { mesh, index };
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
    const activeHighlight = blocks.find(block => block.id === highlight);
    outline.visible = Boolean(activeHighlight);
    if (activeHighlight) {
      const [x, y, z] = activeHighlight.position;
      const [w, d] = dimensions(activeHighlight);
      outline.position.set(x + w / 2, z * stepHeight + .39, y + d / 2);
      outline.scale.set(w + .03, .79, d + .03);
    }
    ghost.visible = false;
    if (!moving) {
      render();
      return;
    }
    const [x, y, z] = activeHighlight.position;
    const base = z * stepHeight;
    const start = performance.now();
    const { mesh, index } = moving;
    function drop(now) {
      const progress = Math.min(1, (now - start) / 300);
      const lift = 1.45 * (1 - progress) ** 2;
      mesh.setMatrixAt(index, matrix.makeTranslation(x, base + lift, y));
      mesh.instanceMatrix.needsUpdate = true;
      outline.position.y = base + .39 + lift;
      render();
      if (progress < 1) animationFrame = requestAnimationFrame(drop);
    }
    animationFrame = requestAnimationFrame(drop);
  }

  function preview(block, valid) {
    ghost.visible = Boolean(block);
    if (block) {
      ghost.geometry = geometry(block);
      ghost.position.set(block.position[0], block.position[2] * layer, block.position[1]);
      ghostMaterial.color.set(valid ? block.color : '#D22C55');
    }
    render();
  }

  function pick(event) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(2 * (event.clientX - rect.left) / rect.width - 1,
      1 - 2 * (event.clientY - rect.top) / rect.height);
    ray.setFromCamera(pointer, camera);
    scene.updateMatrixWorld();
    const hit = ray.intersectObjects(bricks.children)[0];
    if (hit) {
      const block = hit.object.userData.blocks[hit.instanceId];
      const [x, y, z] = block.position;
      const [w, d] = dimensions(block);
      const column = THREE.MathUtils.clamp(Math.floor(hit.point.x), x, x + w - 1);
      const row = THREE.MathUtils.clamp(Math.floor(hit.point.z), y, y + d - 1);
      return { block, position: [column, row, z + 1] };
    }
    const point = ray.ray.intersectPlane(ground, new THREE.Vector3());
    if (!point || Math.abs(point.x - board.position.x) >= board.scale.x / 2 ||
        Math.abs(point.z - board.position.z) >= board.scale.z / 2) return {};
    return { position: [Math.floor(point.x), Math.floor(point.z), 0] };
  }

  let drag;
  const canvas = renderer.domElement;
  canvas.addEventListener('pointerdown', event => {
    if (drag) drag.moved = true;
    else if (event.isPrimary && event.button === 0) drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    preview(null);
  });
  canvas.addEventListener('pointermove', event => {
    if (drag?.id === event.pointerId && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 5) drag.moved = true;
    if (!drag && hoverEnabled() && event.pointerType !== 'touch') onHover(pick(event));
  });
  canvas.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId) return;
    if (!drag.moved) onPick(pick(event));
    drag = null;
  });
  canvas.addEventListener('pointercancel', () => { drag = null; });
  canvas.addEventListener('pointerleave', () => { preview(null); });
  controls.addEventListener('change', () => { movingCamera(); render(); });
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    container.dispatchEvent(new Event('scene-unavailable'));
  });
  canvas.addEventListener('webglcontextrestored', () => {
    render();
    container.dispatchEvent(new Event('scene-restored'));
  });
  frame();
  return {
    show, preview, frame,
    capture() {
      render();
      const image = document.createElement('canvas');
      image.width = 240;
      image.height = 132;
      const context = image.getContext('2d');
      context.fillStyle = '#e7efe0';
      context.fillRect(0, 0, image.width, image.height);
      const scale = Math.min(image.width / canvas.width, image.height / canvas.height);
      const width = canvas.width * scale, height = canvas.height * scale;
      context.drawImage(canvas, (image.width-width)/2, (image.height-height)/2, width, height);
      return image.toDataURL('image/webp', .66);
    },
    dispose() {
      cancelAnimationFrame(animationFrame);
      clearTimeout(motionTimer);
      observer.disconnect();
      controls.dispose();
      for (const mesh of bricks.children) mesh.dispose();
      for (const shape of geometryCache.values()) shape.dispose();
      board.geometry.dispose();
      board.material.dispose();
      outline.geometry.dispose();
      outline.material.dispose();
      brickMaterial.dispose();
      ghostMaterial.dispose();
      grid.geometry.dispose();
      grid.material.dispose();
      light.shadow.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
    zoom(factor) {
      camera.zoom = THREE.MathUtils.clamp(camera.zoom * factor, controls.minZoom, controls.maxZoom);
      camera.updateProjectionMatrix();
      render();
    },
    orbit(direction) {
      const offset = camera.position.clone().sub(controls.target);
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), direction * Math.PI / 6);
      camera.position.copy(controls.target).add(offset);
      controls.update();
    },
  };
}
