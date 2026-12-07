/* global self, caches, Response */
// loaded into the service worker with importScripts. Android's share sheet posts the shared files here
// ("Share → AllConverter" from the gallery); they are kept in the browser's own cache storage, never sent to the server,
// and the page picks them up after the redirect.
const SHARE_CACHE = "share-target";

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "POST" || url.origin !== self.location.origin || url.pathname !== "/share-target") return;
  event.respondWith(
    (async () => {
      try {
        const form = await event.request.formData();
        const files = form.getAll("files").filter((f) => typeof f !== "string" && f.size > 0);
        const cache = await caches.open(SHARE_CACHE);
        for (const key of await cache.keys()) await cache.delete(key);
        await Promise.all(
          files.map((f, i) =>
            cache.put(
              `/share-target/${i}`,
              new Response(f, {
                headers: {
                  "Content-Type": f.type || "application/octet-stream",
                  "X-File-Name": encodeURIComponent(f.name || `shared-${i + 1}`),
                },
              }),
            ),
          ),
        );
        return Response.redirect(files.length ? "/?shared=1" : "/", 303);
      } catch {
        return Response.redirect("/?shared=failed", 303);
      }
    })(),
  );
});
