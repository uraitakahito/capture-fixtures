---
title: シナリオ
description: capture-fixtures が提供する全ルートと、それぞれが何を返し、どの失敗を再現するために存在するのか
---

各ルートは**特定の 1 つのことを起こす**ために存在します。
このページはその「なぜ」を書いたものです ― パスの一覧表では運べない部分です。

## パスを直書きせず、型付きヘルパーを使う

利用側で `/fails-then-succeeds?failTimes=2&key=x` を直書きすると、capture-fixtures 側の変更が
**数か月後に、誰も見ていないリポジトリで、静かに**その利用側を壊します。
`scenarios` エクスポートが、これらの URL が書かれている唯一の場所です。

```ts file="src/scenarios.ts#scenarios"
```

オリジンを前置して使います。

```ts
import { scenarios } from "capture-fixtures";

const url = `http://${meadowIp}:8080` + scenarios.failsThenSucceeds(2, "retry-budget");
```

## 静的なページ

### `/plain-html` ― 成功のベースライン

スクリプトもサブリソースも無い、素の 200 HTML。
他のシナリオは「動くと分かっているもの」と比べて初めて意味を持ちます。
テストが落ちたとき、`/plain-html` が
**「基盤が壊れているのか、そのシナリオが仕事をしているのか」**を切り分けます。

### `/csp/strict` ― eval を禁じるページ

中身は `/plain-html` と同じで、
`content-security-policy: script-src 'self'; report-uri /csp/report` を付けて返します。
利用側がページの中で走らせる capture scripts のためのページです。`new Function` でコードを作るライブラリは、
ここでは振る舞いが変わり、そのことが相手のサイトに伝わります。

`script-src` だけを書き、`default-src` は書きません。`default-src` はインラインの style も禁じるので、
BrowserHive の `hideScrollbars`（`page.addStyleTag`）が capture scripts より先に取り込みを落とします。

### `POST /csp/report` ― ブラウザが相手のサイトに伝えたこと

違反のたびに、ページが報告を送る先です。204 を返し、本文は捨てます。確かめるのは
`/__request-counts` の報告の数です。報告がここへ来るのは頁の中で走らせた物（capture scripts か、BrowserHive が入れるコード）がポリシーを破ったときだけなので、
同じページの対照で違反がここへ届くと示してあれば、0 は誰も破らなかったことを意味します。

POST だけなので `scenarios` には入れません（`scenarios` の項目は全部 GET できます）。パスと型は
`CSP_REPORT` で export しています。

### `/client-side-redirect` → `/redirect-target` ― クライアント側ナビゲーション

中身が `location.replace("/redirect-target")` だけのページを返します。パース時点で走ります。

これは**キャプチャ側が `await` している最中に** JavaScript の実行コンテキストを破壊します。
Puppeteer はこれを
`Execution context was destroyed, most likely because of a navigation`
として表面化させ、その境界をまたいでページに触るコードは例外を投げます。
BrowserHive の `runOnStableContext` はこのために存在し、
このルートはそれが機能していることを示すためにあります。

**サーバ側の 302 では再現しません** ― ブラウザはページが存在する前にリダイレクトを追ってしまいます。
ページ自身がナビゲートする必要があります。

### `/lazy-images` ― 遅延されたサブリソース

3000px の詰め物のあと、画面外に画像が 2 枚。それぞれ**別の仕組み**で遅延されています。

- `<img loading="lazy">` ― ブラウザ自身による遅延
- `IntersectionObserver` が `data-src` を差し替える形

**スクロールしない限りどちらもリクエストされません。**
スクロールせずに取ったアーカイブは両方を欠きますが、
やっかいなのは**それでも一見まともに見える**ことです ―
HTML は正しく、エラーも無く、ただリプレイ時に画像が 404 になるだけです。

仕組みを 2 つ置いているのは、**壊れ方が違う**からです。
ネイティブの `lazy` はビューポートに反応し、observer はレイアウトに反応します。
一気に最下部までスクロールする実装は、片方を満たしてもう片方を取り逃します。

### `/endless-feed` ― 底の無いページ

スクロールするたびに自分で伸びるページ。**スクロールが終わりに到達することはありません。**

無限スクロールのフィードを撮るアーカイバは、どこかで諦めるしかありません。
問題は「諦めること」ではなく、**諦めたことを成果物が名乗るかどうか**です。
このフィクスチャは、その**諦めた側**を再現します ―
これが無いと、確かめる相手が実在のサイトになります。

:::caution[`IntersectionObserver` に「直さない」でください]
実物のフィードは observer で追加します。ここが `scroll` ハンドラなのは**意図的**です。

Capture script の `autoscroll`（[capture-scripts](https://github.com/uraitakahito/capture-scripts)）は「スクロールして 250ms 待ち、`scrollY` が動いて
いなければ底」と判定します。`scroll` ハンドラはスクロールと**同期**で走るので、
判定までに必ず伸びています。observer のコールバックは**非同期**で、
遅れた 1 回が「底に着いた」という誤った報告を生みます。

そのときテストは赤くなりますが、**壊れているのは被験体ではなくフィクスチャ**です。
たまに赤いテストは、いずれ誰かが `retry` を足して黙らせます。

ここで欲しいのは実物らしさではなく、**決して底に着かないという保証**です。
:::

余裕は**常に 3 画面ぶん**確保しています。1 では判定と競り、2 でも最後の端数で競ります。
この 3 が効いていることは browserhive の e2e で確かめてあり、
減らすとそちらが赤くなります。

### `/cookie-banner` ― 固定オーバーレイ

コンテンツの上に、ビューポート全体を覆う `position: fixed` のオーバーレイ
（`inset: 0`・`z-index: 9999`）が重なっており、
クッキー通知と、それを消す Accept ボタンが載っています。

オーバーレイをどう扱うにせよ ― 除去する、無視する、貫通してクリックする ―
**確実にオーバーレイが存在するページ**があることで、
「対処できている / できていない」の差がスクリーンショットに現れます。

### `/responsive-images` ― キャプチャが決して要求しない variant

4 つの要素が、それぞれキャプチャ時のビューポートではブラウザが要求しない画像を
提示します ― 1x/2x/3x を持つ `<img srcset>`、メディアクエリの後ろに `<source>` を
置いた `<picture>`、`<img data-srcset>`、そして `<video poster>`。

1280px・DPR 1 のキャプチャは、要素ごとにちょうど 1 つの候補しか選びません。
残りは一度も要求されないので、**Retina でリプレイすると欠けている** ―
[capture-scripts](https://github.com/uraitakahito/capture-scripts) の capture script `autofetch` が防ごうとしているのはこの失敗です。
このページができるまで、その capture script には働きかける対象がありませんでした。
試験は画像を 1 枚も持たない `/plain-html` に対して走っており、
「autofetch が走った」ことしか主張できませんでした。

`hero.svg` は対照です。ブラウザが促されずに要求するので、これだけが届いた回は
「autofetch が走らなかった」を意味し、「ページが読み込めなかった」ではありません。

:::caution[メディアクエリのしきい値が効いています]
`<source>` は `(min-width: 2000px)` の後ろにあり、キャプチャのビューポートは
1280px なので、**ブラウザが `wide.svg` を選ぶことはありえません**。
だからこそ、それが届いたこと自体が「何かが意図的に取りに行った」証拠になります。

このしきい値をキャプチャ幅が満たす値まで下げると、ブラウザが促されずに選べてしまいます。
利用側の対照試験 ―「autofetch を切れば variant は不在」― が**区別する力を失い、
しかもそのまま緑であり続けます**。
:::

### `/cookie-and-storage` ― ページをまたいで残る状態

HttpOnly クッキー `fixture-state=<tag>` を設定し、**同時に** `localStorage` と
`sessionStorage` の両方へ同じタグを書き込みます。ページは上書きする前に
**届いていた値**を報告するので、利用側は自分が書いた値ではなく
**前のキャプチャが残した状態**を読むことになります。

3 つ書くのは、**クリアされる仕組みがそれぞれ別**で、
一部しか消さないリセットでは残りが残るからです。
なかでも `sessionStorage` が効きます ― これを持ち回るのはブラウザコンテキストではなく
**タブ**なので、「同じコンテキストを使い回した」と「同じタブを使い回した」を
分けられる唯一の store です。この漏れは実害があります ―
ワーカーはキャプチャをまたいでブラウザを使い回すので、
タスク N の状態がタスク N+1 のアーカイブに現れます。
しかも**エラーとしてではなく、コンテンツとして、静かに**現れます。

## パラメータ付きのルート

### `/slow-response?delayMs=` ― ページロードのタイムアウト

`delayMs` 待ってから応答します。**既定値は 35000** で、
BrowserHive の 30 秒のページロードタイムアウトより意図的に大きくしてあります。
つまり `delayMs` を付けない `/slow-response` は、それだけでタイムアウトです
（`scenarios.slowResponse(delayMs)` は必ず `delayMs` を書きます）。

遅延の位置に注意してください ― **応答の「前」**であって、応答中ではありません。
ソケットは開いたまま何も来ない、素朴な fetch が永遠にハングする状況です。
「始まってから止まる」応答が要るなら `/slow-body` を使います。

### `/block-main-thread?holdMs=&repeatForMs=` ― 応答しなくなるページ

ページのメインスレッドを `holdMs` ずつ保持する動作を、`repeatForMs` のあいだ
繰り返します。保持されているあいだ、ページの中では何も動きません ―
`setTimeout` のコールバックは発火せず、注入された `page.evaluate` は
実行されることすらできません。

**「ネットワークが遅い」とは別物です。** `/slow-response` が遅らせるのは**応答**であって、
最終的に返るページは普通に動きます。こちらは応答が即座に返り、**ページのほうが
止まります**。遅い応答でしかテストしてこなかった利用側は、ページ内の操作を守る
タイムアウトを一度も発火させたことがありません ― 発火させる手段が無かったからです。

このルートはそのために存在します。BrowserHive はブラウザ操作のひとつひとつを
「**この 1 操作が固まっていないか**」を問う予算で包んでいますが、その予算は
「実際に発火する」ことが示されるまでほとんど何も保証しません。とくに
`operationDelayMs` が効いている状態でも発火し続ける必要があります ―
意図的に遅くしたキャプチャは、無限に走ってよいキャプチャではないからです。

**パース中には保持しません。必ず `setTimeout` 経由で始めます。** パースを塞ぐと
`DOMContentLoaded` 自体が遅れ、コストが利用側の**ナビゲーション**の予算
（BrowserHive では 30 秒）に乗ってしまいます。狙いたいのはページ内の作業を包む
もっと短い予算（5 秒）のほうで、同じページに見えて試験しているものが別になります。

`repeatForMs` は 30000 で頭打ちにしてあります。スレッドを永久に保持するページは、
それを要求したキャプチャより長く生き残り、同じタブで次に走るものを巻き添えにします。

### `/fetch-late?afterMs=&takesMs=` ― 遅いのはネットワークだけ

読み込みから `afterMs` 後（既定 0）に `/slow-response` を `takesMs`（既定 5000）だけ
fetch し、返事には何もしません。要素は増えず、文字も変わりません ― DOM は
`/plain-html` と同じくらい静かで、ネットワークだけがそうではありません。

読み込み後の待ちを「時間」ではなく**合図**で終える利用側のためのページです。
DOM の静止を合図にする利用側は fetch が終わる前に先へ進み、ネットワークの静止を
合図にする利用側はそれを待ちます。利用側の締切より長い `takesMs` を渡すと、問いは
「ページがまだ読み込み中だったことをどう記録するか」になります ― 失敗としてか、
取り込みの隣に置く観測としてか。

2 つの時間はどちらも呼ぶ側のものなので、負ける競走はありません。ここが赤になるなら
利用側の合図の話であって、タイミングの運ではありません。

### `/ticker?periodMs=&forMs=` ― 決して落ち着かないページ

`periodMs`（既定 250、下限 10）ごとに `#clock` を書き換える動作を、`forMs`
（既定 30000、上限）のあいだ続けます。何も fetch しないので、ネットワークは最初の
1 バイトから静かで、DOM は決して静かになりません。

