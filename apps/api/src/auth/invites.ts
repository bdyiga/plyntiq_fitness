import { eq, sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { invites, users } from "../db/schema";

/** The beta is invite-only: see docs/deployment.md, "Inviting testers". */

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

/** Rows are typed by hand, so spaces and capitals in them don't matter. */
const inviteFor = (email: string) => eq(sql`lower(trim(${invites.email}))`, normalizeEmail(email));

export async function isInvited(db: Database, email: string): Promise<boolean> {
  const [row] = await db.select({ email: invites.email }).from(invites).where(inviteFor(email)).limit(1);
  return row !== undefined;
}

/** Existing athletes always can, invited or not: nobody is locked out of their data. */
export async function maySignIn(db: Database, email: string): Promise<boolean> {
  const [invited, account] = await Promise.all([
    isInvited(db, email),
    db.select({ id: users.id }).from(users).where(eq(users.email, normalizeEmail(email))).limit(1),
  ]);
  return invited || account.length > 0;
}

export async function removeInvite(db: Database, email: string): Promise<void> {
  await db.delete(invites).where(inviteFor(email));
}
