import type { CreatedShareLinkDto, SharedViewDto, ShareLinkDto } from "@plyntiq/shared";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ME, mockApi } from "./mock-api";
import { renderRoute } from "./render";

afterEach(() => vi.restoreAllMocks());

const TOKEN = "a".repeat(43);

const LINK: ShareLinkDto = {
  id: "s1",
  label: "Coach Ruiz",
  scopes: ["assessments", "profile"],
  createdAt: "2026-12-21T10:00:00Z",
  expiresAt: "2027-06-19T10:00:00Z",
  lastViewedAt: null,
  viewCount: 0,
};

describe("coach sharing in settings", () => {
  it("makes a link with the chosen scopes and shows the full link once", async () => {
    const api = mockApi({
      "GET /api/me": ME,
      "GET /api/me/shares": { shares: [] },
      "POST /api/me/shares": { share: LINK, path: `/share/${TOKEN}` } satisfies CreatedShareLinkDto,
    });
    renderRoute("/settings");
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Who is it for?"), "Coach Ruiz");
    await user.click(screen.getByRole("button", { name: "Make link" }));

    const field = await screen.findByLabelText("Share link");
    expect((field as HTMLInputElement).value).toBe(`${window.location.origin}/share/${TOKEN}`);
    expect(api.sent("POST", "/api/me/shares")[0]!.body).toEqual({
      label: "Coach Ruiz",
      scopes: ["assessments", "conditioning", "profile"],
      expiresInDays: 180,
    });
  });

  it("asks before turning a link off", async () => {
    const api = mockApi({
      "GET /api/me": ME,
      "GET /api/me/shares": { shares: [LINK] },
      "DELETE /api/me/shares/s1": null,
    });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    renderRoute("/settings");
    await userEvent.setup().click(await screen.findByRole("button", { name: "Turn off" }));
    expect(confirm).toHaveBeenCalled();
    await waitFor(() => expect(api.sent("DELETE", "/api/me/shares/s1")).toHaveLength(1));
  });
});

describe("read-only coach view", () => {
  const VIEW: SharedViewDto = {
    athleteName: "Alex",
    label: "Coach Ruiz",
    scopes: ["assessments", "profile"],
    expiresAt: "2027-06-19T10:00:00Z",
    profile: {
      primarySportId: "rugby_union",
      primaryGoalId: "acceleration",
      positionId: "rugby_union.centre",
      athleteStatus: "on_team",
      competitionLevel: "club",
      benchmarkSex: null,
    },
    workouts: null,
    conditioning: null,
    cameraProof: null,
    assessments: [
      { definitionId: "sprint_20m", assessedOn: "2026-12-03", value: 3.05, unit: "s", valueCanonical: 3.05, method: "timing_gates", surface: null, footwear: null, camera: null },
    ],
  };

  it("shows the shared data without needing an account", async () => {
    const api = mockApi({ [`GET /api/share/${TOKEN}`]: VIEW });
    renderRoute(`/share/${TOKEN}`);
    expect(await screen.findByRole("heading", { name: "Alex" })).toBeInTheDocument();
    expect(screen.getByText("Centre")).toBeInTheDocument();
    expect(screen.getByText(/3\.05 s/)).toBeInTheDocument();
    expect(screen.queryByText("Strength workouts")).not.toBeInTheDocument();
    expect(api.sent("GET", "/api/me")).toHaveLength(0);
  });

  it("asks a coach to wait after too many tries", async () => {
    mockApi({ [`GET /api/share/${TOKEN}`]: () => Response.json({ error: { code: "too_many_requests", message: "Wait" } }, { status: 429 }) });
    renderRoute(`/share/${TOKEN}`);
    expect(await screen.findByText(/Wait a minute, then open it again/)).toBeInTheDocument();
  });

  it("explains a link that was turned off or expired", async () => {
    mockApi({});
    renderRoute(`/share/${TOKEN}`);
    expect(await screen.findByText("This link isn't available")).toBeInTheDocument();
  });
});
