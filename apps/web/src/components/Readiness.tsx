import { matchBenchmark, MIN_TESTS, type ReadinessPoint, type ReadinessReport, type TestReadiness } from "@plyntiq/analytics";
import { ASSESSMENT_METHODS, SPORT_POSITIONS, type AssessmentMethod, type SportPositionId, type SportTestsDto } from "@plyntiq/shared";
import { useState } from "react";
import { formatValue } from "../lib/metrics";
import { percent, SCOPE_LABEL, type ReadinessProfile } from "../lib/readiness";
import { capital, useWidth } from "./charts";
import { ScoreHistory, ScoreList } from "./ScoreHistory";
import { ButtonLink, Flag, Segmented, ShowMore } from "./ui";

/** A dated result, from the athlete's own logs or a coach link. */
export interface TestResult {
  definitionId: string;
  assessedOn: string;
  valueCanonical: number;
  method: string;
}

/** Drawn ring that fills to the score. The number is drawn inside it and read out as its label. */
export function ReadinessRing({ score, size = 132, tone = "night", className = "" }: { score: number | null; size?: number; tone?: "night" | "default"; className?: string }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const filled = score === null ? 0 : (Math.min(100, Math.max(0, score)) / 100) * c;
  const track = tone === "night" ? "stroke-night-ink/15" : "stroke-line";
  const fill = tone === "night" ? "stroke-sand" : "stroke-accent";
  const ink = tone === "night" ? "fill-night-ink" : "fill-ink";
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} role="img" aria-label={score === null ? "No score yet" : `${percent(score)}% ready`} className={`shrink-0 ${className}`}>
      <circle cx="60" cy="60" r={r} fill="none" strokeWidth="10" className={track} />
      {score !== null && (
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={`${filled} ${c}`}
          transform="rotate(-90 60 60)"
          className={`${fill} readiness-arc`}
        />
      )}
      <text x="60" y="71" textAnchor="middle" fontSize={score !== null && percent(score) === 100 ? 28 : 32} letterSpacing="-1.5" className={`${ink} font-extrabold`}>
        {score === null ? "–" : `${percent(score)}%`}
      </text>
    </svg>
  );
}

const decimalsFor = (unit: string) => (unit === "s" ? 2 : 1);
const shortTest = (t: TestReadiness) => (t.test.id === "sprint_20m" ? "Sprint" : "Jump");

/** What each full warning says, in a few words; the whole sentence sits behind "Show more". */
function shortFlags(tests: readonly TestReadiness[]): string[] {
  return [
    ...new Set(
      tests.flatMap((t) =>
        t.flags.map((f) => {
          const name = shortTest(t);
          if (f.code === "hand_timing") return `${name}: hand-timed`;
          if (f.code === "old_tests") return `${name}: old test`;
          return `${name}: ${t.match?.level === "other" ? "other-level players" : "broader benchmark"}`;
        }),
      ),
    ),
  ];
}

function headline(report: ReadinessReport): string {
  if (report.status === "ready") return "Ready";
  if (report.status === "no_benchmarks") return "No benchmark for your position yet";
  if (report.status === "choose_benchmarks") return "Choose your benchmarks to get a score";
  return "Almost there: a few more tests";
}

