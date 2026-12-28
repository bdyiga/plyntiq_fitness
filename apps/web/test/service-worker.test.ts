import { beforeEach, describe, expect, it, vi } from "vitest";
import source from "../offline/sw.js?raw";

/** Runs the service worker against pretend caches and a pretend server. */
function start(server: Map<string, Response>, stores: Map<string, Map<string, Response>>, version = "v1", files = ["/assets/index-a1.js", "/theme-init.js"]) {
  const listeners: Record<string, (e: unknown) => void> = {};
  const online = { on: true, slow: false };
  const fetch = vi.fn(async (input: string | { url: string }) => {
    if (!online.on) throw new TypeError("Load failed");
    if (online.slow) await new Promise(() => {});
    const { pathname } = new URL(typeof input === "string" ? input : input.url, "https://app.test");
    return (server.get(pathname) ?? server.get("/")!).clone();
  });
  const cache = (name: string) => {
    const store = stores.get(name) ?? stores.set(name, new Map()).get(name)!;
    return { match: async (k: string) => store.get(k)?.clone(), put: async (k: string, r: Response) => void store.set(k, r) };
  };
  const caches = {
    open: async (n: string) => cache(n),
    keys: async () => [...stores.keys()],
    delete: async (n: string) => stores.delete(n),
    match: async (k: string) => [...stores.values()].map((s) => s.get(k)).find(Boolean)?.clone(),
  };
  const self = { addEventListener: (t: string, l: (e: unknown) => void) => (listeners[t] = l), skipWaiting: () => {}, location: { origin: "https://app.test" } };
  const code = source.replace("__VERSION__", version).replace("__FILES__", JSON.stringify(files));
  new Function("self", "caches", "fetch", code)(self, caches, fetch);
  const lifecycle = async (type: "install" | "activate") => {
    let work: Promise<unknown> = Promise.resolve();
    listeners[type]!({ waitUntil: (p: Promise<unknown>) => (work = p) });
    await work;
  };
  return {
    online,
    install: () => lifecycle("install"),
    activate: () => lifecycle("activate"),
    /** The answer's text, or "browser" when the worker leaves the request alone. */
    async get(url: string, { mode = "cors", method = "GET" } = {}) {
      let answer: Promise<Response> | undefined;
      listeners.fetch!({ request: { url: new URL(url, "https://app.test").href, mode, method }, respondWith: (r: Promise<Response>) => (answer = r) });
      return answer ? (await answer).text() : "browser";
    },
  };
}

const page = (js: string) => new Response(`<script src="/assets/${js}"></script>`, { headers: { "content-type": "text/html" } });
const js = (text: string) => new Response(text, { headers: { "content-type": "text/javascript" } });
const PAGE = '<script src="/assets/index-a1.js"></script>';

describe("service worker", () => {
  let server: Map<string, Response>;
  let stores: Map<string, Map<string, Response>>;
  beforeEach(() => {
    stores = new Map();
    server = new Map([["/", page("index-a1.js")], ["/assets/index-a1.js", js("app 1")], ["/theme-init.js", js("theme 1")]]);
  });

  it("opens any app screen and its files with no signal", async () => {
    const sw = start(server, stores);
    await sw.install();
    sw.online.on = false;
    expect(await sw.get("/log", { mode: "navigate" })).toBe(PAGE);
    expect(await sw.get("/assets/index-a1.js")).toBe("app 1");
    expect(await sw.get("/theme-init.js")).toBe("theme 1");
  });

  it("leaves the API, share links and emailed links to the network, and keeps nothing of them", async () => {
    const sw = start(server, stores);
    await sw.install();
    expect(await sw.get("/api/workouts?limit=30")).toBe("browser");
    expect(await sw.get("/api/workouts", { method: "POST" })).toBe("browser");
    for (const path of ["/share/secret", "/auth/link", "/account/delete"]) expect(await sw.get(path, { mode: "navigate" })).toBe("browser");
    expect(await sw.get("https://elsewhere.test/x.js")).toBe("browser");
    await sw.get("/log", { mode: "navigate" });
    expect([...stores.values()].flatMap((s) => [...s.keys()])).toEqual(["/", "/assets/index-a1.js", "/theme-init.js"]);
  });

  it("shows a new version at once with a signal, and the kept page when the signal is too weak", async () => {
    const sw = start(server, stores);
    await sw.install();
    server.set("/", page("index-b2.js"));
    expect(await sw.get("/log", { mode: "navigate" })).toContain("index-b2.js");
    vi.useFakeTimers();
    sw.online.slow = true;
    const answer = sw.get("/log", { mode: "navigate" });
    await vi.advanceTimersByTimeAsync(4000);
    expect(await answer).toBe(PAGE);
    vi.useRealTimers();
  });

  it("moves to a new version, keeping only the one before for screens still open", async () => {
    await start(server, stores, "v0").install();
    await start(server, stores, "v1").install();
    server = new Map([["/", page("index-b2.js")], ["/assets/index-b2.js", js("app 2")], ["/theme-init.js", js("theme 2")]]);
    const next = start(server, stores, "v2", ["/assets/index-b2.js", "/theme-init.js"]);
    await next.install();
    await next.activate();
    expect([...stores.keys()]).toEqual(["plyntiq-app-v1", "plyntiq-app-v2"]);
    next.online.on = false;
    expect(await next.get("/log", { mode: "navigate" })).toContain("index-b2.js");
    expect(await next.get("/theme-init.js")).toBe("theme 2");
    expect(await next.get("/assets/index-a1.js")).toBe("app 1");
  });

  it("doesn't take over when a file is missing or the page belongs to another deploy", async () => {
    server.delete("/assets/index-a1.js"); // the server answers with the page instead
    await expect(start(server, stores).install()).rejects.toThrow("Couldn't keep /assets/index-a1.js");
    server.set("/assets/index-a1.js", js("app 1")).set("/", page("index-b2.js"));
    await expect(start(server, stores).install()).rejects.toThrow("Page and files don't match");
    expect(stores.size).toBe(0);
  });
});
