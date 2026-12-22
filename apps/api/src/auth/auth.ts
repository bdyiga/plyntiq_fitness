import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { magicLink } from "better-auth/plugins";
import type { Database } from "../db/client";
import * as schema from "../db/schema";
import type { Mailer } from "../lib/mailer";

interface CreateAuthOptions {
  env: Pick<Env, "BETTER_AUTH_SECRET" | "BETTER_AUTH_URL" | "APP_ORIGIN" | "ENVIRONMENT">;
  db: Database;
  mailer: Mailer;
}

/** How long a sign-in link stays valid. */
export const SIGN_IN_LINK_MINUTES = 15;

/**
 * Sign-in is by emailed link only (ADR 0005): no passwords, so no slow
 * password hashing, which keeps every request within the Workers Free CPU
 * budget. Bindings (D1, secrets) only exist on `env`, so the app builds this
 * once per isolate and reuses it (see app.ts).
 *
 * Links in emails point at the web app (/auth/link, /account/delete), not at
 * the API: the page asks for a click first, so mail scanners that open links
 * (for example, university Safe Links) can't use up a sign-in link.
 */
export function createAuth({ env, db, mailer }: CreateAuthOptions) {
  return betterAuth({
    appName: "Plyntiq",
    baseURL: env.BETTER_AUTH_URL,
    basePath: "/api/auth",
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.APP_ORIGIN],
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema: {
        user: schema.users,
        session: schema.sessions,
        account: schema.accounts,
        verification: schema.verifications,
        rateLimit: schema.rateLimits,
      },
    }),
    emailAndPassword: { enabled: false },
    plugins: [
      magicLink({
        expiresIn: 60 * SIGN_IN_LINK_MINUTES,
        // Only a hash of the token is stored, so a database leak exposes no usable links.
        storeToken: "hashed",
        sendMagicLink: async ({ email, token }) => {
          const link = `${env.APP_ORIGIN}/auth/link#token=${encodeURIComponent(token)}`;
          await mailer.send({
            to: email,
            subject: "Your Plyntiq sign-in link",
            text: `Use this link to sign in to Plyntiq. It works once and expires in ${SIGN_IN_LINK_MINUTES} minutes.\n\n${link}\n\nIf you didn't ask for it, you can ignore this email.`,
          });
        },
      }),
    ],
    user: {
      // Set by POST /api/me/consent on the first screen after the first link,
      // never by the sign-in request itself (input: false).
      additionalFields: {
        adultConfirmed: { type: "boolean", required: false, input: false, defaultValue: false },
        privacyPolicyVersion: { type: "string", required: false, input: false, defaultValue: "" },
      },
      deleteUser: {
        enabled: true,
        // Deletion always goes through an emailed link, opened in the signed-in browser.
        deleteTokenExpiresIn: 60 * 60,
        sendDeleteAccountVerification: async ({ user, token }) => {
          const link = `${env.APP_ORIGIN}/account/delete#token=${encodeURIComponent(token)}`;
          await mailer.send({
            to: user.email,
            subject: "Confirm deleting your Plyntiq account",
            text: `Open this link on the device where you're signed in to permanently delete your Plyntiq account and all of your training data. It expires in 1 hour.\n\n${link}\n\nIf you didn't ask for this, ignore this email: nothing will be deleted.`,
          });
        },
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
      freshAge: 60 * 15,
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        // Each request sends an email, so keep it low (Resend's free plan is 100 a day).
        "/sign-in/magic-link": { window: 60 * 10, max: 5 },
        "/magic-link/verify": { window: 60, max: 10 },
        "/delete-user": { window: 60 * 10, max: 3 },
      },
    },
    advanced: {
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
      useSecureCookies: env.ENVIRONMENT === "production",
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
export type AuthSession = NonNullable<Awaited<ReturnType<Auth["api"]["getSession"]>>>;
