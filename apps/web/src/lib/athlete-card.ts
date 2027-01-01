import { COMPETITION_LEVELS, isTrainingOnly, POSITIONS_BY_ID, roundTo, SPORTS } from "@plyntiq/shared";

/** The facts an athlete card shows. Everything comes from the athlete's own logs. */
export interface AthleteCardData {
  name: string;
  /** "Wing or fullback · Club · Rugby union" */
  subtitle: string;
  sprint: CameraSprint | null;
  readiness: { score: number; line: string } | null;
}

export interface CameraSprint {
  value: number;
  assessedOn: string;
  fps: number;
  slowMotion: number;
  precisionS: number;
}

/** "Wing or fullback · Club · Rugby union" from the profile; just "Training" for someone with no sport. */
export function cardSubtitle(profile: { primarySportId: string; positionId: string | null; competitionLevel: string | null }) {
  if (isTrainingOnly(profile.primarySportId)) return "Training";
  const position = profile.positionId ? POSITIONS_BY_ID[profile.positionId]?.name : null;
  const level = profile.competitionLevel ? COMPETITION_LEVELS[profile.competitionLevel as keyof typeof COMPETITION_LEVELS] : null;
  const sport = SPORTS.find((s) => s.id === profile.primarySportId)?.name;
  return [position, level, sport].filter(Boolean).join(" · ");
}

/** The fastest camera-timed 20 m sprint; hand-timed and gate times don't count toward the card. */
export function bestCameraSprint(
  results: readonly { definitionId: string; value: number; assessedOn: string; camera: { fps: number; slowMotion: number; precisionS: number } | null }[],
): CameraSprint | null {
  let best: CameraSprint | null = null;
  for (const r of results) {
    if (r.definitionId !== "sprint_20m" || !r.camera) continue;
    if (!best || r.value < best.value || (r.value === best.value && r.assessedOn > best.assessedOn)) {
      best = { value: r.value, assessedOn: r.assessedOn, ...r.camera };
    }
  }
  return best;
}

export const realFpsLabel = (s: { fps: number; slowMotion: number }) => `${Math.round(s.fps * s.slowMotion)} fps`;

export const precisionLabel = (precisionS: number) => `±${roundTo(precisionS, 3).toFixed(3)} s`;

/**
 * The card as a 1080 × 1350 PNG (a portrait social post), drawn on a canvas
 * in the app's navy and sand. No photos: just the athlete's numbers.
 */
export async function drawCardImage(card: AthleteCardData): Promise<Blob> {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d")!;
  await document.fonts?.ready;
  const font = (weight: number, size: number) => `${weight} ${size}px Manrope, system-ui, sans-serif`;
  const navy = "#192838";
  const sand = "#eadfc4";
  const ink = "#f5f1e8";
  const soft = "#a9c5d6";

  g.fillStyle = navy;
  g.fillRect(0, 0, W, H);
  // Faint blueprint grid, as on the landing page.
  g.strokeStyle = "rgba(169,197,214,0.08)";
  g.lineWidth = 1;
  for (let x = 0; x <= W; x += 40) line(g, x, 0, x, H);
  for (let y = 0; y <= H; y += 40) line(g, 0, y, W, y);

  g.fillStyle = sand;
  roundRect(g, 80, 80, 64, 64, 18);
  g.strokeStyle = navy;
  g.lineWidth = 6;
  g.lineCap = "round";
  g.beginPath();
  g.moveTo(98, 124);
  g.lineTo(110, 112);
  g.lineTo(118, 118);
  g.lineTo(130, 98);
  g.stroke();
  g.fillStyle = ink;
  g.font = font(800, 34);
  g.fillText("PLYNTIQ", 164, 124);
  g.fillStyle = soft;
  g.font = font(700, 26);
  g.fillText("VERIFIED ATHLETE CARD", 80, 230);

  g.fillStyle = ink;
  g.font = font(800, 92);
  g.fillText(fit(g, card.name, W - 160), 80, 340);
  g.fillStyle = soft;
  g.font = font(600, 36);
  g.fillText(fit(g, card.subtitle, W - 160), 80, 400);

  g.strokeStyle = "rgba(234,223,196,0.35)";
  g.lineWidth = 2;
  line(g, 80, 470, W - 80, 470);

  g.fillStyle = soft;
  g.font = font(700, 30);
  g.fillText("20 M SPRINT", 80, 550);
  g.fillStyle = sand;
  g.font = font(800, 220);
  g.fillText(card.sprint ? `${card.sprint.value.toFixed(2)}s` : "–", 68, 760);
  g.fillStyle = ink;
  g.font = font(600, 34);
  g.fillText(
    card.sprint ? `Camera-timed · ${realFpsLabel(card.sprint)} · ${precisionLabel(card.sprint.precisionS)} · ${card.sprint.assessedOn}` : "No camera-timed sprint yet",
    80,
    830,
  );

  if (card.readiness) {
    const cx = 200;
    const cy = 1060;
    const r = 110;
    g.lineWidth = 22;
    g.strokeStyle = "rgba(245,241,232,0.15)";
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = sand;
    g.beginPath();
    g.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * Math.min(100, card.readiness.score)) / 100);
    g.stroke();
    g.fillStyle = ink;
    g.font = font(800, 62);
    g.textAlign = "center";
    g.fillText(`${Math.round(card.readiness.score)}%`, cx, cy + 22);
    g.textAlign = "left";
    g.fillStyle = soft;
    g.font = font(700, 30);
    g.fillText("SELECTION READINESS", 370, 1035);
    g.fillStyle = ink;
    g.font = font(600, 36);
    g.fillText(fit(g, `Ready ${card.readiness.line}`, W - 450), 370, 1090);
  }

  g.fillStyle = soft;
  g.font = font(500, 26);
  g.fillText("Each sprint time comes with the video frames it was read from.", 80, H - 90);

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't draw the card"))), "image/png"));
}

function line(g: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number) {
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x2, y2);
  g.stroke();
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
}

/** Shortens text with an ellipsis to fit a width. */
function fit(g: CanvasRenderingContext2D, text: string, width: number) {
  if (g.measureText(text).width <= width) return text;
  let t = text;
  while (t.length > 1 && g.measureText(`${t}…`).width > width) t = t.slice(0, -1);
  return `${t}…`;
}
