import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { emailOTP, magicLink } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import { SIGN_IN_CODE_LENGTH } from "@plyntiq/shared";
import type { Database } from "../db/client";
import * as schema from "../db/schema";
import { sha256Hex } from "../lib/hash";
import { dailyEmails, EMAILS_PER_DAY, signInEmailsTo, takeFromLimit, withinLimit } from "../lib/limits";
import type { Mailer, MailMessage } from "../lib/mailer";
import { isInvited, maySignIn, normalizeEmail, removeInvite } from "./invites";

interface CreateAuthOptions {
  env: Pick<Env, "BETTER_AUTH_SECRET" | "BETTER_AUTH_URL" | "APP_ORIGIN" | "ENVIRONMENT">;
  db: Database;
  mailer: Mailer;
  background: (work: Promise<unknown>) => void;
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
 * an iPhone Home Screen: links open in Safari, which doesn't share its sign-in.
 *
 * The beta is invite-only. Emails go only to people with an account or an
 * invite, but every request gets the same answer after the same work, so the
 * form never tells a stranger who is invited or has an account.
 *
 * Bindings (D1, secrets) only exist on `env`, so the app builds this once per
 * isolate and reuses it (see app.ts).
 *
 * Links in emails point at the web app (/auth/link, /account/delete), not at
 * the API: the page asks for a click first, so mail scanners that open links
 * (for example, university Safe Links) can't use up a sign-in link.
 */
export function createAuth({ env, db, mailer, background }: CreateAuthOptions) {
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
          await checkSignInLimits(email);
          const allowed = await maySignIn(db, email);
          const code = await newSignInCode(normalizeEmail(email));
          if (!allowed) return;
          const link = `${env.APP_ORIGIN}/auth/link#token=${encodeURIComponent(token)}`;
          sendSignInEmail({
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
          // Better Auth only logs an error thrown here; the hook below is what tells the athlete.
          if (!(await takeFromLimit(db, ...dailyEmails(EMAILS_PER_DAY.all)))) throw emailsUsedUp();
          const link = `${env.APP_ORIGIN}/account/delete#token=${encodeURIComponent(token)}`;
          await mailer.send({
            to: user.email,
            subject: "Confirm deleting your Plyntiq account",
            text: `Open this link on the device where you're signed in to permanently delete your Plyntiq account and all of your training data. It expires in 1 hour.\n\n${link}\n\nIf you didn't ask for this, ignore this email: nothing will be deleted.`,
          });
        },
        // The invite holds their email too, so it goes with the account.
        afterDelete: async (user) => removeInvite(db, user.email),
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        // Asking for a deletion email, not finishing a deletion with its token.
        if (ctx.path !== "/delete-user" || ctx.body?.token) return;
        if (!(await withinLimit(db, ...dailyEmails(EMAILS_PER_DAY.all)))) throw emailsUsedUp();
      }),
    },
    databaseHooks: {
      user: {
        create: {
          // The last word on who joins: also covers a link or code sent before an invite was taken back.
          before: async (user) => {
            if (!(await isInvited(db, user.email))) {
              throw new APIError("FORBIDDEN", { code: "INVITE_REQUIRED", message: "Plyntiq is invite-only during the beta" });
            }
          },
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
        // Each request can send an email, so keep it low. The daily limits are in lib/limits.ts.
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

  /** The same for every address, invited or not, so it reveals nothing about who is. */
  async function checkSignInLimits(email: string) {
    if (!(await withinLimit(db, ...dailyEmails(EMAILS_PER_DAY.signIn)))) throw emailsUsedUp();
    if (!(await takeFromLimit(db, ...signInEmailsTo(await sha256Hex(normalizeEmail(email)))))) {
      throw new APIError("TOO_MANY_REQUESTS", { code: "ADDRESS_LIMIT", message: "This address has asked for too many sign-in emails today" });
    }
  }

  /**
   * Sends after the response, so how long the answer takes doesn't show whether
   * an email went out. A failure can't be shown on the page, so it's logged.
   */
  function sendSignInEmail(message: MailMessage) {
    background(
      (async () => {
        if (await takeFromLimit(db, ...dailyEmails(EMAILS_PER_DAY.signIn))) await mailer.send(message);
        else console.error("[auth] sign-in email not sent: the daily limit was reached");
      })().catch((err: unknown) => console.error(`[auth] sign-in email not sent: ${err instanceof Error ? err.message : "unknown error"}`)),
    );
  }

  newSignInCode = async (email) => {
    // Only the newest code works: older ones would each add more guesses.
    await db.delete(schema.verifications).where(eq(schema.verifications.identifier, `sign-in-otp-${email}`));
    return auth.api.createVerificationOTP({ body: { email, type: "sign-in" } });
  };

  return auth;
}

function emailsUsedUp() {
  return new APIError("SERVICE_UNAVAILABLE", { code: "DAILY_EMAIL_LIMIT", message: "No more emails can be sent today" });
}

export type Auth = ReturnType<typeof createAuth>;
export type AuthSession = NonNullable<Awaited<ReturnType<Auth["api"]["getSession"]>>>;
