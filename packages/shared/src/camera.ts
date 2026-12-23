import { z } from "zod";
import { roundTo } from "./units";

/**
 * Phone-camera sprint timing. The athlete films a sprint, steps through it
 * frame by frame, and marks the start and the finish. The time is the gap
 * between the two frames. The video never leaves the phone: only the two
 * marked frames (small JPEG stills, as proof a coach can look at) and a
 * SHA-256 of the video file are stored.
 */

/**
 * Real frames per second below which camera timing is refused. At 50 fps one
 * frame is 0.02 s, about the size of the changes the app reports; ordinary
 * 30 fps video (0.033 s a frame) is too coarse.
 */
export const CAMERA_MIN_FPS = 50;

/**
 * How much a video is slowed down. Many Android phones save slow motion as a
 * normal-speed file that plays 4 or 8 times slower; times measured in it must
 * be divided by that factor. iPhone slow motion keeps its real frame rate (1).
 */
export const CAMERA_SLOW_MOTION = [1, 2, 4, 8] as const;

/** Upper bound for one stored frame, as a data URL (about 22 KB of JPEG). */
export const CAMERA_FRAME_MAX_CHARS = 30_000;

const jpegFrame = z
  .string()
  .max(CAMERA_FRAME_MAX_CHARS, "Frame image is too large")
  .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/, "Frame must be a JPEG image");

export const cameraTimingSchema = z
  .object({
    /** Frame rate of the video file, as played. */
    fps: z.number().gt(0).max(1000),
    slowMotion: z
      .number()
      .refine((n) => (CAMERA_SLOW_MOTION as readonly number[]).includes(n), "Choose how much the video is slowed"),
    /** Media times (seconds into the video) of the start and finish frames. */
    startS: z.number().min(0).max(3600),
    finishS: z.number().min(0).max(3600),
    startFrame: jpegFrame,
    finishFrame: jpegFrame,
    videoSha256: z.string().regex(/^[0-9a-f]{64}$/, "Invalid video fingerprint"),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.finishS <= v.startS) {
      ctx.addIssue({ code: "custom", path: ["finishS"], message: "The finish must come after the start" });
    }
    if (v.fps * v.slowMotion < CAMERA_MIN_FPS) {
      ctx.addIssue({
        code: "custom",
        path: ["fps"],
        message: `Film at ${CAMERA_MIN_FPS} frames per second or more (slow motion works best)`,
      });
    }
  });

export type CameraTimingInput = z.infer<typeof cameraTimingSchema>;

/** Real frames per second, once slow motion is taken out. */
export const realFps = (fps: number, slowMotion: number) => fps * slowMotion;

/** Real seconds between the two marked frames. */
export function cameraSeconds(t: { startS: number; finishS: number; slowMotion: number }): number {
  return (t.finishS - t.startS) / t.slowMotion;
}

/** The time as stored: hundredths of a second, like timing gates. */
export function cameraResult(t: { startS: number; finishS: number; slowMotion: number }): number {
  return roundTo(cameraSeconds(t), 2);
}

/**
 * How far off the time can be: each mark can be up to half a frame early or
 * late, so the time is good to about one real frame.
 */
export function cameraPrecision(fps: number, slowMotion: number): number {
  return 1 / realFps(fps, slowMotion);
}
