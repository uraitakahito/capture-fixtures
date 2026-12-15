# capture-fixtures

[BrowserHive](https://github.com/uraitakahito/browserhive) と
[capture-ledger](https://github.com/uraitakahito/capture-ledger) の統合テストで
Chrome が訪れる「合成インターネット」― 両者が共有する Fastify の**フィクスチャオリジン**です。
コンテンツ、HTTP ステータス、遅延、キーごとのリトライ状態、リクエスト数を制御できるので、
タイムアウト、リダイレクトの連鎖、遅延読み込みの画像、不安定なオリジンを、
実在のサイトがたまたまそう振る舞ってくれるのを期待する代わりに、テストが必要なときに再現できます。

## ドキュメント

クイックスタート（ライブラリとコンテナ）、全シナリオとそれぞれが再現する失敗、開発 ―
すべてドキュメントサイトにあります。

- **English** ― <https://uraitakahito.github.io/capture-fixtures/>
- **日本語** ― <https://uraitakahito.github.io/capture-fixtures/ja/>

## 関連プロジェクト

- [BrowserHive](https://github.com/uraitakahito/browserhive) ― Web キャプチャサーバ。capture-fixtures は、その E2E スイートがキャプチャする相手です（git submodule）。
- [capture-ledger](https://github.com/uraitakahito/capture-ledger) ― Postgres から URL を読み、BrowserHive を駆動します。capture-fixtures は、その開発スタックがキャプチャするサイトです（git submodule、profile `capture-fixtures`）。

## ライセンス

[Unlicense](./LICENSE)。
