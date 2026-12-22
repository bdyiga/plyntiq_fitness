import { consentSchema, upsertProfileSchema, type MeDto } from "@plyntiq/shared";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { consentRequired, requireAuth, requireUserId } from "../../auth/middleware";
import { users } from "../../db/schema";
import type { AppEnv } from "../../env";
import { parseJson } from "../../lib/http";
import { findProfile, upsertProfile } from "./profile.repository";

export const meRoutes = new Hono<AppEnv>()
  .use(requireAuth)
  .get("/", async (c) => {
    const user = c.var.user!;
    const profile = await findProfile(c.var.db, requireUserId(c));
    return c.json<MeDto>({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        emailVerified: user.emailVerified,
        createdAt: user.createdAt.toISOString(),
        consentRequired: consentRequired(user),
      },
      profile,
    });
  })
  // First screen after the first sign-in link: the athlete confirms they are
  // 18 or older and accepts the current privacy notice.
  .post("/consent", async (c) => {
    const input = await parseJson(c, consentSchema);
    await c.var.db
      .update(users)
      .set({ adultConfirmed: input.adultConfirmed, privacyPolicyVersion: input.privacyPolicyVersion, updatedAt: new Date() })
      .where(eq(users.id, requireUserId(c)));
    return c.json({ consentRequired: false });
  })
  .put("/profile", async (c) => {
    const input = await parseJson(c, upsertProfileSchema);
    const profile = await upsertProfile(c.var.db, requireUserId(c), input);
    return c.json({ profile });
  });
