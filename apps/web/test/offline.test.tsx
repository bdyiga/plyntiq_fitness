import { act, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { finishDeletion, startDeletion } from "../src/lib/leaving";
import { readDevice } from "../src/lib/device-store";
import { athlete, openApp, world } from "./log-world";

// The real client keeps the fetch it was made with, so the pretend network can't reach it.
vi.mock("../src/lib/auth-client", () => ({
  authClient: { signOut: () => fetch("/api/auth/sign-out", { method: "POST" }).then(() => ({ data: {}, error: null })) },
}));

afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
});

type World = ReturnType<typeof world>;
const back = async (w: World) => {
  w.signal = true;
  await act(async () => void window.dispatchEvent(new Event("online")));
};
/** Opens the app once with a signal, as anyone must to sign in, then closes it and loses the signal. */
async function visitedThenOffline(w: World) {
  const app = openApp();
  await screen.findByRole("button", { name: /^Lower body/ });
  await waitFor(() => expect(readDevice(w.me!.user.id).offline.exercises).toBeDefined());
  app.close();
  w.signal = false;
}
async function logUpperBody(app: ReturnType<typeof openApp>) {
  await app.tap(/^Upper body/);
  await app.tap("Tick all, Bench press");
  await app.tap("Finish with 3 sets");
  await app.tap("Save 3 sets");
}
const kept = (id = "u1") => readDevice(id).waiting;

