// Puts Mira's page and the account pages together in site/, which is what gets served. Her page is copied as it is.
// It also makes the secrets for running on your own machine, once. They are never committed.
import { cpSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = p => fileURLToPath(new URL(p, import.meta.url));
const page = process.env.MIRA_PAGE ?? here('../web');
rmSync(here('site'), { recursive: true, force: true });
cpSync(page, here('site'), { recursive: true });
cpSync(here('pages'), here('site'), { recursive: true });

if (!existsSync(here('.dev.vars'))) {
  const secret = () => randomBytes(32).toString('base64');
  writeFileSync(here('.dev.vars'), `SITE_URL="http://localhost:8787"\nAUTH_SECRET="${secret()}"\nDATA_KEY="${secret()}"\nMAIL="outbox"\nBRAIN="script"\nCOUNTRIES=""\n`, { mode: 0o600 });
}
