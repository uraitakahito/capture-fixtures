/**
 * Typed URL contract for every consumer (BrowserHive and capture-ledger, which
 * each pin this repo as a submodule) so that scenario paths live in exactly one
 * place and cannot drift between repos.
 *
 * Names say what the route DOES, and parameters say what they MEASURE. A path
 * is read far more often than it is typed, and the reader is usually trying to
 * work out why a test failed.
 *
 * Static scenarios are plain strings; parameterised ones are builder functions.
 * Prefix each with the fixture origin, e.g. `` `http://${ip}:8080` + scenarios.plainHtml ``.
 */
import type { MarkedConsoleMode, MarkedWindowWay } from "./marked.js";

/** How {@link scenarios.markedOpener} asks: which way, how often, how many times, and from where. */
export interface MarkedOpenerOptions {
  /** One of `MARKED_WINDOW_WAYS`. The page's default is `open`. */
  readonly way?: MarkedWindowWay;
  /** Milliseconds between asks. The page's default is 250. */
  readonly every?: number;
  /** How many times to ask. The page's default is 20. */
  readonly times?: number;
  /** Serve the asking iframe from this origin instead of asking from the page itself. */
  readonly embedOrigin?: string;
}

// #region scenarios
export const scenarios = {
  /** Plain 200 HTML, no script and no sub-resources — the success baseline. */
  plainHtml: "/plain-html",
  /**
   * The same page under a policy that forbids eval and reports violations to
   * `CSP_REPORT.path`, so a report in `/__request-counts` means something run in
   * the page (a capture script, or code BrowserHive puts in) broke it.
   */
  cspStrict: "/csp/strict",
  /**
   * Revalidates on every visit (`no-cache` + `ETag`), so a repeat navigation
   * gets a bodyless `304`. The only route here that can produce one.
   */
  cacheable: "/cacheable",
  /**
   * An inline script runs `location.replace(redirectTarget)` as the page is parsed.
   *
   * Destroys the JavaScript execution context mid-capture. A server-side 302
   * does NOT reproduce this — the browser follows that before a page exists.
   */
  clientSideRedirect: "/client-side-redirect",
  /** Where {@link scenarios.clientSideRedirect} and the server chain land. */
  redirectTarget: "/redirect-target",
  /** Below-the-fold `loading="lazy"` image + IntersectionObserver — exercises auto-scroll. */
  lazyImages: "/lazy-images",
  /** A page that grows as it is scrolled, so scrolling never reaches an end. */
  endlessFeed: "/endless-feed",
  /**
   * Image variants a 1280px / DPR 1 capture never requests on its own —
   * `srcset`, `<picture><source>`, `data-srcset` and `poster`.
   *
   * Exercises the capture script `autofetch` (capture-scripts): without it only the
   * control image (`hero.svg`) arrives, because the browser picks one candidate
   * per element.
   */
  responsiveImages: "/responsive-images",

  /** Fixed cookie-consent overlay — exercises banner dismissal. */
  cookieBanner: "/cookie-banner",
  /**
   * Reports what the browser arrived carrying, then overwrites it with `tag`
   * — exercises `session` isolation.
   *
   * Renders one JSON object into `<pre id="arrival">`:
   *
   *   { "cookie": "<tag|fresh>", "local": "<tag|fresh>", "session": "<tag|fresh>" }
   *
   * Reporting a *value* rather than a yes/no keeps the assertion independent of
   * whatever ran before. Reporting *one object* rather than one element per
   * store keeps the reader unchanged when a store is added.
   *
   * `session` is the interesting one: sessionStorage is carried by the tab, not
   * by the browser context, so it is the only key that can tell "the same
   * context was reused" apart from "the same tab was reused".
   */
  cookieAndStorage: (tag: string): string =>
    `/cookie-and-storage?tag=${encodeURIComponent(tag)}`,

  /** Waits `delayMs` before responding at all — exercises page-load timeouts. */
  slowResponse: (delayMs: number): string => `/slow-response?delayMs=${String(delayMs)}`,
  /** Trickles `bytes` bytes over `overMs` — a response that starts, then stalls. */
  slowBody: (bytes: number, overMs: number): string =>
    `/slow-body?bytes=${String(bytes)}&overMs=${String(overMs)}`,
  /** Responds with a body of `bytes` bytes — exercises response-size caps. */
  largeBody: (bytes: number): string => `/large-body?bytes=${String(bytes)}`,
  /**
   * `bytes` bytes that travel as a few kilobytes of gzip — small on the wire,
   * large once decoded.
   *
   * {@link scenarios.largeBody} is the same size on both sides, so a consumer
   * that checks the wire size first never reads the body back at all. This one
   * passes that check and fails the next: the consumer has to fetch the body
   * to learn it is too large.
   */
  compressibleBody: (bytes: number): string => `/compressible-body?bytes=${String(bytes)}`,
  /**
   * `bytes` bytes that gzip cannot shrink, the same bytes for the same `seed`.
   * A consumer that gzips each record it writes can count on its file growing
   * by `bytes` per request — which is what a test of its WARC rollover needs.
   */
  warcNoise: (bytes: number, seed: number): string => `/warc/noise?bytes=${String(bytes)}&seed=${String(seed)}`,
  /**
   * A page whose `resources` images are {@link scenarios.warcNoise} of `bytes`
   * each, with seeds 1 … `resources`. Sized so a consumer's WARC rollover
   * fires: 8 × 250,000 bytes crosses a 1 MiB limit once and leaves two files.
   */
  warcRollover: (resources: number, bytes: number): string =>
    `/warc/rollover?resources=${String(resources)}&bytes=${String(bytes)}`,
  /**
   * Fills both web storage areas until they total `bytes` — exercises the caps
   * a consumer puts on the storage values it records.
   *
   * `bytes` is a **total, split evenly between the two areas**, and that is the
   * whole point of the page. Each area has its own quota (~5 MiB in Chrome)
   * counted in UTF-16 code units, while a consumer measuring an archive counts
   * UTF-8: one ASCII character is 1 byte of UTF-8 and 2 of UTF-16, so a single
   * area tops out near 2.5 MB of UTF-8. Asking for more in one area hits the
   * quota before it reaches a consumer's ceiling, and the consumer's cap then
   * never fires — while its test still passes, for the wrong reason.
   *
   * The page reports what it actually stored, per area, in `<pre id="stored">`.
   * A quota failure and a working cap look identical in the archive (both leave
   * values out), so a consumer should read those numbers before concluding its
   * cap did anything.
   */
  largeStorage: (bytes: number): string => `/large-storage?bytes=${String(bytes)}`,
  /** Responds with an arbitrary HTTP status — exercises the non-2xx branch. */
  httpStatus: (code: number): string => `/http-status/${String(code)}`,
  /** Server-side 302 chain of `hops` + 1 redirects, ending at {@link scenarios.redirectTarget}. */
  serverRedirectChain: (hops: number): string => `/server-redirect-chain/${String(hops)}`,
  /**
   * Fails (503) the first `failTimes` requests for `key`, then succeeds (200).
   *
   * Deterministic, despite what its old name (`flaky`) suggested. `key`
   * isolates counters so parallel tests do not interfere.
   */
  failsThenSucceeds: (failTimes: number, key: string): string =>
    `/fails-then-succeeds?failTimes=${String(failTimes)}&key=${encodeURIComponent(key)}`,
  /**
   * Pages whose text changes on every read for `key` (CAPTURE-167): `news`
   * rotates one headline per read, `dateline` moves only its "updated" line, and
   * `injection` moves its "updated" line and, from the second read on, carries
   * an instruction aimed at whatever reads the difference. `POST /__reset`
   * starts every key over.
   */
  changingNews: (key: string): string => `/changing/news?key=${encodeURIComponent(key)}`,
  changingDateline: (key: string): string => `/changing/dateline?key=${encodeURIComponent(key)}`,
  changingInjection: (key: string): string => `/changing/injection?key=${encodeURIComponent(key)}`,
  /**
   * Holds the page's main thread `holdMs` at a time for `repeatForMs` — makes a
   * consumer's per-operation timeout expire against a real browser.
   */
  blockMainThread: (holdMs: number, repeatForMs: number): string =>
    `/block-main-thread?holdMs=${String(holdMs)}&repeatForMs=${String(repeatForMs)}`,
  /**
   * Fetches `/slow-response` for `takesMs`, starting `afterMs` after load, and
   * changes nothing in the DOM — the network is the only thing still busy.
   *
   * For consumers that end their post-load wait on a signal rather than a
   * timer: a DOM-quiet signal fires before this fetch finishes, a network-quiet
   * one waits for it. Pass a `takesMs` past the consumer's deadline to see how
   * it records "the page was still loading".
   */
  fetchLate: (afterMs: number, takesMs: number): string =>
    `/fetch-late?afterMs=${String(afterMs)}&takesMs=${String(takesMs)}`,
  /**
   * Rewrites a clock every `periodMs` for `forMs` — a page that never settles.
   *
   * The network is quiet from the start; the DOM never is. A consumer waiting
   * for the DOM to go quiet reaches its deadline, and the question this page
   * asks is whether it says so. `periodMs` defaults to 250, `forMs` to the
   * fixture's 30-second ceiling.
   */
  ticker: (periodMs = 250, forMs = 30_000): string =>
    `/ticker?periodMs=${String(periodMs)}&forMs=${String(forMs)}`,
  /**
   * Starts `burst` fetches of {@link scenarios.compressibleBody} every
   * `everyMs`, for `forMs` — a page whose response bodies are still being read
   * back when a consumer stops recording.
   *
   * Each request carries its own `i`, so an archive can be checked request by
   * request: every one the consumer saw should end as exactly one thing, a
   * recorded exchange or a note that it was cut off. `forMs` defaults to the
   * fixture's 30-second ceiling.
   */
  fetchStorm: (bytes: number, everyMs: number, burst: number, forMs = 30_000): string =>
    `/fetch-storm?bytes=${String(bytes)}&everyMs=${String(everyMs)}&burst=${String(burst)}&forMs=${String(forMs)}`,
  /**
   * Three same-origin links to {@link scenarios.linkLeaf} — the crawl baseline.
   *
   * Every other link scenario is this page with exactly one thing changed, so a
   * crawler that follows the wrong set can be told apart from one that is simply
   * broken. Also links to {@link scenarios.linkHidden}, which
   * {@link scenarios.robotsTxt} forbids: a crawler that honours robots reaches
   * this page and still never fetches that one.
   */
  linkHub: "/links/hub",
  /**
   * A page with no outbound links — where a crawl's depth stops.
   *
   * `id` only changes the URL. Distinct URLs are what a depth or page budget is
   * counted in, so a fixture that needs "three more pages" needs three ids.
   */
  linkLeaf: (id: number): string => `/links/leaf/${String(id)}`,
  /**
   * {@link scenarios.linkHub} with `rel="nofollow"` on the third link.
   *
   * The first two are the control: a crawler that follows none of them is not
   * honouring `nofollow`, it is failing to parse the page.
   */
  linkNofollow: "/links/nofollow",
  /**
   * Links that leave the origin — a different host, a different port, and a
   * different scheme, plus one same-origin control.
   *
   * The foreign host is under `.invalid` (RFC 2606), which is guaranteed never
   * to resolve. A crawler that wrongly follows it fails against a name that
   * cannot exist rather than reaching a stranger's server.
   */
  linkOffOrigin: "/links/off-origin",
  /**
   * The same leaf twice, once with `#a` — one resource, two spellings.
   *
   * A crawler that does not drop the fragment captures the same page twice and
   * still looks like it worked.
   */
  linkFragments: "/links/fragments",
  /**
   * Three links that exist only after `DOMContentLoaded` builds them.
   *
   * Nothing in the served HTML matches `<a`. A consumer reading the response
   * body finds no links at all; one reading the rendered DOM finds three.
   */
  linkJs: "/links/js",
  /**
   * One link appended `afterMs` after load — measures where a consumer stops
   * looking.
   *
   * A `setTimeout`, deliberately, not an `IntersectionObserver`: the point is a
   * deadline the caller chose, not a callback that may be late. Pass a small
   * `afterMs` to assert the link IS followed, a large one to find the boundary.
   */
  linkJsLate: (afterMs: number): string => `/links/js-late?afterMs=${String(afterMs)}`,
  /**
   * Two pages linking to each other — `a` ⇄ `b`.
   *
   * A crawler without dedupe walks this until some other limit stops it, and
   * then reports that limit as the reason it stopped. Nothing about the run
   * looks wrong.
   */
  linkCycle: (side: "a" | "b"): string => `/links/cycle/${side}`,
  /**
   * `n` same-origin links on one page — for exercising a page budget.
   *
   * The one generated scenario here. Budgets are the only link behaviour that
   * needs more pages than a reader would want to see written out.
   */
  linkFanOut: (n: number): string => `/links/fan-out?n=${String(n)}`,
  /**
   * One link for each way a crawl rule can decide — follow, skip by prefix,
   * skip by domain, capture only.
   *
   * With `[{ skip: "skipped.invalid" }, { skip: "<origin>/links/trap/" },
   * { follow: "same-host" }, { capture: "any" }]` a crawler requests
   * {@link scenarios.linkLeaf} `(1)`, never {@link scenarios.linkTrap}, tries
   * `outside.invalid` once and never tries `skipped.invalid`. Both foreign hosts
   * are `.invalid`, so the last two show up in the crawler's failures, never in
   * the request log here.
   */
  linkRules: "/links/rules",
  /**
   * Day `n` of a calendar that links to day `n + 1`, up to day 20.
   *
   * A crawler that cannot skip by URL prefix walks it until the depth cap stops
   * it, then reports the cap as the reason.
   */
  linkTrap: (n: number): string => `/links/trap/${String(n)}`,
  /** Reachable, linked from {@link scenarios.linkHub}, and forbidden by {@link scenarios.robotsTxt}. */
  linkHidden: "/links/hidden",
  /**
   * The hub's four links (`target="right"`), as the document inside a frame.
   *
   * Not a seed: the frame pages below load it, and a crawler that reads only
   * the top document never sees these links.
   */
  linkFrameMenu: "/links/frame/menu",
  /** A frame document with no links — the other pane of {@link scenarios.linkFrameset}. */
  linkFrameEmpty: "/links/frame/empty",
  /**
   * A `<frameset>` of {@link scenarios.linkFrameMenu} and
   * {@link scenarios.linkFrameEmpty}. The top document holds no `<a`.
   *
   * A crawler reading only the top document finds no link here and stops after
   * one page; one reading same-origin frames finds the hub's four.
   */
  linkFrameset: "/links/frameset",
  /** A frameset whose only frame is {@link scenarios.linkFrameset} — the links two documents down. */
  linkFramesetNested: "/links/frameset-nested",
  /** {@link scenarios.linkFrameMenu} in a same-origin `<iframe>`. The top document holds no `<a`. */
  linkIframe: "/links/iframe",
  /**
   * {@link scenarios.linkFrameMenu} in an `<iframe>` served by `origin` —
   * another instance of this fixture.
   *
   * The page's own script cannot read that document, so a reader of
   * same-origin frames finds no link. Without `origin` the route answers 400.
   */
  linkIframeOther: (origin: string): string =>
    `/links/iframe-other?embedOrigin=${encodeURIComponent(origin)}`,
  /**
   * A script-made `<iframe>` with no `src`, its `about:blank` document holding
   * the hub's four links (absolute hrefs). The served HTML holds no `<a`.
   */
  linkIframeBlank: "/links/iframe-blank",
  /**
   * A seed that {@link scenarios.robotsTxt} forbids, linking to
   * {@link scenarios.exemptStatus} `(1)` and `(2)` and to
   * {@link scenarios.exemptLikes} — all three forbidden as well.
   *
   * For a crawler that can be told to capture a forbidden page anyway, by host
   * and path pattern. With exceptions for this page and for `/exempt/status/`
   * only, a crawler fetches two pages from here; one that ignores robots
   * fetches three, and one with no exception never fetches this page.
   */
  exemptHub: "/exempt/hub",
  /**
   * A page with no outbound links under `/exempt/status/`, forbidden by
   * {@link scenarios.robotsTxt}. `id` only changes the URL.
   */
  exemptStatus: (id: number): string => `/exempt/status/${String(id)}`,
  /**
   * Forbidden by {@link scenarios.robotsTxt} like {@link scenarios.exemptStatus},
   * and outside its path pattern — the page an exception for the status pages
   * must still leave alone.
   */
  exemptLikes: "/exempt/likes",
  /**
   * `Disallow: /links/hidden`, `Disallow: /exempt/` and `Crawl-delay: 3`. The
   * only robots policy here.
   *
   * Fixed rather than parameterised, because a crawler fetches `/robots.txt`
   * with no query string — a knob could never reach it. Tests assert against
   * these three values.
   *
   * The delay is 3s so that it can be seen to win: a consumer whose own spacing
   * is shorter must end up waiting 3s between requests, and a consumer that
   * ignores robots keeps its own. A value below the consumer's default would be
   * indistinguishable from being ignored.
   */
  robotsTxt: "/robots.txt",

  /**
   * A page that writes three tokens into its title, its visible text and a
   * link's text — and into no URL. Spelled by `markedTokens(name, tag)`.
   *
   * For consumers that can be told not to keep a page: none of the tokens may
   * survive in anything the consumer stored. `name` changes the URL and nothing
   * else, so a policy aimed at one name leaves the other as the control. `tag`
   * is the caller's, one per test, so the request log can tell tests apart.
   *
   * The page loads {@link scenarios.markedAsset} `pixel.svg` and fetches
   * `data.json`. Those requests arrive whether or not the consumer keeps the
   * page — they are how "rendered, then not kept" differs from "never loaded".
   *
   * `embed` adds an iframe holding marked page `embed`. `embedOrigin` serves
   * that iframe from another instance of this fixture — a bare origin such as
   * `http://capture-fixtures-b.example:8080`. Under another name it is another
   * site, and a browser gives the iframe a process of its own.
   */
  markedPage: (name: string, tag: string, embed?: string, opts: { embedOrigin?: string } = {}): string =>
    `/marked/page/${name}?tag=${tag}` +
    (embed === undefined ? "" : `&embed=${embed}`) +
    (opts.embedOrigin === undefined ? "" : `&embedOrigin=${encodeURIComponent(opts.embedOrigin)}`),
  /** The same three tokens as a `text/plain` document — for policies by media type. */
  markedText: (name: string, tag: string): string => `/marked/text/${name}?tag=${tag}`,
  /**
   * Exactly `hops` server-side 302s (1 to 20), then {@link scenarios.markedPage}.
   *
   * Unlike {@link scenarios.serverRedirectChain}, which sends one more than it
   * is asked for. The hops match no pattern aimed at `/marked/page/`, so only
   * the page they land on does — the case a consumer judging by the requested
   * URL, or by the first hop it recorded, gets wrong.
   */
  markedServerRedirect: (hops: number, name: string, tag: string): string =>
    `/marked/server-redirect/${String(hops)}/${name}?tag=${tag}`,
  /**
   * `location.replace` to {@link scenarios.markedPage} on load.
   *
   * Carries no token itself, so anything found belongs to the page the browser
   * landed on.
   */
  markedScriptRedirect: (name: string, tag: string): string =>
    `/marked/script-redirect/${name}?tag=${tag}`,
  /**
   * Opens {@link scenarios.markedPage} `name` in a new window on load
   * (`window.open`). Carries no token itself.
   *
   * A browser runs the window as a target of its own, apart from the page that
   * opened it — the case a consumer that guards only the page misses.
   */
  markedPopup: (name: string, tag: string): string => `/marked/popup/${name}?tag=${tag}`,
  /**
   * Keeps asking for a new window holding {@link scenarios.markedPage} `name`:
   * once every `every` ms (default 250), `times` times (default 20), by `way`
   * (one of `MARKED_WINDOW_WAYS`; default `open`). Carries no token itself.
   *
   * A browser refuses a window asked for without a user gesture, so on its own
   * this page opens nothing. A consumer that evaluates a capture script in the page
   * with a gesture hands it one, and the next ask succeeds. The page keeps asking so
   * that one ask lands after whatever the consumer did. Whether a window opened
   * shows in the request log: `/marked/page/<name>?tag=<tag>` is requested
   * only by a window that was allowed to load it.
   *
   * `embedOrigin` moves the asking into an iframe served by that origin —
   * another instance of this fixture, run under another name, so the frame is
   * from another site. The page itself then only holds the iframe.
   */
  markedOpener: (name: string, tag: string, opts: MarkedOpenerOptions = {}): string =>
    `/marked/opener/${name}?tag=${tag}` +
    (opts.way === undefined ? "" : `&way=${opts.way}`) +
    (opts.every === undefined ? "" : `&every=${String(opts.every)}`) +
    (opts.times === undefined ? "" : `&times=${String(opts.times)}`) +
    (opts.embedOrigin === undefined ? "" : `&embedOrigin=${encodeURIComponent(opts.embedOrigin)}`),
  /**
   * Starts a dedicated worker on load. The worker's script,
   * {@link scenarios.markedAsset} `worker.js` with `from=<name>`, fetches
   * `data.json` as `from=<name>-worker`. Carries no token itself.
   */
  markedWorker: (name: string, tag: string): string => `/marked/worker/${name}?tag=${tag}`,
  /**
   * On load, asks for `data.json` in each of the ways of `MARKED_KINDS` — a
   * beacon, a `keepalive` fetch, prefetch and preload links, an `EventSource` —
   * as `from=<name>-<kind>`. Carries no token itself.
   */
  markedKinds: (name: string, tag: string): string => `/marked/kinds/${name}?tag=${tag}`,
  /**
   * Opens a WebSocket to {@link scenarios.markedSocket} on load. Carries no
   * token itself.
   */
  markedWebSocket: (name: string, tag: string): string => `/marked/websocket/${name}?tag=${tag}`,
  /**
   * The WebSocket endpoint {@link scenarios.markedWebSocket} opens. The handshake
   * reaches the request log like any other request — which is how a test tells
   * that it was sent, since nothing else can hold a WebSocket back. A plain GET
   * answers 426.
   */
  markedSocket: (from: string, tag: string): string => `/marked/socket?from=${from}&tag=${tag}`,
  /**
   * A search that changes the page and never the document, as a single-page
   * application's does. As served it shows `markedSearchTokens(name, tag).before`
   * and a form: a query field `#q`, a second text field `#token` and a button
   * `#go`. Pressing `#go` fetches {@link scenarios.markedSearchAnswer}, draws the
   * results into `#results`, puts the `after` token where the `before` token was,
   * keeps the query in localStorage as `marked-search:<name>`, and last of all
   * moves the URL to {@link scenarios.markedSearchResult} with `pushState`.
   *
   * For consumers that keep a page at more than one moment: each copy holds one
   * of the two tokens. `#token` is read by nothing — its value goes into no
   * request, no URL and no storage — so if it turns up in what a consumer kept,
   * the consumer put it there.
   */
  markedSearch: (name: string, tag: string): string => `/marked/search/${name}?tag=${tag}`,
  /**
   * Where {@link scenarios.markedSearch} moves its URL once a search is drawn.
   * Opened directly it serves the page as first served — the `before` token,
   * no answer — as a single-page application's server does for any of its URLs.
   */
  markedSearchResult: (name: string, tag: string): string => `/marked/search/${name}/result?tag=${tag}`,
  /**
   * The JSON {@link scenarios.markedSearch} fetches for query `q`: `{ q, mark,
   * items }`, where `mark` is the `after` token and `items` three results that
   * repeat the query. The query is in this URL, so it reaches every archive that
   * recorded the answer, whether or not the page was kept.
   */
  markedSearchAnswer: (name: string, tag: string, q: string): string =>
    `/marked/search/${name}/answer?tag=${tag}&q=${encodeURIComponent(q)}`,
  /**
   * A page that writes to its own console. With `mode` `writes` it reaches the
   * console every way of `MARKED_CONSOLE_WAYS`, each way with its own token from
   * `markedConsoleTokens(name, tag)`. `silent` is the same page with every write
   * taken out.
   *
   * The tokens are joined by the page's script as it runs: no URL and no response
   * body spells one, so a token found in anything a consumer stored came through
   * the console. A line a consumer files under the `silent` page came from
   * somewhere other than the page.
   *
   * `embedOrigin` serves the iframe, {@link scenarios.markedConsoleFrame}, from
   * another instance of this fixture — another site, in a process of its own.
   */
  markedConsole: (mode: MarkedConsoleMode, name: string, tag: string, opts: { embedOrigin?: string } = {}): string =>
    `/marked/console/${mode}/${name}?tag=${tag}` +
    (opts.embedOrigin === undefined ? "" : `&embedOrigin=${encodeURIComponent(opts.embedOrigin)}`),
  /** The iframe {@link scenarios.markedConsole} holds. `writes` writes the `frame` token with `console.log`. */
  markedConsoleFrame: (mode: MarkedConsoleMode, name: string, tag: string): string =>
    `/marked/console/${mode}/${name}/frame?tag=${tag}`,
  /**
   * The script of the dedicated worker {@link scenarios.markedConsole} starts.
   * `writes` writes the `worker` token with `console.log`.
   */
  markedConsoleWorker: (mode: MarkedConsoleMode, name: string, tag: string): string =>
    `/marked/console/${mode}/${name}/worker.js?tag=${tag}`,
  /**
   * What marked page `from` loads: the image it paints, the JSON its script
   * fetches, and the script a {@link scenarios.markedWorker} page runs in its
   * worker. None carries a token.
   */
  markedAsset: (file: "pixel.svg" | "data.json" | "worker.js", from: string, tag: string): string =>
    `/marked/asset/${file}?from=${from}&tag=${tag}`,

  /**
   * Reads text whose bytes and whose reading differ — Shift_JIS, and UTF-8 with
   * no charset — through stylesheets, `@import`, an iframe, `fetch()` and a
   * POST. `CHARSET_FIXTURES` holds every body it reads, by path, and
   * `CHARSET_ECHO` what it POSTs.
   */
  charset: "/charset/",

  /**
   * A login form: `user` (already filled in, `LOGIN_DEFAULT_USER`), `password` and
   * `note`, which a browser posts to `LOGIN_SUBMIT.path`. For consumers that keep
   * a value out of what they store: type it in, and the POST's body carries it.
   * The POST answers with a 302 to {@link scenarios.loginAfter} and
   * `Set-Cookie: session=<loginSessionToken(note)>; Path=/`. `/__requests` keeps
   * the body as it arrived, as `bodyText`.
   */
  loginForm: "/login/form",
  /**
   * Where a login lands: `welcome <note>`, HTML-escaped, and one link with no value
   * in it. Only a browser that brought its session cookie back gets it; anything
   * else is a 403, so the note in this document says the cookie came back.
   */
  loginAfter: "/login/after",
  /** A document that repeats `v`, HTML-escaped. A site sending a value back as text. */
  echoText: (v: string): string => `/echo/text?v=${encodeURIComponent(v)}`,
  /** `{ "v": v }` as `application/json`. The same, as JSON. */
  echoJson: (v: string): string => `/echo/json?v=${encodeURIComponent(v)}`,
  /**
   * The request's `x-api-key` header between bytes that are not text, as
   * `application/octet-stream`: `echoBytesBody(value)`. A value a consumer cannot
   * replace in place. Without the header it is a 400.
   */
  echoBytes: "/echo/bytes",
  /** A 302 to {@link scenarios.echoText}, with `v` percent-encoded in `Location`. */
  echoRedirect: (v: string): string => `/echo/redirect?v=${encodeURIComponent(v)}`,

  /**
   * Links to every random page below but {@link scenarios.randomFrameOther}
   * (CAPTURE-378). Each of those turns one draw into `n` in `0 … 999999` and
   * appends one `<img id="pick">` of {@link scenarios.randomImage} `(n)`, so the
   * request log says what the page picked. A crawl of depth 1 from here reaches
   * 14 pages.
   */
  randomIndex: "/random/",
  /** Picks with `Math.random`, once, from a script file — the baseline. */
  randomPick: "/random/pick",
  /**
   * Picks with `crypto.randomUUID`. A secure context only: over plain http under
   * any name but `localhost`, the page has no `randomUUID` and its title says
   * `no randomUUID`.
   */
  randomUuid: "/random/uuid",
  /** Picks with `crypto.getRandomValues`. */
  randomBytes: "/random/bytes",
  /** Picks with `Math.random` from a timer, 300 ms after its script runs. */
  randomLate: "/random/late",
  /** Draws 40 times in one script file, then picks in another: the pick is the page's 41st draw. */
  randomTwoScripts: "/random/two-scripts",
  /** Picks with `Math.random` from an inline script — no script file. */
  randomInline: "/random/inline",
  /** {@link scenarios.randomPick} in a same-origin iframe. */
  randomFrame: "/random/frame",
  /**
   * {@link scenarios.randomPick} in an iframe served by `origin` — another
   * instance of this fixture. A limit page: a recorder that does not follow
   * frames from another site has nothing to give back. Without `origin` the
   * route answers 400.
   */
  randomFrameOther: (origin: string): string => `/random/frame-other?embedOrigin=${encodeURIComponent(origin)}`,
  /**
   * Draws 0–4 extra times, by the clock, on one line, then picks on another. A
   * limit page: how many draws come before the pick changes between loads.
   */
  randomRacy: "/random/racy",
  /**
   * {@link scenarios.randomRacy} with every draw made through one helper, so
   * every draw comes from the same line. A limit page.
   */
  randomHelper: "/random/helper",
  /** Picks with `Date.now()` — the clock, not a random source. A limit page. */
  randomTime: "/random/time",
  /** Picks with `Math.random` in a dedicated worker, which posts the number back. A limit page. */
  randomWorker: "/random/worker",
  /** Draws `count` times and keeps nothing, then picks: the pick is draw `count + 1`. `count` is 0 to 2,000,000. */
  randomBusy: (count: number): string => `/random/busy?n=${String(count)}`,
  /**
   * Draws nothing. Writes into `<pre id="probe">` the JSON of `String()` of the
   * three random sources and the sorted names of `window`'s own properties, so
   * two captures can be compared on what the page saw.
   */
  randomProbe: "/random/probe",
  /** The image a random page appends for `n`: the number as text. Any other spelling is a 404. */
  randomImage: (n: number): string => `/random/img/${String(n)}.svg`,

  /**
   * Links to every viewport page below (CAPTURE-422). Each asks for images that
   * depend on the window — its width, its height or its device pixel ratio — and
   * every image draws its own name, so the request log says which variant a load
   * picked. `viewportImages` in `src/viewport.ts` says which names a window asks
   * for. A crawl of depth 1 from here reaches 6 pages.
   */
  viewportIndex: "/viewport/",
  /** A `<picture>` with a source per width band (734 / 1068 / 1440 px), each with a 1x and a 2x image: the browser picks. */
  viewportPictureWidth: "/viewport/picture-width",
  /** A `<picture>` with a source for a window at least 776 px tall, 1x and 2x: the browser picks. */
  viewportPictureHeight: "/viewport/picture-height",
  /** Page script reads `devicePixelRatio` once and asks for `js-2x` at 1.5 or more, else `js-1x`. */
  viewportJsDpr: "/viewport/js-dpr",
  /** Page script asks `matchMedia("(min-height: 776px)")` once and asks for `jsheight-tall` or `jsheight-short`. */
  viewportJsHeight: "/viewport/js-height",
  /** CSS `image-set()` (1x / 2x) on one box and `@media (min-resolution: 2dppx)` on another: the browser picks. */
  viewportImageSet: "/viewport/image-set",
  /** An image a viewport page asks for, by name (e.g. `width-l-1x`). A name no page asks for is a 404. */
  viewportImage: (name: string): string => `/viewport/img/${name}.svg`,

  /**
   * A frameset homepage (CAPTURE-147): the top document holds only a
   * `<frameset>`, with {@link scenarios.portraitMenu} in the left frame
   * (`name="left"`) and {@link scenarios.portraitTop} in the right one
   * (`name="right"`). For a capture that copies each child frame's document,
   * and for a capture script that finds the face in the photograph. Every reference is
   * relative; `/portrait` redirects (301) here.
   */
  portraitIndex: "/portrait/",
  /** The left frame: a menu whose one link targets the right frame. */
  portraitMenu: "/portrait/menu.htm",
  /** The right frame: {@link scenarios.portraitImage} drawn at 350 × 522, and a caption. */
  portraitTop: "/portrait/top.htm",
  /** The photograph: a public-domain Mona Lisa, a 500 × 745 JPEG, from `site/portrait/mona.jpg`. */
  portraitImage: "/portrait/mona.jpg",

  /** A static asset served from `site/`, e.g. `scenarios.asset("hero.svg")`. */
  asset: (path: string): string => `/assets/${path}`,
} as const;
// #endregion

export type Scenarios = typeof scenarios;