/** Dashboard card: the one number, how it moved, a bar per test, and the way to the breakdown. */
export function ReadinessCard({ report, history, today, target }: { report: ReadinessReport; history: readonly ReadinessPoint[]; today: string; target: { line: string; position: string | null } }) {
  const flags = shortFlags(report.tests);
  const rows = report.tests.filter((t) => t.match);
  return (
    <section aria-label="Selection readiness" className={`night-grid grid grid-cols-1 gap-4 rounded-[22px] bg-night p-[18px] text-night-ink ${history.length ? "lg:grid-cols-2 lg:gap-x-10" : ""}`}>
      <div className="flex items-center gap-[18px]">
        <ReadinessRing score={report.score} size={132} />
        <div className="min-w-0">
          <p className={`font-extrabold leading-tight tracking-[-0.03em] ${report.status === "ready" ? "text-[26px]" : "text-xl"}`}>{headline(report)}</p>
          <p className="font-bold text-night-ink-2">{target.line}</p>
          {target.position && <p className="text-sm text-night-ink-2">{target.position}</p>}
        </div>
      </div>
      {history.length > 0 && (
        <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1"><ScoreHistory history={history} today={today} tone="night" /></div>
      )}
      {rows.length > 0 && (
        <ul className="grid content-start gap-3">
          {rows.map((t) => (
            <li key={t.test.id} className="text-[15px] font-bold">
              <span className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2.5">
                  <TestIcon id={t.test.id} />
                  {capital(t.test.name)}
                </span>
                <span className="tabular">{t.score === null ? `${t.testsNeeded} to go` : `${percent(t.score)}%`}</span>
              </span>
              <span className="mt-1 block h-[9px] overflow-hidden rounded-full bg-night-ink/15" aria-hidden="true">
                <span className="block h-full rounded-full bg-sand" style={{ width: `${t.score ?? 0}%` }} />
              </span>
            </li>
          ))}
        </ul>
      )}
      {flags.length > 0 && <div className="flex flex-wrap gap-2 lg:col-span-full">{flags.map((f) => <Flag key={f} tone="night">{f}</Flag>)}</div>}
      <div className="lg:col-span-full">
        <ButtonLink to="/readiness" variant="night" arrow wide>See what's behind it</ButtonLink>
        <ShowMore tone="night">
          <p>{report.summary}</p>
          {history.length > 0 && <ScoreList history={history} today={today} />}
          {report.flags.map((f) => <p key={f.message}>{f.message}</p>)}
        </ShowMore>
      </div>
    </section>
  );
}

export function TestIcon({ id }: { id: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-6 w-6 text-night-line" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {id === "sprint_20m" ? <path d="M12 6a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15zM12 13.5l3-3.5M10 2.5h4M12 2.5V6" /> : <path d="M12 16V4M7 9l5-5 5 5M4 20.5h16" />}
    </svg>
  );
}

/** The results a test's current level is read from: its last MIN_TESTS by the same method. */
const lastThree = (t: TestReadiness, results: readonly TestResult[]) =>
  results.filter((r) => r.definitionId === t.test.id && r.method === t.method).sort((a, b) => a.assessedOn.localeCompare(b.assessedOn)).slice(-MIN_TESTS);

/** Each test on a line against its benchmark, with sources behind "Show more". */
export function ReadinessBreakdown({ report, results, coachView = false }: { report: ReadinessReport; results: readonly TestResult[]; coachView?: boolean }) {
  return (
    <>
      <ul className="grid grid-cols-1 gap-5">
        {report.tests.map((t) => (
          <li key={t.test.id}>
            <TestTrack t={t} results={results} coachView={coachView} />
          </li>
        ))}
      </ul>
      <ShowMore>
        {!coachView && <p><b className="text-ink">Next:</b> {report.nextStep}</p>}
        {report.tests.map((t) => (
          <div key={t.test.id} className="space-y-1.5">
            <p>
              <b className="text-ink">{capital(t.test.name)}.</b>{" "}
              {t.match ? (
                <>
                  Benchmark {formatValue(t.target!, decimalsFor(t.test.unit))} {t.test.unit} for {coachView ? SCOPE_LABEL[t.match.scope].replace("your", "their") : SCOPE_LABEL[t.match.scope]} ({t.match.benchmark.statistic}).
                  {t.match.benchmark.sampleDescription ? ` ${t.match.benchmark.sampleDescription}` : ""} <Source b={t.match.benchmark} />
                </>
              ) : (
                "There's no reviewed benchmark for this test and position yet, so it doesn't count toward the score."
              )}
            </p>
            {t.current !== null && t.method && <p>Middle of the last {MIN_TESTS} {methodName(t.method).toLowerCase()} results ({t.currentFrom} to {t.currentTo}).</p>}
            {t.flags.map((f) => <p key={f.code}>{f.message}</p>)}
          </div>
        ))}
      </ShowMore>
    </>
  );
}

