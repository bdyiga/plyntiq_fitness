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
  it("leads with the tagline and both calls to action", async () => {
    renderRoute("/");
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Your Training.Decoded.");
    expect(screen.getAllByRole("link", { name: "Start Tracking" })[0]).toHaveAttribute("href", "/register");
    expect(screen.getByRole("link", { name: "Explore Plyntiq" })).toHaveAttribute("href", "#explore");
  });

  it("races the first sprint against the latest and links the two charts by week", async () => {
    renderRoute("/");
    expect(await screen.findByRole("img", { name: "Latest 20 m sprint 3.14 s against the first, 3.27 s" })).toBeInTheDocument();
    expect(screen.getByText(/Latest wins by/)).toHaveTextContent("Latest wins by 0.13 s");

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
    const explore = await screen.findByRole("region", { name: "How is the training translating into performance?" });
    const insight = within(explore).getByRole("heading", { level: 3, name: /estimated squat 1RM rose/ });
    expect(insight).toHaveTextContent("20 m sprint time dropped");
    expect(within(explore).getByText(/doesn't show that one caused the other/)).toBeInTheDocument();
    // The fictional sprints mix hand timing with gates, and the explorer says so.
    expect(within(explore).getAllByText(/hand-timed/).length).toBeGreaterThan(0);

    const user = userEvent.setup();
    await user.selectOptions(within(explore).getByLabelText("Performance test"), "vertical_jump");
    expect(within(explore).getByRole("heading", { level: 3, name: /vertical jump rose/ })).toBeInTheDocument();

    await user.click(within(explore).getAllByText(/Show \d+ data points/)[1]!);
    const point = within(explore).getAllByRole("button", { name: /cm$/ })[0]!;
    await user.click(point);
    const selected = within(explore).getByRole("region", { name: "Selected data point" });
    expect(selected).toHaveTextContent("Vertical jump");
    expect(within(selected).queryByRole("link")).toBeNull();
  });

  it("narrows the period and keeps the before-and-after slider keyboard operable", async () => {
    renderRoute("/");
    const explore = await screen.findByRole("region", { name: "How is the training translating into performance?" });
    const user = userEvent.setup();
    await user.click(within(explore).getByRole("radio", { name: "4 wk" }));
    expect(within(explore).getByRole("radio", { name: "4 wk" })).toHaveAttribute("aria-checked", "true");
    expect(within(explore).getByRole("heading", { level: 3, name: /Not enough data yet/ })).toBeInTheDocument();

    await user.click(within(explore).getByRole("radio", { name: "All" }));
    const slider = within(explore).getByRole("slider");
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
    await waitFor(() => expect(within(highlights).getByRole("link", { name: /20 m sprint time/ })).toHaveTextContent("3.10 s"));
    expect(within(highlights).getByRole("link", { name: /20 m sprint time/ })).toHaveTextContent("▲ Better");
    expect(screen.getByRole("region", { name: "Recent activity" })).toHaveTextContent("20 m sprint");
    // The navy header card leads with the athlete and one main action.
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(ME.user.name);
    expect(screen.getByRole("link", { name: "Log a session" })).toHaveAttribute("href", "/log");
  });
});
