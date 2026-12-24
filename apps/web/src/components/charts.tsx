import { describeChange, type Change, type Point } from "@plyntiq/analytics";
import { useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import { formatValue, shortDate, type Metric } from "../lib/metrics";

/*
 * Small drawn charts (docs/ui.md, "Charts"). One series per chart, so colour
 * never has to tell two lines apart: the title names the metric and the marker
 * shape says how a test was measured. Better is always up. Every value drawn
 * here is also in the chart's text label and in a table behind "Show more".
 */

const DAY_MS = 86_400_000;
const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);

/** The element's width, kept up to date. Falls back to a phone's width before layout (and in tests). */
export function useWidth<T extends HTMLElement>(): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setWidth(el.clientWidth);
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width || 320];
}

/** Metrics summed by week are bars from zero; everything else is a line. */
export const isWeekly = (m: Metric) => m.id === "lower_volume" || m.id === "conditioning_load";

const tones = {
  day: { mark: "var(--p-accent)", bg: "var(--p-surface)", text: "var(--p-ink-2)", ink: "var(--p-ink)", grid: "var(--p-line)" },
  night: { mark: "var(--p-sand)", bg: "var(--p-night)", text: "var(--p-night-ink-2)", ink: "var(--p-night-ink)", grid: "color-mix(in srgb, var(--p-night-line) 20%, transparent)" },
} as const;
export type Tone = keyof typeof tones;

/** About three round numbers inside a range. */
export function ticks(lo: number, hi: number): number[] {
  const raw = (hi - lo) / 3;
  if (!(raw > 0)) return [];
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= raw * 0.75) ?? 10 * p;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + 1e-9; v += step) out.push(Number(v.toFixed(6)));
  return out;
}

/** Filled dot, hollow for hand timing, diamond for camera timing. */
export function Marker({ x, y, r = 5, method, color, bg }: { x: number; y: number; r?: number; method?: string | undefined; color: string; bg: string }) {
  if (method === "hand_timed") return <circle cx={x} cy={y} r={r - 0.5} fill={bg} stroke={color} strokeWidth="2" />;
  if (method === "plyntiq_camera")
    return <rect x={x - r} y={y - r} width={r * 2} height={r * 2} rx="1.5" transform={`rotate(45 ${x} ${y})`} fill={color} stroke={bg} strokeWidth="2" />;
  return <circle cx={x} cy={y} r={r} fill={color} stroke={bg} strokeWidth="2" />;
}

const METHOD_SHORT: Record<string, string> = {
  hand_timed: "By hand",
  timing_gates: "Gates",
  plyntiq_camera: "Camera",
  video_app: "Video app",
  jump_mat: "Jump mat",
  force_plate: "Force plate",
  wall_reach: "Wall reach",
  other: "Other",
};

/** Legend for the marker shapes; nothing when every test was measured the same way. */
export function MethodKey({ points, tone = "day" }: { points: readonly Point[]; tone?: Tone }) {
  const methods = [...new Set(points.map((p) => p.method).filter((m): m is string => !!m))];
  if (methods.length < 2) return null;
  const c = tones[tone];
  return (
    <ul className={`mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] font-bold ${tone === "night" ? "text-night-ink-2" : "text-ink-2"}`}>
      {methods.map((m) => (
        <li key={m} className="flex items-center gap-1.5">
          <svg viewBox="0 0 16 16" aria-hidden="true" className="h-3.5 w-3.5">
            <Marker x={8} y={8} r={m === "plyntiq_camera" ? 4.5 : 6} method={m} color={c.mark} bg={c.bg} />
          </svg>
          {METHOD_SHORT[m] ?? m.replace(/_/g, " ")}
        </li>
      ))}
    </ul>
  );
}

interface MetricChartProps {
  metric: Metric;
  points: readonly Point[];
  /** Shared time range, so two charts line up. Defaults to the points' own range. */
  domain?: [number, number];
  height?: number;
  tone?: Tone;
  /** No axes: a small trend for a tile. */
  spark?: boolean;
  /** Marks this moment on the chart. */
  cursor?: number | undefined;
  /** Called with the time under the pointer. */
  onPoint?: ((t: number) => void) | undefined;
}

