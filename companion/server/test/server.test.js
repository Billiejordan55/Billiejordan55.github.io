import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startSite, visitor, PASSWORD } from './site.js';
import { yearsOld, ageCheck } from '../src/age.js';

let site;
before(async () => { site = await startSite({ port: 8791, vars: { ASKS_PER_DAY: '3' } }); });
after(() => site?.stop());
const doc = p => `/api/data?doc=${encodeURIComponent(p)}`, list = (p, more = '') => `/api/data?list=${encodeURIComponent(p)}${more}`;

test('an age is counted to the day, and impossible dates are refused', () => {
  const now = new Date('2026-12-27T00:00:00Z');
  assert.equal(yearsOld('2008-12-27', now), 18); assert.equal(yearsOld('2008-12-28', now), 17); assert.equal(yearsOld('2008-02-29', now), 18);
  for (const bad of ['2001-02-31', '2030-01-01', '1800-01-01', '27/12/1990', '', undefined]) assert.equal(yearsOld(bad, now), null);
  assert.equal(ageCheck({ birthDate: '2008-12-28' }, now).code, 'ADULTS_ONLY');
});
test('sign up, confirm the address, sign in, sign out', async () => {
  const v = visitor(site), email = 'one@example.com';
  assert.equal((await v.signUp(email)).status, 200);
  const early = await v.signIn(email); assert.equal(early.status, 403); assert.equal(early.data.code, 'EMAIL_NOT_VERIFIED');
  assert.equal((await v.get(doc('person'))).status, 401);
  const [first] = await site.mails(email); assert.match(first.subject, /Confirm/);
  const back = await v.follow(first.link); assert.equal(back.status, 302); assert.equal((await v.get(doc('person'))).status, 401, 'the link alone does not sign anyone in');
  assert.equal((await v.signIn(email, 'wrong password!')).status, 401); assert.equal((await v.signIn(email)).status, 200);
  assert.equal((await v.get(doc('person'))).status, 200); const cookies = new Map(v.jar);
  assert.equal((await v.post('/api/auth/sign-out')).status, 200); for (const c of cookies) v.jar.set(...c);
  assert.equal((await v.get(doc('person'))).status, 401, 'the old cookie is dead too');
});
test('sign-up is for adults, and nothing is kept about anyone turned away', async () => {
  const v = visitor(site), young = await v.signUp('young@example.com', { birthDate: `${new Date().getUTCFullYear() - 16}-01-01` });
  assert.equal(young.status, 400); assert.equal(young.data.code, 'ADULTS_ONLY');
  assert.equal((await v.signUp('young@example.com')).data.code, 'ADULTS_ONLY', 'a second try with another date is refused');
  const w = visitor(site); assert.equal((await w.signUp('none@example.com', { birthDate: undefined })).data.code, 'BIRTH_DATE_INVALID');
  await w.signUp('sly@example.com', { adultAt: '2020-01-01', adultHow: 'said so', birthDate: undefined });
  assert.deepEqual(site.sql("SELECT email FROM user WHERE email IN ('young@example.com', 'none@example.com', 'sly@example.com')"), []);
  await w.signUp('grown@example.com'); const [row] = site.sql("SELECT * FROM user WHERE email = 'grown@example.com'");
  assert.equal(row.adultHow, 'date of birth given'); assert.ok(row.adultAt); assert.ok(!JSON.stringify(row).includes('1990'), 'the birth date is not stored');
});
test('signing up twice tells the owner of the address, not the person asking', async () => {
  const a = visitor(site), b = visitor(site); await a.join('twice@example.com');
  const again = await b.signUp('twice@example.com', { password: 'someone else entirely' }), fresh = await b.signUp('brand-new@example.com');
  assert.equal(again.status, fresh.status); assert.deepEqual(Object.keys(again.data.user).sort(), Object.keys(fresh.data.user).sort());
  assert.match((await site.mails('twice@example.com')).at(-1).subject, /already have/); assert.equal((await b.signIn('twice@example.com', 'someone else entirely')).status, 401);
});
test('a forgotten password is reset by email, once, and every device is signed out', async () => {
  const email = 'reset@example.com', v = await visitor(site).join(email), other = visitor(site); await other.signIn(email);
  const known = await other.post('/api/auth/request-password-reset', { email, redirectTo: '/account/' }), unknown = await other.post('/api/auth/request-password-reset', { email: 'nobody@example.com', redirectTo: '/account/' });
  assert.deepEqual([known.status, known.data], [unknown.status, unknown.data]); assert.equal((await site.mails('nobody@example.com')).length, 0);
  const to = (await other.follow((await site.mails(email)).at(-1).link)).headers.get('location'), token = new URL(to, site.url).searchParams.get('token');
  assert.ok(new URL(to, site.url).href.startsWith(`${site.url}/account/`));
  assert.equal((await other.post('/api/auth/reset-password', { newPassword: 'short', token })).data.code, 'PASSWORD_TOO_SHORT');
  assert.equal((await other.post('/api/auth/reset-password', { newPassword: 'a brand new password', token })).status, 200);
  assert.equal((await other.post('/api/auth/reset-password', { newPassword: 'and another password', token })).status, 400);
  assert.equal((await v.get(doc('person'))).status, 401); assert.equal((await v.signIn(email)).status, 401); assert.equal((await v.signIn(email, 'a brand new password')).status, 200);
  const evil = await other.post('/api/auth/request-password-reset', { email, redirectTo: 'https://evil.example/' }); assert.equal(evil.status, 403);
});
test('saved data follows the person to another device, in order and in pages', async () => {
  const email = 'sync@example.com', pc = await visitor(site).join(email), phone = visitor(site); await phone.signIn(email);
  assert.equal((await pc.get(doc('person'))).data, null);
  await pc.put(doc('person'), { name: 'Mira', room: 'dawn' }); assert.deepEqual((await phone.get(doc('person'))).data, { id: 'person', data: { name: 'Mira', room: 'dawn' } });
  for (let i = 0; i < 5; i++) await pc.put(doc(`lists/chat/c${i}`), { at: 1000 + (i * 7) % 5, messages: [{ role: 'user', content: `hello ${i}` }] });
  const latest = (await phone.get(list('lists/chat', '&by=at&dir=desc&limit=2'))).data; assert.deepEqual(latest.docs.map(d => d.data.at), [1004, 1003]); assert.equal(latest.next, null);
  assert.equal((await phone.get(list('lists/chat'))).data.docs.length, 5); assert.deepEqual((await phone.get(list(''))).data.docs.map(d => d.id), ['person']);
  const before = (await phone.get('/api/data/rev')).data.rev; await phone.del(doc('lists/chat/c0')); assert.equal((await pc.get('/api/data/rev')).data.rev, before + 1); assert.equal((await pc.get(doc('lists/chat/c0'))).data, null);
  const [shelf] = site.sql(`SELECT docs, bytes, (SELECT SUM(size) FROM doc d WHERE d.user_id = s.user_id) AS real FROM shelf s WHERE user_id = (SELECT id FROM user WHERE email = '${email}')`);
  assert.equal(shelf.docs, 5); assert.equal(shelf.bytes, shelf.real, 'the size count stays right');
});
test('nobody can reach anyone else’s data', async () => {
  const a = await visitor(site).join('alice@example.com'), b = await visitor(site).join('bob@example.com'), [{ id }] = site.sql("SELECT id FROM user WHERE email = 'alice@example.com'");
  await a.put(doc('person'), { name: 'Alice’s Mira' });
  assert.equal((await b.get(doc('person'))).data, null);
  for (const p of [`data/users/${id}/person`, `../${id}/person`, `${id}/person`, 'person?user=' + id, '%', '']) { const r = await b.get(doc(p)); assert.ok(r.status === 400 || r.data === null, p); }
  assert.equal((await b.get(`${doc('person')}&user=${id}&user_id=${id}`)).data, null);
  await b.del(doc('person')); assert.equal((await a.get(doc('person'))).data.data.name, 'Alice’s Mira');
});
test('chats are encrypted in the database, and don’t open in anyone else’s hands', async () => {
  const a = await visitor(site).join('secret@example.com'), b = await visitor(site).join('thief@example.com');
  await a.put(doc('lists/chat/c1'), { at: 5, messages: [{ role: 'user', content: 'my very private words' }] });
  const [row] = site.sql("SELECT hex(body) AS h FROM doc JOIN user ON user.id = user_id WHERE email = 'secret@example.com'"); assert.ok(!Buffer.from(row.h, 'hex').toString('latin1').includes('private'));
  await b.put(doc('lists/chat/c1'), { at: 5 });
  site.sql("UPDATE doc SET body = (SELECT body FROM doc JOIN user ON user.id = user_id WHERE email = 'secret@example.com') WHERE user_id = (SELECT id FROM user WHERE email = 'thief@example.com')");
  assert.equal((await b.get(doc('lists/chat/c1'))).status, 500);
});
test('other websites can’t write, and bad input is refused', async () => {
  const v = await visitor(site).join('forms@example.com');
  assert.equal((await v.call('PUT', doc('person'), { name: 'x' }, { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await v.call('PUT', doc('person'), undefined, {})).status, 415);
  assert.equal((await v.put(doc('person'), [1])).status, 400); assert.equal((await v.put(doc('lists/chat'), { a: 1 })).status, 400);
  assert.equal((await v.put(doc('person'), { big: 'x'.repeat(600000) })).status, 413);
});
test('the AI answers only people who are signed in, up to a daily limit', async () => {
  const v = visitor(site); assert.equal((await v.post('/api/ask', { input: 'hi' })).status, 401);
  await v.join('ask@example.com'); const r = await v.post('/api/ask', { input: 'hello' }), lines = r.data.trim().split('\n').map(l => JSON.parse(l));
  assert.ok(lines.length > 2 && lines.at(-1).done); assert.match(lines.map(l => l.delta ?? '').join(''), /script/);
  assert.equal((await v.post('/api/ask', { input: [{ role: 'system', content: 'x' }] })).status, 400);
  assert.equal((await v.post('/api/ask', { input: 'x'.repeat(200001) })).status, 413);
  await v.post('/api/ask', { input: 'a' }); await v.post('/api/ask', { input: 'b' }); const over = await v.post('/api/ask', { input: 'c' }); assert.equal(over.status, 429); assert.equal(over.data.code, 'rate_limited');
});
test('deleting an account needs the password and leaves nothing behind', async () => {
  const email = 'gone@example.com', v = await visitor(site).join(email), stays = await visitor(site).join('stays@example.com'), [{ id }] = site.sql(`SELECT id FROM user WHERE email = '${email}'`);
  await v.put(doc('person'), { name: 'M' }); await v.put(doc('lists/trash/t1'), { at: 1 }); await v.post('/api/ask', { input: 'hi' }); await stays.put(doc('person'), { name: 'S' });
  assert.equal((await v.post('/api/auth/delete-user')).data.code, 'PASSWORD_NEEDED'); assert.equal((await v.post('/api/auth/delete-user', { password: 'not the password' })).status, 400);
  assert.equal((await v.post('/api/auth/delete-user', { password: PASSWORD })).status, 200); assert.equal((await v.get(doc('person'))).status, 401); assert.equal((await v.signIn(email)).status, 401);
  for (const [table, column] of [['user', 'id'], ['session', 'userId'], ['account', 'userId'], ['doc', 'user_id'], ['shelf', 'user_id']]) assert.equal(site.sql(`SELECT COUNT(*) AS n FROM ${table} WHERE ${column} = '${id}'`)[0].n, 0, table);
  assert.equal(site.sql(`SELECT COUNT(*) AS n FROM tally WHERE key = 'ask:${id}'`)[0].n, 0); assert.equal((await stays.get(doc('person'))).data.data.name, 'S');
});
test('guessing passwords is slowed down, and an inbox can’t be flooded', async () => {
  const v = visitor(site); let last; for (let i = 0; i < 9; i++) last = await v.signIn('one@example.com', `guess number ${i}`); assert.equal(last.status, 429);
  for (let i = 0; i < 8; i++) await visitor(site).post('/api/auth/request-password-reset', { email: 'sync@example.com', redirectTo: '/account/' });
  assert.ok((await site.mails('sync@example.com')).length <= 5);
});
test('the nightly clean-up removes sign-ups nobody confirmed, and only those', async () => {
  await visitor(site).signUp('never@example.com'); await visitor(site).signUp('recent@example.com');
  site.sql("UPDATE user SET createdAt = '2026-01-01T00:00:00.000Z' WHERE email IN ('never@example.com', 'sync@example.com')");
  assert.equal((await fetch(`${site.url}/__scheduled?cron=17+3+*+*+*`)).status, 200);
  assert.deepEqual(site.sql("SELECT email FROM user WHERE email IN ('never@example.com', 'recent@example.com', 'sync@example.com') ORDER BY email").map(r => r.email), ['recent@example.com', 'sync@example.com']);
});
