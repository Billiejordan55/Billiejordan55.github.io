# Mira with real accounts

A standalone version of Mira's page that people sign in to, for when others can use her. Nothing here is online yet, and today's page on claude.ai doesn't use it.

It serves `../web` exactly as it is and adds one script, `pages/bridge.js`. Her page asks claude.ai for storage, a user and an AI through `window.claude.use(…)`; the bridge answers the same questions from this server. New features on her page therefore work here without changes, as long as they save under `data/users/<id>/`.

## Try it on your own computer

Needs Node 22 or later. In this folder:

    npm install
    npm start

Open http://localhost:8787. No email is sent: the confirmation and reset links are listed at http://localhost:8787/dev/outbox. She answers with scripted lines, which cost nothing.

`npm test` runs everything against a real local copy, including two browsers side by side. It needs Chromium (`CHROMIUM=/path/to/chrome` if it isn't found). `MIRA_PAGE=/path/to/web` tries another copy of her page.

## How it works

| Part | What it does |
| --- | --- |
| `src/auth.js` | Sign-up, sign-in, password reset and account deletion, by the [Better Auth](https://better-auth.com) library. |
| `src/age.js` | Adults only, from a date of birth that isn't stored. We keep when and how each person was checked. **A stronger age check goes here**, and is needed before strangers can sign up. |
| `src/store.js`, `src/seal.js` | Saved data. The person comes from their session, never from the request. Everything is encrypted with a key of its own for each person. Up to 50 MB each. |
| `src/brain.js` | Who answers. **The paid AI goes here.** |
| `src/index.js` | Puts it together, with a daily limit on messages per person. |
| `migrations/` | The database tables. After updating Better Auth, compare with `npm run schema`. |

Changes made on one device show on the others within about ten seconds while the page is open. New chat messages show there the next time the page is opened. If two devices change the same thing at the same moment, the later one wins.

Play coins are only as honest as the page, because the page does the sums. That is fine for pretend money. Before anything can be bought, the sums have to move to the server.

## Going live

It is made for [Cloudflare Workers](https://developers.cloudflare.com/workers/). It needs the paid plan, because the free one allows too little computing time for password checks and only emails addresses you own. It also needs a domain name.

1. `npx wrangler login`, then `npx wrangler d1 create mira --location oc` (Oceania), and put the id it prints in `wrangler.jsonc`.
2. Set up the domain and Email Service in Cloudflare. In `wrangler.jsonc`, add `"send_email": [{ "name": "EMAIL" }]`, the domain as a route, and `SITE_URL` and `MAIL_FROM` under `vars`.
3. `npx wrangler secret put AUTH_SECRET` and `DATA_KEY`, each from `openssl rand -base64 32`. **Keep a copy of `DATA_KEY` somewhere safe: without it, nobody's chats can be read again.**
4. `npm run build`, `npx wrangler d1 migrations apply DB --remote`, then `npx wrangler deploy`.

`COUNTRIES` lists where people may sign up from. It starts with Australia only.

Still to do before strangers use it: the paid AI and voice, a stronger age check, her instructions moved from the page to the server (until then, a signed-in person could use the AI for something else, within the daily limit), a privacy policy, and a routine for updating Better Auth, which has had several security fixes this year.

This repository is public. Keys belong in Cloudflare's secrets or the ignored `.dev.vars`, never in a file that is committed.