describe("logging with no signal", () => {
  it("opens, logs and finishes a workout, then saves it when the signal returns", async () => {
    const w = world();
    await visitedThenOffline(w);
    const app = openApp();
    await logUpperBody(app);
    expect(await screen.findByText("Saved on this phone")).toBeInTheDocument();
    expect(screen.queryByText("Saved")).not.toBeInTheDocument();
    expect(w.arrived).toEqual([]);
    // It can already be started from again, and it is still there after closing the app.
    app.close();
    openApp("/settings");
    expect(await screen.findByText("1 workout is on this phone, waiting for a signal")).toBeInTheDocument();

    await back(w);
    await waitFor(() => expect(screen.queryByText(/waiting for a signal/)).not.toBeInTheDocument());
    expect(w.arrived).toHaveLength(1);
    expect(w.log).toHaveLength(3);
    expect(kept()).toEqual([]);
  });

  it("saves a workout once when the first answer got lost", async () => {
    const w = world();
    const app = openApp();
    w.loseAnswer = true;
    await logUpperBody(app);
    expect(await screen.findByText("Saved on this phone")).toBeInTheDocument();
    await back(w);
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(w.arrived.map((a) => a.id)).toEqual([w.arrived[0]!.id, w.arrived[0]!.id]);
    expect(w.log).toHaveLength(3);
  });

  it("sends several waiting workouts in order", async () => {
    const w = world();
    await visitedThenOffline(w);
    const app = openApp();
    await logUpperBody(app);
    await app.tap("Close");
    await app.tap(/^Lower body/);
    await app.tap("Tick all, Back squat");
    await app.tap("Finish with 4 sets");
    await app.tap("Save 4 sets");
    expect(await screen.findByText("1 workout is on this phone, waiting for a signal")).toBeInTheDocument();
    await back(w);
    await waitFor(() => expect(w.arrived.map((a) => a.body!.sets[0]!.exerciseId)).toEqual(["bench_press", "back_squat"]));
  });

  it("opens the sign-in screen only when nobody has used this phone, and says why otherwise", async () => {
    const w = world();
    w.signal = false;
    openApp();
    expect(await screen.findByText(/couldn't load your account/)).toBeInTheDocument();
  });
});

describe("a finished workout that can't be saved", () => {
  it("stays on the phone when the API refuses it, says why, and can be put right", async () => {
    const w = world();
    const app = openApp();
    w.refuse = Response.json({ error: { code: "validation_failed", message: "Request validation failed", issues: [{ path: "sets.0.exerciseId", message: "Unknown exercise" }] } }, { status: 400 });
    await logUpperBody(app);
    expect(await screen.findByRole("alert")).toHaveTextContent("Today's workout isn't saved: Unknown exercise");
    expect(kept()).toHaveLength(1);

    w.refuse = null;
    await app.tap("Fix it");
    expect(await screen.findByText("3 of 9")).toBeInTheDocument();
    await app.tap("Finish with 3 sets");
    await app.tap("Save 3 sets");
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(w.arrived).toHaveLength(1);
  });

  it("keeps waiting through server trouble instead of calling it refused", async () => {
    const w = world();
    const app = openApp();
    w.refuse = Response.json({ error: { code: "internal_error", message: "Something went wrong" } }, { status: 500 });
    await logUpperBody(app);
    expect(await screen.findByText("Saved on this phone")).toBeInTheDocument();
    w.refuse = null;
    await back(w);
    expect(await screen.findByText("Saved")).toBeInTheDocument();
  });

  it("waits for a new sign-in when the old one ran out, and can't be opened by going offline", async () => {
    const w = world();
    await visitedThenOffline(w);
    const app = openApp();
    await logUpperBody(app);
    await screen.findByText("Saved on this phone");
    const me = w.me;
    w.me = null;
    await back(w);
    expect(await screen.findByText("1 workout is waiting on this phone. Sign in again to save it.")).toBeInTheDocument();
    app.close();
    w.signal = false;
    openApp();
    expect(await screen.findByText(/couldn't load your account/)).toBeInTheDocument();
    expect(kept()).toHaveLength(1);

    w.me = me;
    w.signal = true;
    openApp();
    await waitFor(() => expect(w.arrived).toHaveLength(1));
    expect(kept()).toEqual([]);
  });

  it("never goes to another account, and that account never sees it", async () => {
    const w = world();
    await visitedThenOffline(w);
    const app = openApp();
    await logUpperBody(app);
    await screen.findByText("Saved on this phone");
    // Someone else signs in on this phone, in another tab, while this one still shows the first athlete.
    w.me = athlete("u2");
    await back(w);
    await waitFor(() => expect(readDevice("u2").offline.me).toBeDefined());
    app.close();
    openApp();
    await screen.findByRole("button", { name: /^Lower body/ });
    expect(screen.queryByText(/waiting|unfinished|on this phone/)).not.toBeInTheDocument();
    expect(w.arrived).toEqual([]);
    expect(kept("u1")).toHaveLength(1);
  });
});

describe("undo", () => {
  it("brings the ticks back and takes the saved workout out of the account", async () => {
    const w = world();
    const app = openApp();
    await logUpperBody(app);
    await screen.findByText("Saved");
    await app.tap("Undo");
    expect(await screen.findByText("3 of 9")).toBeInTheDocument();
    await waitFor(() => expect(w.arrived.map((a) => a.method)).toEqual(["POST", "DELETE"]));
    expect(w.log).toHaveLength(2);
    await app.tap("Finish with 3 sets");
    await app.tap("Save 3 sets");
    await waitFor(() => expect(w.log).toHaveLength(3));
  });

  it("works offline too, even when the first save had got through unseen", async () => {
    const w = world();
    const app = openApp();
    w.loseAnswer = true;
    await logUpperBody(app);
    await screen.findByText("Saved on this phone");
    w.signal = false;
    await app.tap("Undo");
    await screen.findByText("3 of 9");
    expect(w.log).toHaveLength(3);
    await app.tap("Back to Log");
    await back(w);
    await waitFor(() => expect(w.log).toHaveLength(2));
    expect(kept()).toEqual([]);
  });
});

describe("leaving", () => {
  it("removes an unfinished workout and everything kept for offline use at sign-out", async () => {
    const w = world();
    const app = openApp();
    await app.tap(/^Upper body/);
    await app.tap("Bench press, set 1: 8 reps");
    await app.router.navigate("/settings");
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await app.tap("Sign out");
    expect(confirm).toHaveBeenCalledWith("Signing out deletes your unfinished workout from this phone. Sign out anyway?");
    expect(w.me).not.toBeNull();
    expect(readDevice("u1").draft).not.toBeNull();

    confirm.mockReturnValue(true);
    await app.tap("Sign out");
    await waitFor(() => expect(app.router.state.location.pathname).toBe("/"));
    expect(Object.keys(localStorage).filter((k) => k !== "plyntiq-theme")).toEqual([]);
  });

  it("saves waiting workouts before signing out, and stays signed in when there is no signal", async () => {
    const w = world();
    await visitedThenOffline(w);
    const app = openApp();
    await logUpperBody(app);
    await screen.findByText("Saved on this phone");
    await app.router.navigate("/settings");
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    await app.tap("Sign out");
    expect(await within(await screen.findByRole("main")).findByRole("alert")).toHaveTextContent("You need a signal to sign out");
    expect(confirm).toHaveBeenCalledWith("Signing out deletes 1 workout that isn't in your account yet from this phone. Sign out anyway?");
    expect(kept()).toHaveLength(1);

    confirm.mockClear();
    w.signal = true;
    await app.tap("Sign out");
    await waitFor(() => expect(localStorage.length).toBe(0));
    expect(w.arrived).toHaveLength(1);
    expect(confirm).not.toHaveBeenCalled();
  });

  it("removes everything after the account is deleted, but not because someone opened a link", async () => {
    const w = world();
    await visitedThenOffline(w);
    window.history.replaceState(null, "", "/?deleted=1");
    finishDeletion();
    expect(localStorage.length).toBeGreaterThan(0);
    startDeletion("u1");
    window.history.replaceState(null, "", "/");
    finishDeletion(); // the deletion link had run out: nothing was deleted
    expect(localStorage.length).toBeGreaterThan(0);
    startDeletion("u1");
    window.history.replaceState(null, "", "/?deleted=1");
    finishDeletion();
    expect(localStorage.length).toBe(0);
    window.history.replaceState(null, "", "/");
  });
});
