// Sign-in, by the Better Auth library. Passwords, sessions and reset links are all its work, none of it is written here.
// Only its core is used, with no plugins, because most of its past security fixes were in plugins. Keep it up to date.
import { betterAuth } from 'better-auth';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { ageCheck } from './age.js';
import { mail } from './mail.js';

const HOUR = 3600, DAY = 24 * HOUR;
const refuse = (code, message) => { throw new APIError('BAD_REQUEST', { code, message }); };

export function authOptions(env, waitUntil) {
  const local = /^http:\/\/localhost(:|$)/.test(env.SITE_URL);
  return {
    appName: 'Mira', baseURL: env.SITE_URL, basePath: '/api/auth', secret: env.AUTH_SECRET, database: env.DB,
    telemetry: { enabled: false }, trustedOrigins: [env.SITE_URL],
    emailAndPassword: {
      enabled: true, requireEmailVerification: true, minPasswordLength: 10, maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: HOUR, revokeSessionsOnPasswordReset: true,
      sendResetPassword: ({ user, url }) => mail(env, { to: user.email, subject: 'Choose a new password', text: 'Use this link to choose a new password for Mira. It works for one hour.', link: url, button: 'Choose a new password' }),
      onExistingUserSignUp: ({ user }) => mail(env, { to: user.email, subject: 'You already have an account', text: 'Someone, probably you, tried to sign up for Mira with this address. It already has an account, so sign in instead. If you forgot the password, you can reset it there.', link: `${env.SITE_URL}/account/`, button: 'Sign in' }),
    },
    emailVerification: {
      sendOnSignUp: true, sendOnSignIn: true, autoSignInAfterVerification: false, expiresIn: DAY,
      sendVerificationEmail: ({ user, url }) => mail(env, { to: user.email, subject: 'Confirm your email address', text: 'Confirm this address to finish setting up your account with Mira. The link works for one day.', link: url, button: 'Confirm my address' }),
    },
    user: {
      deleteUser: { enabled: true, afterDelete: user => env.DB.prepare('DELETE FROM tally WHERE key = ?').bind(`ask:${user.id}`).run() }, // everything else goes with the user row
      additionalFields: { adultAt: { type: 'date', required: false, input: false }, adultHow: { type: 'string', required: false, input: false } },
    },
    session: { expiresIn: 30 * DAY, updateAge: DAY, cookieCache: { enabled: false } },
    rateLimit: {
      enabled: true, storage: 'database', window: 60, max: 100,
      customRules: { '/sign-in/email': { window: 60, max: 8 }, '/sign-up/email': { window: 600, max: 8 }, '/request-password-reset': { window: 600, max: 5 }, '/send-verification-email': { window: 600, max: 5 }, '/delete-user': { window: 60, max: 8 }, '/change-password': { window: 60, max: 8 } },
    },
    advanced: {
      cookiePrefix: 'mira', useSecureCookies: !local, defaultCookieAttributes: { sameSite: 'lax', httpOnly: true },
      ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] },
      ...(waitUntil && { backgroundTasks: { handler: waitUntil } }),
    },
    hooks: {
      before: createAuthMiddleware(async ctx => {
        if (ctx.path === '/sign-up/email') { const age = ageCheck(ctx.body ?? {}); if (!age.ok) refuse(age.code, 'Mira is for adults.'); }
        if (ctx.path === '/delete-user' && !ctx.body?.password) refuse('PASSWORD_NEEDED', 'Your password is needed to delete the account.');
        if (ctx.path === '/change-password' && ctx.body) ctx.body.revokeOtherSessions = true;
      }),
    },
    // Set only on the one route that has just checked. Anyone who arrives another way has no adultAt, and index.js lets them no further.
    databaseHooks: { user: { create: { before: async (user, ctx) => ctx?.path === '/sign-up/email' ? { data: { ...user, adultAt: new Date(), adultHow: ageCheck(ctx.body).how } } : undefined } } },
  };
}
export const makeAuth = (env, waitUntil) => betterAuth(authOptions(env, waitUntil));