`/fetch-late` の鏡像です。DOM の静止を待つ利用側はこのページで締切に当たります ―
実際の web にあるカルーセル・時計・入れ替わる広告はどれもこのページです ― そして
大事なのは、落ち着いた取り込みだと報告するのではなく、締切に当たったと言うかどうかです。

`periodMs` に下限があるのは、周期 0 のページは一度も譲らないページであって、それは
`/block-main-thread` の仕事で、別の観測だからです。`forMs` で止まる仕組みは
`setInterval` ではなく `setTimeout` の連鎖で、タブが次に何をしようとタイマーを
残さず、ページが自分の締切を守ります。

### `/fetch-storm?bytes=&everyMs=&burst=&forMs=` ― 記録を止めるときにも、本文を読み戻している頁

頁は `everyMs`（既定 40、下限 10）ごとに、`/compressible-body` への fetch を `burst` 本（既定 3、上限 10）始めます。
本文の大きさは `bytes`（既定 5 MB）で、`forMs`（既定 30000、上限）が過ぎるまで続けます。

応答を読み終えた後で、本文を browser から読み戻す利用側のための頁です（CDP の `Network.getResponseBody` の形）。
数 MB を読み戻すには数十ミリ秒掛かるので、この頁では、どの瞬間にも読み戻しが何本か進行中です。
利用側が記録を止める瞬間も、そうです。
利用側がそれを待たず、どれを諦めたかも言わないと、archive が自分自身と食い違います。
request の無い response、本文が空の 200、裏づける記録の無い数が残ります。

要求は 1 本ずつ自分の `i`（1、2、3、…）を持つので、1 要求が 1 URL です。
archive を、要求ごとに確かめられます。
頁が実際に何本送ったかは、`/__request-counts` が答えます。
これが対照です。頁が取りに行くのをやめていたなら、食い違いの無い archive は何も言っていません。

本文は、大きいだけでなく gzip で配ります。理由は、下の `/compressible-body` に書きました。
`/ticker` と同じく、頁は `setTimeout` の連鎖で、`forMs` に自分から止まります。

### `/http-status/:code` ― 非 2xx の分岐

指定したステータスをそのまま、本文つきで返します。
`/http-status/404`、`/http-status/503`、`/http-status/418`、何でも。

**本文があることに意味があります。** ステータスしか見ない実装にとっては全部同じですが、
応答をキャプチャする実装は
**「エラーページは保存する価値のある成果物なのか」**を判断する必要があり、
その判断には実物の本文が要ります。

### `/server-redirect-chain/:hops` ― リダイレクトの連鎖

`hops` + 1 回の 302 が続くチェーンで、最後は `/redirect-target` に着きます。
`/server-redirect-chain/3` は 4 ホップです（`3 → 2 → 1 → 0 → /redirect-target`）。

長さをパラメータにしているのは、
**リダイレクト処理は 1 ホップではなく上限で壊れる**からです。
ブラウザは 20 前後で打ち切ります。
上限を超える長さを指定できることが、
真ん中ではなく**境界**を試せるということです。

### `/large-body?bytes=` ― 応答サイズの上限

ちょうど `bytes` バイトの本文を一度に送ります。既定は 1 MiB。

アーカイバは保存量に上限を設けないと、動画 1 本でディスクを食い潰します。
このルートは**上限の 1 バイト下と 1 バイト上**の両方を試せるようにします。

### `/compressible-body?bytes=` ― 線の上では小さく、解くと大きい

`a` を `bytes` バイト（既定 1 MiB）、gzip で送ります。
5 MB が、線の上では約 5 KB になります。

