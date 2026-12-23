import { MIN_TESTS, type ReadinessReport, type TestReadiness } from "@plyntiq/analytics";
import { ASSESSMENT_METHODS, type AssessmentMethod } from "@plyntiq/shared";
import { Link } from "react-router";
import { formatMeasure, LEVEL_LABEL, percent, SCOPE_LABEL } from "../lib/readiness";
import { ButtonLink, Flag } from "./ui";

/** Drawn ring that fills to the score. Decorative: the number is always shown as text beside or inside it. */
export function ReadinessRing({ score, size = 132, tone = "night", className = "" }: { score: number | null; size?: number; tone?: "night" | "default"; className?: string }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const filled = score === null ? 0 : (Math.min(100, Math.max(0, score)) / 100) * c;
  const track = tone === "night" ? "stroke-night-ink/15" : "stroke-line";
  const fill = tone === "night" ? "stroke-sand" : "stroke-accent";
  const ink = tone === "night" ? "fill-night-ink" : "fill-ink";
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden="true" className={`shrink-0 ${className}`}>
      <circle cx="60" cy="60" r={r} fill="none" strokeWidth="9" className={track} />
      {score !== null && (
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={`${filled} ${c}`}
          transform="rotate(-90 60 60)"
          className={`${fill} readiness-arc`}
        />
      )}
      {/* Tick marks every 10%, like a stopwatch bezel. */}
      {Array.from({ length: 10 }, (_, i) => (
        <line key={i} x1="60" y1="2" x2="60" y2="6" transform={`rotate(${i * 36} 60 60)`} strokeWidth="1.5" className={track} />
      ))}
      <text x="60" y="66" textAnchor="middle" className={`${ink} text-[26px] font-extrabold`} style={{ fontVariantNumeric: "tabular-nums" }}>
        {score === null ? "–" : `${percent(score)}%`}
      </text>
    </svg>
  );
}

/** Dashboard card: the one number, what it's for, and the way to the breakdown. */
export function ReadinessCard({ report, target }: { report: ReadinessReport; target: { line: string; position: string | null } }) {
  return (
    <section aria-labelledby="readiness-title" className="night-grid relative overflow-hidden rounded-3xl bg-night p-5 text-night-ink sm:p-6">
      <div className="flex items-center gap-4 sm:gap-6">
        <ReadinessRing score={report.score} className="h-20 w-20 sm:h-32 sm:w-32" />
        <div className="min-w-0 flex-1">
          <p id="readiness-title" className="text-xs font-bold uppercase tracking-[0.18em] text-night-line">Selection readiness</p>
          {report.score !== null ? (
            <p className="mt-1 text-xl font-extrabold leading-tight tracking-[-0.02em] sm:text-3xl">
              <span className="tabular">{percent(report.score)}%</span> ready {target.line}
            </p>
          ) : (
            <p className="mt-1 text-lg font-extrabold leading-tight tracking-[-0.02em] sm:text-2xl">
              {report.status === "no_benchmarks"
                ? "No benchmark for your position yet"
                : report.status === "choose_benchmarks"
                  ? "Choose your benchmarks to get a score"
                  : "Almost there: a few more tests"}
            </p>
          )}
          {target.position && <p className="mt-1 text-sm text-night-ink-2">{target.position}</p>}
        </div>
      </div>
      <p className="mt-4 text-sm text-night-ink-2">{report.status === "ready" ? report.summary : report.nextStep}</p>
      <TestBars report={report} />
      <ButtonLink to="/readiness" variant="night" size="sm" arrow className="mt-4 w-full sm:w-auto">
        See the breakdown
      </ButtonLink>
    </section>
  );
}

