// The sign-in, sign-up and account pages. All the real work happens on the server.
const $ = id => document.getElementById(id), VIEWS = ['sign-in', 'sign-up', 'forgot', 'reset', 'sent', 'account'];
const params = new URLSearchParams(location.search), token = params.get('token');
let me = null;

const WHY = {
  INVALID_EMAIL_OR_PASSWORD: 'That email and password don’t match. Check both, or reset your password.',
  EMAIL_NOT_VERIFIED: 'Your address isn’t confirmed yet. We’ve sent you a new link, so check your email.',
  ADULTS_ONLY: 'Mira is only for people aged 18 and over, so we can’t create an account for you.',
  BIRTH_DATE_INVALID: 'That date of birth doesn’t look right. Check the day, month and year.',
  NOT_IN_COUNTRY: 'Mira isn’t open in your country yet.',
  INVALID_PASSWORD: 'That password isn’t right.', INVALID_TOKEN: 'That link has expired or was already used. Ask for a new one.',
  PASSWORD_TOO_SHORT: 'That password is too short. Use at least 10 characters.', INVALID_EMAIL: 'That email address doesn’t look right.',
  rate: 'Too many tries. Wait a few minutes, then try again.',
};
async function call(path, body) {
  let res; try { res = await fetch(`/api/auth/${path}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}); } catch { throw new Error('You seem to be offline. Check your connection, then try again.'); }
  const answer = await res.json().catch(() => null);
  if (!res.ok) throw new Error(WHY[res.status === 429 ? 'rate' : answer?.code] ?? 'Something went wrong on our side. Try again in a moment.');
  return answer;
}
function say(text) { $('message').textContent = text ?? ''; $('message').hidden = !text; if (text) $('message').focus(); }
function show(view) {
  for (const v of VIEWS) $(v).hidden = v !== view;
  document.title = $(view).querySelector('h1').textContent; if ($('message').hidden && view !== 'account') $(view).querySelector('input')?.focus();
}
const sent = about => { say(); $('sent-about').textContent = about; show('sent'); };
function where() {
  const want = location.hash.slice(1);
  if (token && want !== 'forgot' && want !== 'sign-in') return 'reset';
  if (me) return 'account';
  return ['sign-in', 'sign-up', 'forgot'].includes(want) ? want : 'sign-in';
}
addEventListener('hashchange', () => { say(); show(where()); });

// Every form: one try at a time, and the message says what happened.
function on(id, act) {
  $(id).onsubmit = async e => {
    e.preventDefault(); const form = e.target, button = form.querySelector('button:not([type=button])'); if (button.disabled) return;
    button.disabled = true; say();
    try { await act(Object.fromEntries(new FormData(form)), form); } catch (err) { say(err.message); } finally { button.disabled = false; }
  };
}
on('sign-in', async ({ email, password }) => { await call('sign-in/email', { email, password, callbackURL: '/account/?confirmed=1' }); location.href = '/'; });
on('sign-up', async ({ email, password, day, month, year }, form) => {
  await call('sign-up/email', { name: '', email, password, birthDate: `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`, callbackURL: '/account/?confirmed=1' });
  form.reset(); sent(`We’ve sent a link to ${email}. Open it to confirm your address, then sign in.`);
});
on('forgot', async ({ email }) => { await call('request-password-reset', { email, redirectTo: '/account/' }); sent(`If ${email} has an account, a link to choose a new password is on its way.`); });
on('reset', async ({ password }) => { await call('reset-password', { newPassword: password, token }); location.href = '/account/?changed=1'; });
on('change', async ({ current, password }, form) => { await call('change-password', { currentPassword: current, newPassword: password }); form.reset(); say('Your password is changed, and your other devices are signed out.'); });
on('delete', async ({ password }) => { await call('delete-user', { password }); location.href = '/account/?deleted=1'; });
$('sign-out').onclick = async () => { try { await call('sign-out', {}); location.href = '/account/'; } catch (e) { say(e.message); } };

me = (await call('get-session').catch(() => null))?.user ?? null;
if (me) $('who').textContent = me.email;
if (params.has('error')) say(WHY.INVALID_TOKEN);
else if (params.has('confirmed')) say('Your address is confirmed. Sign in to meet her.');
else if (params.has('changed')) say('Your password is changed. Sign in with the new one.');
else if (params.has('deleted')) say('Your account and everything saved to it are deleted.');
show(where());
if (location.search) history.replaceState(null, '', location.pathname + location.hash); // the reset link shouldn't stay in the address bar