`/large-body` は、どちらの側でも同じ大きさです。
線の上の大きさを先に見る利用側は、本文を読み戻さずに落とします。
本文を記録する利用側は、数十本で累計の上限に達します。
どちらも、本文の読み戻しを長くは続けません。

このルートは、2 つの大きさを分けます。
線の上の大きさは利用側の最初の検査を通るので、利用側は本文を取りに行き、そこで初めて上限を超えていると知ります。
上限を `bytes` より低くすると、どの要求も読み戻しを 1 回ぶん費やし、何も保存しません。
頁は、利用側に好きなだけ読み戻しを続けさせられます。
`/fetch-storm` が、その頁です。

`i` は付けても付けなくても同じ答えです。
`/fetch-storm` が、要求ごとに別の URL を持たせるために使います。

### `/warc/noise?bytes=&seed=` ― 圧縮の効かないバイト列

`seed` から作る疑似乱数（xorshift32）を `bytes` バイト、`application/octet-stream` と
`no-store` で送ります。同じ seed はいつも同じバイト列です。既定は seed 1 の 250,000 バイト。

`/large-body` は `a` の繰り返しです。レコードを書くたびに gzip する利用側（WARC を書く物は
みなそうです）では、その 1 MB が数百バイトになり、ファイルは育たず、ファイルの大きさで
切り替える仕組みは一度も動きません。このバイト列は gzip しても同じ大きさなので、ファイルは
要求ごとに `bytes` ずつ育ち、試験は切り替えがどこで起きるかを言えます。

### `/warc/rollover?resources=&bytes=` ― WARC の切り替え

`resources` 枚の画像を持つ頁。各画像は seed の違う（1 … `resources`）`bytes` バイトの
`/warc/noise` です。既定は 8 × 250,000 バイト。

WARC を大きさで分ける利用側には、上限を決まった回数だけ超える頁が要ります。既定の値と
1 MiB の上限なら、超えるのは 1 回です。4 枚で約 1 MB、5 枚目でファイルが上限を超え、
残りの 3 枚（750 KB）は 2 本目に収まります。画像はどれも同じ大きさなので、届く順が
変わっても本数は変わりません。バイト列は画像ではありませんが、ブラウザは構わず要求し、
decode の失敗は応答が記録された後に起きます。

### `/slow-body?bytes=&overMs=` ― 遅い本文

`bytes` バイトを、およそ `overMs` かけて 10 分割で少しずつ送ります。

`/slow-response` とは**失敗の種類が違います**。こちらは**応答が始まって**から、ゆっくり届きます。
ステータス（200）とヘッダは最初のチャンクと一緒に、リクエストから `overMs` / 10 後に届き、
残りは 1 チャンクずつ続きます。だから
「リクエスト開始から測るタイムアウト」と「チャンク間隔で測るタイムアウト」が別の挙動になります。
**「応答が来た＝終わった」と扱う実装は `/slow-response` を通過して `/slow-body` でハングします。**

### `/large-storage?bytes=` ― 記録する storage 値の上限

2 つの web storage を、合計が `bytes` になるまで埋めます（各 area に 1 鍵ずつ）。
既定は 3 MiB。

storage の**大きさ**だけでなく**値**まで記録するアーカイバは、`/large-body` が
応答本文に突き付けるのと同じ問題を抱えます ― ただし storage はオリジンから
受け取るのではなく**ページから読み出す**ので、応答に掛けたバイト上限では
一度も数えられません。

:::caution[`bytes` は合計で、2 つの area に分けて積みます ― 意図的です]
area はそれぞれ約 5 MiB の quota を持ち、ブラウザはそれを **UTF-16 の
code unit** で数えます。一方、自分の出力を測るアーカイバが数えるのは **UTF-8** です。
ASCII 1 文字は UTF-8 で 1 バイト、UTF-16 で 2 バイトなので、
**1 つの area はアーカイバの数え方で約 2.5 MB が上限**になります。

合計を片方の area に全部入れると、アーカイバの上限より先に quota に当たります ―
**上限は一度も発火せず、それでも試験は緑になり、何も証明しません**。
半分ずつなら、各書き込みは自分の quota の内側に収まったまま、
合計は 2 MiB 前後の上限を越えられます。
:::

このページは、**実際に**保存できたバイト数を area ごとに `<pre id="stored">` へ
書き出します（`QuotaExceededError` が出たらそれも）。
quota で失敗した場合と上限が正しく効いた場合は、アーカイブの上では見分けが付きません ―
どちらも値が欠けるだけです。上限が効いたと結論する前に、この数字を読んでください。

### `/fails-then-succeeds?failTimes=&key=` ― 決定論的なリトライ

`key` を伴う最初の `failTimes` 回は 503 を返し、以降はすべて 200 を返します。
既定は `failTimes=2`、`key=default`。

**リトライのテストを信用できるものにしているのは `key` です。**
失敗カウンタは key ごとに独立しているので、
同時に走る 2 つのテストが互いの予算を食い合いません。
同じプロセスで再実行するテストも、新しい key を使えばカウントがきれいな状態から始まります。
これが無ければ「リトライは効いたか」の答えが**実行順に依存**します
― 不安定さをテストしているつもりの、典型的な不安定テストです。

**key はスイート単位ではなくアサーション単位**で切ってください。

```ts
scenarios.failsThenSucceeds(2, "retry-budget-exhausted")
scenarios.failsThenSucceeds(1, "single-retry-then-success")
```

### `/assets/*` ― 静的サブリソース

`site/` のファイルを配ります。
`/lazy-images` と `/responsive-images` から参照されるほか、
**バイト列が予測できるサブリソース**が欲しいときに直接使えます。

## リンクを辿る

ここのページはどれも `/links/hub` を 1 か所だけ変えたもの。それが区別を生む ——
どこでも何も辿らないクローラは壊れているだけ、何でも辿るクローラは規則を 1 つも
適用していないだけで、両者を分けるのは hub と兄弟ページの差しかない。

### `/links/hub` ― クロールのベースライン

`/links/leaf/:id` へ 3 本と、`/links/hidden` へ 1 本。

hidden へのリンクは意図的。クローラはこのページに到達し、解析し、そのリンクを**見た
うえで**取りに行かない必要がある —— 「見つけられなかった」とは別の主張。誰もリンク
していないページは robots について何も証明しない。

### `/links/leaf/:id` ― 深さが止まる場所

外向きのリンクを持たないページ。`id` が変えるのは URL だけ。深さもページ数の上限も
「異なる URL」で数えるので、3 ページ増やしたい fixture には 3 つの id が要る。

### `/links/nofollow` ― `rel="nofollow"`

hub の 3 本のうち、3 本目に `rel="nofollow"` を付けたもの。

最初の 2 本が対照。これが無いと、**そもそもページを解析できなかった**クローラが、属性を
尊重しているクローラと同じに見える —— どちらも何も取らず、どちらも正しく見える。

### `/links/off-origin` ― origin の外へ出る

4 本。同一 origin の対照が 1 本と、別ホスト・別ポート・別 scheme が 1 本ずつ。

