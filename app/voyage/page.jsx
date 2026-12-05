import { assetBase } from '../../src/asset-base.js';
import { whales } from '../../src/voyage.js';
import Navigation from '../navigation.jsx';
import Challenge from './challenge.jsx';

export const metadata = { title: '星渡りクジラの航海誌 | nanoStudio' };

export default function Voyage() {
  return <><Navigation/><main className="voyage">
    <a href={assetBase+'studio/'} className="home-link">← nanoStudio の作業台</a>
    <header><div><p className="eyebrow">星渡りクジラの航海誌</p><h1>背中に街が育つまで。</h1>
    <p>赤い屋根をひとつ載せた仔クジラ。旅を重ねると、その背中には星を観測する街が生まれます。</p></div></header>
    <section className="voyage-cards" aria-label="進化の段階">{whales.map((record,i)=><a key={record.id} href={assetBase+'studio/?exhibit='+record.id}>
      <img src={assetBase+'gallery/'+record.id+'.webp'} alt={record.name} width="540" height="300" />
      <div><small>第 {i+1} 章 · {record.pieces.toLocaleString('ja-JP')} ピース</small><h2>{record.name.split('・')[1]}</h2><p>{record.description}</p><strong>作業台で観察する →</strong></div></a>)}</section>
    <Challenge />
  </main></>;
}