/** One metric over time. */
export function MetricChart({ metric, points, domain, height = 158, tone = "day", spark = false, cursor, onPoint }: MetricChartProps) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const d = metric.meta.decimals;
  const lower = metric.meta.better === "lower";
  const weekly = isWeekly(metric);
  const c = tones[tone];

  if (points.length === 0)
    return (
      <div ref={ref} className={`grid place-items-center text-sm font-semibold ${tone === "night" ? "text-night-ink-2" : "text-ink-2"}`} style={{ height }}>
        {spark ? null : "Nothing logged in this period"}
      </div>
    );

  const box = spark ? { l: 6, r: 6, t: 8, b: height - 6 } : { l: 42, r: 16, t: 18, b: height - 24 };
  const values = points.map((p) => p.value);
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  if (weekly) {
    lo = 0;
    hi = hi * 1.08 || 1;
  } else {
    const pad = (hi - lo || Math.abs(hi) * 0.05 || 1) * 0.2;
    lo -= pad;
    hi += pad;
  }
  const [t0, t1] = domain ?? [points[0]!.t, points.at(-1)!.t];
  const inset = weekly ? Math.min(14, width / 30) : 4;
  const span = width - box.l - box.r - inset * 2;
  const x = (t: number) => box.l + inset + (t1 > t0 ? ((t - t0) / (t1 - t0)) * span : span / 2);
  const y = (v: number) => {
    const k = (v - lo) / (hi - lo || 1);
    return lower ? box.t + k * (box.b - box.t) : box.b - k * (box.b - box.t);
  };
  const barW = Math.max(4, Math.min(24, (width - box.l - box.r) / ((t1 - t0) / (7 * DAY_MS) + 1) - 4));
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)} ${y(p.value).toFixed(1)}`).join("");
  const last = points.at(-1)!;
  const at = cursor === undefined ? undefined : [...points].reverse().find((p) => p.t <= cursor);
  const dates = width > 520 ? [0, 0.25, 0.5, 0.75, 1] : [0, 0.5, 1];

  const pick = (e: PointerEvent<HTMLDivElement>) => {
    if (!onPoint) return;
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    onPoint(t0 + ((px - box.l - inset) / (span || 1)) * (t1 - t0));
  };

  return (
    <div ref={ref} className="w-full" style={{ height, touchAction: onPoint ? "pan-y" : undefined, cursor: onPoint ? "crosshair" : undefined }} onPointerDown={pick} onPointerMove={pick}>
      <svg width={width} height={height} role="img" aria-label={`${capital(metric.meta.label)}: ${points.map((p) => `${shortDate(p.date)} ${formatValue(p.value, d)}`).join(", ")}`} className="block">
        {!spark &&
          ticks(lo, hi).map((v) => (
            <g key={v}>
              <line x1={box.l} x2={width - box.r} y1={y(v)} y2={y(v)} stroke={c.grid} />
              <text x={box.l - 8} y={y(v) + 4} textAnchor="end" fontSize="12" fontWeight="600" fill={c.text} className="tabular">
                {v >= 10_000 ? `${v / 1000}k` : formatValue(v, d === 2 ? 2 : v % 1 ? 1 : 0)}
              </text>
            </g>
          ))}
        {!spark &&
          dates.map((k) => (
            <text key={k} x={x(t0 + (t1 - t0) * k)} y={height - 4} textAnchor={k === 0 ? "start" : k === 1 ? "end" : "middle"} fontSize="12" fontWeight="600" fill={c.text}>
              {t1 > t0 || k === 0.5 ? shortDate(isoDay(t0 + (t1 - t0) * k)) : ""}
            </text>
          ))}
        {weekly ? (
          <>
            {points.map((p) => (
              <path key={p.t} fill={c.mark} d={`M${x(p.t) - barW / 2} ${box.b}V${Math.min(box.b, y(p.value) + 2)}q0-2 2-2h${barW - 4}q2 0 2 2V${box.b}z`} />
            ))}
            <line x1={box.l} x2={width - box.r} y1={box.b} y2={box.b} stroke={c.text} />
          </>
        ) : (
          <>
            <path d={`${line}L${x(last.t)} ${box.b}L${x(points[0]!.t)} ${box.b}z`} fill={c.mark} opacity="0.1" />
            <path d={line} fill="none" stroke={c.mark} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
            {(spark ? [last] : points).map((p) => (
              <Marker key={`${p.ref.id}-${p.t}`} x={x(p.t)} y={y(p.value)} r={spark ? 5 : 5.5} method={spark ? undefined : p.method} color={c.mark} bg={c.bg} />
            ))}
            {!spark && cursor === undefined && (
              <text x={x(last.t) + 5} y={y(last.value) - 11} textAnchor="end" fontSize="14" fontWeight="800" fill={c.ink}>
                {formatValue(last.value, d)}
              </text>
            )}
          </>
        )}
        {cursor !== undefined && (
          <>
            <line x1={x(cursor)} x2={x(cursor)} y1={box.t - 10} y2={box.b} stroke={tone === "night" ? "var(--p-night-line)" : "var(--p-line-strong)"} strokeWidth="1.5" />
            {at && !weekly && <circle cx={x(at.t)} cy={y(at.value)} r="9.5" fill="none" stroke={c.ink} strokeWidth="2.5" />}
          </>
        )}
      </svg>
    </div>
  );
}

/** Start and end of a change, drawn as one stroke that climbs when things got better. */
export function Slope({ change, decimals, unit }: { change: Change; decimals: number; unit: string }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const h = 92;
  const up = change.direction === "better" ? 1 : change.direction === "worse" ? -1 : 0;
  const y0 = up > 0 ? h - 34 : up < 0 ? 24 : h / 2;
  const y1 = up > 0 ? 24 : up < 0 ? h - 34 : h / 2;
  return (
    <div ref={ref} style={{ height: h }}>
      <svg width={w} height={h} role="img" aria-label={`From ${formatValue(change.baseline, decimals)} to ${formatValue(change.current, decimals)} ${unit}`} className="block">
        <path d={`M10 ${y0}L${w - 12} ${y1}V${h - 22}H10z`} fill="var(--p-accent)" opacity="0.1" />
        <line x1="10" y1={y0} x2={w - 12} y2={y1} stroke="var(--p-accent)" strokeWidth="3" strokeLinecap="round" />
        <circle cx="10" cy={y0} r="5" fill="var(--p-bg)" stroke="var(--p-accent)" strokeWidth="2.5" />
        <circle cx={w - 12} cy={y1} r="7" fill="var(--p-accent)" />
        <text x="2" y={h - 4} fontSize="13.5" fontWeight="700" fill="var(--p-ink-2)">{formatValue(change.baseline, decimals)}</text>
        <text x={w - 2} y={h - 4} textAnchor="end" fontSize="13.5" fontWeight="800" fill="var(--p-ink)">
          {formatValue(change.current, decimals)} {unit}
        </text>
      </svg>
    </div>
  );
}

/** Count per week as small bars, oldest first. */
export function WeekBars({ counts }: { counts: readonly number[] }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const h = 46;
  const gap = w / counts.length;
  const bar = Math.min(20, gap - 3);
  const max = Math.max(...counts, 1);
  return (
    <div ref={ref} style={{ height: h }}>
      <svg width={w} height={h} role="img" aria-label={`Sessions each week: ${counts.join(", ")}`} className="block">
        {counts.map((n, i) => n > 0 && <path key={i} fill="var(--p-accent)" d={`M${i * gap + (gap - bar) / 2} ${h - 2}V${h + 1 - ((h - 10) * n) / max}q0-3 3-3h${bar - 6}q3 0 3 3V${h - 2}z`} />)}
        <line x1="0" x2={w} y1={h - 1.5} y2={h - 1.5} stroke="var(--p-line-strong)" />
      </svg>
    </div>
  );
}

/** "▲ 4.0% faster": direction in a symbol and words, never colour alone. */
export function ChangeText({ change, metric, className = "" }: { change: Pick<Change, "percent" | "direction"> | null; metric: Metric; className?: string }) {
  if (!change) return <span className={`text-sm font-bold ${className}`}>Needs 2 results</span>;
  if (change.direction === "same") return <span className={`text-sm font-bold ${className}`}>→ Steady</span>;
  const better = change.direction === "better";
  const time = metric.meta.better === "lower";
  return (
    <span className={`tabular whitespace-nowrap text-sm font-bold ${className}`}>
      <span aria-hidden="true">{better ? "▲" : "▼"}</span> {formatValue(Math.abs(change.percent), 1)}%
      {time ? (better ? " faster" : " slower") : <span className="sr-only">{better ? " better" : " worse"}</span>}
    </span>
  );
}

export const changeOf = (m: Metric, pts: readonly Point[]) => (pts.length >= 2 ? describeChange(pts[0]!, pts.at(-1)!, m.meta.better) : null);

/** Short names for tiles and charts; the full label stays in tables and explanations. */
export const METRIC_NAMES: Record<string, string> = {
  squat_e1rm: "Squat, est. max",
  lower_volume: "Leg volume",
  conditioning_load: "Conditioning",
  sprint_20m: "20 m sprint",
  vertical_jump: "Vertical jump",
};

export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