function TestTrack({ t, results, coachView }: { t: TestReadiness; results: readonly TestResult[]; coachView: boolean }) {
  const d = decimalsFor(t.test.unit);
  const flags = shortFlags([t]);
  return (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="font-bold">{capital(t.test.name)}</h3>
        {t.status === "scored" ? (
          <p className="text-[34px] font-extrabold leading-tight tracking-[-0.04em]">
            {percent(t.score!)}%<span className="sr-only"> of the benchmark</span>
          </p>
        ) : (
          <p className="text-sm font-bold text-ink-2">{t.status === "needs_tests" ? `${t.testsNeeded} more to score` : "No benchmark"}</p>
        )}
      </div>
      {t.current !== null && t.target !== null && (
        <Track you={t.current} benchmark={t.target} dots={lastThree(t, results).map((r) => r.valueCanonical)} lower={t.test.better === "lower"} unit={t.test.unit} met={t.met} name={coachView ? "Now" : "You"} />
      )}
      {(t.status !== "no_benchmark" || flags.length > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="tabular text-sm font-bold">
            {t.status === "scored" ? (t.met ? "Benchmark met" : `${formatValue(t.gap!, d)} ${t.test.unit} to go`) : t.target !== null ? `Benchmark ${formatValue(t.target, d)} ${t.test.unit}` : ""}
          </p>
          {flags.map((f) => <Flag key={f} tone="warn">{f}</Flag>)}
        </div>
      )}
    </>
  );
}

/** You against the benchmark, better to the right; the small dots are the last three tests. */
function Track({ you, benchmark, dots, lower, unit, met, name }: { you: number; benchmark: number; dots: number[]; lower: boolean; unit: string; met: boolean; name: string }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const d = decimalsFor(unit);
  const all = [...dots, you, benchmark];
  const pad = (Math.max(...all) - Math.min(...all) || 1) * 0.16;
  const lo = Math.min(...all) - pad;
  const hi = Math.max(...all) + pad;
  const x = (v: number) => {
    const k = (v - lo) / (hi - lo);
    return 12 + (lower ? 1 - k : k) * (w - 24);
  };
  const y = 46;
  const label = (px: number) => ({ x: px < 70 ? Math.max(0, px - 8) : px > w - 70 ? Math.min(w, px + 8) : px, textAnchor: (px < 70 ? "start" : px > w - 70 ? "end" : "middle") as "start" | "middle" | "end" });
  const X = x(you);
  const B = x(benchmark);
  return (
    <div ref={ref}>
      <svg width={w} height="96" role="img" aria-label={`${name} ${formatValue(you, d)} ${unit}, benchmark ${formatValue(benchmark, d)} ${unit}`} className="block">
        <line x1="4" x2={w - 4} y1={y} y2={y} stroke="var(--p-line)" strokeWidth="5" strokeLinecap="round" />
        <line x1={X} x2={B} y1={y} y2={y} stroke="var(--p-accent)" strokeWidth="5" opacity={met ? 1 : 0.35} />
        {dots.map((v, i) => <circle key={i} cx={x(v)} cy={y} r="5.5" fill="var(--p-surface)" stroke="var(--p-accent)" strokeWidth="2" />)}
        <circle cx={X} cy={y} r="10.5" fill="var(--p-accent)" stroke="var(--p-surface)" strokeWidth="2.5" />
        <path d={`M${B} ${y - 17}V${y + 17}`} stroke="var(--p-ink)" strokeWidth="3.5" strokeLinecap="round" />
        <text {...label(X)} y="19" fontSize="15" fontWeight="800" fill="var(--p-ink)">{name} {formatValue(you, d)} {unit}</text>
        <text {...label(B)} y="85" fontSize="14" fontWeight="700" fill="var(--p-ink-2)">Benchmark {formatValue(benchmark, d)} {unit}</text>
      </svg>
    </div>
  );
}

