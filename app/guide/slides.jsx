'use client';

import { useEffect, useState } from 'react';
import { assetBase } from '../../src/asset-base.js';

const slides = [
  {tag:'取扱説明', title:'選ぶ、つくる、続きを残す。', body:'nanoStudioはブラウザでブロック遊びができる3D作業台です。作例を選んで眺めたり、1ピースから自分の作品を作ったりできます。', art:'harbor-castle', action:['作業台へ','studio/']},
  {tag:'作品を選ぶ', title:'海上城も、氷山も。', body:'生きもの・メカや乗りもの・建物・自然を、100前後から500前後までのピース数で絞り込めます。作品を開くと、お手本の完成形が見られます。', art:'aurora-range', action:['ギャラリーへ','studio/#sample-heading']},
  {tag:'つくる・観察する', title:'ピースの内側まで見る。', body:'作業台をドラッグして回し、ホイールやピンチで拡大。手順は1段ずつ、または1ピースずつ。「段を離して観察」で内部が見え、「この作品をアレンジ」で自由に編集できます。', art:'whale-voyager', action:['800ピースの見本を開く','studio/?exhibit=whale-voyager']},
  {tag:'保存と再開', title:'続きを、別のPCで。', body:'「マイ作品に保存」で作品と手順の位置を登録します。マイ作品に表示した同期キーをもう一台で入力すると、作品一覧から続きを開けます。作品データはブラウザで暗号化して同期します。', art:'wind-glider', action:['マイ作品へ','works/']},
  {tag:'データの持ち運び', title:'JSONで持っていく。', body:'「JSON保存」は作品のピースと組立順の受け渡しに使います。別の端末で「読込」から開けます。組立の途中位置も引き継ぎたいときはマイ作品を使います。', art:'red-tram', action:['作業台へ','studio/']},
  {tag:'これから', title:'作品から、世界をつくる。', body:'複数の作品を並べるジオラマ、作品同士の組み合わせ、手持ちのピースから作例を探すことが次の候補です。大作では端末に合わせて描画を調整し、組み立ての見やすさを改善していきます。', art:'maple-falls', action:['作品を見に行く','studio/#sample-heading']},
];

export default function Slides() {
  const [index, setIndex] = useState(0);
  useEffect(()=>{
    const move = event => {
      if (event.target.matches('input, textarea, select') || event.altKey || event.metaKey) return;
      if (event.key==='ArrowRight') setIndex(value=>Math.min(slides.length-1,value+1));
      if (event.key==='ArrowLeft') setIndex(value=>Math.max(0,value-1));
    };
    document.addEventListener('keydown',move);
    return ()=>document.removeEventListener('keydown',move);
  },[]);
  const slide=slides[index];
  return <main className="guide-deck">
    <div className="deck-top"><h1>取扱説明とこれから</h1><div className="deck-controls">
      <button disabled={!index} onClick={()=>setIndex(index-1)}>← 前へ</button>
      <span aria-live="polite">{index+1} / {slides.length}</span>
      <button disabled={index===slides.length-1} onClick={()=>setIndex(index+1)}>次へ →</button>
    </div></div>
    <article className="guide-slide" aria-label={slide.title}><div>
      <p className="eyebrow">{slide.tag}</p><h2>{slide.title}</h2><p>{slide.body}</p>
      <a href={assetBase+slide.action[1]}>{slide.action[0]} →</a>
    </div><img src={assetBase+'gallery/'+slide.art+'.webp'} alt="" width="600" height="334"/></article>
    <div className="slide-chapters" aria-label="目次">{slides.map((section,i)=><button key={section.tag} aria-pressed={i===index} onClick={()=>setIndex(i)}>{section.tag}</button>)}</div>
  </main>;
}
