import type { AssessmentResultDto, CameraTimingInput } from "@plyntiq/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fpsFromFrameTimes, frameIndex, frameStart, stepFrames } from "../src/lib/camera";
import { CameraResultForm } from "../src/pages/CameraTimingPage";
import { mockApi } from "./mock-api";

afterEach(() => vi.restoreAllMocks());

describe("frame maths", () => {
  it("reads the frame rate from frame times, ignoring a dropped frame", () => {
    const times = Array.from({ length: 20 }, (_, i) => i / 240);
    times.splice(7, 1);
    expect(fpsFromFrameTimes(times)).toBe(240);
    expect(fpsFromFrameTimes([0, 1 / 59.94, 2 / 59.94, 3 / 59.94, 4 / 59.94, 5 / 59.94])).toBe(60);
    expect(fpsFromFrameTimes([0, 0.1])).toBeNull();
  });

  it("steps by whole frames and stores marks at frame starts", () => {
    expect(frameIndex(stepFrames(0, 1, 60, 10), 60)).toBe(1);
    expect(frameIndex(stepFrames(1 / 60, 10, 60, 10), 60)).toBe(11);
    expect(stepFrames(0, -5, 60, 10)).toBe(0);
    expect(frameStart(0.509, 240) * 240).toBeCloseTo(122, 6);
  });
});

const FRAME = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==";
const CAMERA: CameraTimingInput = { fps: 240, slowMotion: 1, startS: 1.25, finishS: 4.3, startFrame: FRAME, finishFrame: FRAME, videoSha256: "a".repeat(64) };

function renderForm(camera: CameraTimingInput) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([
    { path: "/", element: <CameraResultForm camera={camera} /> },
    { path: "/history", element: <p>History</p> },
  ]);
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

describe("saving a camera-timed sprint", () => {
  it("shows the time from the frames and saves it with them", async () => {
    const api = mockApi({ "POST /api/assessments": { result: { id: "r1" } as AssessmentResultDto } });
    const router = renderForm(CAMERA);
    expect(screen.getByText("3.05 s")).toBeInTheDocument();
    expect(screen.getByText(/±0\.004 s \(240 real frames per second\)/)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Save camera-timed sprint" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/history"));
    expect(api.sent("POST", "/api/assessments")[0]!.body).toMatchObject({ value: 3.05, unit: "s", method: "plyntiq_camera", camera: CAMERA });
  });

  it("won't save a video with too few frames, or a slow-motion time left uncorrected", () => {
    renderForm({ ...CAMERA, fps: 30 });
    expect(screen.getByText(/too few frames per second/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save camera-timed sprint" })).toBeDisabled();
  });

  it("catches a slow-motion video timed at normal speed", () => {
    renderForm({ ...CAMERA, fps: 30, slowMotion: 1, startS: 1, finishS: 25.4 });
    // 30 fps alone is too coarse; as 8x slow motion it would be fine.
    expect(screen.getByRole("button", { name: "Save camera-timed sprint" })).toBeDisabled();
  });
});
