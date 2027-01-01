import { compareTrainingAndPerformance, inWindow, type TranslationInsight } from "@plyntiq/analytics";
import { useState, type FormEvent, type ReactNode } from "react";
import { capital, ChangeText, changeOf, MethodKey, METRIC_NAMES, MetricChart, useWidth } from "../components/charts";
import { insightHeadline } from "../components/TranslationExplorer";
import { Button, EmptyState, PageHeader, ShowMore, Skeleton } from "../components/ui";
import { answerQuestion, matchIntent, SUGGESTED_QUESTIONS, type CoachAnswer } from "../lib/coach";
import { formatValue, GOAL_DEFAULTS, metaFor, PERFORMANCE_METRICS, periodEnd, periodStart, TRAINING_METRICS, type TrainingData } from "../lib/metrics";
import { useMe } from "../lib/use-me";
import { useTrainingData } from "../lib/use-training-data";

const drawing = (d: string) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);

/** Short labels and drawings for the suggested questions, in the same order. */
const TILES: [string, ReactNode][] = [
  ["Stronger?", drawing("M2 9v6M5 6.5v11M19 6.5v11M22 9v6M5 12h14")],
  ["Faster?", drawing("M12 6a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15zM12 13.5l3-3.5M10 2.5h4M12 2.5V6")],
  ["Paying off?", drawing("M3 16l5-5 4 3 4-5M18.5 4a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z")],
  ["My records", drawing("M12 9.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM9 10L6 3h4l2 5 2-5h4l-3 7")],
  ["Conditioning", drawing("M2 12h5l2.5-6 4.5 12 2.5-6H22")],
  ["Test next?", drawing("M4 6h16v14H4zM4 10.5h16M8.5 3v4M15.5 3v4M9 15.5l2 2 4-4")],
];

/**
 * Plyntiq Coach (spec §10). Answers come from the deterministic analytics on
 * the athlete's own logs; no language model runs yet (milestone M4).
 */
export function CoachPage() {
  const { data: me } = useMe();
  const { data, isPending, isError } = useTrainingData();
  const [question, setQuestion] = useState<string>(SUGGESTED_QUESTIONS[0]);
  const [draft, setDraft] = useState("");
  const goal = me?.profile?.primaryGoalId ?? "acceleration";

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const q = draft.trim().slice(0, 300);
    if (!q) return;
    setQuestion(q);
    setDraft("");
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Ask your data" />
      {isPending ? (
        <Skeleton className="h-40" />
      ) : isError || !data ? (
        <EmptyState title="We couldn't load your training data">Please refresh the page.</EmptyState>
      ) : (
        <>
          <ul className="grid grid-cols-3 gap-2.5 max-[340px]:grid-cols-2 lg:grid-cols-6">
            {SUGGESTED_QUESTIONS.map((q, i) => {
              const on = q === question;
              return (
                <li key={q}>
                  <button
                    type="button"
                    aria-pressed={on}
                    title={q}
                    onClick={() => setQuestion(q)}
                    className={`grid w-full justify-items-center gap-1.5 rounded-[18px] border px-1.5 py-3 text-[13.5px] font-bold leading-tight focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg ${on ? "border-night bg-night text-night-ink [&_svg]:text-sand" : "border-line bg-surface [&_svg]:text-accent"}`}
                  >
                    {TILES[i]![1]}
                    {TILES[i]![0]}
                  </button>
                </li>
              );
            })}
          </ul>
          <section aria-label="Answer" aria-live="polite" className="night-grid rounded-[22px] bg-night p-[18px] text-night-ink">
            <Answer key={question} a={answerQuestion(question, data, goal)} data={data} goal={goal} />
          </section>
          <form onSubmit={onSubmit} className="flex gap-2">
            <label htmlFor="coach-q" className="sr-only">Your question</label>
            <input
              id="coach-q"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={300}
              placeholder="Ask your own"
              autoComplete="off"
              className="block min-h-12 w-full rounded-full border border-line-strong bg-surface px-[18px] text-base focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
            />
            <Button type="submit" disabled={!draft.trim()} wide={false} className="shrink-0">Ask</Button>
          </form>
        </>
      )}
    </div>
  );
}

