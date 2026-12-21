import {
  MAX_ACTIVE_SHARE_LINKS,
  type CreateShareLinkInput,
  type ShareLinkDto,
  type ShareScope,
  type UpdateShareLinkInput,
} from "@plyntiq/shared";
import { and, asc, count, eq, gt, sql } from "drizzle-orm";
import type { Database } from "../../db/client";
import { shareLinks } from "../../db/schema";
import { ValidationError } from "../../lib/http";

/**
 * Ownership-scoped like the other repositories for the athlete's own links.
 * `findActiveByToken` is the one lookup that is not scoped to a session: the
 * token itself is the credential, so it is compared only by its hash.
 */

type Row = typeof shareLinks.$inferSelect;

const DAY_MS = 86_400_000;

function owned(userId: string, id: string) {
  return and(eq(shareLinks.id, id), eq(shareLinks.userId, userId));
}

/** 32 random bytes as base64url (43 characters, 256 bits). */
export function newShareToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function hashShareToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function listShareLinks(db: Database, userId: string, now = new Date()): Promise<ShareLinkDto[]> {
  const rows = await db
    .select()
    .from(shareLinks)
    .where(and(eq(shareLinks.userId, userId), gt(shareLinks.expiresAt, now)))
    .orderBy(asc(shareLinks.createdAt));
  return rows.map(toDto);
}

/** Returns the link and its token; the token is never stored or shown again. */
export async function createShareLink(
  db: Database,
  userId: string,
  input: CreateShareLinkInput,
  now = new Date(),
): Promise<{ share: ShareLinkDto; token: string }> {
  // Expired links are kept out of the count and cleaned up here.
  await db.delete(shareLinks).where(and(eq(shareLinks.userId, userId), sql`${shareLinks.expiresAt} <= ${now.getTime()}`));
  const [active] = await db.select({ n: count() }).from(shareLinks).where(eq(shareLinks.userId, userId));
  if ((active?.n ?? 0) >= MAX_ACTIVE_SHARE_LINKS) {
    throw new ValidationError([
      { path: "", message: `You can have ${MAX_ACTIVE_SHARE_LINKS} share links at once. Turn one off first.` },
    ]);
  }
  const token = newShareToken();
  const [row] = await db
    .insert(shareLinks)
    .values({
      id: crypto.randomUUID(),
      userId,
      tokenHash: await hashShareToken(token),
      label: input.label,
      scopes: input.scopes,
      expiresAt: new Date(now.getTime() + input.expiresInDays * DAY_MS),
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  return { share: toDto(row!), token };
}

export async function updateShareLink(
  db: Database,
  userId: string,
  id: string,
  patch: UpdateShareLinkInput,
): Promise<ShareLinkDto | null> {
  const [row] = await db
    .update(shareLinks)
    .set({ ...patch, updatedAt: new Date() })
    .where(owned(userId, id))
    .returning();
  return row ? toDto(row) : null;
}

/** Turning a link off deletes it, so it stops working at once. */
export async function deleteShareLink(db: Database, userId: string, id: string): Promise<boolean> {
  const deleted = await db.delete(shareLinks).where(owned(userId, id)).returning({ id: shareLinks.id });
  return deleted.length > 0;
}

/** An unexpired link for this token, or null. Records the view. */
export async function findActiveByToken(db: Database, token: string, now = new Date()) {
  const row = await db.query.shareLinks.findFirst({
    where: and(eq(shareLinks.tokenHash, await hashShareToken(token)), gt(shareLinks.expiresAt, now)),
  });
  if (!row) return null;
  await db
    .update(shareLinks)
    .set({ lastViewedAt: now, viewCount: sql`${shareLinks.viewCount} + 1` })
    .where(eq(shareLinks.id, row.id));
  return { userId: row.userId, label: row.label, scopes: row.scopes as ShareScope[], expiresAt: row.expiresAt };
}

/** Export: the athlete's links without token hashes. */
export async function allShareLinks(db: Database, userId: string): Promise<ShareLinkDto[]> {
  const rows = await db.select().from(shareLinks).where(eq(shareLinks.userId, userId)).orderBy(asc(shareLinks.createdAt));
  return rows.map(toDto);
}

function toDto(row: Row): ShareLinkDto {
  return {
    id: row.id,
    label: row.label,
    scopes: row.scopes as ShareScope[],
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    lastViewedAt: row.lastViewedAt ? row.lastViewedAt.toISOString() : null,
    viewCount: row.viewCount,
  };
}
