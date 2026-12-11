// Mẫu sw.js cho bản web: build-web.js thay __VER__ và __FILES__ (không dùng trực tiếp file này).
// v1.9.93: mở app lấy ngay bản đã lưu trên máy (nhanh, không đợi mạng). Trình duyệt tự so sw.js mỗi lần mở;
// có bản mới thì tải hết ở nền, rồi app hiện "Có bản mới · chạm để tải lại". Supabase (khác domain) không đi qua đây.
const C = "ql-1.9.96";
const FILES = ["./","index.html","app.css","app.js","vendor/supabase.js","manifest.json","icon-180.png","icon-192.png","icon-512.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(C).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" }))))); self.skipWaiting(); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  const nav = e.request.mode === "navigate";
  e.respondWith(caches.open(C).then(c => c.match(nav ? "index.html" : e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).then(r => {
    if (r.ok && !nav) c.put(e.request, r.clone());
    return r;
  }).catch(() => c.match("index.html")))));
});