const verdict = "text-[clamp(1.75rem,8vw,2.5rem)] font-extrabold leading-[1.08] tracking-[-0.035em]";

function Answer({ a, data, goal }: { a: CoachAnswer; data: TrainingData; goal: keyof typeof GOAL_DEFAULTS }) {
  const intent = matchIntent(a.question);
  const own = !(SUGGESTED_QUESTIONS as readonly string[]).includes(a.question);
  return (
    <>
      {own && <p className="mb-2 text-sm font-bold text-night-ink-2">“{a.question}”</p>}
      {intent === "records" && a.measurements.length > 0 ? (
        <Records a={a} />
      ) : intent === "next" && !a.measurements.some((m) => m.value === "Never") ? (
        <NextTest a={a} />
      ) : intent === "translation" && a.chart ? (
        <PayingOff a={a} data={data} goal={goal} />
      ) : a.chart ? (
        <Trend a={a} />
      ) : (
        <p className="text-xl font-extrabold leading-snug tracking-tight">{a.answer}</p>
      )}
      <ShowMore tone="night">
        {(a.chart || intent === "records") && <p className="font-bold text-night-ink">{a.answer}</p>}
        {intent === "records" && <Measurements a={a} />}
        {a.chart && intent !== "translation" && <Measurements a={a} />}
        {a.interpretation && <p>{a.interpretation}</p>}
        {a.nextStep && <p><b className="text-night-ink">Next:</b> {a.nextStep}</p>}
        <ul className="list-disc space-y-1.5 pl-5">
          {a.limitations.map((l) => <li key={l}>{l}</li>)}
          <li>No reviewed research has been added to the evidence library yet, so this answer cites none.</li>
          <li>Calculated from your logs, not AI.</li>
        </ul>
      </ShowMore>
    </>
  );
}

