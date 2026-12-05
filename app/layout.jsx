import { assetBase } from '../src/asset-base.js';
import '../src/style.css';

export const metadata = {
  title: 'nanoStudio — ちいさなブロック工房',
  description: '小さなブロックで世界を作る、ブラウザの3D創作スタジオ。',
  icons: { icon: assetBase + 'icon.svg' },
};

export const viewport = { themeColor: '#193d38' };

export default function RootLayout({ children }) {
  return <html lang="ja"><body>{children}</body></html>;
}
