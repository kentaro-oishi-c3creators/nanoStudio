import catalog from './gallery-data.json' with { type: 'json' };

export const { categories, records } = catalog;

function normalize(text) {
  return text.normalize('NFKC').toLowerCase()
    .replace(/[ァ-ヶ]/g, character => String.fromCharCode(character.charCodeAt(0) - 96));
}

export function searchSamples(query, category = '', largeOnly = false, tier = '') {
  const terms = normalize(query).trim().split(/\s+/).filter(Boolean);
  const [min, max] = tier.split('-').map(Number);
  return records.filter(record => {
    if (tier && (record.pieces < min || record.pieces > max)) return false;
    if (category && record.category !== category) return false;
    if (largeOnly && record.pieces < 100) return false;
    const index = normalize([record.name, record.description, categories[record.category], record.keywords].join(' '));
    return terms.every(term => index.includes(term));
  });
}

export function buildGallery({ list, filters, search, clear, status, empty, large, tier, initialCategory, open, assetBase }) {
  let category = initialCategory && Object.hasOwn(categories,initialCategory) ? initialCategory : '';
  let selection;
  const buttons = new Map();
  const cards = new Map();

  for (const [id, label] of [['', 'すべて'], ...Object.entries(categories)]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    buttons.set(id, button);
    button.onclick = () => {
      category = id;
      refresh();
    };
    filters.append(button);
  }

  for (const record of records) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'sample-card';
    card.dataset.sample = record.id;
    if (record.pieces >= 100) card.dataset.large = 'true';
    card.onclick = () => open(record.id);

    const image = document.createElement('img');
    image.className = 'sample-image';
    image.src = `${assetBase}gallery/${record.id}.webp`;
    image.alt = '';
    image.loading = 'lazy';
    image.decoding = 'async';
    image.width = 360;
    image.height = 200;

    const details = document.createElement('span');
    details.className = 'sample-details';
    const name = document.createElement('strong');
    name.textContent = record.name;
    const description = document.createElement('small');
    description.textContent = record.description;
    const meta = document.createElement('span');
    meta.className = 'sample-meta';
    const categoryName = document.createElement('span');
    categoryName.textContent = categories[record.category];
    const pieces = document.createElement('span');
    pieces.textContent = `${record.pieces}ピース`;
    meta.append(categoryName, pieces);
    details.append(name, description, meta);
    card.append(image, details);
    cards.set(record.id, card);
    list.append(card);
  }

  function refresh() {
    const visible = new Set(searchSamples(search.value, category, large.checked, tier.value).map(record => record.id));
    for (const [id, button] of buttons) button.setAttribute('aria-pressed', id === category);
    for (const [id, card] of cards) {
      card.hidden = !visible.has(id);
      card.setAttribute('aria-pressed', id === selection);
    }
    empty.hidden = visible.size !== 0;
    status.textContent = `${visible.size} 件`;
    clear.disabled = !search.value;
  }

  search.oninput = refresh;
  large.onchange = refresh;
  tier.onchange = refresh;
  clear.onclick = () => {
    search.value = '';
    refresh();
    search.focus();
  };
  refresh();
  return {
    select(id) {
      selection = id;
      for (const [key, card] of cards) card.setAttribute('aria-pressed', key === selection);
    },
  };
}
