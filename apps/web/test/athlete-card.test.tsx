import type { AssessmentResultDto, CreatedShareLinkDto, MeDto, SharedViewDto } from "@plyntiq/shared";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { bestCameraSprint } from "../src/lib/athlete-card";
import { ME, mockApi } from "./mock-api";
import { renderRoute } from "./render";

afterEach(() => vi.restoreAllMocks());

const FRAME = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==";
const CAM = { fps: 240, slowMotion: 1, precisionS: 1 / 240 };

const sprint = (id: string, value: number, camera: typeof CAM | null, assessedOn = "2026-12-10"): AssessmentResultDto => ({
  id, definitionId: "sprint_20m", assessedOn, value, unit: "s", valueCanonical: value,
  method: camera ? "plyntiq_camera" : "timing_gates", surface: null, footwear: null, conditionsNote: null, notes: null,
  camera: camera ? { ...camera, startS: 1, finishS: 1 + value, videoSha256: "a".repeat(64) } : null, createdAt: "", updatedAt: "",
});

describe("best camera sprint", () => {
  it("uses only camera-timed sprints", () => {
    expect(bestCameraSprint([sprint("a", 2.9, null), sprint("b", 3.1, CAM), sprint("c", 3.05, CAM)])?.value).toBe(3.05);
    expect(bestCameraSprint([sprint("a", 2.9, null)])).toBeNull();
  });
});

const PROFILE_ME: MeDto = { ...ME, profile: { ...ME.profile!, positionId: "rugby_union.back_three", competitionLevel: "club", benchmarkSex: "male" } };

describe("athlete card page", () => {
  it("leads with the fastest camera time and makes a card link", async () => {
    const api = mockApi({
      "GET /api/me": PROFILE_ME,
      "GET /api/exercises": { exercises: [] },
      "GET /api/workouts": { items: [], nextCursor: null },
      "GET /api/conditioning": { items: [], nextCursor: null },
      "GET /api/assessments": { items: [sprint("a", 2.8, null), sprint("b", 3.05, CAM)], nextCursor: null },
      "GET /api/catalog/sports/rugby_union/tests": { sportId: "rugby_union", assessments: ["sprint_20m", "vertical_jump"], positions: [], benchmarks: [] },
      "POST /api/me/shares": {
        share: { id: "s1", label: "Athlete card", scopes: ["assessments", "camera_proof", "profile"], createdAt: "", expiresAt: "", lastViewedAt: null, viewCount: 0 },
        path: `/share/${"c".repeat(43)}`,
      } satisfies CreatedShareLinkDto,
    });
    renderRoute("/card");
    const card = await screen.findByRole("article", { name: "Athlete card for Alex" });
    expect(card).toHaveTextContent("3.05 s");
    expect(card).toHaveTextContent("Wing or fullback · Club · Rugby union");
    expect(card).toHaveTextContent("Best camera-timed 20 m sprint");
    expect(card).toHaveTextContent("240 fps · ±0.004 s");

    await userEvent.setup().click(screen.getByRole("button", { name: /Make a card link/ }));
    await waitFor(() => expect(api.sent("POST", "/api/me/shares")).toHaveLength(1));
    expect(api.sent("POST", "/api/me/shares")[0]!.body).toEqual({ label: "Athlete card", scopes: ["assessments", "camera_proof", "profile"], expiresInDays: 180 });
    expect(await screen.findByLabelText("Card link")).toHaveValue(`${window.location.origin}/share/${"c".repeat(43)}`);
  });
});

describe("card on the coach link", () => {
  const TOKEN = "d".repeat(43);
  const VIEW: SharedViewDto = {
    athleteName: "Alex",
    label: "Athlete card",
    scopes: ["camera_proof", "profile"],
    expiresAt: "2027-06-19T10:00:00Z",
    profile: { primarySportId: "rugby_union", primaryGoalId: "acceleration", positionId: "rugby_union.centre", athleteStatus: "tryouts", competitionLevel: "club", benchmarkSex: "male" },
    workouts: null,
    conditioning: null,
    assessments: null,
    cameraProof: [{ assessedOn: "2026-12-10", value: 3.05, fps: 240, slowMotion: 1, precisionS: 1 / 240, startS: 1.25, finishS: 4.3, startFrame: FRAME, finishFrame: FRAME }],
  };

  it("shows the card and the frames behind each time", async () => {
    mockApi({ [`GET /api/share/${TOKEN}`]: VIEW });
    renderRoute(`/share/${TOKEN}`);
    const card = await screen.findByRole("article", { name: "Athlete card for Alex" });
    expect(card).toHaveTextContent("3.05 s");
    expect(screen.getByRole("img", { name: "Start, 1.250 s into the video" })).toHaveAttribute("src", FRAME);
    expect(screen.getByRole("img", { name: "Finish, 4.300 s into the video" })).toBeInTheDocument();
    expect(screen.getByText(/\(4\.300 − 1\.250\) = 3\.05 s/)).toBeInTheDocument();
  });
});
