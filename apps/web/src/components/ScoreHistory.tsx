import { DAY_MS, dayTime, isoDay, type ReadinessPoint } from "@plyntiq/analytics";
import { useId } from "react";
import { Link } from "react-router";
import { formatValue, shortDate } from "../lib/metrics";
import { percent, type NextMove } from "../lib/readiness";
import { useWidth } from "./charts";
import { Flag } from "./ui";

const WINDOW_DAYS = 12 * 7;
/** Width the "Not enough tests yet" label needs, in px. */
const LABEL_ROOM = 74;

/** The one line Home opens with: what to do next, and why or when. */
export function NextStep({ move }: { move: NextMove }) {
  return (
    <Link
      to={move.to}
      aria-label={`Next step: ${move.title}. ${move.detail}`}
      className="flex min-h-[68px] items-center justify-between gap-4 rounded-[22px] bg-highlight px-[18px] py-3 text-ink transition-transform duration-150 active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
    >
      <span className="min-w-0">
        <span className="block text-xl font-extrabold leading-tight tracking-tight">{move.title}</span>
        <span className="mt-0.5 block text-sm font-semibold">{move.detail}</span>
      </span>
      <span aria-hidden="true" className="text-2xl font-bold">→</span>
    </Link>
  );
}

const tones = {
  day: { mark: "var(--p-accent)", bg: "var(--p-surface)", text: "var(--p-ink-2)", ink: "var(--p-ink)", grid: "var(--p-line)" },
  night: { mark: "var(--p-sand)", bg: "var(--p-night)", text: "var(--p-night-ink-2)", ink: "var(--p-night-ink)", grid: "color-mix(in srgb, var(--p-night-line) 20%, transparent)" },
} as const;

/** The part of the history the graph shows: what was already in force on day one, then every change. */
function visible(history: readonly ReadinessPoint[], today: string) {
  const to = dayTime(today);
  const from = to - WINDOW_DAYS * DAY_MS;
  const points = history.filter((p) => p.t > from && p.t <= to);
  const carried = history.filter((p) => p.t <= from).at(-1) ?? null;
  return { from, to, points, carried, all: carried ? [carried, ...points] : points };
}

/** "Sprint" or "Jump" for each test whose measuring method changed inside the graph. */
function methodChanges(points: readonly ReadinessPoint[]): string[] {
  const out = new Set<string>();
  points.forEach((p, i) =>
    p.tests.forEach((t) => {
      const was = points[i - 1]?.tests.find((x) => x.id === t.id);
      if (was && was.method !== t.method) out.add(t.id === "sprint_20m" ? "Sprint" : t.id === "vertical_jump" ? "Jump" : t.name);
    }),
  );
  return [...out];
}

/**
 * The readiness score over the last 12 weeks. A step, not a slope: a score
 * holds until the next counted test, so nothing is drawn between tests that
 * wasn't true. Before the first score the graph says there weren't enough tests.
 */
