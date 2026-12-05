'use client';
import { useEffect, useState } from 'react';
import { assetBase } from '../../src/asset-base.js';
import { challenge } from '../../src/voyage.js';

export default function Challenge() {
  const [seed,setSeed] = useState(null);
  useEffect(() => {
    const value = new URL(location.href).searchParams.get('seed');
    if (value && /^\d{1,10}$/.test(value)) setSeed(Number(value) >>> 0);
  }, []);
  function draw() {
    const next = crypto.getRandomValues(new Uint32Array(1))[0];
    const url = new URL(location.href);
    url.searchParams.set('seed',String(next));
    history.replaceState(null,'',url);
    setSeed(next);
  }
  const card = seed === null ? null : challenge(seed);
  return <section className="challenge"><div><h2>お題くじ</h2><p aria-live="polite">{card?.text ?? '使う色とピース数を決めて、いつもの作例を変身させよう。'}</p></div>
    <button onClick={draw}>{card ? 'もう一度引く' : 'お題を引く'}</button>
    {card && <a href={assetBase+'studio/?exhibit='+card.sample.id+'&seed='+seed}>このお題で遊ぶ →</a>}</section>;
}
