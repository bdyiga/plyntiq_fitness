import { describe, expect, it } from "vitest";
import { cameraPrecision, cameraResult, cameraTimingSchema } from "./camera";

const FRAME = "data:image/jpeg;base64,/9j/4AAQ";
const base = { fps: 240, slowMotion: 1, startS: 0.5, finishS: 3.6, startFrame: FRAME, finishFrame: FRAME, videoSha256: "f".repeat(64) };

describe("camera timing", () => {
  it("times the gap between frames, taking out slow motion", () => {
    expect(cameraResult(base)).toBe(3.1);
    expect(cameraResult({ startS: 0, finishS: 24.8, slowMotion: 8 })).toBe(3.1);
    expect(cameraPrecision(30, 8)).toBeCloseTo(1 / 240, 10);
  });

  it("needs 50 real frames a second and a finish after the start", () => {
    expect(cameraTimingSchema.safeParse(base).success).toBe(true);
    expect(cameraTimingSchema.safeParse({ ...base, fps: 30 }).success).toBe(false);
    expect(cameraTimingSchema.safeParse({ ...base, fps: 30, slowMotion: 4 }).success).toBe(true);
    expect(cameraTimingSchema.safeParse({ ...base, finishS: 0.4 }).success).toBe(false);
    expect(cameraTimingSchema.safeParse({ ...base, slowMotion: 3 }).success).toBe(false);
    expect(cameraTimingSchema.safeParse({ ...base, startFrame: "data:image/jpeg;base64," + "A".repeat(31_000) }).success).toBe(false);
  });
});
