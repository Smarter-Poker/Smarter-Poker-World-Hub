// usage: node browser-proof.cjs <old next.config.js>, from the repository root
// A real service worker, using each config's own image rule and own CSP.
const { chromium } = require('playwright'); const fs = require('fs'); const http = require('http'); const vm = require('vm');
const { createRequire } = require('module');
const W = process.cwd() + '/';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
async function load(file) {
  let pwa; const m = { exports: {} };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { module: m, require: (n) => n === '@ducanh2912/next-pwa' ? { default: (o) => { pwa = o; return (c) => c; } } : createRequire(W + 'next.config.js')(n), __dirname: W, process, console, URL });
  const csp = (await m.exports.headers()).flatMap((r) => r.headers).find((h) => h.key.toLowerCase() === 'content-security-policy' && /connect-src/.test(h.value)).value.replace(/upgrade-insecure-requests;?/, '');
  const rule = pwa.workboxOptions.runtimeCaching.find((r) => r.options?.cacheName === 'static-assets').urlPattern.toString();
  return { csp, sw: `const rule = ${rule};
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => { const url = new URL(e.request.url); if (rule({ url, sameOrigin: url.origin === self.location.origin, request: e.request })) e.respondWith(fetch(e.request)); });` };
}
(async () => {
  const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  for (const [name, file] of [['before', process.argv[2]], ['after', W + 'next.config.js']]) {
    const { csp, sw } = await load(file);
    const server = http.createServer((q, r) => { r.setHeader('content-security-policy', csp); if (q.url === '/sw.js') { r.setHeader('content-type', 'text/javascript'); r.end(sw); } else { r.setHeader('content-type', 'text/html'); r.end('<body>x</body>'); } });
    await new Promise((ok) => server.listen(0, ok));
    const ctx = await b.newContext();
    await ctx.route(/^https:/, (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
    const page = await ctx.newPage(); await page.goto(`http://localhost:${server.address().port}/`);
    console.log(name, JSON.stringify(await page.evaluate(async () => {
      await navigator.serviceWorker.register('/sw.js');
      if (!navigator.serviceWorker.controller) await new Promise((ok) => navigator.serviceWorker.addEventListener('controllerchange', ok, { once: true }));
      const out = {};
      for (const u of ['https://img.youtube.com/vi/x/hqdefault.jpg', 'https://i.ytimg.com/vi/x/hqdefault.jpg', 'https://media0.giphy.com/a.gif', 'https://kuklfnapbkmacvwxktbh.supabase.co/a.png'])
        out[new URL(u).host] = await new Promise((ok) => { const i = new Image(); i.onload = () => ok('drawn'); i.onerror = () => ok('broken'); i.src = u; });
      return out;
    })));
    await ctx.close(); server.close();
  }
  await b.close();
})();
