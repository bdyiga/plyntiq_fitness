import {
  ASSESSMENT_DEFINITIONS,
  ASSESSMENT_FOOTWEAR,
  ASSESSMENT_SURFACES,
  CAMERA_MIN_FPS,
  CAMERA_SLOW_MOTION,
  cameraPrecision,
  cameraResult,
  createAssessmentSchema,
  realFps,
  type CameraTimingInput,
} from "@plyntiq/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useNavigate } from "react-router";
import { Button, Card, Field, FormError, PageHeader, SecondaryButton, SelectField, TextAreaField } from "../components/ui";
import { api, ApiRequestError, queryKeys } from "../lib/api";
import { captureFrame, COMMON_FPS, fileSha256, frameIndex, frameStart, measureFps, seek, stepFrames } from "../lib/camera";
import { issuesByPath, localToday } from "../lib/format";

const SPRINT = ASSESSMENT_DEFINITIONS.find((d) => d.id === "sprint_20m")!;

interface Mark {
  t: number;
  frame: string;
}

/**
 * Time a 20 m sprint from a phone video: step through it frame by frame, mark
 * the first movement and the moment the chest crosses the finish, and the
 * time is the gap between the two frames. The video stays on the phone.
 */
export function CameraTimingPage() {
  const video = useRef<HTMLVideoElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [sha, setSha] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [fps, setFps] = useState<number | null>(null);
  const [fpsDetected, setFpsDetected] = useState(false);
  const [slowMotion, setSlowMotion] = useState<number>(1);
  const [t, setT] = useState(0);
  const [start, setStart] = useState<Mark | null>(null);
  const [finish, setFinish] = useState<Mark | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  function onFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setFile(f);
    setUrl(URL.createObjectURL(f));
    setSha(null);
    setFps(null);
    setFpsDetected(false);
    setStart(null);
    setFinish(null);
    void fileSha256(f).then(setSha);
  }

  async function onLoaded() {
    const v = video.current!;
    setDuration(v.duration);
    setBusy(true);
    const measured = await measureFps(v);
    setBusy(false);
    if (measured) {
      setFps(measured);
      setFpsDetected(true);
    }
    setT(await seek(v, 0));
  }

  async function go(frames: number) {
    if (!fps || !video.current) return;
    setBusy(true);
    setT(await seek(video.current, stepFrames(t, frames, fps, duration)));
    setBusy(false);
  }

  async function scrub(e: ChangeEvent<HTMLInputElement>) {
    if (!video.current) return;
    setT(await seek(video.current, Number(e.target.value)));
  }

  function mark(which: "start" | "finish") {
    if (!fps || !video.current) return;
    const m = { t: frameStart(t, fps), frame: captureFrame(video.current) };
    if (which === "start") setStart(m);
    else setFinish(m);
  }

  const next = !start ? "start" : !finish ? "finish" : null;

  return (
    <div className="space-y-5">
      <PageHeader title="Camera sprint" />

      {!url ? (
        <Card>
          <p className="text-ink-2">Film a 20 m sprint side-on, then mark the start and finish frames.</p>
          <label className="sweep mt-4 inline-flex min-h-12 w-full cursor-pointer items-center justify-center rounded-full px-5 font-bold focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2">
            <span>Choose or record a video</span>
            <span className="sweep-fill" aria-hidden="true">
              <span>Choose or record a video</span>
            </span>
            <input type="file" accept="video/*" onChange={onFile} className="sr-only" />
          </label>
          <details className="mt-4 text-sm">
            <summary className="cursor-pointer font-semibold text-accent">How to film it</summary>
            <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-ink-2">
              <li>Cones at 0 m and 20 m, both in view.</li>
              <li>Phone still and side-on, ideally in slow motion.</li>
              <li>Start from still and run through the finish.</li>
            </ol>
          </details>
          <p className="mt-3 text-xs text-ink-2">The video stays on your phone. Only the two frames you mark are saved.</p>
        </Card>
      ) : (
        <Card className="space-y-4">
          <video
            ref={video}
            src={url}
            muted
            playsInline
            preload="auto"
            onLoadedMetadata={onLoaded}
            className="aspect-video w-full rounded-xl bg-night object-contain"
            aria-label="Your sprint video"
          />

          {fps ? (
            <>
              <input
                type="range"
                min={0}
                max={duration || 0}
                step={1 / fps}
                value={t}
                onChange={scrub}
                aria-label="Position in the video"
                className="h-11 w-full accent-accent"
              />
              <div className="grid grid-cols-4 gap-2" role="group" aria-label="Step through frames">
                {[-10, -1, 1, 10].map((n) => (
                  <SecondaryButton key={n} onClick={() => go(n)} disabled={busy} aria-label={`${n > 0 ? "Forward" : "Back"} ${Math.abs(n)} ${Math.abs(n) === 1 ? "frame" : "frames"}`}>
                    {n > 0 ? `+${n}` : `−${-n}`}
                  </SecondaryButton>
                ))}
              </div>
              {next ? (
                <Button onClick={() => mark(next)} disabled={busy}>
                  {next === "start" ? "Mark start (first movement)" : "Mark finish (chest at 20 m)"}
                </Button>
              ) : null}
              <MarkedFrames start={start} finish={finish} fps={fps} onRedo={(w) => (w === "start" ? setStart(null) : setFinish(null))} />
            </>
          ) : (
            <p className="text-sm text-ink-2">{busy ? "Reading the video…" : "Choose the frame rate below to start."}</p>
          )}

          <details className="text-sm" open={!fps}>
            <summary className="cursor-pointer font-semibold text-accent">
              Video settings{fps ? `: ${fps} fps${slowMotion > 1 ? `, ${slowMotion}× slow motion` : ""}` : ""}
            </summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <SelectField
                label={fpsDetected ? "Frame rate (measured)" : "Frame rate"}
                name="fps"
                value={fps ?? ""}
                onChange={(e) => {
                  setFps(Number(e.target.value) || null);
                  setFpsDetected(false);
                }}
              >
                <option value="">Choose…</option>
                {COMMON_FPS.map((f) => (
                  <option key={f} value={f}>
                    {f} fps
                  </option>
                ))}
              </SelectField>
              <SelectField label="Plays in slow motion?" name="slowMotion" value={slowMotion} onChange={(e) => setSlowMotion(Number(e.target.value))}>
                {CAMERA_SLOW_MOTION.map((n) => (
                  <option key={n} value={n}>
                    {n === 1 ? "No" : `Yes, ${n}× slower`}
                  </option>
                ))}
              </SelectField>
            </div>
          </details>
          <label className="block text-center text-sm font-semibold text-accent underline">
            Use a different video
            <input type="file" accept="video/*" onChange={onFile} className="sr-only" />
          </label>
        </Card>
      )}

      {file && fps && start && finish && sha ? (
        <CameraResultForm
          camera={{ fps, slowMotion, startS: start.t, finishS: finish.t, startFrame: start.frame, finishFrame: finish.frame, videoSha256: sha }}
        />
      ) : file && start && finish && !sha ? (
        <p className="text-sm text-ink-2">Reading the video…</p>
      ) : null}
    </div>
  );
}

