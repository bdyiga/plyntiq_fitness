import { PRIVACY_POLICY_VERSION } from "@plyntiq/shared";
import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../env";
import { apiError } from "../lib/http";

/** Resolves the session from the request cookie. Never trusts client-supplied user IDs. */
export const loadSession = createMiddleware<AppEnv>(async (c, next) => {
  const result = await c.var.auth.api.getSession({ headers: c.req.raw.headers });
  c.set("session", result?.session ?? null);
  c.set("user", result?.user ?? null);
  await next();
});

/**
 * Gate for every private route. Downstream handlers read the athlete identity
 * only from `requireUserId(c)`, which comes from the server-side session.
 */
export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.var.user) {
    return apiError(c, 401, "unauthenticated", "Sign in to continue");
  }
  await next();
});

export function requireUserId(c: { var: AppEnv["Variables"] }): string {
  const user = c.var.user;
  if (!user) throw new Error("requireUserId called on an unauthenticated route");
  return user.id;
}

/** True until the athlete has confirmed they are 18+ and accepted the current privacy notice. */
export function consentRequired(user: { adultConfirmed?: boolean | null; privacyPolicyVersion?: string | null }): boolean {
  return user.adultConfirmed !== true || user.privacyPolicyVersion !== PRIVACY_POLICY_VERSION;
}

/** Routes a signed-in athlete may use before confirming: their account, the confirmation itself, export. */
const CONSENT_FREE_PATHS = new Set(["/api/me", "/api/me/consent", "/api/me/export"]);

/**
 * Sign-in links create the account before the athlete has confirmed their age
 * and the privacy notice, so every training-data route waits for that step.
 */
export const requireConsent = createMiddleware<AppEnv>(async (c, next) => {
  const user = c.var.user;
  if (user && consentRequired(user) && !CONSENT_FREE_PATHS.has(c.req.path)) {
    return apiError(c, 403, "consent_required", "Confirm your age and the privacy notice first");
  }
  await next();
});
