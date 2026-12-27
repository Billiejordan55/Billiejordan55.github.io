// The only emails sent: confirming an address, resetting a password, and telling someone they already have an account.
import { within } from './tally.js';

export const outbox = []; // where mail goes on your own machine, instead of to anyone
const escape = s => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const hash = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);

export async function mail(env, { to, subject, text, link, button }) {
  // Nobody's inbox can be flooded through this form, whoever is asking.
  if (!await within(env.DB, `mail:${await hash(to)}`, 5, 3600)) return;
  const message = {
    to, from: { email: env.MAIL_FROM ?? 'mira@localhost', name: 'Mira' }, subject,
    text: `${text}\n\n${link ? `${link}\n\n` : ''}If you didn't ask for this, you can ignore this email.`,
    html: `<p>${escape(text)}</p>${link ? `<p><a href="${escape(link)}">${escape(button)}</a></p>` : ''}<p>If you didn't ask for this, you can ignore this email.</p>`,
  };
  if (env.MAIL === 'outbox') { outbox.push({ ...message, link }); return; }
  await env.EMAIL.send(message);
}
