import { readLibrary, saveWork, snapshot, syncLibrary, currentSyncCode } from './library.js';
import { assetBase } from './asset-base.js';
import { buildGuide, canPlace, emptyModel, inspect, inventory, layerStops, maxBlocks, partGroup, partGroups, partLabel, parts, readModel } from './model.js';
import { ACTIVE_MODE_LABELS, createSceneController } from './scene-controller.js';
import { whales, challenge } from './voyage.js';
import { records, buildGallery } from './gallery.js';

export function mountStudio() {
  const $ = id => document.getElementById(id);
  const events = new AbortController();
  const savedKey = 'nanostudio-v1';
  const palette = [
    ['ミント', '#53B9A3'], ['レモン', '#F4C04D'], ['サンゴ', '#E87857'], ['空', '#5A91DD'],
    ['すみれ', '#9A76CF'], ['若草', '#78A64D'], ['ピンク', '#E98FB0'], ['ココア', '#8B563D'],
    ['クリーム', '#F4F1E6'], ['夜空', '#323C52'],
  ];
  const movement = [
    ['← 左', [-1, 0, 0]], ['奥', [0, -1, 0]], ['↑ 上', [0, 0, 1]],
    ['右 →', [1, 0, 0]], ['手前', [0, 1, 0]], ['↓ 下', [0, 0, -1]],
  ];
  const hints = {
    add: 'ボードかピースの上をクリック。',
    select: 'ピースをクリックして色や形を変えよう。',
    erase: 'クリックしたピースを取り除くよ。',
  };

  let model = emptyModel('新しい作品');
  let latestGuide = buildGuide(model);
  let mode = 'edit';
  let tool = 'add';
  let selected = null;
  let part = 'brick_2x2';
  let group = 'brick';
  let granularity = 'piece';
  let color = palette[0][1];
  let rotation = 0;
  let step = 0;
  let sampleId;
  let preview;
  let activeWork;
  let syncTimer;
  const shownModel = () => preview?.model ?? model;
  let spread = 0;
  let pickerSource;
  let scene;
  let renderState = { requestedMode: 'auto', activeMode: 'standard-3d', reason: '' };
  let ready = false;
  let importRequest = 0;
  let storageAvailable = true;
  let request = 0;
  let playback;
  const past = [];
  const future = [];

  function button(text, onClick) {
    const element = document.createElement('button');
    element.type = 'button';
    element.textContent = text;
    element.addEventListener('click', onClick);
    return element;
  }

  function announce(message = '') {
    $('announcement').textContent = message;
  }

  function save() {
    try {
      localStorage.setItem(savedKey, JSON.stringify({ ...model, sampleId, workId: activeWork, mode, step, granularity }));
      if (activeWork && !preview) persistWork(activeWork);
    } catch {
      storageAvailable = false;
    }
  }

  function scheduleSync() {
    clearTimeout(syncTimer);
    if (currentSyncCode()) {
      syncTimer = setTimeout(() => syncLibrary().catch(() => announce('端末に保存しました。マイ作品から同期を再試行できます。')), 300);
    }
  }

  function persistWork(id, thumbnail) {
    const shown = shownModel();
    saveWork({ id, ...snapshot(shown, preview?.id ?? sampleId, mode, step, granularity),
      ...(thumbnail ? { thumbnail } : {}) });
    scheduleSync();
  }

  function commit(next, message = '', { frame = false, sample } = {}) {
    stopPlayback();
    request++;
    past.push({ model, sampleId, activeWork });
    if (past.length > 35) past.shift();
    future.length = 0;
    model = next;
    sampleId = sample;
    if (frame) activeWork = undefined;
    save();
    refresh();
    if (frame) scene?.frame(model.blocks);
    announce(message);
  }

  function history(from, to) {
    if (preview || !from.length) return;
    stopPlayback();
    request++;
    to.push({ model, sampleId, activeWork });
    ({ model, sampleId, activeWork } = from.pop());
    selected = null;
    step = Math.min(step, model.blocks.length);
    save();
    refresh();
    scene?.frame(model.blocks);
    announce('作品を更新したよ。');
  }

  function setMode(next) {
    stopPlayback();
    request++;
    const leavingPreview = Boolean(preview) && next === 'edit';
    if (leavingPreview) preview = undefined;
    mode = next;
    selected = null;
    step = 0;
    if (next === 'guide') granularity = shownModel().blocks.length >= 100 ? 'layer' : 'piece';
    refresh();
    if (leavingPreview) scene?.frame(model.blocks);
    if (activeWork && !preview) save();
    announce(leavingPreview ? '自分の作品に戻ったよ。' : next === 'guide' ? '「次へ」で組み立てを始めよう。' : '');
  }

  function activeBlock() {
    return mode === 'edit' && tool === 'select' ? model.blocks.find(block => block.id === selected) : undefined;
  }

  function showScene(animate = false) {
    if (mode === 'guide') {
      scene?.show(latestGuide.steps.slice(0, step), latestGuide.steps[step - 1]?.id, animate, spread);
    } else {
      scene?.show(model.blocks, activeBlock()?.id);
    }
  }

  function refreshChoices() {
    const block = activeBlock();
    const activeColor = block?.color ?? color;
    for (const option of $('part-groups').children) option.setAttribute('aria-pressed', option.dataset.group === group);
    for (const option of $('parts').children) {
      option.hidden = option.dataset.group !== group;
      option.setAttribute('aria-pressed', option.dataset.part === (block?.type ?? part));
    }
    for (const option of $('colors').children) option.setAttribute('aria-pressed', option.dataset.color === activeColor);
    $('color-name').textContent = palette.find(([, hex]) => hex === activeColor)?.[0] ?? activeColor;
    $('angle').textContent = `${block?.rotation ?? rotation}°`;
  }

  function refreshFallback() {
    const unavailable = renderState.activeMode === 'static';
    $('scene-error').hidden = !unavailable;
    const image = $('fallback-preview');
    const id = preview?.id ?? sampleId;
    image.hidden = !unavailable || !id;
    if (!image.hidden) {
      const src = `${assetBase}gallery/${id}.webp`;
      if (image.getAttribute('src') !== src) image.src = src;
      image.alt = `${shownModel().name}の完成イメージ`;
    }
    $('scene-error').textContent = image.hidden
      ? 'このブラウザで3Dを表示できません。ピース一覧から編集したり、座標を指定して追加したりできます。'
      : 'このブラウザでは3Dを表示できないため、完成イメージを表示しています。';
    $('view-help').hidden = unavailable;
    $('explode-control').hidden = unavailable;
    document.querySelectorAll('.camera button').forEach(control => { control.disabled = unavailable; });
  }

  function defaultRenderStatus(requestedMode, activeMode) {
    if (activeMode === 'standard-3d') return '標準3Dで描画しています。';
    if (activeMode === 'light-3d') {
      return requestedMode === 'light'
        ? '軽量3D（影・高精細オフ）で描画しています。'
        : '端末環境に合わせて軽量3Dで描画しています。';
    }
    if (activeMode === 'compat-2d') {
      return requestedMode === 'compat'
        ? '互換立体（Canvas 2D）で描画しています。'
        : 'WebGL 2が使えないため互換立体で描画しています。';
    }
    return '静止画フォールバックで表示しています。';
  }

  function updateRenderUI({ requestedMode, activeMode, reason }) {
    renderState = { requestedMode, activeMode, reason };
    $('render-mode-badge').textContent = ACTIVE_MODE_LABELS[activeMode] || activeMode;
    document.querySelectorAll('[data-render-mode]').forEach(option => {
      option.setAttribute('aria-pressed', option.dataset.renderMode === requestedMode);
    });
    const statusText = reason || defaultRenderStatus(requestedMode, activeMode);
    $('render-status').textContent = statusText;
    const notice = $('render-notice');
    const showNotice = activeMode !== 'static' && (
      activeMode === 'compat-2d' ||
      (requestedMode === 'auto' && activeMode === 'light-3d') ||
      Boolean(reason && requestedMode === 'auto')
    );
    notice.hidden = !showNotice;
    notice.textContent = showNotice ? `${ACTIVE_MODE_LABELS[activeMode]}：${statusText}` : '';
    if (activeMode === 'static') $('display-settings').open = true;
    refreshFallback();
  }

  function fillPicker() {
    $('block-picker').replaceChildren(new Option('ピースを選ぶ', ''),
      ...model.blocks.map(value => new Option(`${partLabel(value.type)} · ${value.position.join(', ')} · ${value.color}`, value.id)));
    $('block-picker').value = activeBlock()?.id ?? '';
    pickerSource = model.blocks;
  }
  document.querySelector('.coordinates').ontoggle = () => {
    if (document.querySelector('.coordinates').open && pickerSource !== model.blocks) fillPicker();
  };

  function refresh() {
    const shown = shownModel();
    latestGuide = buildGuide(shown);
    if (mode === 'edit') resetSpread();
    const stage = whales.findIndex(record => record.id === preview?.id);
    $('evolution').hidden = stage < 0;
    $('evo-prev').disabled = stage <= 0;
    $('evo-next').disabled = stage < 0 || stage >= whales.length - 1;
    $('explode-control').hidden = !$('scene-error').hidden;
    const inside = mode === 'edit';
    const block = activeBlock();
    const issues = inspect(shown.blocks);
    const warnings = [];
    if (issues.overlapCount) warnings.push(`重なり ${issues.overlapCount}セル`);
    if (issues.floatingCount) warnings.push(`直下に支えがないピース ${issues.floatingCount}個`);
    const validation = $('validation');
    validation.dataset.issues = Boolean(warnings.length);
    validation.textContent = warnings.length ? warnings.join(' ／ ') : '重なりなし · 直下の支えあり';
    if (!storageAvailable) validation.textContent += ' ／ 端末保存不可';
    $('name').value = shown.name;
    $('name').readOnly = Boolean(preview);
    $('count').textContent = shown.blocks.length;
    $('edit').textContent = preview ? '← 自分の作品に戻る' : '✦ じゆうに作る';
    $('edit').setAttribute('aria-pressed', inside);
    $('guide').setAttribute('aria-pressed', !inside);
    $('edit-panel').hidden = !inside;
    $('guide-panel').hidden = inside;
    $('undo').disabled = Boolean(preview) || !past.length;
    $('redo').disabled = Boolean(preview) || !future.length;
    gallery.select(preview?.id ?? sampleId);
    refreshFallback();
    document.querySelectorAll('[data-tool]').forEach(option => option.setAttribute('aria-pressed', option.dataset.tool === tool));
    $('tool-hint').textContent = hints[tool];
    $('selection').hidden = !block;
    if (block) $('selection-coordinates').textContent = `X ${block.position[0]} · Y ${block.position[1]} · 高さ ${block.position[2]}`;
    if (inside && pickerSource !== model.blocks && document.querySelector('.coordinates').open) fillPicker();
    $('block-picker').value = block?.id ?? '';
    refreshChoices();

    $('guide-warning').hidden = !warnings.length && !latestGuide.reordered;
    $('guide-warning').textContent = warnings.length
      ? '作業台で重なりや支えを確認してから、実物で組み立ててね。'
      : '支えが先になるよう、下の段から順番を組み直しました。';
    $('inventory').replaceChildren(...inventory(shown.blocks).map(item => {
      const row = document.createElement('li');
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.style.backgroundColor = item.color;
      row.append(dot, `${partLabel(item.type)} · ${item.color} × ${item.count}`);
      return row;
    }));
    if (!inside) showStep(step);
    else showScene();
  }

  function resetSpread() {
    spread = 0;
    $('spread').value = 0;
    $('spread-value').textContent = '0%';
  }
  $('spread').oninput = event => {
    stopPlayback();
    spread = Number(event.target.value) / 100;
    $('spread-value').textContent = event.target.value + '%';
    showScene();
  };
  function evolve(direction) {
    const index = whales.findIndex(record => record.id === preview?.id);
    const next = whales[index + direction];
    if (next) openSample(next.id);
  }
  $('evo-prev').onclick = () => evolve(-1);
  $('evo-next').onclick = () => evolve(1);

  function changeGranularity(value) {
    stopPlayback();
    granularity = value;
    showStep(step);
    if (activeWork && !preview) save();
  }

  function nextStop(direction) {
    if (granularity === 'piece') return step + direction;
    const stops = layerStops(latestGuide.steps);
    return direction > 0
      ? (stops.find(stop => stop > step) ?? step)
      : (stops.findLast(stop => stop < step) ?? step);
  }

  function showStep(value) {
    const previous = step;
    const total = latestGuide.steps.length;
    step = Math.max(0, Math.min(total, value));
    const current = latestGuide.steps[step - 1];
    $('by-piece').setAttribute('aria-pressed', granularity === 'piece');
    $('by-layer').setAttribute('aria-pressed', granularity === 'layer');
    $('step-count').textContent = `${step} / ${total} ピース`;
    $('step-title').textContent = total && step === total ? 'できあがり！' : current && granularity === 'layer' ? `高さ ${current.position[2]} の段` : current ? `${partLabel(current.type)} を置こう` : total ? 'ボードからスタート' : 'まずピースを置こう';
    $('step-detail').textContent = current
      ? `${palette.find(([, hex]) => hex === current.color)?.[0] ?? current.color} · X ${current.position[0]} / Y ${current.position[1]} / 高さ ${current.position[2]} · ${current.rotation}°`
      : total ? '「次へ」で1ピースずつ表示します。' : 'じゆうに作る画面で作品を作れます。';
    $('step-slider').max = total;
    $('step-slider').value = step;
    $('step-slider').disabled = total === 0;
    $('prev').disabled = step === 0;
    $('next').disabled = step >= total;
    $('play').disabled = !total;
    $('remix').disabled = !total;
    const complete = total > 0 && step === total;
    $('step-card').classList.toggle('step-complete', complete);
    if (complete && previous !== step) announce('完成！ この作品をアレンジして遊べます。');
    if (complete) stopPlayback();
    showScene(granularity === 'piece' && step === previous + 1);
    if (step !== previous && activeWork && !preview) save();
  }

  function stopPlayback() {
    if (playback) {
      clearInterval(playback);
      playback = undefined;
    }
    $('play').setAttribute('aria-pressed', 'false');
    $('play').textContent = '▶ 自動再生';
  }

  function togglePlayback() {
    if (playback) return stopPlayback();
    if (!latestGuide.steps.length) return;
    if (step === latestGuide.steps.length) showStep(0);
    announce();
    playback = setInterval(() => showStep(nextStop(1)), granularity === 'layer' ? 820 : 620);
    $('play').setAttribute('aria-pressed', 'true');
    $('play').textContent = 'Ⅱ 一時停止';
  }

  function placement(position) {
    return { id: '', type: part, color, position, rotation };
  }

  function add(position) {
    if (!ready || !position) return;
    if (model.blocks.length >= maxBlocks) return announce('ひとつの作品に置けるのは2,000ピースまで。');
    const block = { ...placement(position), id: crypto.randomUUID?.() ?? `piece-${Date.now()}-${Math.random().toString(36).slice(2)}` };
    if (!canPlace(model.blocks, block)) return announce('ピースが重なっているか、ボードの範囲外です。');
    commit({ ...model, blocks: [...model.blocks, block], buildOrder: [...model.buildOrder, block.id] }, 'ピースを置いたよ。');
  }

  function erase(id) {
    selected = null;
    commit({ ...model, blocks: model.blocks.filter(block => block.id !== id), buildOrder: model.buildOrder.filter(value => value !== id) }, 'ピースを取り除いたよ。');
  }

  function changeBrick(changes) {
    const block = activeBlock();
    if (!block) return;
    const updated = { ...block, ...changes };
    if (!changes.color && !canPlace(model.blocks, updated)) return announce('ピースが重なっているか、ボードの範囲外です。');
    commit({ ...model, blocks: model.blocks.map(value => value.id === block.id ? updated : value) }, 'ピースを変更したよ。');
  }

  function rotate() {
    const block = activeBlock();
    if (block) changeBrick({ rotation: (block.rotation + 90) % 360 });
    else {
      rotation = (rotation + 90) % 360;
      scene?.preview(null);
      refreshChoices();
    }
  }

  function choosePart(next) {
    if (activeBlock()) changeBrick({ type: next });
    else {
      part = next;
      scene?.preview(null);
      refreshChoices();
    }
  }

  function chooseColor(next) {
    if (activeBlock()) changeBrick({ color: next });
    else {
      color = next;
      scene?.preview(null);
      refreshChoices();
    }
  }

  function choose(brick) {
    selected = brick?.id ?? null;
    if (brick) group = partGroup(brick.type);
    tool = 'select';
    refresh();
  }

  function loadIntoStudio(next, info, sample) {
    preview = undefined;
    mode = 'edit';
    tool = 'add';
    selected = null;
    step = 0;
    granularity = next.blocks.length >= 100 ? 'layer' : 'piece';
    commit(next, info, { frame: true, sample });
  }

  async function getSample(id) {
    const response = await fetch(`${assetBase}samples/${id}.json`);
    if (!response.ok) throw new Error('作例を読み込めませんでした。');
    return readModel(await response.json());
  }

  const gallery = buildGallery({
    list: $('samples'),
    filters: $('sample-filters'),
    search: $('sample-search'),
    clear: $('clear-search'),
    status: $('sample-results'),
    empty: $('sample-empty'),
    large: $('sample-large'),
    tier: $('sample-tier'),
    initialCategory: new URLSearchParams(location.search).get('category'),
    assetBase,
    open: openSample,
  });
  async function openSample(id) {
    const version = ++request;
    stopPlayback();
    try {
      const next = await getSample(id);
      if (version !== request) return;
      stopPlayback();
      resetSpread();
      preview = { model: next, id };
      mode = 'guide';
      selected = null;
      step = next.blocks.length;
      granularity = next.blocks.length >= 100 ? 'layer' : 'piece';
      refresh();
      scene?.frame(next.blocks);
      if (id.startsWith('whale-') && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        $('viewport').animate([{opacity:.25, transform:'scale(.96)'},{opacity:1, transform:'scale(1)'}], {duration:400});
      }
      announce('作例をプレビュー中。元の作品は変わりません。');
      $('guide').focus({ preventScroll: true });
      document.querySelector('.intro').scrollIntoView({ block: 'start' });
    } catch (error) {
      if (version === request) announce(error.message);
    }
  }

  for (const [key, label] of Object.entries(partGroups)) {
    const option = button(label, () => {
      group = key;
      if (!activeBlock() && partGroup(part) !== group) part = Object.keys(parts).find(id => partGroup(id) === group);
      scene?.preview(null);
      refreshChoices();
    });
    option.dataset.group = key;
    $('part-groups').append(option);
  }

  for (const [id, { width, depth }] of Object.entries(parts)) {
    const option = button(partLabel(id), () => choosePart(id));
    option.setAttribute('aria-label', partLabel(id));
    option.dataset.part = id;
    option.dataset.group = partGroup(id);
    const shape = document.createElement('i');
    shape.style.width = `${depth * 5}px`;
    shape.style.height = `${width * 5}px`;
    shape.setAttribute('aria-hidden', 'true');
    option.prepend(shape);
    if (partGroup(id) !== 'brick') option.lastChild.textContent = partLabel(id).split(' ').slice(1).join(' ');
    $('parts').append(option);
  }

  for (const [name, hex] of palette) {
    const option = button('', () => chooseColor(hex));
    option.setAttribute('aria-label', name);
    option.title = name;
    option.dataset.color = hex;
    option.style.backgroundColor = hex;
    $('colors').append(option);
  }

  for (const [label, delta] of movement) {
    $('moves').append(button(label, () => {
      const block = activeBlock();
      if (block) changeBrick({ position: block.position.map((value, axis) => value + delta[axis]) });
    }));
  }

  scene = createSceneController($('viewport'), {
    hoverEnabled: () => mode === 'edit' && tool === 'add',
    onPick({ block, position }) {
      if (mode !== 'edit') return;
      if (tool === 'add') add(position);
      if (tool === 'select') choose(block);
      if (tool === 'erase' && block) erase(block.id);
    },
    onHover({ position }) {
      if (mode !== 'edit' || tool !== 'add') return;
      if (!position) return scene.preview(null);
      const candidate = placement(position);
      scene.preview(candidate, canPlace(model.blocks, candidate));
    },
    onModeChange(info) {
      updateRenderUI(info);
    },
  });
  window.__NANOSTUDIO_DIAGNOSTICS__ = () => scene?.diagnostics?.snapshot();

  document.querySelectorAll('[data-render-mode]').forEach(option => {
    option.addEventListener('click', () => {
      scene?.setRequestedMode(option.dataset.renderMode);
    }, { signal: events.signal });
  });

  $('copy-diagnostics').onclick = async () => {
    const report = scene?.diagnostics?.formatReport({
      pieceCount: shownModel().blocks.length,
      mode,
      sampleId: preview?.id ?? sampleId,
    }) || '';
    try {
      await navigator.clipboard.writeText(report);
      $('diagnostics-output').hidden = true;
      announce('診断情報をコピーしました。');
    } catch {
      $('diagnostics-output').value = report;
      $('diagnostics-output').hidden = false;
      $('diagnostics-output').select();
      announce('診断情報を選択しました。コピーして使えます。');
    }
  };

  document.querySelectorAll('[data-tool]').forEach(element => {
    element.addEventListener('click', () => {
      tool = element.dataset.tool;
      selected = null;
      group = partGroup(part);
      refresh();
      announce();
    }, { signal: events.signal });
  });

  $('undo').onclick = () => history(past, future);
  $('redo').onclick = () => history(future, past);
  $('edit').onclick = () => setMode('edit');
  $('guide').onclick = () => setMode('guide');
  $('rotate').onclick = rotate;
  $('remove').onclick = () => { if (activeBlock()) erase(selected); };
  $('prev').onclick = () => { stopPlayback(); showStep(nextStop(-1)); };
  $('next').onclick = () => { stopPlayback(); showStep(nextStop(1)); };
  $('by-piece').onclick = () => changeGranularity('piece');
  $('by-layer').onclick = () => changeGranularity('layer');
  $('step-slider').oninput = event => { stopPlayback(); showStep(Number(event.target.value)); };
  $('play').onclick = togglePlayback;
  $('remix').onclick = () => {
    const hint = '色やピースを変えて、自分の作品にしてみよう。';
    if (preview) loadIntoStudio(preview.model, hint, preview.id);
    else {
      setMode('edit');
      announce(hint);
    }
    $('edit').focus();
  };
  $('zoom-out').onclick = () => scene?.zoom(0.82);
  $('zoom-in').onclick = () => scene?.zoom(1.22);
  $('orbit-left').onclick = () => scene?.orbit(-1);
  $('orbit-right').onclick = () => scene?.orbit(1);
  $('frame').onclick = () => scene?.frame(shownModel().blocks);
  $('new').onclick = () => {
    request++;
    loadIntoStudio(emptyModel('新しい作品'), '新しい作品を用意したよ。前の作品は「元に戻す」で開けます。');
  };
  $('name').onchange = event => {
    if (preview) return;
    const name = event.target.value.trim() || '名前のない作品';
    if (name !== model.name) commit({ ...model, name });
    else event.target.value = name;
  };
  $('block-picker').onchange = event => {
    choose(model.blocks.find(block => block.id === event.target.value));
    $('block-picker').focus();
  };
  $('place-form').onsubmit = event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    add(['x', 'y', 'z'].map(axis => Number(data.get(axis))));
  };
  function handleKeydown(event) {
    if (event.target.closest('input, textarea, select, button, dialog, [contenteditable]')) return;
    if ((event.ctrlKey || event.metaKey) && ['z', 'y'].includes(event.key.toLowerCase())) {
      event.preventDefault();
      if (event.shiftKey || event.key.toLowerCase() === 'y') history(future, past);
      else history(past, future);
    } else if (mode === 'edit' && event.key.toLowerCase() === 'r') {
      rotate();
    } else if (event.key === 'Delete' && activeBlock()) {
      erase(selected);
    }
  }
  document.addEventListener('keydown', handleKeydown, { signal: events.signal });

  const dialog = $('dialog');
  const text = $('json');
  const importHelp = 'ファイルを選ぶか、作品JSONを貼り付けてね。';
  function openDialog(importing) {
    importRequest++;
    $('dialog-title').textContent = importing ? '作品JSONを読み込む' : 'AIにお題を渡す';
    $('dialog-help').textContent = importing ? importHelp : 'お題を変えて、好きなAIに貼り付けよう。返ってきたJSONはこの工房で開けます。';
    $('file-label').hidden = !importing;
    $('apply').hidden = !importing;
    $('copy').hidden = importing;
    $('spec').hidden = importing;
    $('file').value = '';
    text.value = importing ? '' : [
      'お題：虹色の小さな探検ロボット',
      'nanoStudioの汎用ブロックで、上のお題に合うオリジナル作品を作ってください。初めてなら100ピース以内。JSONだけを出力してください。',
      '形式：{"version":"1.0","name":"作品名","blocks":[{"id":"p1","type":"brick_2x2","color":"#53B9A3","position":[0,0,0],"rotation":0}],"buildOrder":["p1"]}',
      'パーツ：' + Object.keys(parts).join(', '),
      '座標[x,y,z]には、ピースが占有する範囲の各軸の最小値を指定。整数でx,yは-60〜60、zは高さ0〜60。すべて高さ1。rotationは0/90/180/270で、90/270では幅と奥行きが入れ替わる。',
      '同じセルを占有しない。上段は直下に1セル以上の支えを置く。buildOrderのIDは全件一度ずつ、支えを先に。',
    ].join('\n\n');
    dialog.showModal();
  }
  $('import').onclick = () => openDialog(true);
  $('ai').onclick = () => openDialog(false);
  $('close').onclick = () => dialog.close();
  dialog.addEventListener('close', () => { importRequest++; }, { signal: events.signal });
  $('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(text.value);
      $('dialog-help').textContent = '指示をコピーしたよ。';
    } catch {
      text.select();
      $('dialog-help').textContent = '選択した指示をコピーしてね。';
    }
  };
  const maxInput = 4 * 1024 * 1024;
  $('file').onchange = async () => {
    const id = ++importRequest;
    const file = $('file').files[0];
    if (!file) return;
    try {
      if (file.size > maxInput) throw new Error('4MB以下の作品JSONを選んでね。');
      const value = await file.text();
      if (id !== importRequest) return;
      text.value = value;
      $('dialog-help').textContent = importHelp;
    } catch (error) {
      if (id === importRequest) $('dialog-help').textContent = error.message;
    }
  };
  $('apply').onclick = () => {
    try {
      if (text.value.length > maxInput) throw new Error('4MB以下の作品JSONを使ってね。');
      let parsed;
      try { parsed = JSON.parse(text.value.trim()); }
      catch { throw new Error('JSONの書式を確認してね。コードフェンスがある場合は内側だけを貼り付けてください。'); }
      const next = readModel(parsed);
      request++;
      loadIntoStudio(next, '作品を読み込んだよ。「お手本を見る」で組み立て順を確認できます。');
      dialog.close();
    } catch (error) {
      $('dialog-help').textContent = error.message;
    }
  };
  $('save-work').onclick = () => {
    const id = (!preview && activeWork) || crypto.randomUUID();
    try {
      persistWork(id, $('scene-error').hidden ? scene?.capture() : undefined);
      if (!preview) {
        activeWork = id;
        localStorage.setItem(savedKey, JSON.stringify({ ...model, sampleId, workId:id, mode, step, granularity }));
      }
      announce('マイ作品に保存しました。');
    } catch { announce('端末に保存できませんでした。JSON保存が使えます。'); }
  };
  $('export').onclick = () => {
    const exported = { ...shownModel(), buildOrder: latestGuide.steps.map(block => block.id) };
    const url = URL.createObjectURL(new Blob([JSON.stringify(exported, null, 2) + '\n'], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'nanostudio-model.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  async function start() {
    const version = request;
    try {
      const cached = localStorage.getItem(savedKey);
      if (cached) {
        const input = JSON.parse(cached);
        model = readModel(input);
        sampleId = input.sampleId;
        activeWork = input.workId;
        if (input.workId && input.mode === 'guide') {
          mode = 'guide';
          step = Number.isInteger(input.step) ? Math.max(0, Math.min(input.step, model.blocks.length)) : 0;
          granularity = input.granularity === 'layer' ? 'layer' : 'piece';
        }
      }
    } catch {
      announce('以前の作品を復元できませんでした。');
    }
    if (!model.blocks.length && model.name === '新しい作品') {
      let hasSaved = false;
      try { hasSaved = Boolean(localStorage.getItem(savedKey)); } catch { storageAvailable = false; }
      if (!hasSaved) {
        try {
          const initial = await getSample('rover');
          if (version !== request) return;
          model = initial;
          sampleId = 'rover';
        } catch (error) {
          announce(error.message);
        }
      }
    }
    const params = new URLSearchParams(location.search);
    const workId = params.get('work');
    if (workId && version === request) {
      const work = readLibrary().find(item => item.id === workId);
      if (work) {
        model = readModel(work.model);
        activeWork = work.id;
        sampleId = work.sample;
        mode = work.mode === 'guide' ? 'guide' : 'edit';
        step = Number.isInteger(work.step) ? Math.max(0, Math.min(work.step, model.blocks.length)) : 0;
        granularity = work.granularity === 'layer' ? 'layer' : 'piece';
      } else announce('この端末のマイ作品に見つかりませんでした。');
    }
    refresh();
    scene?.frame(model.blocks);
    const exhibit = params.get('exhibit');
    if (params.has('seed') && /^\d{1,10}$/.test(params.get('seed'))) {
      const card = challenge(Number(params.get('seed')));
      if (card.sample.id === exhibit) {
        $('challenge-note').textContent = card.text;
        $('challenge-note').hidden = false;
      }
    }
    if (version === request && records.some(record => record.id === exhibit)) await openSample(exhibit);
  }

  refresh();
  start().finally(() => { ready = true; });

  return () => {
    stopPlayback();
    request++;
    importRequest++;
    clearTimeout(syncTimer);
    events.abort();
    delete window.__NANOSTUDIO_DIAGNOSTICS__;
    scene?.dispose();
    for (const id of ['samples', 'sample-filters', 'parts', 'part-groups', 'colors', 'moves']) $(id).replaceChildren();
  };
}
