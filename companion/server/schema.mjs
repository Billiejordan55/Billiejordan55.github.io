// Prints the tables the sign-in library needs, for a new file in migrations/ after updating it.
import { DatabaseSync } from 'node:sqlite';
import { getMigrations } from 'better-auth/db/migration';
import { authOptions } from './src/auth.js';

const { compileMigrations } = await getMigrations(authOptions({ DB: new DatabaseSync(':memory:'), SITE_URL: 'http://localhost', AUTH_SECRET: 'x'.repeat(32) }));
console.log(await compileMigrations());