/** One thin bar per test, so the card shows which test pulls the score down. */
function TestBars({ report }: { report: ReadinessReport }) {
  const rows = report.tests.filter((t) => t.match);
  if (!rows.length) return null;
  return (
    <ul className="mt-3 grid gap-2 sm:grid-cols-2">
      {rows.map((t) => (
        <li key={t.test.id} className="text-xs">
          <span className="flex justify-between gap-2 font-semibold">
            <span>{capitalize(t.test.name)}</span>
            <span className="tabular">{t.score === null ? `needs ${t.testsNeeded} more` : `${percent(t.score)}%`}</span>
          </span>
          <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-night-ink/15" aria-hidden="true">
            <span className="block h-full rounded-full bg-sand" style={{ width: `${t.score ?? 0}%` }} />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Per-test rows: your level, the benchmark, the score, and where the benchmark came from. */
export function ReadinessBreakdown({ report, coachView = false }: { report: ReadinessReport; coachView?: boolean }) {
  return (
    <ul className="space-y-3">
      {report.tests.map((t) => (
        <li key={t.test.id} className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
          <TestRow t={t} coachView={coachView} />
        </li>
      ))}
    </ul>
  );
}

function TestRow({ t, coachView }: { t: TestReadiness; coachView: boolean }) {
  const yours = coachView ? "Current" : "You";
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-bold">{capitalize(t.test.name)}</h3>
        <p className="tabular text-sm font-semibold">
          {t.status === "scored" ? (t.met ? "Benchmark met" : `${percent(t.score!)}% of the benchmark`) : t.status === "needs_tests" ? "Not scored yet" : "No benchmark"}
        </p>
      </div>

      {t.status === "no_benchmark" ? (
        <p className="mt-1 text-sm text-ink-2">
          There's no reviewed benchmark for this test and position yet, so it doesn't count toward the score.
          {t.current !== null && ` ${yours}: ${formatMeasure(t.current, t.test.unit)}.`}
        </p>
      ) : (
        <>
          <Scale t={t} />
          <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-ink-2">{yours}</dt>
              <dd className="tabular font-semibold">
                {t.current !== null ? formatMeasure(t.current, t.test.unit) : `${t.sameMethodCount} of ${MIN_TESTS} tests`}
              </dd>
            </div>
            <div>
              <dt className="text-ink-2">Benchmark</dt>
              <dd className="tabular font-semibold">{formatMeasure(t.target!, t.test.unit)}</dd>
            </div>
            {t.gap !== null && (
              <div>
                <dt className="text-ink-2">Gap</dt>
                <dd className="tabular font-semibold">{t.met ? "None" : formatMeasure(t.gap, t.test.unit)}</dd>
              </div>
            )}
          </dl>
          {t.status === "needs_tests" && (
            <p className="mt-2 text-sm text-ink-2">
              {coachView ? "Needs" : "Log"} {t.testsNeeded} more {t.testsNeeded === 1 ? "test" : "tests"}
              {t.method ? ` measured by ${methodName(t.method).toLowerCase()}` : ""} to score this.
            </p>
          )}
          {t.current !== null && t.method && (
            <p className="mt-2 text-xs text-ink-2">
              Middle of the last {MIN_TESTS} {methodName(t.method).toLowerCase()} results ({t.currentFrom} to {t.currentTo}).
            </p>
          )}
          <p className="mt-1 text-xs text-ink-2">
            Benchmark for {SCOPE_LABEL[t.match!.scope]}, {LEVEL_LABEL[t.match!.level]} ({t.match!.benchmark.statistic}):{" "}
            <Source b={t.match!.benchmark} />
          </p>
          {t.match!.benchmark.sampleDescription && (
            <p className="mt-1 text-xs text-ink-2">Who was tested: {t.match!.benchmark.sampleDescription}</p>
          )}
        </>
      )}
      {t.flags.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {t.flags.map((f) => (
            <Flag key={f.code} tone="warn">{f.message}</Flag>
          ))}
        </div>
      )}
    </>
  );
}

/**
 * Where the athlete sits against the benchmark on a simple line. Times read
 * left to right as slower to faster, so "further right" is always better.
 */
function Scale({ t }: { t: TestReadiness }) {
  if (t.current === null || t.target === null) return null;
  const lower = t.test.better === "lower";
  const lo = Math.min(t.current, t.target) * 0.9;
  const hi = Math.max(t.current, t.target) * 1.1;
  const pos = (v: number) => {
    const x = ((v - lo) / (hi - lo)) * 100;
    return lower ? 100 - x : x;
  };
  return (
    <div className="relative mt-4 h-8" aria-hidden="true">
      <div className="absolute inset-x-0 top-3.5 h-1 rounded-full bg-surface-2" />
      <div className="absolute top-1 h-6 w-px bg-ink-2" style={{ left: `${pos(t.target)}%` }} />
      <span className="absolute -top-2.5 -translate-x-1/2 text-[10px] font-semibold uppercase tracking-wider text-ink-2" style={{ left: `${pos(t.target)}%` }}>
        Benchmark
      </span>
      <span className="absolute top-2 h-4 w-4 -translate-x-1/2 rounded-full border-2 border-surface bg-accent shadow" style={{ left: `${pos(t.current)}%` }} />
    </div>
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

function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** "How it's worked out", in plain words, for the readiness page and the coach view. */
export function ReadinessMethod() {
  return (
    <details className="rounded-2xl border border-line bg-surface p-4 text-sm sm:p-5">
      <summary className="cursor-pointer font-semibold text-accent">How the score is worked out</summary>
      <ul className="mt-3 list-disc space-y-1.5 pl-5 text-ink-2">
        <li>Each test compares the middle of your last {MIN_TESTS} results, all measured the same way, with a benchmark from a published study.</li>
        <li>A time scores benchmark ÷ yours; a jump scores yours ÷ benchmark. Meeting the benchmark scores 100%.</li>
        <li>The score is the average across the tests that have a benchmark. It appears once each of those tests has {MIN_TESTS} results.</li>
        <li>Benchmarks for your own position are used first, then your position group, then the whole sport. Another position's numbers are never used. Within that, your own level comes first; when no study has players at your level, players at another level are used and the test says so.</li>
        <li>Studies report men and women separately, so a score needs you to choose men's or women's benchmarks in your profile.</li>
        <li>Benchmarks describe groups of players in a study, not a selection cut-off. Coaches pick on much more than tests.</li>
        <li>This is calculated from your logs, not AI.</li>
      </ul>
    </details>
  );
}

export function ReadinessEmptyLink() {
  return (
    <Link to="/assessments/new" className="font-semibold text-accent underline">
      Log a sprint or jump test
    </Link>
  );
}
