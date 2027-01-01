import type { SharedCameraProof } from "@plyntiq/shared";
import { useState } from "react";
import { precisionLabel, realFpsLabel, type AthleteCardData } from "../lib/athlete-card";
import { formatTrainingDate } from "../lib/format";
import { ReadinessRing } from "./Readiness";
import { Wordmark } from "./ui";

/**
 * The verified athlete card: name, position, the fastest camera-timed 20 m
 * sprint and the readiness score, on a navy panel. "Verified" means each
 * sprint time comes with the two video frames it was read from.
 */
export function AthleteCard({ card }: { card: AthleteCardData }) {
  return (
    <article aria-label={`Athlete card for ${card.name}`} className="night-grid relative overflow-hidden rounded-[28px] bg-night p-[22px] text-night-ink shadow-lg sm:p-8">
      <div className="flex items-center justify-between gap-3">
        <Wordmark tone="night" />
        <span className="rounded-full border border-sand/40 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-sand">
          <span className="sm:hidden">Verified</span>
          <span className="hidden sm:inline">Verified athlete card</span>
        </span>
      </div>
      <h2 className="mt-6 text-3xl font-extrabold tracking-[-0.03em] sm:text-4xl">{card.name}</h2>
      <p className="mt-1 text-night-ink-2">{card.subtitle}</p>

      <div className="mt-6 border-t border-sand/30 pt-5">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-night-line">Best camera-timed 20 m sprint</p>
        {card.sprint ? (
          <>
            <p className="tabular mt-2 text-[clamp(5.25rem,26vw,7.25rem)] font-extrabold leading-[0.9] tracking-[-0.065em] text-sand">{card.sprint.value.toFixed(2)} <span className="text-[2rem] tracking-tight">s</span></p>
            <p className="tabular mt-3 text-sm text-night-ink-2">
              {realFpsLabel(card.sprint)} · {precisionLabel(card.sprint.precisionS)}
            </p>
            <p className="text-sm text-night-ink-2">{formatTrainingDate(card.sprint.assessedOn)}</p>
          </>
        ) : (
          <p className="mt-2 text-night-ink-2">No camera-timed sprint yet.</p>
        )}
      </div>

      {card.readiness && (
        <div className="mt-6 flex items-center gap-4">
          <ReadinessRing score={card.readiness.score} size={84} />
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-night-line">Selection readiness</p>
            <p className="mt-1 font-semibold">Ready {card.readiness.line}</p>
          </div>
        </div>
      )}
      <p className="mt-6 text-xs text-night-ink-2">Each sprint time comes with the video frames it was read from.</p>
    </article>
  );
}

/** The card with its proof on the back: the two video frames the time was read from. */
export function FlipCard({ card, proof, loading, failed }: { card: AthleteCardData; proof: SharedCameraProof | null; loading: boolean; failed: boolean }) {
  const [back, setBack] = useState(false);
  const [turning, setTurning] = useState(false);
  function flip() {
    if (turning) return;
    setTurning(true);
    // Half a turn, swap sides, half a turn back. A plain squash keeps it reliable on every phone.
    window.setTimeout(() => {
      setBack((b) => !b);
      setTurning(false);
    }, 180);
  }
  return (
    <div>
      <div className={`transition-transform duration-[180ms] ease-in ${turning ? "scale-x-0" : ""}`}>
        {back ? (
          <section aria-label="Proof" className="min-h-[440px] rounded-[28px] border border-line bg-surface p-[22px] shadow-lg">
            <h2 className="mb-4 text-[26px] font-extrabold tracking-[-0.03em]">The proof</h2>
            {proof ? <CameraProofList proofs={[proof]} /> : <p className="text-ink-2">{loading ? "Loading the frames…" : failed ? "Couldn't load the frames. Try again in a moment." : "No camera-timed sprint yet."}</p>}
          </section>
        ) : (
          <AthleteCard card={card} />
        )}
      </div>
      {card.sprint && (
        <button type="button" onClick={flip} className="mx-auto mt-2 block min-h-11 px-4 font-bold text-accent">
          {back ? "Back to the card" : "See the proof"}
        </button>
      )}
    </div>
  );
}

/** Camera-timed sprints with the start and finish frames side by side, so a coach can check each time. */
export function CameraProofList({ proofs }: { proofs: readonly SharedCameraProof[] }) {
  if (!proofs.length) return <p className="text-sm text-ink-2">No camera-timed sprints yet.</p>;
  return (
    <ul className="space-y-5">
      {proofs.map((p, i) => (
        <li key={i}>
          <p className="tabular font-semibold">
            {p.value.toFixed(2)} s <span className="font-normal text-ink-2">· {formatTrainingDate(p.assessedOn)}</span>
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Frame src={p.startFrame} label={`Start, ${p.startS.toFixed(3)} s into the video`} />
            <Frame src={p.finishFrame} label={`Finish, ${p.finishS.toFixed(3)} s into the video`} />
          </div>
          <p className="tabular mt-1 text-xs text-ink-2">
            {Math.round(p.fps)} fps{p.slowMotion > 1 ? `, played ${p.slowMotion} times slower` : ""}: ({p.finishS.toFixed(3)} − {p.startS.toFixed(3)})
            {p.slowMotion > 1 ? ` ÷ ${p.slowMotion}` : ""} = {p.value.toFixed(2)} s, good to {precisionLabel(p.precisionS)}.
          </p>
        </li>
      ))}
    </ul>
  );
}

function Frame({ src, label }: { src: string; label: string }) {
  // Only data URLs the server checked as JPEG are shown.
  if (!src.startsWith("data:image/jpeg;base64,")) return null;
  return (
    <figure className="m-0">
      <img src={src} alt={label} className="w-full rounded-lg bg-surface-2" />
      <figcaption className="tabular mt-1 text-xs text-ink-2">{label}</figcaption>
    </figure>
  );
}