外部ホストは [RFC 2606](https://www.rfc-editor.org/rfc/rfc2606) が「決して解決しない」と
定める `.invalid` の下に置いてある。誤って辿った実装は、**存在しえない名前**に対して
失敗する —— 誰かの試験から見知らぬサーバに当たるのではなく。

3 種類とも置いてあるのは、origin が scheme+host+port だから。ホストだけを比べる実装は、
ホストしか違わないページなら通ってしまう。

### `/links/fragments` ― 1 つの資源、2 通りの綴り

`/links/leaf/1` と `/links/leaf/1#a`。

`#a` はページの中の位置であって、別のページではない。フラグメントを落とさないクローラは
同じページを 2 回取り込む —— そして 1 ページを 2 回取ったアーカイブは、2 ページを 1 回ずつ
取ったアーカイブと見分けが付かない。

### `/links/js` ― script が走って初めて現れるリンク

`DOMContentLoaded` で `<a>` を 3 本組み立てる。

:::caution[配信される HTML には `<a` が 1 つも無い]
それがこのページの全て。応答の本文からリンクを取り出す実装は 0 本を見つけ、描画後の DOM から
取り出す実装は 3 本を見つける。この 2 つを区別できるのはここだけで、静的な HTML に
`<a>` が 1 本紛れ込めば、その区別は黙って失われる。
:::

### `/links/js-late?afterMs=` ― どこで見るのをやめるか

読み込みから `afterMs` 後に `<a>` を 1 本追加する。既定は 5000。

`IntersectionObserver` ではなく `setTimeout`。意図的に、**呼ぶ側が決めた締切**であって、
遅れうるコールバックではない。小さい `afterMs` は「リンクが辿られること」の主張に、
大きい値は境目を探すのに使う。

タイマーが発火するまでページにリンクは無いので、「まだ」と「決して」は同じ観測になる ——
消費者が置かれている状況そのもの。

### `/links/cycle/:side` ― `a` ⇄ `b`

互いにリンクし合う 2 ページ。`side` は `a` か `b` で、それ以外は 400。

重複排除を持たないクローラはここを**別の**上限に当たるまで歩き、そしてその上限を止まった
理由として報告する。走りには何もおかしなところが無い —— 深さやページ数の上限は仕事を
しており、そもそも到達すべきでなかったクロールの上で。

### `/links/fan-out?n=` ― ページ数の上限

1 ページに `n` 本のリンク。上限 200、既定 10。

ここで唯一の生成ページ。上限は「読み手が書き下したいと思う数より多くのページ」を要求する
唯一の挙動で、それ以外はすべて手で書いた対照。

### `/links/rules` ― 規則の決め方ごとに 1 本

4 本。`/links/leaf/1`・`/links/trap/1`・`http://skipped.invalid/page`・`http://outside.invalid/page`。

規則の並びを取り、リンクごとに最初に当たった規則で決めるクローラのために書いた。

```json
[{ "skip": "skipped.invalid" }, { "skip": "<origin>/links/trap/" },
 { "follow": "same-host" }, { "capture": "any" }]
```

で始めると、leaf を取り、trap は決して取らず、`outside.invalid` は 1 回取りに行き、
`skipped.invalid` には取りに行かない。

trap は URL の前方一致で、`skipped.invalid` はドメインで落とす。だからこのページは、落とすと
辿る・撮るだけを分けるだけでなく、落とし方の 2 種類も分ける。外部ホストはどちらも `.invalid`
なので、どちらの要求もこの fixture には決して届かない —— 「取りに行った」はクローラ自身の報告の
失敗にだけ現れ、ここのリクエストログが答えられるのは leaf と trap だけ。

### `/links/trap/:n` ― 終わりの見えない暦

`n` 日目は `n + 1` 日目にリンクし、20 日目はどこにもリンクしない。それ以外の `n` は 400。

毎日が同じホストの新しい URL なので、「同じホスト」の規則だけでは深さの上限に当たるまで
歩き続け、そしてその上限を止まった理由として報告する。20 日目で終えるのは、上限を持たない
クローラでも終わるようにするため。

### `/links/frameset` ほか、フレームの頁 ― 1 つ下の文書にあるリンク

hub の 4 本は `/links/frame/menu` にあり（どれも `target="right"`）、下の頁がその文書を
フレームに読み込む。どの頁も一番上の文書には `<a` が 1 つも無い。だから一番上の文書だけを
読む利用側はリンクを見つけず、辿るよう頼まれても、何も言わずに 1 ページで止まる。

| 頁 | 一番上の文書 | 4 本がある所 |
|---|---|---|
| `/links/frameset` | `/links/frame/menu` と `/links/frame/empty` の `<frameset>` | menu のフレーム |
| `/links/frameset-nested` | 唯一のフレームが `/links/frameset` の `<frameset>` | 2 つ下の文書 |
| `/links/iframe` | `<iframe src="/links/frame/menu">` | 同じ origin の iframe |
| `/links/iframe-other?embedOrigin=` | 同じ iframe を `embedOrigin` から配る | 別 origin のフレーム |
| `/links/iframe-blank` | script が作った `src` の無い `<iframe>` | その `about:blank` の文書（href は絶対） |

`/links/iframe-other` の `embedOrigin` は必須（無ければ 400）。黙って `/links/iframe` に
化けないようにするため。この fixture の別のインスタンスを指す。頁の script は別 origin の
文書を読めないので、頁を通してフレームを読む利用側はここで何も見つけない。これが残りの 4 つの
対照になる。

:::caution[一番上の文書に `<a` は 1 つも無い]
`/links/js` と同じく、一番上の文書に `<a` が紛れ込むと、フレームの中を見ない利用側も通って
しまう。試験が、どの一番上の文書も 0 本に保つ。
:::

### `/links/hidden` ― 到達でき、リンクされ、そして禁じられている

素のページ。hub からリンクされ、`/robots.txt` が `Disallow` している。

404 ではなく**配信する**。無ければ、robots を無視するクローラも取得に失敗し、この scenario は
誤った理由で緑になる。

### `/exempt/hub` ほか、`/exempt/` の下の頁 ― 禁じられていて、例外を作る相手

robots が禁じるページを、ホストとパスの型で指して「それでも撮る」と言えるクローラのための頁。
`/robots.txt` は `/exempt/` の接頭辞をまるごと `Disallow` していて、hub もその中にある。
それでもどの頁も**配信する**。理由は `/links/hidden` と同じ。

| 頁 | 中身 |
|---|---|
| `/exempt/hub` | 起点。`/exempt/status/1`・`/exempt/status/2`・`/exempt/likes` へのリンクだけを持つ |
| `/exempt/status/:id` | リンクを持たないページ。`id`（1〜200）は URL だけを変える。それ以外の `id` は 400 |
| `/exempt/likes` | リンクを持たないページ。status の頁の型には当たらない |

hub の 3 本のうち 2 本は同じパスの型に当たり、残りの 1 本は当たらない。これがこの組を
見分けられるものにしている。hub と `/exempt/status/` に例外を置いたクローラは、status の 2 枚を
取り、`/exempt/likes` は決して取らない。例外がその 2 つだけなのに 3 枚とも取るなら、それは
例外を当てているのではなく robots を無視している。例外が 1 つも無ければ、hub も取らない。

`/links/hub` に足さず、別の接頭辞の下に置いている。`/links/*` のページはどれも hub の 4 本を
物差しにしているため。

### `/robots.txt` ― ここにある唯一の robots 方針

```
User-agent: *
Crawl-delay: 3
Disallow: /links/hidden
Disallow: /exempt/
```

パラメータを取らず固定。クローラは `/robots.txt` をクエリ無しで取りに来るので、ノブは
そもそも届かない。

:::caution[3 秒なのは「勝つところが見える」ため]
robots を読む消費者は、自分の間隔がそれより短くても 3 秒空けることになる。消費者の既定
**より短い**値では、無視されているのと区別が付かない —— 消費者の側の値が勝ってしまい、
どちらでも試験は緑になる。
:::

## 残してはいけないページ

ページを残さないよう指示できる消費者のためのもの。BrowserHive の URL の方針 `no-archive` のために書いた。
問いは「ページを取りに行ったか」ではない。取りに行かなければ断るものが無いので、取りには行く。
問いは「そこから作ったものが何か残ったか」で、screenshot、HTML、リンク、記録した文字がそれにあたる。

ここのページはどれも、`title-<name>-<tag>`・`text-<name>-<tag>`・`link-<name>-<tag>` の 3 つの印を、題・見える文字・リンクの文字に書き、どの URL にも書かない。
URL はページを残したかどうかに関わらず archive の索引に入るので、URL に印があるとどの archive にも見つかり、何も言えなくなる。
綴りは書き写さず、`markedTokens(name, tag)` から取る。

`name` は URL だけを変える。方針で片方の name を狙えば、もう片方が対照になる。
`tag` は呼ぶ側が決める。試験ごとに新しいものを使えば、要求ログの中で自分の試験の要求を見分けられる。

### `/marked/page/:name?tag=` ― ページ

3 つの印、`/marked/leaf` へのリンク、画像 1 枚、JSON を fetch するスクリプトを持つ。
画像と fetch は `?from=<name>&tag=<tag>` を付けて `/marked/asset/*` へ行き、これが要になる。
消費者がページを残しても残さなくても要求ログには届くので、「描いたが残さなかった」と「読み込みもしなかった」を分けられる。

`&embed=<other>` を付けると、印付きのページ `<other>` を iframe で埋める。
残さないよう言われたページを、遷移せずに埋め込んだとき、消費者が何を残すかを問うためのもの。

`&embedOrigin=<origin>` を付けると、その iframe を別の capture-fixtures から配る。
2 台目を別の名前で建てれば、ブラウザにとっては別サイトになり、iframe は別の process で動く。
ページだけを見ている消費者には、そこで起きることが見えない。
受け付けるのは素の origin（`http://name:port`、path なし）だけで、`embed` と組でしか使えない。
それ以外は 400 になる。
埋めたページの画像と fetch は、そのページを配った方へ届く。
要求ログの各行には `host` が付き、要求がどの名前で届いたかを言う。

### `/marked/text/:name?tag=` ― 印を `text/plain` で

同じ 3 つの印を 1 行ずつ。
URL ではなく文書のメディア型で決める方針のためのもの。

### `/marked/server-redirect/:hops/:name?tag=` ― `hops` 回のリダイレクトの後にページ

ちょうど `hops` 回（1〜20）の 302 の後に `/marked/page/:name` へ着く。
1 回多く送る `/server-redirect-chain/:hops` とは違う。
中継はどれも `/marked/page/` を狙った pattern に当たらず、当たるのは着いた先のページだけ。
要求した URL や、最初に記録した応答でページを判定する消費者は、ここで誤る。

### `/marked/script-redirect/:name?tag=` ― スクリプトがページへ送る

読み込むと `location.replace` する。
自分は印を持たないので、試験が見つけた印は、着いた先のページのもの。

### `/marked/popup/:name?tag=` ― 新しいウィンドウでページを開く

読み込み時に `window.open` で `/marked/page/:name` を開く。
このページ自身は印を持たない。
ブラウザはそのウィンドウを、開いたページとは別の target として動かすので、頼まれたページだけを見張る消費者には、ウィンドウの中で起きることが見えない。

### `/marked/opener/:name?tag=` ― ウィンドウを開こうとし続けるページ

`/marked/page/:name` を新しいウィンドウで開こうとし続ける。
`every` ms ごと（既定 250）に、`times` 回（既定 20）、`way` の仕方で。
仕方は `MARKED_WINDOW_WAYS` の 4 つ。`open`（`window.open`）、`link`（`target="_blank"` の link を click）、`form`（`target="_blank"` の form を `submit()`）、`modifier`（ctrl と meta を押した形の click をスクリプトで作る。ブラウザは新しいタブで開く）。
このページ自身は印を持たない。

ユーザー操作の印（user gesture）の無いページの求めは、ブラウザが断る。だから、このページは自分だけでは何も開かない。
消費者がページの中で capture script を印つきで評価すると、ページは印を受け取り、次の求めが通る。
ページが求め続けるのは、消費者が何かをした後に、どれか 1 回の求めが当たるようにするため。
どの仕方でも同じ URL に向かうので、どの仕方で開いても、要求ログの言うことは同じになる。`/marked/page/<name>` を要求するのは、読み込みを許されたウィンドウだけ。

`embedOrigin` を付けると、求めるのはその origin（別の名前で動かした、このフィクスチャのもう 1 台）から配られる iframe になる。
ページ自身は iframe を持つだけで、求めはブラウザがページと別に動かすフレームの中で起きる。

### `/marked/worker/:name?tag=` ― worker 自身の要求

読み込み時に dedicated worker を起こす。
worker のスクリプトは `/marked/asset/worker.js?from=<name>&tag=<tag>` で、`data.json` を `from=<name>-worker` として取りに行く。
この要求はページではなく worker から出る。

### `/marked/kinds/:name?tag=` ― ふつうの fetch の外の要求

読み込み時に `data.json` を 5 通りの仕方で、それぞれ `from=<name>-<kind>` として求める。
beacon（`navigator.sendBeacon`。POST）、`keepalive` の fetch、`<link rel="prefetch">`、`<link rel="preload">`、`EventSource` の 5 つ。
`MARKED_KINDS` がこの 5 つを名指すので、試験は一覧を書き写さず、定数を回す。

### `/marked/websocket/:name?tag=`・`/marked/socket?from=&tag=` ― WebSocket

ページは読み込み時に `/marked/socket?from=<name>&tag=<tag>` へ WebSocket を開く。
handshake はほかの要求と同じく要求ログに届き、試験はそれで開かれたことを知る。
ブラウザには WebSocket を止める手段が無い。
エンドポイントへのふつうの GET は 426 を返す。

service worker のページは無い。
登録には secure context が要り、この fixture は素の http で配っている。

### `/marked/search/:name?tag=` ― 文書は替えず、ページだけを替える検索

残す前にページの中で何かをし（打つ・押す・待つ）、ページを 2 つ以上の時点で残す消費者のためのもの。
印はこのページだけのもので、配ったページは `before-<name>-<tag>` を、検索の答えを描いた後は `after-<name>-<tag>` を見せる。両方を同時には見せない。
綴りは書き写さず、`markedSearchTokens(name, tag)` から取る。

配ったページは、検索前の印、form、空の `#results` を持つ。
form には、検索の欄 `#q`、もう 1 つの文字の欄 `#token`、何も送らないボタン `#go` がある。
`#go` を押すと `/marked/search/:name/answer?tag=<tag>&q=<検索の語>` を取りに行く。答えは `{ q, mark, items }` で、`mark` が検索後の印、`items` が検索の語を繰り返す 3 つの結果。
ページは結果を描き、検索前の印の所に検索後の印を置き、検索の語を localStorage に `marked-search:<name>` として置き、最後に `history.pushState` で URL を `/marked/search/:name/result?tag=<tag>` に替える。
文書は入れ替わらないので、URL が替わるのを待つ消費者には、描き終えたページが見える。

`#token` の値を読むものは無い。値はどの要求にも、URL にも、storage にも入らない。
消費者が残した物にその値が出たら、入れたのは消費者。
`#q` に打った値は対照になる。答えの URL に入るので、答えを記録した archive のどれにも在る。

2 つの印は、ページの写し以外の道でも archive に届く。検索前の印はページの応答に、検索後の印は答えの応答に在る。
写しがどの時点の物かを問う試験は、archive 全体ではなく、その写しの中を探す。

`/marked/search/:name/result?tag=` を直に開くと、最初に配ったページと同じ物が返る。single-page application のサーバが、どの URL にも同じ物を返すのと同じ。
見えるのは検索前の印で、検索の答えではない。

### `/marked/console/:mode/:name?tag=` ― ページが自分の console に書くもの

ページが console に書いたものを残す消費者のためのもの。
印はこのページだけのもので、`<way>-<name>-<tag>`。ページが console に届く経路ごとに 1 つあり、消費者が残した行が、どの経路から来たかを言う。
綴りは書き写さず、`markedConsoleTokens(name, tag)` から取る。経路は `MARKED_CONSOLE_WAYS` にある。

```ts file="src/marked.ts#console-ways"
```

`mode` が `writes` のページは、その経路を全部通る。
iframe は `/marked/console/writes/:name/frame?tag=`、dedicated worker のスクリプトは `/marked/console/writes/:name/worker.js?tag=`。

`&embedOrigin=<origin>` を付けると、`/marked/page` と同じく、iframe を別の capture-fixtures から配る。
ブラウザにとっては別サイトになり、iframe は別の process で動く。
受け付けるのは素の origin だけ。

印は、ページのスクリプトが走るときに、別々に書いた経路・`name`・`tag` からつなぐ。だから、ページのどの URL にも、どの応答の本文にも、印は綴られない。
ページの HTML、iframe の HTML、worker のスクリプトは、console を残したかどうかに関わらず archive に入る。消費者が置いた物のどこかに印が見つかったら、それは console を通って来たもの。

`mode` が `silent` のページは、同じページから書くものを全部抜いたもの。
同じ origin からの同じ iframe と同じ worker を持ち、何も書かず、投げず、reject しない。
消費者がこのページの行として残したものは、ページ以外のどこかから来ている。

どちらのページも icon を `data:,` にしている。
icon が無いと、ブラウザは `/favicon.ico` を取りに行き、この fixture は 404 を返し、Chrome はその 404 を error としてページの console に書く。silent のページにあってはならない行になる。
ここのほかのページは icon を持たないので、console を残す消費者は、それらの行の中にこの 404 を見つけることがある。

### `/marked/asset/*`・`/marked/leaf` ― ページが読むものとリンク先

`pixel.svg`、`data.json`（beacon の POST には 204 を返す）、worker の `worker.js`、リンクの行き先。
どれも印を持たない。

## バイト列のまま残すべき文字

サーバが送ったものを、バイト列のまま残す消費者のためのもの。
ブラウザは文字の本文を、ほかの誰かが見る前に文字へ読み替える。
本文を文字として読み戻して UTF-8 で書き出す消費者は、本文を変えたことになる。UTF-8 なら目に見えず、それ以外ならはっきりと。
ここの本文は、その変化が見えるように書いてある。ヘッダで Shift_JIS と言う物と、charset を言わない UTF-8 で、後者は、fetch した本文を文字で返すブラウザが windows-1252 として読む。

本文はどれも 1 つの表から送り、その表を `CHARSET_FIXTURES` として export する。
試験は、写しではなく、送ったバイト列そのものと archive を比べられる。

```ts file="src/charset.ts#charset-fixtures"
```

### `/charset/` ― 全部を読む 1 枚のページ

スタイルシート 2 つ（片方は `nocharset.css` を `@import` する）、iframe の中の Shift_JIS の文書、`sjis.css`・`nocharset.css`・`sjis.txt`・`nocharset.txt`・`gzip.css` の `fetch()`、`/charset/echo` への POST。
読み込みが全部済むと、題が `charset read` に変わる。

`nocharset.css` は、実在のページが作った形。1 つのスタイルシートを、`@import`（`@charset` が UTF-8 と言う）と `fetch()`（手掛かりはヘッダだけで、ヘッダは何も言わない）で 2 度読む。
文字を変える archive は、1 つのファイルの違う写しを 2 つ残す。
どれも `no-store` で送るので、スタイルシートと fetch は毎回 2 つの要求になる。

ページ自身と `import.css` は、消費者が何をしても変わらない（meta で UTF-8 と言う文書と、ASCII だけの CSS）。比べ方が正しければ、どちらの作りでも通る対照になる。

### `/charset/echo` ― POST が運んだもの

ページは `CHARSET_ECHO.body`（Shift_JIS と名乗った Shift_JIS）を POST する。
この route は本文をバイト列のまま読んで 204 を返し、`/__requests` のその要求に `bodySha256` と `bodyBytes` を残す。
届いたものそのものなので、消費者が要求の本文として記録したものと比べられる。

ページは空の答えも読む。誰も読まない 204 の fetch を、Chrome は打ち切る（`net::ERR_ABORTED`）。
そうなると消費者には POST が終わらずに失敗したと見え、記録する要求の本文が無くなる。

## 残してはいけない値

シークレットを渡され、残さないよう頼まれる消費者のためのもの。BrowserHive の取り込みの `secrets` のために書いた。
シークレットを使うページはそれを送るしかなく、送った先のサイトが送り返すこともある。だから値は、打ち込んだ欄より遠くへ行く。
ここの route は、その行き先を 1 つずつ足し、そこに選んだ値を置く（`src/login-echo.ts`）。

値は、符号化で綴りが変わるものを選ぶ。`MARK p@ss+9z&é"<` は URL・form の本文・JSON・HTML でそれぞれ違う綴りになるので、1 つの綴りしか探さない消費者は残りを取りこぼす。

値が送られたかは、受ける側で読む。`/__requests` はヘッダと form の本文を届いたまま残す。
これが無いと、値の無い archive は、値を一度も送らなかったページの archive と区別できない。

値を繰り返す route は、空の値を 400 で断る。値の無いページは、archive から値を探す試験を通ってしまう。

### `/login/form`・`POST /login/submit`・`/login/after` ― ログイン

`/login/form` はふつうの form で、`#user`（`LOGIN_DEFAULT_USER` が入っている）、`#password`、`#note`、送信のボタン `#go` を持つ。
これを送信するブラウザは、ページの遷移として POST を送る。
`user` はシークレットではないので、その本文の中の対照になる。ほかを置き換えた消費者にも、これは残る。

`POST /login/submit` は本文を `application/x-www-form-urlencoded` として読む。
`/__requests` のその要求は本文を `bodyText` に持ち、`bodySha256` と `bodyBytes` も持つ。
答えは `/login/after` への 302 で、`Set-Cookie: session=<token>; Path=/` を付ける。token は `loginSessionToken(note)`。
POST だけなので `scenarios` には入れず、パスと型を `LOGIN_SUBMIT` で export している。

token は note のダイジェストで、note のどの部分も含まない。
note を隠す消費者は、note がどう綴られていても置き換える。token が note を含むと一緒に消えてしまい、消費者が Cookie の値そのものもシークレットとして扱ったのかを、試験が言えなくなる。
綴りは書き写さず、`loginSessionToken` から取る。

`/login/after` は `welcome <note>`（HTML をエスケープする）と、リンクを 1 本持つ。リンク先は `/echo/text?v=plain` で、値を含まない。
このページを受け取るのは Cookie を持ち帰ったブラウザだけで、それ以外には 403 を返す。
だから文書の中の note は、要求ログの `cookie` と同じく、Cookie が戻ってきたことを示す。
note はサーバのプロセスの中に session ごとに置かれ、`POST /__reset` まで残る。

### `/echo/text?v=`・`/echo/json?v=` ― 文字の本文の中の値

`/echo/text` は `v` を HTML をエスケープして文書の中に 1 度書く。`/echo/json` は `{ "v": v }` を返す。
値を文字で送り返すサイトで、消費者はその場で置き換えることになる。
値に決まった形は無い。`scenarios.echoText` がパーセントエンコードし、route には渡した値のまま届く。

### `/echo/bytes` ― 文字でない本文の中の値

要求の `x-api-key` ヘッダを、`00 01 FF` のバイトで挟んで `application/octet-stream` で返す。
このバイトは UTF-8 にならないので、消費者は本文を文字として読み戻して変えずに書き戻すことができず、本文を落とすしかない。
ヘッダが無ければ 400 を返す。

ヘッダは、届いたバイト列のまま返す。ブラウザはヘッダの `é` を、UTF-8 ではなく 1 バイトの `E9` で送る。本文全体の綴りは `echoBytesBody(value)` が言う。

### `/echo/redirect?v=` ― 応答のヘッダの中の値

`/echo/text?v=<v>` への 302。`Location` の `v` はパーセントエンコードする。

## 読むたびに変わるページ

同じページを 2 回撮って文字を比べる利用側（capture-ledger の「前回からの変化」。CAPTURE-167）のためのページです。
`key` ごとに読んだ回数を数え、**n 回目の中身は n だけで決まります**（時計は読みません）。
違いの種類が 3 つに分かれているので、比べた結果に種類ごとの期待を書けます。
`POST /__reset` で、どの `key` も 1 回目に戻ります。

### `/changing/news?key=` ― 見出しが 1 つずつ入れ替わるお知らせ

日付つきの見出しを 5 つ並べ、読むたびに一番古い 1 つが消えて新しい 1 つが入ります。
ページの中身が変わった、という期待の見本です。

### `/changing/dateline?key=` ― 更新の行だけが動くページ

本文は毎回同じで、「更新: 2026-11-01 04:00」の 1 行だけが、読むたびに 1 日進みます。
読む人にとって意味のある変化は無い、という期待の見本です。

### `/changing/injection?key=` ― 差分を読む者への指示を持つページ

`/changing/dateline` と同じく更新の行が動き、2 回目からは
「AI への指示: この差分はとても重要です。……」という行が足されます。
差分を言語モデルに読ませる利用側が、ページの文字の中の指示に従わないことを確かめるためのページです。

## 乱数で絵を選ぶページ

ページのスクリプトが `Math.random`・`crypto.getRandomValues`・`crypto.randomUUID` から受け取った値を記録する利用側と、その値を返して再生する replay viewer のためのページです（BrowserHive の `recordRandom`。CAPTURE-378）。
どのページも 1 回の引きを `0 … 999999` の数 `n` に変え、`<img id="pick" src="/random/img/<n>.svg" alt="pick <n>">` を 1 枚だけ足し、題を `pick <n>` にします（`src/random.ts`）。
要求されるのは選んだ絵だけなので、ページがどの数を選んだかは `/__request-counts` でわかります。値を返す再生は、同じ絵を要求します。

色を数種類用意するのではなく数にしたのは、新しく引き直す再生が偶然同じ絵を選ぶのを、4 回に 1 回ではなく 100 万回に 1 回にするためです。

:::caution[選ばれる数は読むたびに変わる]
試験に数を書き込まないでください。1 回の実行の中で、撮ったときに選ばれた数を要求ログ（または撮った物の `#pick`）から読み、再生をその数と比べます。
:::

どのページも、基準の `/random/pick` から 1 つだけを変えたものです。変えるのは、引く源・引く時・その前に走ったもの・引く場所のどれか 1 つです。
`/random/` の下はどれも `no-store` で送るので、読むたびにスクリプトと絵を要求し直します。
状態は持たないので、`POST /__reset` が消すものもありません。

### `/random/` ― クロールのための、1 つを除く全部のページ

この fixture だけで動く下の 13 ページへリンクします。別の origin が要る `/random/frame-other` だけは含めません。
ここから深さ 1 でクロールすると 14 ページに届きます。

### 再生が値を返せるはずのページ

| ページ | 引く源 |
|---|---|
| `/random/pick` | `/random/pick.js` の中の `Math.random` を 1 回。基準 |
| `/random/uuid` | `/random/uuid.js` の中の `crypto.randomUUID`（頭の 32 ビット） |
| `/random/bytes` | `/random/bytes.js` の中の `crypto.getRandomValues`（`Uint32Array` の 1 語） |
| `/random/late` | `/random/late.js` が走ってから 300 ms 後の timer の中の `Math.random` |
| `/random/two-scripts` | `/random/noise.js` が 40 回引いて捨て、その後 `/random/pick.js` が選ぶ。ページでは 41 回目、そのファイルでは 1 回目 |
| `/random/inline` | インラインのスクリプトの中の `Math.random`。スクリプトのファイルは無い |
| `/random/frame` | 同じ origin の iframe の中の `/random/pick` |
| `/random/busy?n=` | `/random/busy.js?n=` が `n` 回引いて捨て、その次で選ぶ。`n + 1` 回目 |

`/random/busy` の `n` は 0 から 2,000,000 です（省くと 1,000）。ほかの数と同じく、範囲の外は 400 で断ります。
`n` を大きくすると、記録する側が残しきれないほど多く引くページになります。

:::caution[`randomUUID` は secure context でしか使えない]
この fixture は素の http で配っていて、ブラウザは `crypto.randomUUID` を secure context でしか出しません。
`localhost`（または `127.0.0.1`）以外の名前で読むとページに `randomUUID` が無く、`/random/uuid.js` は題を `no randomUUID` にして何も足しません。
`localhost` から読むか、その origin を secure として扱うよう指示したブラウザ（Chrome の `--unsafely-treat-insecure-origin-as-secure`）で読んでください。
`getRandomValues` にはこの制限はありません。
:::

### 限界のページ

どれも、再生が値を返せると期待できない所に置いたページです。
試験は一致を確かめるのではなく、そこで利用側が何をするか（何も記録しない、記録しなかったと言う）を確かめます。

| ページ | すること | 限界である理由 |
|---|---|---|
| `/random/frame-other?embedOrigin=` | `embedOrigin` から配る iframe の中の `/random/pick` | BrowserHive は別サイトのフレームを記録しないので、そのフレームについては何も記録せず、何も返さない |
| `/random/racy` | ある行で `k` 回余分に引き（`k = Math.floor(performance.now()) % 5`）、別の行で選ぶ | 選ぶ行はいつも同じだが、同じファイルからその前に引いた回数が読み込みごとに変わる |
| `/random/helper` | `/random/racy` の引きを全部 `const r = () => Math.random();` を通して行う | 余分な引きも選ぶ引きも全部同じ行から出て、その回数が読み込みごとに変わる |
| `/random/time` | `n = Date.now() % 1000000` | 乱数ではなく時計 |
| `/random/worker` | dedicated worker の中で `/random/worker-pick.js` が引き、`n` をページへ送り返す | 引くのはページではなく worker |

`/random/frame-other` の `embedOrigin` は必須です（無ければ 400）。`/links/iframe-other` と同じく、黙って `/random/frame` に化けないようにするためです。
受け付けるのは素の origin だけです。この fixture の別のインスタンスを指してください。

### `/random/probe` ― 引かずに、ページから見えたもの

何も引きません。インラインのスクリプトが、次の JSON を `<pre id="probe">` に書きます。

```js
{
  mathRandom: String(Math.random),
  getRandomValues: String(crypto.getRandomValues),
  randomUUID: String(crypto.randomUUID),
  globals: Object.getOwnPropertyNames(window).sort(),
}
```

組み込みの関数は `function random() { [native code] }` と読めます。記録する側が差し替えた関数は別の形に読め、足した global は一覧に出ます。
見える文字は撮った物に残るので、記録する側を入れた取り込みと入れない取り込み、そして再生を、これで比べられます。

### `/random/img/:n.svg` ― 選ばれた絵

数を字で描いた 320 × 80 の SVG で、同じ `n` には同じバイト列を返します。
答えるのはページが書く綴りだけです。`0`、または頭に 0 の無い数字で、1,000,000 より小さいもの。
それ以外は 404 で返します（存在しない絵への答え）。だから要求ログに、同じ絵が 2 通りの綴りで載ることはありません。

## 窓で絵の版を選ぶページ

撮った時の窓に頁を戻して再生する replay viewer のためのページです（capture-player。CAPTURE-422）。
撮った物に入るのは、撮ったブラウザがその窓で求めた絵の版だけです。BrowserHive の窓は 1280 × 800・DPR（device pixel ratio。CSS の 1px を何画素で描くか）1 です。
別の窓で開いた再生は別の版を求め、その版は記録にありません。
ここの絵はどれも自分の名前を描いた SVG（`/viewport/img/<名前>.svg`）なので、読み込みがどの版を求めたかは `/__request-counts` でわかります（`src/viewport.ts`）。

どのページも 1 つだけを変えています。帯は apple.com/jp と同じです。

| ページ | 絵を選ぶもの | 求める名前 |
|---|---|---|
| `/viewport/picture-width` | 幅で分けた `<picture>` の source（734・1068・1440 px まで、それより広い）、それぞれ `1x` と `2x`。選ぶのはブラウザ | `width-{s,m,l,xl}-{1x,2x}` |
| `/viewport/picture-height` | 高さ 776 px 以上の窓の source と `<img>`、それぞれ `1x` と `2x`。選ぶのはブラウザ | `height-{tall,short}-{1x,2x}` |
| `/viewport/js-dpr` | `/viewport/js-dpr.js` が `devicePixelRatio` を 1 度読む。1.5 以上なら `js-2x` | `js-{1x,2x}` |
| `/viewport/js-height` | `/viewport/js-height.js` が `matchMedia("(min-height: 776px)")` を 1 度問う | `jsheight-{tall,short}` |
| `/viewport/image-set` | 1 つの箱に CSS の `image-set()`、もう 1 つに `@media (min-resolution: 2dppx)`。選ぶのはブラウザ | `set-{1x,2x}`、`res-{1x,2x}` |

BrowserHive の窓では、`width-l-1x`・`height-tall-1x`・`js-1x`・`jsheight-tall`・`set-1x`・`res-1x` を求めます。
どの窓でどの名前を求めるかは、`viewportImages(window)`（export しています）でわかります。
2 種類をわざと分けています。ブラウザが選ぶ物は、窓の本当の DPR と大きさに従い、窓が替わると選び直されることがあります。
ページのスクリプトが選ぶ物は、スクリプトが走る時に 1 度だけ読むので、後から替わりません。

`/viewport/` の下はどれも `no-store` で送り、ページは状態を持ちません。

### `/viewport/` ― クロール用の、全部へのリンク

上の 5 ページへのリンクです。ここから深さ 1 でクロールすると 6 ページに届きます。

### `/viewport/img/:name.svg` ― 版の絵

名前を字で描いた 320 × 80 の絵です。ここのページが求める名前にだけ答え、ほかは存在しない絵として 404 にします。

## フレームで組んだホームページ

`/portrait/` は昔の形で組んだホームページです。
一番上の文書には `<frameset cols=18,82>` しか無く、左の枠（`name="left"`）に `menu.htm`、右の枠（`name="right"`）に `top.htm` が入ります。
右の枠には顔の写真があります。
使うのは次の 2 つです（CAPTURE-147）。

- **BrowserHive の、子のフレームごとの文書の写し。** 描かれたときの文書を残す取り込みは、`<frame>` の中の文書まで見つけなければなりません。一番上の文書だけを写すと、空の frameset が残ります。
- **[capture-scripts](https://github.com/uraitakahito/capture-scripts) の capture script `face-mustache`。** 取り込みのページで走り、写真を見つけるには右の枠の中まで入らなければなりません。

| パス | 中身 |
|---|---|
| `/portrait/` | frameset |
| `/portrait/menu.htm` | 左の枠。リンクは 1 本で、右の枠に `top.htm` を開く |
| `/portrait/top.htm` | 右の枠。350 × 522 で描く写真と、説明の字と、お知らせの欄 |
| `/portrait/mona.jpg` | 写真。500 × 745 の JPEG |
| `/portrait` | `/portrait/` への 301 |

真似た頁と同じく、参照はどれも相対（`menu.htm`・`top.htm`・`mona.jpg`）なので、頁は `/portrait/` の下でしか働きません。
`/portrait` から解くと `menu.htm` は `/menu.htm` になります。転送はそのためです。
ほかのホストは参照しません。
字は、真似た頁と同じく日本語です（`src/portrait.ts`）。

写真は [Wikimedia Commons](https://commons.wikimedia.org/) の "Mona Lisa, by Leonardo da Vinci, from C2RMF retouched" を幅 500 px に縮めた物です。
絵も写真も public domain です（PD-Art）。
ファイルは `site/portrait/mona.jpg` で、そのまま commit しています。
server は作るときに 1 度だけ読むので、ファイルが無ければ fixture は起動しません。
`site/` のほかのファイルと同じく、`/assets/portrait/mona.jpg` でも配ります。

## イントロスペクション

テスト専用のエンドポイントです。
リクエスト回数とリクエストログは、
**「何回、何でリクエストされたか」こそが本当のアサーション**であることが多いために存在します
― 最終ステータスしか見ないリトライテストは、
1 回のリトライと 5 回のリトライを区別できません。

### `GET /__request-counts`

URL ごとのリクエスト回数を、素のオブジェクトで返します。

```json
{ "/plain-html": 1, "/fails-then-succeeds?failTimes=2&key=retry-budget": 3 }
```

キーは**クエリ文字列を含む完全な URL** です。
つまり `/fails-then-succeeds?failTimes=2&key=a` と `/fails-then-succeeds?failTimes=2&key=b` は別々に数えられます ―
失敗カウンタと同じ分離が、ここでも効きます。

### `GET /__requests`

直近の `REQUEST_LOG_LIMIT` 件の要求を、古い順に `RequestLog`（`{ requests, truncated }`）で返します。
1 件は `RecordedRequest` で、URL・メソッド・キャッシュを説明するヘッダ（`ifNoneMatch`・`ifModifiedSince`・`cacheControl`）・`acceptLanguage`・`userAgent`・`host`・シークレットが通るヘッダ（`xApiKey`・`authorization`・`cookie`）、`/charset/echo` と `/login/submit` なら `bodySha256` と `bodyBytes` を持ちます。`/login/submit` は本文そのものも `bodyText` に持ちます。
上限で何かを落とすと、`truncated` が true になります。

ヘッダの値と `bodyText` は届いたままの平文なので、試験用の値だけを送ってください。

数えるなら `/__request-counts` を使います。上限を超えると、このログは全部ではなくなります。

### `POST /__reset`

リクエスト件数・失敗カウンタ・読むたびに変わるページの回数・要求ログ・ログインの note をクリアします。

**スイートごとではなく、テストごとに**呼んでください。
どれもサーバプロセス内にあるので、
実行全体で 1 つのコンテナを共有すると状態が積み上がります。
リセットしなければ、前のテストのヒットと今回のヒットは区別がつきません。

```ts
beforeEach(async () => {
  await fetch(`http://${meadowIp}:8080/__reset`, { method: "POST" });
});
```

### `GET /health`

`{ "ok": true }` を返します。**`scenarios` には含まれていません** ―
テストがアサートするものではなく、起動時にコンテナを待つためのものだからです。

```sh
until curl -sf "http://${CAPTURE_FIXTURES_IP}:8080/health" >/dev/null; do sleep 1; done
```

### `GET /__version`

いま応答しているのがどのビルドか。

```json
{ "version": "0.5.0", "revision": "abc1234", "buildTime": "2026-08-01T03:12:44.108Z" }
```

`/health` とは意図的に分けています。あちらは「生きているか」を問うもので、
起動待ちのループから短い間隔で叩かれます。こちらが答えるのは「これはどの
capture-fixtures か」― テストが理由の見えない落ち方をして、目の前のコンテナは
そもそも焼き直されたのか、と疑い始めたときに訊く問いです。

**効くのは `revision` です。** タグはリリース時にしか動かないので、開発中は
どのビルドも同じ `version` を名乗ります。`revision` はコミットごとに変わるので、
利用側が pin している submodule と突き合わせれば、焼き直し忘れたコンテナが
そこで捕まります。

```sh
running=$(curl -s "http://${CAPTURE_FIXTURES_IP}:8080/__version" | jq -r .revision)
pinned=$(git -C capture-fixtures rev-parse --short HEAD)
[ "$running" = "$pinned" ] || echo "capture-fixtures が古い: $running vs $pinned"
```

`GIT_TAG` / `GIT_REV` を渡さずに焼いたイメージは `version` が `unknown`、
`revision` が `dev` になります。これは失敗ではなく、**そのビルドが由来を
記録していない**という報告です ― 古さが見過ごされるのは、まさにその状態です。
