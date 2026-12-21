import { useEffect, useRef, useState, type FormEvent } from "react";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { EmptyState, Skeleton } from "../components/ui";
import { answerQuestion, SUGGESTED_QUESTIONS, type CoachAnswer } from "../lib/coach";
import { formatValue, shortDate } from "../lib/metrics";
import { useMe } from "../lib/use-me";
import { useTrainingData } from "../lib/use-training-data";

/**
 * Plyntiq Coach (spec §10). Answers come from the deterministic analytics on
 * the athlete's own logs; no language model runs yet (milestone M4).
 */
export function CoachPage() {
  const { data: me } = useMe();
  const { data, isPending, isError } = useTrainingData();
  const [answers, setAnswers] = useState<CoachAnswer[]>([]);
  const [draft, setDraft] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (answers.length) endRef.current?.scrollIntoView?.({ behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }, [answers.length]);

  function ask(q: string) {
    const question = q.trim().slice(0, 300);
    if (!question || !data) return;
    setAnswers((a) => [...a, answerQuestion(question, data, me?.profile?.primaryGoalId ?? "acceleration")]);
    setDraft("");
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    ask(draft);
  }

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-semibold text-ink-2">Plyntiq Coach</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">Ask your training data</h1>
        <p className="mt-2 max-w-2xl text-ink-2">
          Answers are calculated from your own logs, with the numbers behind them. The AI explanations come later; nothing here is guessed or generated.
        </p>
      </header>

      {isPending ? (
        <Skeleton className="h-40" />
      ) : isError || !data ? (
        <EmptyState title="We couldn't load your training data">Please refresh the page.</EmptyState>
      ) : (
        <>
          <section aria-label="Conversation" aria-live="polite" className="space-y-5">
            {answers.map((a, i) => (
              <AnswerCard key={i} a={a} onAsk={ask} />
            ))}
            <div ref={endRef} />
          </section>

          <section aria-labelledby="suggested" className="space-y-3">
            <h2 id="suggested" className="text-sm font-semibold text-ink-2">{answers.length ? "Ask another" : "Try a question"}</h2>
            <div className="flex flex-wrap gap-2">
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => ask(q)}
                  className="min-h-10 rounded-full border border-line-strong bg-surface px-4 py-2 text-left text-sm font-semibold transition-colors duration-150 hover:bg-surface-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {q}
                </button>
              ))}
            </div>
            <form onSubmit={onSubmit} className="flex gap-2">
              <label htmlFor="coach-q" className="sr-only">Your question</label>
              <input
                id="coach-q"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                maxLength={300}
                placeholder="Ask about your strength, sprints, jumps or conditioning"
                className="block w-full rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-base focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
              />
              <button
                type="submit"
                disabled={!draft.trim()}
                className="min-h-11 shrink-0 rounded-xl bg-accent px-5 font-semibold text-on-accent transition-[background-color,transform] duration-150 hover:bg-accent-strong active:scale-[0.98] disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
              >
                Ask
              </button>
            </form>
          </section>
        </>
      )}
    </div>
  );
}

function AnswerCard({ a, onAsk }: { a: CoachAnswer; onAsk: (q: string) => void }) {
  return (
    <article className="space-y-3">
      <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-accent px-4 py-2.5 text-on-accent">{a.question}</p>
      <div className="space-y-4 rounded-2xl rounded-bl-md border border-line bg-surface p-5">
        <p className="text-lg font-bold leading-snug">{a.answer}</p>
        {a.measurements.length > 0 && (
          <dl className="grid gap-2 sm:grid-cols-2">
            {a.measurements.map((m) => (
              <div key={m.label} className="rounded-xl bg-surface-2 px-3 py-2">
                <dt className="text-xs font-semibold text-ink-2">{m.label.charAt(0).toUpperCase() + m.label.slice(1)}</dt>
                <dd className="tabular font-semibold">{m.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {a.chart && a.chart.points.length >= 2 && (
          <figure className="m-0">
            <figcaption className="text-xs font-semibold text-ink-2">
              {a.chart.metric.meta.label} ({a.chart.unit})
            </figcaption>
            <div
              className="h-32"
              role="img"
              aria-label={`${a.chart.metric.meta.label}: ${a.chart.points.map((p) => `${shortDate(p.date)} ${formatValue(p.value, a.chart!.metric.meta.decimals)}`).join(", ")}`}
            >
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={a.chart.points.map((p) => ({ t: p.t, v: Number(p.value.toFixed(a.chart!.metric.meta.decimals)), date: p.date }))} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <XAxis dataKey="t" type="number" scale="time" domain={["dataMin", "dataMax"]} tickFormatter={(t: number) => shortDate(new Date(t).toISOString().slice(0, 10))} stroke="var(--p-ink-2)" fontSize={11} tickLine={false} minTickGap={24} />
                  <YAxis domain={["auto", "auto"]} width={44} stroke="var(--p-ink-2)" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v: number) => formatValue(v, a.chart!.metric.meta.decimals)} reversed={a.chart.metric.meta.better === "lower"} />
                  <Tooltip content={({ active, payload }) => { const p = active ? (payload?.[0]?.payload as { v: number; date: string } | undefined) : undefined; return p ? <div className="tabular rounded-lg border border-line bg-surface px-2 py-1 text-xs">{shortDate(p.date)}: {p.v} {a.chart!.unit}</div> : null; }} />
                  <Line type="monotone" dataKey="v" stroke="var(--p-accent)" strokeWidth={2.5} dot={{ r: 3 }} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </figure>
        )}
        {a.interpretation && <p className="text-sm">{a.interpretation}</p>}
        {a.nextStep && (
          <p className="text-sm"><span className="font-semibold">Next:</span> {a.nextStep}</p>
        )}
        <details className="text-sm">
          <summary className="cursor-pointer font-semibold text-accent">Limits and evidence</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-ink-2">
            {a.limitations.map((l) => <li key={l}>{l}</li>)}
            <li>No reviewed research has been added to the evidence library yet, so this answer cites none.</li>
          </ul>
        </details>
        {a.followUps.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {a.followUps.map((q) => (
              <button key={q} type="button" onClick={() => onAsk(q)} className="min-h-9 rounded-full bg-surface-2 px-3 py-1.5 text-sm font-semibold text-ink hover:bg-line focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">
                {q}
              </button>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}
