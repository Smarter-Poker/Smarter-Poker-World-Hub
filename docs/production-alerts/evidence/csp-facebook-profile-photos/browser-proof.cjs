// usage: node browser-proof.cjs <old next.config.js>, from the repository root
const { chromium } = require('playwright'); const fs = require('fs'); const vm = require('vm');
const { createRequire } = require('module');
const W = process.cwd() + '/';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
async function policy(file) {
  const m = { exports: {} };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { module: m, require: (n) => n === '@ducanh2912/next-pwa' ? { default: () => (c) => c } : createRequire(W + 'next.config.js')(n), __dirname: W, process, console, URL });
  return (await m.exports.headers()).flatMap((r) => r.headers).find((h) => h.key.toLowerCase() === 'content-security-policy' && /img-src/.test(h.value)).value;
}
(async () => {
  const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  for (const [name, file] of [['before', process.argv[2]], ['after', W + 'next.config.js']]) {
    const csp = await policy(file); const page = await b.newPage();
    await page.route('**/*', (r) => r.request().url().startsWith('https://smarter.poker/')
      ? r.fulfill({ contentType: 'text/html', headers: { 'content-security-policy': csp }, body: '<body>x</body>' })
      : r.fulfill({ contentType: 'image/png', body: PNG }));
    await page.goto('https://smarter.poker/hub');
    console.log(name, JSON.stringify(await page.evaluate(async () => {
      const out = {};
      for (const u of ['https://platform-lookaside.fbsbx.com/platform/profilepic/?asid=1', 'https://scontent-sea5-1.xx.fbcdn.net/v/photo.jpg?x=1', 'https://fbcdn.net.evil.example/p.jpg']) {
        out[new URL(u).host] = await new Promise((ok) => { const i = new Image(); i.onload = () => ok('drawn'); i.onerror = () => ok('blocked'); i.src = u; });
      }
      return out;
    }))); await page.close();
  }
  await b.close();
})();
