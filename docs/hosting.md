# nanoStudio の公開

公開先は GitHub Pages。仕組みは [Next.js の静的エクスポート](https://nextjs.org/docs/app/guides/static-exports) と [GitHub Pages のカスタムワークフロー](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages) に基づきます。

`main` の変更で GitHub Actions が依存関係のインストール、単体テスト、静的ビルド、公開を行います。ワークフローは Pages が返すリポジトリ配下のパスを Next.js の `basePath` と画像・作例へのリンクに渡し、`out/` を配信します。公開サーバーでのデータ処理はありません。

- [公開サイト](https://kentaro-oishi-c3creators.github.io/nanoStudio/)
- [公開リポジトリ](https://github.com/kentaro-oishi-c3creators/nanoStudio)

Cloudflare Workers Static Assets も同じ静的ビルドを配信できます。Cloudflare側で配備するなら、実際の配信先に合うベースパスでビルドし直します。

- [Cloudflareの静的アセット配信](https://developers.cloudflare.com/workers/static-assets/)