/** The sum behind the score in three pictures, using the athlete's own numbers. */
export function ScoreSteps({ report, results }: { report: ReadinessReport; results: readonly TestResult[] }) {
  const scored = report.tests.filter((t) => t.status === "scored");
  const t = scored.find((s) => !s.met) ?? scored[0];
  const step = "grid content-between justify-items-center gap-2.5 rounded-[18px] bg-bg p-3.5 text-center";
  const cap = "text-sm font-bold text-ink-2";
  return (
    <section aria-labelledby="how-title" className="rounded-[22px] border border-line bg-surface p-[18px]">
      <h2 id="how-title" className="text-xl font-extrabold tracking-tight">How the score works</h2>
      {t && report.score !== null ? (
        <ol className="mt-3.5 grid gap-3 sm:grid-cols-3">
          <li className={step}>
            <LastThree t={t} results={results} />
            <p className={cap}>Middle of your last {MIN_TESTS}</p>
          </li>
          <li className={step}>
            <Fraction t={t} />
            <p className={cap}>{t.test.better === "lower" ? "Benchmark ÷ you" : "You ÷ benchmark"}</p>
          </li>
          <li className={step}>
            <div className="flex min-h-[52px] flex-wrap items-center justify-center gap-2 font-extrabold">
              {scored.map((s, i) => (
                <span key={s.test.id} className="flex items-center gap-2">
                  {i > 0 && <span aria-hidden="true">+</span>}
                  <ReadinessRing score={s.score} size={46} tone="default" />
                </span>
              ))}
              <span aria-hidden="true">→</span>
              <ReadinessRing score={report.score} size={58} tone="default" />
            </div>
            <p className={cap}>{scored.length > 1 ? "Average of the tests" : "One test counts so far"}</p>
          </li>
        </ol>
      ) : (
        <p className="mt-2 font-semibold text-ink-2">Three tests each, measured the same way, then a score.</p>
      )}
      <ShowMore>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Each test compares the middle of your last {MIN_TESTS} results, all measured the same way, with a benchmark from a published study.</li>
          <li>A time scores benchmark ÷ yours; a jump scores yours ÷ benchmark. Meeting the benchmark scores 100%.</li>
          <li>The score is the average across the tests that have a benchmark. It appears once each of those tests has {MIN_TESTS} results.</li>
          <li>Benchmarks for your own position are used first, then your position group, then the whole sport. Another position's numbers are never used. Within that, your own level comes first; when no study has players at your level, players at another level are used and the test says so.</li>
          <li>Studies report men and women separately, so a score needs you to choose men's or women's benchmarks in your profile.</li>
          <li>This is calculated from your logs, not AI.</li>
        </ul>
      </ShowMore>
    </section>
  );
}

function LastThree({ t, results }: { t: TestReadiness; results: readonly TestResult[] }) {
  const d = decimalsFor(t.test.unit);
  const values = lastThree(t, results).map((r) => r.valueCanonical);
  const mid = values.indexOf(t.current!);
  return (
    <p className="tabular flex min-h-[52px] items-center gap-2 font-bold">
      {values.map((v, i) => (
        <span key={i} className={`rounded-[11px] border-[1.5px] px-2.5 py-1.5 ${i === mid ? "mx-1 scale-110 border-accent bg-accent text-on-accent" : "border-line-strong text-ink-2"}`}>{formatValue(v, d)}</span>
      ))}
    </p>
  );
}

