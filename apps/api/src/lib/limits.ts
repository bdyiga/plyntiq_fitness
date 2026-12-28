import { and, eq, gt, lt, sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { usageCounters } from "../db/schema";

const DAY_MS = 86_400_000;

/**
 * Counts one use of `name` in the current window and says whether it was
 * within `limit`. One atomic statement, so parallel requests can't slip past.
 * Once the limit is reached nothing more is written, only read.
 *
 * Kept in the database because Cloudflare's rate limiting binding is counted
 * per location, and others have reported that it isn't enforced on the Free plan.
 */
export async function takeFromLimit(
  db: Database,
  name: string,
  { limit, windowMs, now = Date.now() }: { limit: number; windowMs: number; now?: number },
): Promise<boolean> {
  const { key, expiresAt } = currentWindow(name, windowMs, now);
  const [row] = await db
    .insert(usageCounters)
    .values({ key, count: 1, expiresAt })
    .onConflictDoUpdate({
      target: usageCounters.key,
      set: { count: sql`${usageCounters.count} + 1` },
      setWhere: lt(usageCounters.count, limit),
    })
    .returning({ count: usageCounters.count });
  // The first use in a window also clears out windows that have ended.
  if (row?.count === 1) await db.delete(usageCounters).where(lt(usageCounters.expiresAt, new Date(now)));
  return row !== undefined;
}

/** True while `name` is under `limit` in the current window. Counts nothing. */
export async function withinLimit(
  db: Database,
  name: string,
  { limit, windowMs, now = Date.now() }: { limit: number; windowMs: number; now?: number },
): Promise<boolean> {
  const { key } = currentWindow(name, windowMs, now);
  const [row] = await db
    .select({ count: usageCounters.count })
    .from(usageCounters)
    .where(and(eq(usageCounters.key, key), gt(usageCounters.count, limit - 1)));
  return row === undefined;
}

/** Windows start at multiples of their length, so a day is a UTC day. */
function currentWindow(name: string, windowMs: number, now: number) {
  const index = Math.floor(now / windowMs);
  return { key: `${name}:${index}`, expiresAt: new Date((index + 1) * windowMs) };
}

/**
 * Resend's free plan allows 100 emails per UTC day. Sign-in emails stop first,
 * so account deletion links still go out on a day when sign-ins used them up.
 */
export const EMAILS_PER_DAY = { signIn: 80, all: 95 } as const;
export const dailyEmails = (limit: number) => ["emails", { limit, windowMs: DAY_MS }] as const;

/** Sign-in emails one address can get in a day, so nobody can use up the day's emails with one tester's address. */
export const SIGN_IN_EMAILS_PER_ADDRESS = 10;
export const signInEmailsTo = (emailHash: string) =>
  [`sign-in:${emailHash}`, { limit: SIGN_IN_EMAILS_PER_ADDRESS, windowMs: DAY_MS }] as const;

/** Coach links one network can open in a minute, working or not. */
export const SHARE_VIEWS_PER_MINUTE = 30;
export const shareViewsFrom = (network: string) =>
  [`share:${network}`, { limit: SHARE_VIEWS_PER_MINUTE, windowMs: 60_000 }] as const;

/**
 * The network an IP address belongs to: the address itself for IPv4, and the
 * /64 for IPv6, because one device can use any address in its /64.
 */
export function networkOf(ip: string): string {
  if (!ip.includes(":")) return ip;
  const [head = "", tail] = ip.split("::");
  const groups = head ? head.split(":") : [];
  if (tail !== undefined) {
    const after = tail ? tail.split(":") : [];
    while (groups.length + after.length < 8) groups.push("0");
    groups.push(...after);
  }
  return `${groups.slice(0, 4).map((g) => g.toLowerCase().replace(/^0+(?=.)/, "")).join(":")}::/64`;
}
