import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { emailOTP, magicLink } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import { SIGN_IN_CODE_LENGTH } from "@plyntiq/shared";
import type { Database } from "../db/client";
import * as schema from "../db/schema";
import type { Mailer } from "../lib/mailer";

interface CreateAuthOptions {
  env: Pick<Env, "BETTER_AUTH_SECRET" | "BETTER_AUTH_URL" | "APP_ORIGIN" | "ENVIRONMENT">;
  db: Database;
  mailer: Mailer;
}

/** How long a sign-in link and its code stay valid. */
export const SIGN_IN_LINK_MINUTES = 15;

/** Wrong guesses a code allows before it stops working. */
export const SIGN_IN_CODE_ATTEMPTS = 3;

/**
 * The code plugin also brings endpoints this app doesn't use (sending a code on
 * its own, checking one without signing in, password resets, changing email).
 * They stay closed, so the sign-in email is the only way to get a code.
 */
const UNUSED_CODE_PATHS = [
  "/email-otp/send-verification-otp",
  "/email-otp/check-verification-otp",
  "/email-otp/verify-email",
  "/email-otp/request-password-reset",
  "/email-otp/reset-password",
  "/email-otp/request-email-change",
  "/email-otp/change-email",
  "/forget-password/email-otp",
];

/**
 * Sign-in is by email only (ADR 0005): no passwords, so no slow password
 * hashing, which keeps every request within the Workers Free CPU budget. Each
 * email holds a link and a 6-digit code. The code is for the app opened from
 * an iPhone Home Screen: links open in Safari, which doesn't share its sign-in. Bindings (D1, secrets) only exist on `env`, so the app builds this
 * once per isolate and reuses it (see app.ts).
 *
 * Links in emails point at the web app (/auth/link, /account/delete), not at
 * the API: the page asks for a click first, so mail scanners that open links
 * (for example, university Safe Links) can't use up a sign-in link.
 */
export function createAuth({ env, db, mailer }: CreateAuthOptions) {
  // Set below, once `auth` exists: the link email needs a code from it.
  let newSignInCode: (email: string) => Promise<string>;

  const auth = betterAuth({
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
    disabledPaths: UNUSED_CODE_PATHS,
    plugins: [
      magicLink({
        expiresIn: 60 * SIGN_IN_LINK_MINUTES,
        // Only a hash of the token is stored, so a database leak exposes no usable links.
        storeToken: "hashed",
        sendMagicLink: async ({ email, token }) => {
          const link = `${env.APP_ORIGIN}/auth/link#token=${encodeURIComponent(token)}`;
          const code = await newSignInCode(email.toLowerCase());
          await mailer.send({
            to: email,
            subject: "Your Plyntiq sign-in link and code",
            text: `Open this link to sign in to Plyntiq:\n\n${link}\n\nOr type this code where you asked for it: ${code}\n\nUse the code if you open Plyntiq from your Home Screen. The link and the code each work once and expire in ${SIGN_IN_LINK_MINUTES} minutes. Don't share them with anyone.\n\nIf you didn't ask for this, you can ignore this email.`,
          });
        },
      }),
      emailOTP({
        otpLength: SIGN_IN_CODE_LENGTH,
        expiresIn: 60 * SIGN_IN_LINK_MINUTES,
        allowedAttempts: SIGN_IN_CODE_ATTEMPTS,
        storeOTP: "hashed",
        // Never called: codes only go out in the sign-in email above.
        sendVerificationOTP: async () => {
          throw new Error("Codes are only sent with a sign-in link");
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
        "/sign-in/email-otp": { window: 60 * 10, max: 15 },
        "/delete-user": { window: 60 * 10, max: 3 },
      },
    },
    advanced: {
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
      useSecureCookies: env.ENVIRONMENT === "production",
    },
  });

  newSignInCode = async (email) => {
    // Only the newest code works: older ones would each add more guesses.
    await db.delete(schema.verifications).where(eq(schema.verifications.identifier, `sign-in-otp-${email}`));
    return auth.api.createVerificationOTP({ body: { email, type: "sign-in" } });
  };

  return auth;
}

export type Auth = ReturnType<typeof createAuth>;
export type AuthSession = NonNullable<Awaited<ReturnType<Auth["api"]["getSession"]>>>;
