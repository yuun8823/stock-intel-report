/* 株レポート service worker
 *
 * 方針: ネットワーク優先 (network-first)。
 *   - オンライン時は必ずサーバーから最新を取りに行き、成功したらキャッシュを更新する
 *     （HTTPキャッシュも cache:'no-store' で素通しし、古いレポートが居座らないようにする）
 *   - 取得に失敗したとき（オフライン等）だけ、最後に保存したレポートを返す
 *   - index.html / manifest / アイコンはインストール時に先読みして、初回から
 *     ホーム画面アプリとしてオフライン起動できるようにする
 */
const CACHE = "kabu-report-v1";
const PRECACHE = [
  "./index.html",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(PRECACHE.map((u) => new Request(u, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// レポートのURL (…/, …/index.html, …/history/日付.html) を index.html のキーに正規化する
function cacheKey(request) {
  const url = new URL(request.url);
  if (request.mode === "navigate" && (url.pathname.endsWith("/") || url.pathname.endsWith("/index.html"))) {
    url.pathname = url.pathname.replace(/\/(index\.html)?$/, "/index.html");
    url.search = "";
    url.hash = "";
    return url.href;
  }
  return request.url;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;

  const key = cacheKey(req);
  event.respondWith(
    fetch(req, { cache: "no-store" })
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(key, copy));
        }
        return res;
      })
      .catch(async () => {
        const cached = await caches.match(key);
        if (cached) return cached;
        // ページ遷移で該当キャッシュが無ければ、最後の index.html を表示する
        if (req.mode === "navigate") {
          const index = await caches.match(new URL("./index.html", self.registration.scope).href);
          if (index) return index;
        }
        return Response.error();
      })
  );
});
