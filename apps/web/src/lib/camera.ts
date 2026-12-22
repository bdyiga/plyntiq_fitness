import { CAMERA_FRAME_MAX_CHARS } from "@plyntiq/shared";

/**
 * Browser helpers for camera timing. Everything here runs on the athlete's
 * phone: the video is never uploaded. Only two small stills and a SHA-256
 * of the file leave the device, when the athlete saves.
 */

/** Frame rates phones record at; a measured rate is snapped to the nearest. */
export const COMMON_FPS = [24, 25, 30, 48, 50, 60, 90, 100, 120, 240, 480] as const;

/**
 * Frame rate from the gaps between presented frames. Uses the median gap so a
 * dropped or doubled frame doesn't throw it off, then snaps to a common rate
 * when within 5%. Returns null with too few samples.
 */
export function fpsFromFrameTimes(mediaTimes: readonly number[]): number | null {
  const gaps: number[] = [];
  for (let i = 1; i < mediaTimes.length; i++) {
    const g = mediaTimes[i]! - mediaTimes[i - 1]!;
    if (g > 0) gaps.push(g);
  }
  if (gaps.length < 5) return null;
  gaps.sort((a, b) => a - b);
  const fps = 1 / gaps[Math.floor(gaps.length / 2)]!;
  const near = COMMON_FPS.reduce((best, f) => (Math.abs(f - fps) < Math.abs(best - fps) ? f : best), COMMON_FPS[0] as number);
  return Math.abs(near - fps) / near <= 0.05 ? near : Math.round(fps);
}

/** Which frame a time falls in (frames start at i / fps). */
export const frameIndex = (t: number, fps: number) => Math.floor(t * fps + 1e-6);

/** Start time of the frame a time falls in. Marks are stored this way, so a time is a whole number of frames. */
export const frameStart = (t: number, fps: number) => frameIndex(t, fps) / fps;

/** Where to seek to show the frame `frames` away from `t`: the middle of that frame, so the browser doesn't show its neighbour. */
export function stepFrames(t: number, frames: number, fps: number, duration: number): number {
  const index = frameIndex(t, fps) + frames;
  return Math.min(Math.max(0, (index + 0.5) / fps), Math.max(0, duration - 0.5 / fps));
}

type FrameVideo = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: (now: number, meta: { mediaTime: number }) => void) => number;
};

/** Seeks and resolves with the presented frame's exact media time when the browser reports it. */
export function seek(video: HTMLVideoElement, t: number): Promise<number> {
  const v = video as FrameVideo;
  return new Promise((resolve) => {
    let done = false;
    const finish = (time: number) => {
      if (!done) {
        done = true;
        resolve(time);
      }
    };
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback((_n, meta) => finish(meta.mediaTime));
    v.addEventListener("seeked", () => setTimeout(() => finish(v.currentTime), 250), { once: true });
    // Some browsers fire neither for a seek to where the video already is.
    setTimeout(() => finish(v.currentTime), 1500);
    v.currentTime = t;
  });
}

/**
 * Plays a stretch of the video muted and reads the frame rate from the
 * presented frames. Null where the browser can't report frames; the athlete
 * then picks the rate their phone recorded at.
 */
export async function measureFps(video: HTMLVideoElement): Promise<number | null> {
  const v = video as FrameVideo;
  if (!v.requestVideoFrameCallback) return null;
  const times: number[] = [];
  v.muted = true;
  const start = v.currentTime;
  await new Promise<void>((resolve) => {
    const onFrame = (_n: number, meta: { mediaTime: number }) => {
      times.push(meta.mediaTime);
      if (times.length >= 30 || v.ended) return resolve();
      v.requestVideoFrameCallback!(onFrame);
    };
    v.requestVideoFrameCallback!(onFrame);
    v.play().catch(() => resolve());
    setTimeout(resolve, 4000);
  });
  v.pause();
  await seek(v, start);
  return fpsFromFrameTimes(times);
}

/** The current frame as a small JPEG data URL, made smaller until it fits what the server stores. */
export function captureFrame(video: HTMLVideoElement, width = 360): string {
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, width / (video.videoWidth || width));
  canvas.width = Math.round((video.videoWidth || width) * scale);
  canvas.height = Math.round((video.videoHeight || width * 0.5625) * scale);
  canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
  for (const q of [0.72, 0.6, 0.48, 0.36]) {
    const url = canvas.toDataURL("image/jpeg", q);
    if (url.length <= CAMERA_FRAME_MAX_CHARS) return url;
  }
  return canvas.toDataURL("image/jpeg", 0.25);
}

/** SHA-256 of the video file, as hex, so the same video can be recognised later. */
export async function fileSha256(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
