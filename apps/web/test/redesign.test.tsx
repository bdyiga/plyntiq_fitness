import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ME, mockApi } from "./mock-api";
import { renderRoute } from "./render";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("landing page", () => {
  it("says what the app does and offers both calls to action", async () => {
    renderRoute("/");
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Is your training making you better at your sport?");
    expect(screen.getByText("Find out from your own lifts, sprints, jumps and conditioning.")).toBeVisible();
    expect(screen.getAllByRole("link", { name: "Start Tracking" })[0]).toHaveAttribute("href", "/register");
    expect(screen.getByRole("link", { name: "Explore Plyntiq" })).toHaveAttribute("href", "#explore");
  });

  it("races the first sprint against the latest and links the two charts by week", async () => {
    renderRoute("/");
    // Once in the hero, once in the explorer.
    expect(await screen.findAllByRole("img", { name: "Latest 20 m sprint 3.14 s against the first, 3.27 s" })).toHaveLength(2);
    expect(screen.getAllByText("s faster")[0]!.parentElement).toHaveTextContent("0.13");

    const linked = screen.getByRole("region", { name: "Point at a week. Both charts answer." });
    const readout = within(linked).getByText(/^Week \d+:/);
    expect(readout).toHaveTextContent("Week 12:");
    expect(readout).toHaveTextContent("20 m 3.14 s");
    fireEvent.click(within(linked).getByRole("button", { name: "Week 1" }));
    expect(within(linked).getByRole("button", { name: "Week 1" })).toHaveAttribute("aria-pressed", "true");
    expect(readout).toHaveTextContent("Week 1:");
    expect(readout).toHaveTextContent("20 m 3.27 s");
  });

  it("runs the explorer on fictional data with a non-causal insight and no record links", async () => {
    renderRoute("/");
    const explore = await screen.findByRole("region", { name: "Is it paying off?" });
    const insight = within(explore).getByRole("region", { name: "Both improved" });
    // Short warnings stay in view; the full wording waits behind "Show more".
    expect(within(insight).getByText("Same period, not proof of cause.")).toBeVisible();
    expect(within(insight).getByText("Hand-timed result")).toBeVisible();
    expect(within(insight).getByText(/doesn't show that one caused the other/)).not.toBeVisible();
    fireEvent.click(within(insight).getByText("Show more"));
    insight.querySelector("details")!.open = true;
    expect(within(insight).getByText(/estimated squat 1RM rose .* 20 m sprint time dropped/)).toBeVisible();
    expect(within(insight).getByText(/doesn't show that one caused the other/)).toBeVisible();

    // The test is picked from a small menu, beside the training metric, on one line.
    await userEvent.setup().selectOptions(within(explore).getByRole("combobox", { name: "Performance test" }), "Jump");
    expect(within(explore).getByText(/vertical jump rose/)).toBeInTheDocument();
    expect(within(explore).getByRole("img", { name: "Jump 54.0 then 57.5 cm" })).toBeInTheDocument();
    expect(within(explore).queryByRole("link")).toBeNull();
  });

  it("reads both charts at any moment, and keeps every slider keyboard operable", async () => {
    renderRoute("/");
    const explore = await screen.findByRole("region", { name: "Is it paying off?" });
    const user = userEvent.setup();
    const time = within(explore).getByRole("slider", { name: "Move through time" });
    const panel = within(explore).getByRole("region", { name: "Training and test on one timeline" });
    expect(panel).toHaveTextContent("125.4 kg");
    fireEvent.change(time, { target: { value: "1" } });
    expect(panel).toHaveTextContent("107.9 kg");
    expect(panel).toHaveTextContent("3.27 s");

    await user.click(within(explore).getByRole("radio", { name: "4 wk" }));
    expect(within(explore).getByRole("radio", { name: "4 wk" })).toHaveAttribute("aria-checked", "true");
    expect(within(explore).getByRole("region", { name: "Too early to compare" })).toBeInTheDocument();

    await user.click(within(explore).getByRole("radio", { name: "All" }));
    const slider = within(explore).getByRole("slider", { name: "Where the after period begins" });
    const before = slider.getAttribute("aria-valuetext");
    fireEvent.change(slider, { target: { value: "1" } });
    expect(slider.getAttribute("aria-valuetext")).not.toBe(before);
  });
});

describe("theme", () => {
  it("switches to dark, remembers it, and goes back to following the system", async () => {
    mockApi({ "GET /api/me": ME, "GET /api/me/shares": { shares: [] } });
    renderRoute("/settings");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("radio", { name: "Dark" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage.getItem("plyntiq-theme")).toBe("dark");
    await user.click(screen.getByRole("radio", { name: "System" }));
    expect(localStorage.getItem("plyntiq-theme")).toBeNull();
    expect(document.documentElement.dataset.theme).toBe("light");
  });
});

describe("dashboard", () => {
  it("shows highlights and recent activity from the athlete's own records", async () => {
    const today = new Date();
    const day = (n: number) => new Date(today.getTime() - n * 86_400_000).toISOString().slice(0, 10);
    const sprint = (id: string, d: string, s: number) => ({
      id, definitionId: "sprint_20m", assessedOn: d, value: s, unit: "s", valueCanonical: s, method: "timing_gates",
      surface: null, footwear: null, conditionsNote: null, notes: null, camera: null, createdAt: "", updatedAt: "",
    });
    mockApi({
      "GET /api/me": ME,
      "GET /api/exercises": { exercises: [] },
      "GET /api/workouts": { items: [], nextCursor: null },
      "GET /api/conditioning": { items: [], nextCursor: null },
      "GET /api/assessments": { items: [sprint("a2", day(3), 3.1), sprint("a1", day(30), 3.2)], nextCursor: null },
    });
    renderRoute("/dashboard");
    const highlights = await screen.findByRole("region", { name: "Performance highlights" });
    expect(screen.getByRole("complementary")).toHaveTextContent("Is your training making you better at your sport?");
    await waitFor(() => expect(within(highlights).getByRole("link", { name: /20 m sprint/ })).toHaveTextContent("3.10 s"));
    expect(within(highlights).getByRole("link", { name: /20 m sprint/ })).toHaveTextContent("▲ 3.1% faster");
    const calendar = screen.getByRole("region", { name: "12 weeks" });
    fireEvent.click(within(calendar).getByRole("button", { name: /20 m sprint 3.1 s/ }));
    expect(within(calendar).getByRole("button", { name: /20 m sprint 3.1 s/ })).toHaveAttribute("aria-pressed", "true");
    // Recent records, each linking to its own form, are one tap away.
    expect(within(calendar).getByRole("list", { name: "Recent activity", hidden: true })).toHaveTextContent("20 m sprint 3.2 s");
    // With no benchmarks to read, the header card still names the athlete and offers the main action.
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(ME.user.name);
    expect(await screen.findByRole("link", { name: "Log a session" })).toHaveAttribute("href", "/log");
  });
});