export function ScoreHistory({ history, today, tone = "day" }: { history: readonly ReadinessPoint[]; today: string; tone?: keyof typeof tones }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const hatch = useId();
  const { from, to, points, carried, all } = visible(history, today);
  if (all.length === 0) return null;

  const c = tones[tone];
  const quiet = tone === "night" ? "text-night-ink-2" : "text-ink-2";
  const last = all.at(-1)!;
  const first = all[0]!;
  const delta = percent(last.score) - percent(first.score);
  const changes = methodChanges(all);

  const h = 168;
  const box = { l: 42, r: 14, t: 26, b: h - 24 };
  // At least 20 points tall, so a one-point move never looks like a leap.
  const lo = Math.max(0, Math.min(80, Math.floor((Math.min(...all.map((p) => p.score)) - 2) / 10) * 10));
  const step = 100 - lo <= 30 ? 10 : 100 - lo <= 60 ? 20 : 25;
  const grid = Array.from({ length: Math.floor((100 - lo) / step) + 1 }, (_, i) => 100 - i * step);
  const x = (t: number) => box.l + ((t - from) / (to - from)) * (w - box.l - box.r);
  const y = (v: number) => box.b - ((v - lo) / (100 - lo)) * (box.b - box.t);
  const start = carried ? box.l : x(first.t);
  const path = `M${start} ${y(first.score)}${points.map((p) => `H${x(p.t).toFixed(1)}V${y(p.score).toFixed(1)}`).join("")}H${x(to)}`;
  const blank = start - box.l;

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="text-lg font-extrabold tracking-tight">Score over time</h2>
        <p className={`tabular text-sm font-bold ${quiet}`}>
          {all.length === 1 ? (
            `First score ${shortDate(first.date)}`
          ) : delta === 0 ? (
            "→ Steady"
          ) : (
            <>
              <span aria-hidden="true">{delta > 0 ? "▲" : "▼"}</span> {delta > 0 ? "Up" : "Down"} {Math.abs(delta)} {Math.abs(delta) === 1 ? "point" : "points"}
            </>
          )}
        </p>
      </div>
      <div ref={ref} className="mt-1" style={{ height: h }}>
        <svg
          width={w}
          height={h}
          role="img"
          aria-label={`Readiness score: ${carried ? `${percent(carried.score)}% at the start, then ` : "no score before "}${points.map((p) => `${shortDate(p.date)} ${percent(p.score)}%`).join(", ") || "no change"}`}
          className="block"
        >
          <defs>
            <pattern id={hatch} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="7" stroke={c.grid} strokeWidth="3" />
            </pattern>
          </defs>
          {grid.map((v) => (
            <g key={v}>
              <line x1={box.l} x2={w - box.r} y1={y(v)} y2={y(v)} stroke={c.grid} />
              <text x={box.l - 8} y={y(v) + 4} textAnchor="end" fontSize="12" fontWeight="600" fill={c.text} className="tabular">{v}%</text>
            </g>
          ))}
          {[0, 0.5, 1].map((k) => (
            <text key={k} x={x(from + (to - from) * k)} y={h - 4} textAnchor={k === 0 ? "start" : k === 1 ? "end" : "middle"} fontSize="12" fontWeight="600" fill={c.text}>
              {k === 1 ? "Today" : shortDate(isoDay(from + (to - from) * k))}
            </text>
          ))}
          {blank > 6 && (
            <>
              <rect x={box.l} y={box.t} width={blank - 3} height={box.b - box.t} fill={c.bg} />
              <rect x={box.l} y={box.t} width={blank - 3} height={box.b - box.t} rx="6" fill={`url(#${hatch})`} />
              {blank >= LABEL_ROOM && (
                <text x={box.l + blank / 2} y={(box.t + box.b) / 2 - 3} textAnchor="middle" fontSize="12.5" fontWeight="700" fill={c.text} stroke={c.bg} strokeWidth="5" strokeLinejoin="round" paintOrder="stroke">
                  Not enough
                  <tspan x={box.l + blank / 2} dy="16">tests yet</tspan>
                </text>
              )}
            </>
          )}
          <path d={`${path}V${box.b}H${start}z`} fill={c.mark} opacity="0.1" />
          <path d={path} fill="none" stroke={c.mark} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
          {points.map((p) => (
            <circle key={p.date} cx={x(p.t)} cy={y(p.score)} r="5.5" fill={c.mark} stroke={c.bg} strokeWidth="2">
              <title>{`${shortDate(p.date)}: ${percent(p.score)}%`}</title>
            </circle>
          ))}
          <text x={w - box.r} y={y(last.score) - 11} textAnchor="end" fontSize="14" fontWeight="800" fill={c.ink}>{percent(last.score)}%</text>
        </svg>
      </div>
      {/* Too narrow for the label: say it underneath instead. */}
      {blank > 6 && blank < LABEL_ROOM && all.length > 1 && <p className={`mt-1 text-sm font-semibold ${quiet}`}>Enough tests from {shortDate(first.date)}</p>}
      {changes.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">{changes.map((n) => <Flag key={n} tone={tone === "night" ? "night" : "warn"}>{n}: method changed</Flag>)}</div>
      )}
    </div>
  );
}

/** The same scores as a list, newest first, for "Show more". */
export function ScoreList({ history, today }: { history: readonly ReadinessPoint[]; today: string }) {
  const { all } = visible(history, today);
  return (
    <ul className="tabular space-y-1.5">
      {[...all].reverse().map((p) => (
        <li key={p.date}>
          <b>{shortDate(p.date)}: {percent(p.score)}%</b>, from {p.tests.map((t) => `${t.name} ${formatValue(t.current, t.unit === "s" ? 2 : 1)} ${t.unit}`).join(" and ")}
        </li>
      ))}
    </ul>
  );
}
