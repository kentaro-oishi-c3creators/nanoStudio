import { assetBase } from '../src/asset-base.js';

export default function Navigation() {
  return <nav className="site-nav" aria-label="nanoStudio">
    <a className="site-logo" href={assetBase}>▦ nanoStudio</a>
    <a href={assetBase+'studio/'}>遊ぶ</a>
    <a href={assetBase+'works/'}>マイ作品</a>
    <a href={assetBase+'guide/'}>ガイド</a>
  </nav>;
}
