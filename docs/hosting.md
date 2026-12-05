# nanoStudio の公開

公開先は GitHub Pages。仕組みは [Next.js の静的エクスポート](https://nextjs.org/docs/app/guides/static-exports) と [GitHub Pages のカスタムワークフロー](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages) に基づきます。

`main` の変更で GitHub Actions が依存関係のインストール、単体テスト、静的ビルド、公開を行います。ワークフローは Pages が返すリポジトリ配下のパスを Next.js の `basePath` と画像・作例へのリンクに渡し、`out/` を配信します。公開画面は静的配信です。任意の「マイ作品」の同期では、Cloudflare WorkerとD1を使い、ブラウザで暗号化した作品一覧を保存します。

- [公開サイト](https://kentaro-oishi-c3creators.github.io/nanoStudio/)
- [公開リポジトリ](https://github.com/kentaro-oishi-c3creators/nanoStudio)

Cloudflare Workers Static Assets も同じ静的ビルドを配信できます。Cloudflare側で配備するなら、実際の配信先に合うベースパスでビルドし直します。

- [Cloudflareの静的アセット配信](https://developers.cloudflare.com/workers/static-assets/)

## マイ作品の同期

ワーカーは worker/library.js。LIBRARY というD1バインディングを使用し、shelves テーブルは id（TEXT PRIMARY KEY）、revision（INTEGER）、payload（BLOB）で構成する。鍵はクライアントが生成する。クラウドへの書き込みはリビジョンを比較し、同じ作品を複数端末で変更した場合は更新日時が新しい作品を保持する。公開サイトとローカル検証環境から呼び出せる。
