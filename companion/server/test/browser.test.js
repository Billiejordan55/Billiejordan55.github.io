// Goes through it all as a person would, on Mira's real page, with two separate browsers as two devices.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { startSite, visitor, PASSWORD } from './site.js';

const shots = process.env.SHOTS; if (shots) mkdirSync(shots, { recursive: true });
const executablePath = process.env.CHROMIUM ?? ['/opt/pw-browsers/chromium', '/usr/bin/chromium'].find(existsSync);
let site, browser;
before(async () => { site = await startSite({ port: 8792 }); browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] }); });
after(async () => { await browser?.close(); site?.stop(); });
async function device(size = { width: 1280, height: 800 }) {
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: shots ? 2 : 1 }), page = await context.newPage(); page.errors = [];
  await context.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await context.addInitScript(() => { window.__manual = true; }); // no need to draw her all the time
  page.on('pageerror', e => page.errors.push(e.message)); page.on('console', m => { if (/Content.Security|Refused to/.test(m.text())) page.errors.push(m.text()); }); return page;
}
const snap = (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png` });
const ready = page => page.waitForFunction(() => !document.getElementById('send').disabled, null, { timeout: 60000 });
async function signIn(page, email, password = PASSWORD) { await page.goto(`${site.url}/account/`); await page.fill('#sign-in [name=email]', email); await page.fill('#sign-in [name=password]', password); await page.click('#sign-in button'); await page.waitForURL(`${site.url}/`); await ready(page); }
const say = async (page, text) => { await page.fill('#input', text); await page.click('#send'); await page.waitForFunction(() => !document.getElementById('send').disabled && !document.querySelector('#log .waiting')); };
const email = 'jo@example.com';

test('from the welcome screen to a saved chat, on two devices', { timeout: 180000 }, async () => {
  const pc = await device(); await pc.goto(site.url); await ready(pc);
  assert.equal(await pc.locator('#welcome .primary').textContent(), 'Create your account'); assert.equal(await pc.locator('#welcome .sample').count(), 0); await snap(pc, 'welcome');
  await pc.click('#welcome .primary'); await pc.waitForSelector('#sign-up:not([hidden])'); await snap(pc, 'sign-up');
  const f = n => pc.locator(`#sign-up [name=${n}]`); await f('email').fill(email); await f('password').fill(PASSWORD); await f('day').fill('7'); await f('month').fill('3'); await f('year').fill('1991');
  await pc.click('#sign-up button'); await pc.waitForSelector('#sent:not([hidden])'); assert.match(await pc.locator('#sent-about').textContent(), /jo@example\.com/);
  await pc.goto((await site.mails(email)).at(-1).link); await pc.waitForFunction(() => /confirmed/.test(document.getElementById('message').textContent));
  await signIn(pc, email); await pc.click('#welcome .primary');
  await say(pc, 'remember that I play the cello'); assert.match(await pc.locator('#log .them').last().textContent(), /remember that/);
  await pc.click('[data-go=memories]'); assert.match(await pc.locator('#memory-list').textContent(), /play the cello/);

  const phone = await device({ width: 390, height: 844 }); await signIn(phone, email); await phone.click('#welcome .primary');
  assert.match(await phone.locator('#log').textContent(), /I play the cello/); await phone.click('[data-go=memories]'); assert.match(await phone.locator('#memory-list').textContent(), /play the cello/);
  // Something added on the phone turns up on the computer by itself.
  await phone.fill('#new-memory', 'I am learning to sail'); await phone.click('#add-memory button'); await pc.waitForFunction(() => /learning to sail/.test(document.getElementById('memory-list').textContent), null, { timeout: 25000 });
  await pc.locator('#memory-list li', { hasText: 'sail' }).getByRole('button').click(); await phone.waitForFunction(() => !/learning to sail/.test(document.getElementById('memory-list').textContent), null, { timeout: 25000 });
  await pc.click('[data-go=profile]'); await pc.fill('#set-name', 'Mira Two'); await pc.click('#save-bar .primary'); await phone.waitForFunction(() => document.querySelector('.her').textContent === 'Mira Two', null, { timeout: 25000 });
  assert.match(await pc.locator('#profile-page').textContent(), /signed in as jo@example\.com/); await pc.locator('#leave').scrollIntoViewIfNeeded(); await snap(pc, 'profile');
  assert.deepEqual([...pc.errors, ...phone.errors], []);

  // Signing out shows nothing of theirs, even at the address of a page that would.
  await pc.getByRole('button', { name: 'Sign out' }).click(); await pc.waitForURL(`${site.url}/`); await pc.goto(`${site.url}/#memories`); await pc.reload(); await ready(pc);
  assert.equal(await pc.evaluate(() => document.body.dataset.view), 'welcome'); assert.doesNotMatch(await pc.content(), /cello|jo@example/);
});
test('a long history arrives whole, whatever the page asks for', { timeout: 120000 }, async () => {
  const v = await visitor(site).join('long@example.com'); await Promise.all(Array.from({ length: 230 }, (_, i) => v.put(`/api/data?doc=${encodeURIComponent(`lists/chat/c${i}`)}`, { at: i, messages: [] })));
  const page = await device(); await signIn(page, 'long@example.com');
  const other = await page.evaluate(async () => { try { (await claude.use('db')).doc('data/users/someone-else/person'); return 'allowed'; } catch (e) { return e.code; } }); assert.equal(other, 'permission_denied');
  const fine = await page.evaluate(async () => { const db = await claude.use('db'), id = await (await claude.use('user')).id(), l = db.collection(`data/users/${id}/lists/chat`), at = s => s.docs.map(d => d.data().at); return { all: (await l.get()).docs.length, top: at(await l.orderBy('at', 'desc').limit(215).get()) }; });
  assert.equal(fine.all, 230); assert.deepEqual(fine.top, Array.from({ length: 215 }, (_, i) => 229 - i));
});
test('forgotten password, then deleting the account, from the account page', { timeout: 120000 }, async () => {
  await visitor(site).join('forgetful@example.com'); const page = await device(); await page.goto(`${site.url}/account/#forgot`);
  await page.fill('#forgot [name=email]', 'forgetful@example.com'); await page.click('#forgot button'); await page.waitForSelector('#sent:not([hidden])');
  await page.goto((await site.mails('forgetful@example.com')).at(-1).link); await page.waitForSelector('#reset:not([hidden])'); assert.doesNotMatch(page.url(), /token/);
  await page.fill('#reset [name=password]', 'my new long password'); await page.click('#reset button'); await page.waitForFunction(() => /password is changed/.test(document.getElementById('message').textContent));
  await signIn(page, 'forgetful@example.com', 'my new long password'); await page.goto(`${site.url}/account/`); await page.waitForSelector('#account:not([hidden])'); await snap(page, 'account');
  await page.fill('#delete [name=password]', 'wrong password here'); await page.click('#delete button'); await page.waitForFunction(() => /isn’t right/.test(document.getElementById('message').textContent));
  await page.fill('#delete [name=password]', 'my new long password'); await page.click('#delete button'); await page.waitForFunction(() => /are deleted/.test(document.getElementById('message').textContent));
  assert.deepEqual(site.sql("SELECT id FROM user WHERE email = 'forgetful@example.com'"), []); assert.deepEqual(page.errors, []);
});
