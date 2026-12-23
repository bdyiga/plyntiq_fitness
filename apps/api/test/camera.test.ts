import type { AssessmentResultDto, CameraFramesDto, SharedViewDto } from "@plyntiq/shared";
import { describe, expect, it } from "vitest";
import { countRows, createTestClient, deleteAccount, registerUser, send, VALID_PROFILE, type TestClient } from "./helpers";

// A tiny stand-in for a JPEG still; the server checks the shape, not the picture.
const FRAME = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==";

const CAMERA = {
  fps: 240,
  slowMotion: 1,
  startS: 1.25,
  finishS: 4.3,
  startFrame: FRAME,
  finishFrame: FRAME,
  videoSha256: "a".repeat(64),
};

const CAMERA_SPRINT = {
  definitionId: "sprint_20m",
  assessedOn: "2026-12-20",
  value: 3.05,
  unit: "s",
  method: "plyntiq_camera",
  surface: "grass",
  camera: CAMERA,
};

async function create(client: TestClient, cookie: string, body: unknown) {
  return send(client, cookie, "POST", "/api/assessments", body);
}

describe("camera-timed sprints", () => {
  it("saves the time with its frames, and lists it without them", async () => {
    const client = createTestClient();
    const { cookie } = await registerUser(client);
    const res = await create(client, cookie, CAMERA_SPRINT);
    expect(res.status, await res.clone().text()).toBe(201);
    const { result } = (await res.json()) as { result: AssessmentResultDto };
    expect(result).toMatchObject({ value: 3.05, method: "plyntiq_camera" });
    expect(result.camera).toEqual({ fps: 240, slowMotion: 1, startS: 1.25, finishS: 4.3, precisionS: 1 / 240, videoSha256: "a".repeat(64) });

    const list = (await (await send(client, cookie, "GET", "/api/assessments")).json()) as { items: AssessmentResultDto[] };
    expect(list.items[0]!.camera?.fps).toBe(240);
    expect(JSON.stringify(list)).not.toContain(FRAME);

    const frames = (await (await send(client, cookie, "GET", `/api/assessments/${result.id}/camera`)).json()) as { camera: CameraFramesDto };
    expect(frames.camera).toMatchObject({ startFrame: FRAME, finishFrame: FRAME, fps: 240 });
  });

  it("divides by the slow-motion factor", async () => {
    const client = createTestClient();
    const { cookie } = await registerUser(client);
    // 24.4 s of an 8x slowed 30 fps video is 3.05 s.
    const body = { ...CAMERA_SPRINT, camera: { ...CAMERA, fps: 30, slowMotion: 8, startS: 1, finishS: 25.4 } };
    expect((await create(client, cookie, body)).status).toBe(201);
  });

  it("refuses a time that doesn't match the frames, a slow video, or camera timing without frames", async () => {
    const client = createTestClient();
    const { cookie } = await registerUser(client);
    const issues = async (body: unknown) => {
      const res = await create(client, cookie, body);
      expect(res.status).toBe(400);
      return ((await res.json()) as { error: { issues: { path: string }[] } }).error.issues.map((i) => i.path);
    };
    expect(await issues({ ...CAMERA_SPRINT, value: 2.9 })).toContain("value");
    expect(await issues({ ...CAMERA_SPRINT, camera: { ...CAMERA, fps: 30, finishS: 4.3 } })).toContain("camera.fps");
    expect(await issues({ ...CAMERA_SPRINT, camera: undefined })).toContain("method");
    expect(await issues({ ...CAMERA_SPRINT, method: "timing_gates" })).toContain("camera");
    expect(await issues({ ...CAMERA_SPRINT, camera: { ...CAMERA, startFrame: "data:image/png;base64,AAAA" } })).toContain("camera.startFrame");
  });

  it("keeps the time and date, lets notes change, and deletes the frames with the result", async () => {
    const client = createTestClient();
    const { cookie, email } = await registerUser(client);
    const { result } = (await (await create(client, cookie, CAMERA_SPRINT)).json()) as { result: AssessmentResultDto };

    const locked = await send(client, cookie, "PATCH", `/api/assessments/${result.id}`, { value: 2.95 });
    expect(locked.status).toBe(400);
    const okay = await send(client, cookie, "PATCH", `/api/assessments/${result.id}`, { notes: "Felt quick", footwear: "boots" });
    expect(okay.status, await okay.clone().text()).toBe(200);
    expect(((await okay.json()) as { result: AssessmentResultDto }).result).toMatchObject({ value: 3.05, notes: "Felt quick", camera: { fps: 240 } });

    expect(await countRows("camera_timings", "assessment_id = ?", result.id)).toBe(1);
    expect((await send(client, cookie, "DELETE", `/api/assessments/${result.id}`)).status).toBe(204);
    expect(await countRows("camera_timings", "assessment_id = ?", result.id)).toBe(0);

    const sha = "c".repeat(64);
    await create(client, cookie, { ...CAMERA_SPRINT, camera: { ...CAMERA, videoSha256: sha } });
    expect(await countRows("camera_timings", "video_sha256 = ?", sha)).toBe(1);
    await deleteAccount(client, cookie, email);
    expect(await countRows("camera_timings", "video_sha256 = ?", sha)).toBe(0);
  });

  it("never shows one athlete's frames to another", async () => {
    const client = createTestClient();
    const a = await registerUser(client);
    const b = await registerUser(client);
    const { result } = (await (await create(client, a.cookie, CAMERA_SPRINT)).json()) as { result: AssessmentResultDto };
    expect((await send(client, b.cookie, "GET", `/api/assessments/${result.id}/camera`)).status).toBe(404);
  });
});

describe("camera frames on a coach link", () => {
  it("shows the frames only when the athlete shares them", async () => {
    const client = createTestClient();
    const { cookie } = await registerUser(client);
    await send(client, cookie, "PUT", "/api/me/profile", VALID_PROFILE);
    expect((await create(client, cookie, CAMERA_SPRINT)).status).toBe(201);

    const open = async (scopes: string[]) => {
      const res = await send(client, cookie, "POST", "/api/me/shares", { label: "Coach", scopes, expiresInDays: 30 });
      const { path } = (await res.json()) as { path: string };
      return (await (await client.request(`/api${path}`)).json()) as SharedViewDto;
    };
    const withFrames = await open(["assessments", "camera_proof"]);
    expect(withFrames.cameraProof).toEqual([
      { assessedOn: "2026-12-20", value: 3.05, fps: 240, slowMotion: 1, precisionS: 1 / 240, startS: 1.25, finishS: 4.3, startFrame: FRAME, finishFrame: FRAME },
    ]);
    expect(withFrames.assessments?.[0]?.camera).toEqual({ fps: 240, slowMotion: 1, precisionS: 1 / 240 });

    const without = await open(["assessments"]);
    expect(without.cameraProof).toBeNull();
    expect(JSON.stringify(without)).not.toContain(FRAME);
  });
});
