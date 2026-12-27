// Part of the offline part (the service worker), see vite.config.js.md.
// A page that is open during an update still needs the old files it has not loaded yet, such as the one that opens Word
// files. The update deletes them, here and on the site, so they are copied first.
self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const names = (await caches.keys()).filter((name) => name.includes('-precache-'))
      if (!names.length) return
      await caches.delete('last version')
      const last = await caches.open('last version')
      for (const name of names) {
        const now = await caches.open(name)
        for (const request of await now.keys())
          if (/\/assets\/.*\.js$/.test(new URL(request.url).pathname)) await last.put(request, await now.match(request))
      }
    })().catch(() => {}), // It is only a help: the update must go on.
  ),
)
