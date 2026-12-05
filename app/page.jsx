import { assetBase } from '../src/asset-base.js';
import catalog from '../src/gallery-data.json';
import Navigation from './navigation.jsx';
import LegacyLink from './legacy-link.jsx';

const picks = ['rose-manta','wind-glider','harbor-castle','aurora-range'].map(id=>catalog.records.find(work=>work.id===id));

export default function Page() {
  return <><Navigation/><LegacyLink/><main className="portal">
    <header className="portal-hero">
      <div><p className="eyebrow">ブロックでつくる、私の作品。</p><h1>nanoStudio</h1>
      <p>小さな1ピースから、見上げるような大作まで。好きな作品を選んで、自分の手で形にしよう。</p>
      <div className="portal-actions"><a className="portal-button" href={assetBase+'studio/'}>作業台で遊ぶ →</a><a href={assetBase+'works/'}>マイ作品を開く</a></div></div>
      <img src={assetBase+'gallery/harbor-castle.webp'} alt="潮待ちの海上城" width="600" height="334"/>
    </header>
    <section aria-labelledby="portal-discover"><h2 id="portal-discover">作品を選ぶ</h2>
      <div className="portal-picks">{picks.map(work=><a key={work.id} href={assetBase+'studio/?exhibit='+work.id}>
        <img src={assetBase+'gallery/'+work.id+'.webp'} alt="" width="360" height="200"/>
        <strong>{catalog.categories[work.category]}</strong><span>{work.name} · {work.pieces}ピース</span></a>)}</div>
    </section>
    <div className="portal-links"><a href={assetBase+'guide/'}><strong>取扱説明とこれから</strong><span>操作、保存・同期、今後の方向性をスライドで見る →</span></a>
    <a href={assetBase+'voyage/'}><strong>星渡りクジラの航海誌</strong><span>245・800・2,000ピースの進化を観察する →</span></a></div>
  </main></>;
}
