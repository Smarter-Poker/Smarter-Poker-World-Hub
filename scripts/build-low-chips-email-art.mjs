/** Draws the hosted art of the low chips email: logo, hero, bevelled buttons. Run by hand after a wording change. */
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { BUTTONS } from '../src/lib/promoCampaigns/lowChipsEmail.mjs';

const OUT = fileURLToPath(new URL('../public/images/email/', import.meta.url));
const SKIN = {
    blue: ['linear-gradient(180deg,#d9f1ff 0%,#6fc3ff 9%,#2f8dea 46%,#1767c4 54%,#0d4a96 90%,#3aa4ff 100%)', '#ffffff', '0 -1px 0 rgba(3,22,52,.75)'],
    chrome: ['linear-gradient(180deg,#ffffff 0%,#dfe6ee 10%,#aeb9c6 47%,#7f8b99 54%,#a9b4c1 88%,#f2f6fa 100%)', '#0a1220', '0 1px 0 rgba(255,255,255,.7)'],
};
await sharp('public/smarter-poker-logo.png').trim().resize({ width: 340 }).png({ palette: true, quality: 92 }).toFile(`${OUT}smarter-poker-logo.png`);
// The part of each scene that carries the chips, faded into the card below it.
const fade = Buffer.from('<svg width="1200" height="460"><defs><linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset=".62" stop-color="#121a24" stop-opacity="0"/><stop offset="1" stop-color="#121a24"/></linearGradient></defs><rect width="1200" height="460" fill="url(#f)"/></svg>');
for (const [scene, name, position] of [['quick-task-lightning-chip-burst', 'low-chips-hero', 'left'], ['vault-door-chip-spill', 'first-deposit-hero', 'centre']]) {
    const src = sharp(`public/images/micro-tasks/${scene}.webp`);
    const { width, height } = await src.metadata();
    const w = name === 'low-chips-hero' ? Math.round(width * 0.62) : width;
    const h = Math.round((w * 460) / 1200);
    await src.extract({ left: 0, top: name === 'low-chips-hero' ? height - h : Math.round((height - h) * 0.55), width: w, height: h })
        .resize(1200, 460, { position }).composite([{ input: fade }]).jpeg({ quality: 80, progressive: true }).toFile(`${OUT}${name}.jpg`);
}
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 400, height: 120 }, deviceScaleFactor: 2 });
for (const { file, label, skin } of Object.values(BUTTONS)) {
    const [bg, ink, shadow] = SKIN[skin];
    await page.setContent(`<body style="margin:0;background:transparent"><div id="b" style="width:300px;height:58px;box-sizing:border-box;border-radius:29px;padding:2px;background:linear-gradient(180deg,#ffffff,#8997a8 45%,#3a4656 60%,#c9d4e0)"><div style="height:54px;border-radius:27px;background:${bg};box-shadow:inset 0 2px 2px rgba(255,255,255,.65),inset 0 -3px 5px rgba(0,10,30,.45);display:flex;align-items:center;justify-content:center;color:${ink};text-shadow:${shadow};font:800 18px Helvetica,Arial,sans-serif;letter-spacing:.2px">${label}</div></div>`);
    await page.locator('#b').screenshot({ path: `${OUT}${file}`, omitBackground: true });
}
await browser.close();