function Fraction({ t }: { t: TestReadiness }) {
  const d = decimalsFor(t.test.unit);
  const [top, bottom] = t.test.better === "lower" ? [t.target!, t.current!] : [t.current!, t.target!];
  return (
    <p className="flex min-h-[52px] items-center gap-3 text-[19px] font-extrabold">
      <span className="grid text-center leading-snug">
        <span>{formatValue(top, d)}</span>
        <span className="sr-only">divided by</span>
        <span className="border-t-2 border-ink">{formatValue(bottom, d)}</span>
      </span>
      =<span className="text-[28px] tracking-[-0.03em]">{percent(t.score!)}%</span>
    </p>
  );
}

/**
 * Every position's published benchmark for one test, with the athlete's own
 * level as a dashed line. Picking a row previews the score for that position;
 * the profile doesn't change. Hidden when fewer than three positions have a
 * benchmark of their own.
 */
export function PositionLadder({
  profile,
  sportTests,
  report,
  positionId,
  onPick,
}: {
  profile: ReadinessProfile;
  sportTests: SportTestsDto;
  report: ReadinessReport;
  positionId: SportPositionId | null;
  onPick: (id: SportPositionId) => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const rowsFor = (testId: string) =>
    SPORT_POSITIONS.filter((p) => p.sportId === profile.primarySportId).flatMap((p) => {
      const m = matchBenchmark(sportTests.benchmarks, testId, { positionId: p.id, positionGroup: p.group, competitionLevel: profile.competitionLevel, sex: profile.benchmarkSex });
      return m?.scope === "position" ? [{ position: p, value: m.benchmark.valueCanonical }] : [];
    });
  const usable = report.tests.filter((t) => rowsFor(t.test.id).length >= 3);
  const t = usable.find((u) => u.test.id === picked) ?? usable[0];
  if (!t) return null;
  const rows = rowsFor(t.test.id);
  const d = decimalsFor(t.test.unit);
  const lower = t.test.better === "lower";
  const values = [...rows.map((r) => r.value), ...(t.current !== null ? [t.current] : [])];
  const pad = (Math.max(...values) - Math.min(...values) || 1) * 0.12;
  const lo = Math.min(...values) - pad;
  const hi = Math.max(...values) + pad;
  const x = (v: number) => {
    const k = ((v - lo) / (hi - lo)) * 100;
    return lower ? 100 - k : k;
  };
  return (
    <section aria-labelledby="ladder-title" className="rounded-[22px] border border-line bg-surface p-[18px]">
      <div className="flex items-center justify-between gap-3">
        <h2 id="ladder-title" className="text-xl font-extrabold leading-tight tracking-tight">Try another position</h2>
        {usable.length > 1 && <Segmented label="Test" options={usable.map((u) => ({ id: u.test.id, label: shortTest(u) }))} value={t.test.id} onChange={setPicked} />}
      </div>
      <div className="mt-3">
        {t.current !== null && (
          <div className="grid h-6 grid-cols-[92px_minmax(0,1fr)] gap-2 px-1.5" aria-hidden="true">
            <span />
            <span className="relative">
              <span className="tabular absolute -translate-x-1/2 whitespace-nowrap text-sm font-extrabold" style={{ left: `${Math.min(90, Math.max(12, x(t.current)))}%` }}>You {formatValue(t.current, d)}</span>
            </span>
          </div>
        )}
        <ul>
          {rows.map(({ position, value }) => {
            const on = position.id === positionId;
            const at = x(value);
            return (
              <li key={position.id}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => onPick(position.id)}
                  className={`grid min-h-11 w-full grid-cols-[92px_minmax(0,1fr)] items-center gap-2 rounded-[10px] px-1.5 text-left text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${on ? "bg-highlight font-extrabold text-ink" : "font-semibold text-ink-2"}`}
                >
                  <span className="leading-tight">{position.name.replace(/ \(.*\)/, "")}</span>
                  <span className="relative block h-11">
                    <span aria-hidden="true" className="absolute inset-x-0 top-1/2 h-px bg-line" />
                    {t.current !== null && <span aria-hidden="true" className="absolute inset-y-0 border-l-2 border-dashed border-accent" style={{ left: `${x(t.current)}%` }} />}
                    <span aria-hidden="true" className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ${on ? "h-5 w-5 bg-accent ring-highlight" : "h-3.5 w-3.5 bg-line-strong ring-surface"}`} style={{ left: `${at}%` }} />
                    <span
                      className={`tabular absolute top-1/2 -translate-y-1/2 rounded px-0.5 text-[13px] ${on ? "bg-highlight" : "bg-surface"}`}
                      style={at > 72 ? { right: `${100 - at}%`, marginRight: 14 } : { left: `${at}%`, marginLeft: 14 }}
                    >
                      {formatValue(value, d)}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <p className="mt-2 text-sm font-bold text-ink-2">{lower ? "Seconds, faster to the right" : "Centimetres, higher to the right"}</p>
      <ShowMore>
        <p>Each dot is a published average for that position. Only one position counts toward a score. Picking a row previews the score here; your profile stays the same.</p>
      </ShowMore>
    </section>
  );
}

/** Players behind a benchmark, read from its sample description ("… n = 172 …"); null when the study row doesn't say. */
export function sampleSize(description: string | null | undefined): number | null {
  const m = /\bn = (\d+)/.exec(description ?? "");
  return m ? Number(m[1]) : null;
}

/** How close the studies are to this athlete: how many players, and whether position and level match. */
export function TrustPanel({ report }: { report: ReadinessReport }) {
  const rows = report.tests.filter((t) => t.match);
  if (!rows.length) return null;
  const sizes = rows.map((t) => sampleSize(t.match!.benchmark.sampleDescription));
  const max = Math.max(...sizes.map((n) => n ?? 0), 1);
  return (
    <section aria-labelledby="trust-title" className="rounded-[22px] border border-line bg-surface p-[18px]">
      <h2 id="trust-title" className="text-xl font-extrabold tracking-tight">How far to trust it</h2>
      <ul className="mt-3 grid grid-cols-1 gap-4">
        {rows.map((t, i) => (
          <li key={t.test.id} className="grid gap-2">
            <p className="font-bold">{capital(t.test.name)}</p>
            {sizes[i] !== null && (
              <p className="flex items-center gap-2 text-sm font-bold">
                <span aria-hidden="true" className="h-3.5 min-w-1 rounded-r bg-accent" style={{ width: `${(sizes[i]! / max) * 62}%` }} />
                {sizes[i]} players
              </p>
            )}
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm font-bold">
              <span>✓ {{ position: "Your position", group: "Forwards or backs", sport: "Whole sport" }[t.match!.scope]}</span>
              {t.match!.level === "same" ? <span>✓ Your level</span> : <Flag tone="warn">{t.match!.level === "other" ? "Not your level" : "Any level"}</Flag>}
            </p>
          </li>
        ))}
      </ul>
      <p className="mt-4 font-bold">A rough guide, not a selection cut-off.</p>
      <ShowMore>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Benchmarks describe groups of players in a study. Coaches pick on much more than tests.</li>
          <li>Most published tests are from professional or international players, so a college athlete can look further off than a selector would judge. None of the studies tested US college players.</li>
          <li>Small groups move a lot: an average of 10 players is less certain than one of 170.</li>
          <li>Camera times start at your first movement, so they can read slightly slower than times from gates.</li>
        </ul>
      </ShowMore>
    </section>
  );
}

function Source({ b }: { b: { sourceTitle: string; sourceUrl: string | null; sourceDoi: string | null } }) {
  const href = b.sourceUrl ?? (b.sourceDoi ? `https://doi.org/${b.sourceDoi}` : null);
  return href && /^https:\/\//.test(href) ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent underline">
      {b.sourceTitle}
    </a>
  ) : (
    <span className="font-semibold">{b.sourceTitle}</span>
  );
}

/** Plain-words method, for "measured by timing gates". */
function methodName(method: string) {
  return ASSESSMENT_METHODS[method as AssessmentMethod] ?? method.replace(/_/g, " ");
}
