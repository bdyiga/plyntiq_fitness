import { ATHLETIC_GOALS, SPORTS } from "@plyntiq/shared";
import { env } from "cloudflare:test";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { MemoryMailer } from "../src/lib/mailer";
import { createTestClient } from "./helpers";

describe("catalog", () => {
  it("seeded sports match the shared catalog", async () => {
    const res = await createTestClient().request("/api/catalog/sports");
    const { sports } = (await res.json()) as { sports: { id: string; name: string }[] };
    expect(new Set(sports.map((s) => s.id))).toEqual(new Set(SPORTS.map((s) => s.id)));
  });

  it("seeded goals match the shared catalog", async () => {
    const res = await createTestClient().request("/api/catalog/goals");
    const { goals } = (await res.json()) as { goals: { id: string; quality: string }[] };
    expect(goals.map((g) => [g.id, g.quality]).sort()).toEqual(
      ATHLETIC_GOALS.map((g) => [g.id, g.quality]).sort(),
    );
  });

  it("serves the health check", async () => {
    const res = await createTestClient().request("/api/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  it("fails the health check when the database doesn't answer, without saying why", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = { ...env, DB: { prepare: () => { throw new Error("secret detail"); } } } as unknown as Env;
    const res = await createApp({ mailer: () => new MemoryMailer() }).fetch(new Request("http://localhost/api/health"), broken);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "error" });
    vi.restoreAllMocks();
  });
});