function Measurements({ a }: { a: CoachAnswer }) {
  return (
    <dl className="tabular divide-y divide-night-line/15">
      {a.measurements.map((m) => (
        <div key={m.label} className="flex justify-between gap-3 py-1.5">
          <dt>{capital(m.label)}</dt>
          <dd className="text-right font-bold text-night-ink">{m.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** One metric's verdict, its change and the line behind it. */
function Trend({ a }: { a: CoachAnswer }) {
  const { metric, unit, points } = a.chart!;
  const d = metric.meta.decimals;
  return (
    <>
      <p className={verdict}>{a.answer.slice(0, a.answer.indexOf(".") + 1)}</p>
      <p className="mb-1 mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-bold">
        <span className="tabular">{METRIC_NAMES[metric.id]}: {formatValue(points[0]!.value, d)} → {formatValue(points.at(-1)!.value, d)} {unit}</span>
        <ChangeText change={changeOf(metric, points)} metric={metric} className="text-sand" />
        <span className="text-sm text-night-ink-2">{/last 12 weeks/i.test(a.answer) ? "12 weeks" : "All time"}</span>
      </p>
      <MetricChart tone="night" metric={metric} points={points} height={190} />
      <MethodKey points={points} tone="night" />
    </>
  );
}

/** Test and training over the same 12 weeks, one above the other. */
function PayingOff({ a, data, goal }: { a: CoachAnswer; data: TrainingData; goal: keyof typeof GOAL_DEFAULTS }) {
  const training = TRAINING_METRICS.find((m) => m.id === GOAL_DEFAULTS[goal].training)!;
  const performance = PERFORMANCE_METRICS.find((m) => m.id === GOAL_DEFAULTS[goal].performance)!;
  const domain: [number, number] = [periodStart(data.today, "12"), periodEnd(data.today)];
  const t = inWindow(training.series(data), ...domain);
  const insight: TranslationInsight = compareTrainingAndPerformance(t, a.chart!.points, metaFor(training, data), metaFor(performance, data));
  return (
    <>
      <p className={verdict}>{insightHeadline(insight)}</p>
      {([[performance, insight.performance, a.chart!.points], [training, insight.training, t]] as const).map(([m, c, pts]) => (
        <div key={m.id} className="mt-3.5">
          <p className="flex flex-wrap items-center gap-x-2.5 font-bold">
            {METRIC_NAMES[m.id]} <ChangeText change={c} metric={m} className="text-sand" />
          </p>
          <MetricChart tone="night" metric={m} points={pts} domain={domain} height={158} />
          <MethodKey points={pts} tone="night" />
        </div>
      ))}
      <p className="mt-2.5 text-sm font-bold text-night-ink-2">Same period, not proof of cause.</p>
    </>
  );
}

const estimated = (value: string) => /est\. 1RM ([\d.,\s]+?) (kg|lb)$/.exec(value);

/** Best lifts as bars (all estimated maxes, so one scale), tests as tiles. */
function Records({ a }: { a: CoachAnswer }) {
  const name = (label: string) => label.replace(/ \([^)]*\)$/, "");
  const lifts = a.measurements.flatMap((m) => {
    const e = estimated(m.value);
    return e ? [{ name: name(m.label), value: `${e[1]} ${e[2]}`, n: Number(e[1]!.replace(/[^\d.]/g, "")) }] : [];
  });
  const tests = a.measurements.filter((m) => !estimated(m.value));
  const max = Math.max(...lifts.map((l) => l.n), 1);
  return (
    <>
      <p className={verdict}>Your bests</p>
      {lifts.length > 0 && (
        <>
          <p className="mb-2 mt-3.5 text-sm font-bold text-night-ink-2">Estimated max</p>
          <ul className="grid gap-3">
            {lifts.map((l) => (
              <li key={l.name} className="text-[15px] font-bold">
                <span className="flex justify-between gap-3"><span>{l.name}</span><span className="tabular">{l.value}</span></span>
                <span aria-hidden="true" className="mt-1 block h-4 rounded-r bg-sand" style={{ width: `${(l.n / max) * 100}%` }} />
              </li>
            ))}
          </ul>
        </>
      )}
      {tests.length > 0 && (
        <dl className="mt-[18px] grid grid-cols-2 gap-3.5">
          {tests.map((m) => (
            <div key={m.label} className="rounded-2xl bg-night-ink/[0.08] p-3">
              <dt className="text-sm font-bold text-night-ink-2">{m.label}</dt>
              <dd className="text-xl font-extrabold tracking-tight">{name(m.value)}</dd>
            </div>
          ))}
        </dl>
      )}
    </>
  );
}

/** Days since each test against the 3 to 4 week retest window. */
function NextTest({ a }: { a: CoachAnswer }) {
  const tests = a.measurements.map((m) => ({ name: m.label.replace(/^Last /, ""), days: parseInt(m.value, 10) }));
  const due = [...tests].sort((p, q) => q.days - p.days)[0]!;
  return (
    <>
      <p className={verdict}>{due.days >= 21 ? `Retest your ${due.name}` : "Nothing due yet"}</p>
      <ul className="mt-[18px] grid gap-3">
        {tests.map((t) => (
          <li key={t.name}>
            <p className="flex justify-between gap-3 text-[15px] font-bold"><span>{capital(t.name)}</span><span>{t.days} {t.days === 1 ? "day" : "days"} ago</span></p>
            <RetestLine days={t.days} />
          </li>
        ))}
      </ul>
    </>
  );
}

function RetestLine({ days }: { days: number }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const x = (d: number) => 8 + (Math.min(d, 42) / 42) * (w - 16);
  return (
    <div ref={ref}>
      <svg width={w} height="42" role="img" aria-label={`${days} days since the last test; retest after 21 to 28 days`} className="block">
        <line x1="4" x2={w - 4} y1="13" y2="13" stroke="color-mix(in srgb, var(--p-night-ink) 18%, transparent)" strokeWidth="6" strokeLinecap="round" />
        <rect x={x(21)} y="4" width={x(28) - x(21)} height="18" rx="5" fill="var(--p-sand)" opacity="0.35" />
        <text x={x(24.5)} y="38" textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--p-night-ink-2)">3 to 4 weeks</text>
        <circle cx={x(days)} cy="13" r="8" fill="var(--p-sand)" stroke="var(--p-night)" strokeWidth="2" />
      </svg>
    </div>
  );
}