function MarkedFrames({ start, finish, fps, onRedo }: { start: Mark | null; finish: Mark | null; fps: number; onRedo: (which: "start" | "finish") => void }) {
  if (!start && !finish) return null;
  return (
    <div className="grid grid-cols-2 gap-3">
      {([["start", "Start", start], ["finish", "Finish", finish]] as const).map(([key, label, m]) => (
        <figure key={key} className="m-0">
          {m ? <img src={m.frame} alt={`${label} frame`} className="w-full rounded-lg" /> : <div className="aspect-video rounded-lg border border-dashed border-line-strong" />}
          <figcaption className="tabular mt-1 flex justify-between gap-2 text-xs text-ink-2">
            <span>
              {label}
              {m ? ` · frame ${frameIndex(m.t, fps)}` : ""}
            </span>
            {m && (
              <button type="button" onClick={() => onRedo(key)} className="font-semibold text-accent underline">
                Redo
              </button>
            )}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

/** The time read from the marked frames, plus the session details, and Save. */
export function CameraResultForm({ camera }: { camera: CameraTimingInput }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [details, setDetails] = useState({ assessedOn: localToday(), surface: "", footwear: "", notes: "" });
  const [error, setError] = useState<string | null>(null);
  const time = cameraResult(camera);
  const precision = cameraPrecision(camera.fps, camera.slowMotion);
  const tooSlow = realFps(camera.fps, camera.slowMotion) < CAMERA_MIN_FPS;
  const outOfRange = camera.finishS <= camera.startS || time < SPRINT.min || time > SPRINT.max;

  const save = useMutation({
    mutationFn: api.createAssessment,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.assessments });
      navigate("/history?tab=assessments");
    },
    onError: (err) => setError(err instanceof ApiRequestError ? Object.values(err.issues)[0] ?? err.message : err.message),
  });

  function onSave() {
    const parsed = createAssessmentSchema.safeParse({
      definitionId: "sprint_20m",
      assessedOn: details.assessedOn,
      value: time,
      unit: "s",
      method: "plyntiq_camera",
      surface: details.surface || null,
      footwear: details.footwear || null,
      notes: details.notes,
      camera,
    });
    if (!parsed.success) {
      setError(Object.values(issuesByPath(parsed.error.issues))[0] ?? "Please check the details.");
      return;
    }
    setError(null);
    save.mutate(parsed.data);
  }

  return (
    <Card>
      <p className="text-sm font-semibold text-ink-2">20 m sprint</p>
      <p className="tabular mt-1 text-5xl font-extrabold tracking-[-0.03em]">{time.toFixed(2)} s</p>
      <p className="tabular mt-1 text-sm text-ink-2">
        ±{precision.toFixed(3)} s · {Math.round(realFps(camera.fps, camera.slowMotion))} fps
      </p>
      {tooSlow && <p className="mt-2 text-sm text-danger">Too few frames per second. Film in slow motion or at {CAMERA_MIN_FPS} fps or more.</p>}
      {camera.finishS <= camera.startS && <p className="mt-2 text-sm text-danger">Mark the finish after the start.</p>}
      {!tooSlow && camera.finishS > camera.startS && outOfRange && (
        <p className="mt-2 text-sm text-danger">
          {time > SPRINT.max ? "Too long for 20 m. Check the slow-motion setting and your marks." : "Too quick for 20 m. Check your marks."}
        </p>
      )}
      <div className="mt-5 space-y-4">
        <FormError message={error} />
        <Field label="Date" name="assessedOn" type="date" max={localToday()} value={details.assessedOn} onChange={(e) => setDetails({ ...details, assessedOn: e.target.value })} />
        <details className="text-sm">
          <summary className="cursor-pointer font-semibold text-accent">Add surface, footwear or notes</summary>
          <div className="mt-3 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <SelectField label="Surface" name="surface" value={details.surface} onChange={(e) => setDetails({ ...details, surface: e.target.value })}>
                <option value="">Not set</option>
                {Object.entries(ASSESSMENT_SURFACES).map(([id, name]) => (
                  <option key={id} value={id}>{name}</option>
                ))}
              </SelectField>
              <SelectField label="Footwear" name="footwear" value={details.footwear} onChange={(e) => setDetails({ ...details, footwear: e.target.value })}>
                <option value="">Not set</option>
                {Object.entries(ASSESSMENT_FOOTWEAR).map(([id, name]) => (
                  <option key={id} value={id}>{name}</option>
                ))}
              </SelectField>
            </div>
            <TextAreaField label="Notes" name="notes" value={details.notes} onChange={(e) => setDetails({ ...details, notes: e.target.value })} />
          </div>
        </details>
        <Button onClick={onSave} disabled={tooSlow || outOfRange || save.isPending}>
          {save.isPending ? "Saving…" : "Save camera-timed sprint"}
        </Button>
        <p className="text-xs text-ink-2">Saved with both frames as proof. The time and date can't be edited later.</p>
      </div>
    </Card>
  );
}
