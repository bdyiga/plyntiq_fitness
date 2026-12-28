import { waitUntil } from "cloudflare:workers";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import { createAuth } from "./auth/auth";
import { loadSession, requireConsent } from "./auth/middleware";
import { stripSessionTokens } from "./auth/strip-tokens";
import { createDb } from "./db/client";
import type { AppDependencies, AppEnv } from "./env";
import { apiError, ValidationError } from "./lib/http";
import { mailerFor } from "./lib/mailer";
import { originCheck } from "./lib/origin-check";
import { exportRoutes } from "./modules/account/export.routes";
import { exerciseRoutes } from "./modules/exercises/exercises.routes";
import { workoutRoutes } from "./modules/workouts/workouts.routes";
import { conditioningRoutes } from "./modules/conditioning/conditioning.routes";
import { assessmentRoutes } from "./modules/assessments/assessments.routes";
import { meRoutes } from "./modules/athletes/me.routes";
import { catalogRoutes } from "./modules/catalog/catalog.routes";
import { myShareRoutes, publicShareRoutes } from "./modules/sharing/share.routes";

export function createApp(deps: AppDependencies = {}) {
  const app = new Hono<AppEnv>().basePath("/api");
  // One database handle and one Better Auth instance per isolate (keyed by the
  // bindings object), instead of building them on every request: setting up
  // Better Auth costs about 1 ms of CPU and the Free plan allows 10.
  const perEnv = new WeakMap<Env, { db: ReturnType<typeof createDb>; auth: ReturnType<typeof createAuth> }>();

  app.use(secureHeaders());
  app.use(async (c, next) => {
    c.header("Cache-Control", "no-store");
    await next();
  });
  app.use(
    bodyLimit({
      maxSize: 64 * 1024,
      onError: (c) => apiError(c, 413, "payload_too_large", "Request body too large"),
    }),
  );
  app.use(async (c, next) => {
    let shared = perEnv.get(c.env);
    if (!shared) {
      const db = createDb(c.env.DB);
      const mailer = deps.mailer?.(c.env) ?? mailerFor(c.env);
      shared = { db, auth: createAuth({ env: c.env, db, mailer, background: deps.background ?? waitUntil }) };
      perEnv.set(c.env, shared);
    }
    c.set("db", shared.db);
    c.set("auth", shared.auth);
    await next();
  });

  // Used after each deploy and by the scheduled health check: also proves the
  // database answers and its tables exist.
  app.get("/health", async (c) => {
    try {
      await c.env.DB.prepare("SELECT id FROM users LIMIT 1").first();
      return c.json({ status: "ok" });
    } catch (err) {
      console.error(`[api] health check: ${err instanceof Error ? err.message : "database unavailable"}`);
      return c.json({ status: "error" }, 503);
    }
  });

  // Better Auth owns /api/auth/* (sign-in links and codes, sign-out, deletion) and
  // enforces its own origin checks and rate limits.
  app.on(["GET", "POST"], "/auth/*", async (c) => stripSessionTokens(await c.var.auth.handler(c.req.raw)));

  app.use(originCheck);
  app.route("/catalog", catalogRoutes);
  // Read-only coach links: no session, the token is the credential.
  app.route("/share", publicShareRoutes);

  app.use(loadSession);
  app.use(requireConsent);
  app.route("/me/shares", myShareRoutes);
  app.route("/me", meRoutes);
  app.route("/me/export", exportRoutes);
  app.route("/exercises", exerciseRoutes);
  app.route("/workouts", workoutRoutes);
  app.route("/conditioning", conditioningRoutes);
  app.route("/assessments", assessmentRoutes);

  app.notFound((c) => apiError(c, 404, "not_found", "Route not found"));

  app.onError((err, c) => {
    if (err instanceof ValidationError) {
      return apiError(c, 400, "validation_failed", err.message, err.issues);
    }
    if (err instanceof HTTPException) {
      return apiError(c, err.status, "http_error", err.message);
    }
    // Log the error type and message only — never request bodies or athlete data.
    console.error(`[api] unhandled ${c.req.method} ${c.req.routePath}: ${err.name}: ${err.message}`);
    return apiError(c, 500, "internal_error", "Something went wrong");
  });

  return app;
}
