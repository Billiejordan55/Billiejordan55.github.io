// Takes the creator's own pictures from the page itself: node maker/shoot.mjs
// Writes the nine faces to start from (web/maker/start-N.webp) and the picture for “Someone new” (web/select/new.webp). Run it again when the face, hair or lights change. Needs Playwright with Chromium.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'), web = path.join(path.dirname(fileURLToPath(import.meta.url)), '../web');
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', webp: 'image/webp' };
const server = http.createServer((q, r) => { const f = path.join(web, decodeURIComponent(new URL(q.url, 'http://x').pathname)); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': TYPES[f.split('.').pop()] ?? 'application/octet-stream' }); r.end(d); }); }).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), page = await browser.newPage({ viewport: { width: 500, height: 600 } });
page.on('pageerror', e => console.log(e.message)); await page.route(/googleapis|gstatic/, r => r.abort()); await page.addInitScript(() => { window.__manual = true; localStorage.setItem('companion', 'mira'); });
await page.goto(`http://localhost:${server.address().port}/index.html`); await page.waitForFunction(() => window.__test?.creator); await page.evaluate(async () => { const c = window.__test.creator; window.__test.go('create'); await c.open('own1'); });
const save = (file, url) => { fs.writeFileSync(`${web}/${file}`, Buffer.from(url.split(',')[1], 'base64')); console.log(file, fs.statSync(`${web}/${file}`).size); };
const take = look => page.evaluate(async ([look, W, H, view, yaw, quality]) => {
  const c = window.__test.creator, r = c.renderer; c.look = { start: 0, skin: 'light', hair: 'brown', style: 'fringe', eyes: 'hazel', lips: 'natural', outfit: 'tee_jeans', ...look }; await c.show(true);
  r.setPixelRatio(1); r.setSize(W * 2, H * 2, false); c.turn = { yaw, pitch: 0, zoom: 1 }; c.at = c.middle = null; const d = c.aim(view, [0, 0, W * 2, H * 2], W * 2, H * 2); c.pose(); r.shadowMap.needsUpdate = true; for (let i = 0; i < 2; i++) window.__test.film().render(c.scene, c.camera, d);
  const o = document.createElement('canvas'); o.width = W; o.height = H; const x = o.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(r.domElement, 0, 0, W, H); return o.toDataURL('image/webp', quality);
}, [look.look, look.w, look.h, look.view, look.yaw, look.quality]);
const STYLES = ['fringe', 'long', 'tail', 'bob', 'shoulder', 'fringe', 'long', 'knot', 'bob'];
if (process.argv[2] !== 'new') for (let i = 0; i < 9; i++) save(`maker/start-${i}.webp`, await take({ look: { start: i, style: STYLES[i] }, w: 200, h: 240, view: [1.59, 0.72], yaw: 0.3, quality: 0.8 }));
save('select/new.webp', await take({ look: { start: 5, style: 'shoulder', skin: 'tan', hair: 'black', eyes: 'brown', outfit: 'crop_shorts' }, w: 1000, h: 1250, view: [1.47, 1.45], yaw: 0.3, quality: 0.84 })); await browser.close(); server.close();
