import catalog from './gallery-data.json' with { type: 'json' };
export const whales = catalog.records.filter(record => record.id.startsWith('whale-'));
export function challenge(seed) {
  let state = seed >>> 0;
  function pick(items) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return items[Math.floor(state / 4294967296 * items.length)];
  }
  const sample = pick(catalog.records.filter(record => record.pieces < 100));
  const addition = pick(['展望席', '小さな帆', '星を集めるアンテナ', '郵便ポスト', '花畑']);
  const color = pick(['ミント', 'レモン', 'サンゴ', '空']);
  const budget = pick([8, 12, 16, 20]);
  return { sample, text: sample.name + 'に「' + addition + '」を追加。' + color + 'を使い、追加は' + budget + 'ピース以内。' };
}
