// Takes the pictures for the select screen from the page itself: node select/shoot.mjs [mira astrid ... home beach cafe]
// Run it again whenever a companion's looks or a place changes. Needs Playwright with Chromium. Writes web/select/<id>.webp.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { createRequire } from 'node:module';
import { COMPANIONS } from '../web/companions.js';
const { chromium } = createRequire(import.meta.url)('playwright'), here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '../web');
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', webp: 'image/webp' };
const server = http.createServer((q, r) => { const f = path.join(web, decodeURIComponent(new URL(q.url, 'http://x').pathname)); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': TYPES[f.split('.').pop()] ?? 'application/octet-stream' }); r.end(d); }); }).listen(0);
const PLACE = { home: [0, 1.35, 6.4, 25], beach: [0, 1.2, 6, 0], cafe: [0, 1.5, 6, 0] }; // looking at x, height, from how far, and which way
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
async function shoot(id) {
  const who = COMPANIONS[id] ? id : 'mira', page = await browser.newPage({ viewport: { width: 960, height: 1200 } });
  page.on('pageerror', e => console.log(id, e.message)); page.on('console', m => { if (m.type() === 'error') console.log(id, m.text().slice(0, 200)); });
  await page.route(/googleapis|gstatic/, r => r.abort());
  await page.addInitScript(who => { window.__manual = true; for (const [k, v] of Object.entries({ companion: who, entered: '1', folded: '1', walked: '1' })) localStorage.setItem(k, v); }, who);
  await page.goto(`http://localhost:${server.address().port}/index.html`); await page.waitForFunction(() => window.__test?.places && window.__test.scene().getObjectByName('sky') && window.__test.body.acting, null, { timeout: 60000 });
  const url = await page.evaluate(async ([id, who, spot]) => {
    const T = window.__test, F = T.film(), draw = F.render, still = { width: 1200, height: 1500 }; F.render = () => {}; if (T.dog) T.dog.root && (T.dog.root.visible = false);
    if (id !== who) await T.places.goTo(id); const b = T.body, f = T.follow(), cam = T.camera(), size = f.resize.bind(f); T.you.hidden = true; T.you.stepAside(true);
    T.renderer().setPixelRatio(1); T.renderer().setSize(still.width, still.height, false); size(still.width, still.height);
    // The camera holds still while they settle, so that they are looking into it.
    f.update = () => {
      if (id === who) { const x = b.v['body.x'], z = b.v['body.z'], y = b.rest.Head.pos.y - 0.17; cam.fov = 26; cam.position.set(x + 0.35, y + 0.1, z + 2.3); cam.lookAt(x, y, z); }
      else { const [x, y, far, turn] = spot, a = turn * Math.PI / 180; cam.fov = 40; cam.position.set(x + Math.sin(a) * far, y + 0.35, Math.cos(a) * far); cam.lookAt(x, y, 0); }
      cam.aspect = still.width / still.height; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    };
    b.mood = 'warm'; for (let i = 0; i < 150; i++) { if (i === 90) b.feel('smile', 0.6, 30); T.frame(1 / 30); } if (T.you.group) T.you.group.visible = false; if (id !== who) { b.root.visible = false; T.stage().show([]); }
    F.render = draw; T.renderer().shadowMap.needsUpdate = true;
    for (let i = 0; i < 2; i++) F.render(T.scene(), cam, id === who ? 2.4 : 6); return T.renderer().domElement.toDataURL('image/webp', 0.86);
  }, [id, who, PLACE[id]]);
  fs.mkdirSync(`${web}/select`, { recursive: true }); fs.writeFileSync(`${web}/select/${id}.webp`, Buffer.from(url.split(',')[1], 'base64')); console.log(id, fs.statSync(`${web}/select/${id}.webp`).size); await page.close();
}
const ids = process.argv.slice(2), left = ids.length ? ids : [...Object.keys(COMPANIONS), ...Object.keys(PLACE)];
await Promise.all([0, 1].map(async () => { while (left.length) { const id = left.shift(); await shoot(id).catch(e => console.log(id, e.message.slice(0, 500))); } })); await browser.close(); server.close();
