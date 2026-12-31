import {
  compareTrainingAndPerformance,
  describeChange,
  estimateOneRepMax,
  inWindow,
  round,
  type Point,
} from "@plyntiq/analytics";
import { fromKg, type AthleticGoalId } from "@plyntiq/shared";
import {
  formatValue,
  GOAL_DEFAULTS,
  metaFor,
  PERFORMANCE_METRICS,
  periodEnd,
  shortDate,
  TRAINING_METRICS,
  type Metric,
  type TrainingData,
} from "./metrics";

/**
 * Plyntiq Coach, calculated edition. Every answer is built from the
 * deterministic analytics on the athlete's own records; nothing is generated
 * by a language model, so nothing can be invented. When the M4 AI model
 * arrives it will explain these same structured results.
 */
export interface CoachAnswer {
  question: string;
  answer: string;
  measurements: { label: string; value: string }[];
  chart: { metric: Metric; unit: string; points: Point[] } | null;
  interpretation: string | null;
  limitations: string[];
  nextStep: string | null;
  followUps: string[];
}

export const SUGGESTED_QUESTIONS = [
  "Am I getting stronger?",
  "Have my sprint times improved?",
  "Is my gym training translating into better performance?",
  "What are my recent personal records?",
  "How has my conditioning changed?",
  "What should I measure next?",
] as const;

type Intent = "strength" | "sprint" | "jump" | "translation" | "records" | "conditioning" | "next";

const INTENTS: [Intent, RegExp][] = [
  ["translation", /translat|carry|transfer|gym.*(perform|field|sprint|faster)|paying off|making me better/i],
  ["records", /record|\bpr\b|\bprs\b|best|personal/i],
  ["next", /measure next|test next|what should i (test|measure)|next test/i],
  ["conditioning", /condition|cardio|fitness|run|interval|load/i],
  ["sprint", /sprint|speed|fast|accelerat|20 ?m/i],
  ["jump", /jump|vertical|power|explosive/i],
  ["strength", /strong|squat|1rm|lift|strength/i],
];

export function matchIntent(q: string): Intent | null {
  return INTENTS.find(([, re]) => re.test(q))?.[0] ?? null;
}

const metric = (id: string) => [...TRAINING_METRICS, ...PERFORMANCE_METRICS].find((m) => m.id === id)!;
const DAY = 86_400_000;

function trend(d: TrainingData, m: Metric, weeks = 12) {
  const all = m.series(d);
  const to = periodEnd(d.today);
  const recent = inWindow(all, to - weeks * 7 * DAY, to);
  const pts = recent.length >= 2 ? recent : all;
  const change = pts.length >= 2 ? describeChange(pts[0]!, pts.at(-1)!, m.meta.better) : null;
  return { all, pts, change, usedAll: pts === all && recent.length < 2 };
}

function changeSentence(m: Metric, unit: string, c: NonNullable<ReturnType<typeof trend>["change"]>) {
  const d = m.meta.decimals;
  return `${formatValue(c.baseline, d)} → ${formatValue(c.current, d)} ${unit} (${c.percent >= 0 ? "+" : "−"}${formatValue(Math.abs(c.percent), 1)}%), ${shortDate(c.baselineDate)} to ${shortDate(c.currentDate)}`;
}

function metricAnswer(question: string, d: TrainingData, m: Metric, verb: { better: string; worse: string; same: string }): CoachAnswer {
  const unit = metaFor(m, d).unit;
  const t = trend(d, m);
  const label = m.meta.label;
  if (!t.change) {
    return {
      question,
      answer: t.all.length === 0 ? `You haven't logged any ${label} data yet, so I can't tell.` : `Only one ${label} data point so far, so there's no trend yet.`,
      measurements: t.all.map((p) => ({ label: shortDate(p.date), value: `${formatValue(p.value, m.meta.decimals)} ${unit}` })),
      chart: null,
      interpretation: null,
      limitations: [],
      nextStep: m.meta.unit === "s" || m.meta.unit === "cm" ? `Log another ${label} test, measured the same way, in about 2 weeks.` : "Keep logging your sessions; two or more points start a trend.",
      followUps: ["What should I measure next?"],
    };
  }
  const c = t.change;
  const verdict = c.direction === "better" ? verb.better : c.direction === "worse" ? verb.worse : verb.same;
  // Two points give a direction, not a verdict, so the answer says so up front.
  const answer = t.pts.length < 3 ? "Too early to say for sure." : verdict;
  const best = m.meta.better === "higher" ? Math.max(...t.all.map((p) => p.value)) : Math.min(...t.all.map((p) => p.value));
  return {
    question,
    answer: `${answer} ${t.usedAll ? "Across everything you've logged" : "Over the last 12 weeks"}, your ${label} went ${changeSentence(m, unit, c)}.`,
    measurements: [
      { label: "Latest", value: `${formatValue(c.current, m.meta.decimals)} ${unit}` },
      { label: "Start of period", value: `${formatValue(c.baseline, m.meta.decimals)} ${unit}` },
      { label: m.meta.better === "higher" ? "Best ever" : "Best ever (lowest)", value: `${formatValue(best, m.meta.decimals)} ${unit}` },
      { label: "Data points", value: String(t.pts.length) },
    ],
    chart: { metric: m, unit, points: t.pts },
    interpretation:
      t.pts.length < 3
        ? "Two points show a direction, not a trend. A third makes it more trustworthy."
        : "This is the change in your own logs. Day-to-day variation (sleep, warm-up, surface) moves single results, so look at the overall line rather than one session.",
    limitations: [
      ...(m.id === "squat_e1rm" ? ["Estimated 1RM uses the Epley formula on sets of 10 reps or fewer; it isn't a tested max."] : []),
      ...(new Set(t.pts.map((p) => p.method).filter(Boolean)).size > 1 ? ["Some of these tests were measured in different ways, so they aren't directly comparable."] : []),
    ],
    nextStep: null,
    followUps: ["Is my gym training translating into better performance?", "What are my recent personal records?"],
  };
}

export function answerQuestion(question: string, d: TrainingData, goal: AthleticGoalId): CoachAnswer {
  const intent = matchIntent(question);
  switch (intent) {
    case "strength":
      return metricAnswer(question, d, metric("squat_e1rm"), { better: "Yes.", worse: "Not right now.", same: "Holding steady." });
    case "sprint":
      return metricAnswer(question, d, metric("sprint_20m"), { better: "Yes, they've got faster.", worse: "Not recently; they've got slower.", same: "They've held steady." });
    case "jump":
      return metricAnswer(question, d, metric("vertical_jump"), { better: "Yes, it's gone up.", worse: "Not recently; it's come down.", same: "It's held steady." });
    case "conditioning":
      return metricAnswer(question, d, metric("conditioning_load"), {
        better: "Your conditioning workload has gone up.",
        worse: "Your conditioning workload has gone down.",
        same: "Your conditioning workload has held steady.",
      });
    case "translation": {
      const def = GOAL_DEFAULTS[goal];
      const tm = metric(def.training);
      const pm = metric(def.performance);
      const to = periodEnd(d.today);
      const from = to - 12 * 7 * DAY;
      const pPts = inWindow(pm.series(d), from, to);
      const insight = compareTrainingAndPerformance(inWindow(tm.series(d), from, to), pPts, metaFor(tm, d), metaFor(pm, d));
      return {
        question,
        answer: insight.summary,
        measurements: [
          ...(insight.training ? [{ label: tm.meta.label, value: changeSentence(tm, metaFor(tm, d).unit, insight.training) }] : []),
          ...(insight.performance ? [{ label: pm.meta.label, value: changeSentence(pm, metaFor(pm, d).unit, insight.performance) }] : []),
        ],
        chart: pPts.length ? { metric: pm, unit: metaFor(pm, d).unit, points: pPts } : null,
        interpretation:
          insight.relationship === "moved_together"
            ? "Your training and your test results moved in the direction you want at the same time. That's encouraging, and it's consistent with the training helping, but your own data can't prove it."
            : null,
        limitations: insight.limitations,
        nextStep: insight.nextStep,
        followUps: ["What should I measure next?", "Have my sprint times improved?"],
      };
    }
    case "records": {
      const prs = new Map<string, { name: string; e1rm: number; reps: number; kg: number; date: string }>();
      for (const w of d.workouts)
        for (const s of w.sets) {
          const e = estimateOneRepMax(s.loadKg, s.reps);
          if (e !== null && (!prs.has(s.exerciseId) || e > prs.get(s.exerciseId)!.e1rm))
            prs.set(s.exerciseId, { name: s.exerciseName, e1rm: e, reps: s.reps, kg: s.loadKg, date: w.workoutDate });
        }
      const lifts = [...prs.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
      const sprints = metric("sprint_20m").series(d);
      const jumps = metric("vertical_jump").series(d);
      const kg = (v: number) => `${formatValue(fromKg(v, d.weightUnit), 1)} ${d.weightUnit}`;
      const measurements = [
        ...lifts.map((l) => ({ label: `${l.name} (${shortDate(l.date)})`, value: `${l.reps} × ${kg(l.kg)}, est. 1RM ${kg(l.e1rm)}` })),
        ...(sprints.length ? [{ label: "Fastest 20 m sprint", value: (() => { const p = sprints.reduce((a, b) => (b.value < a.value ? b : a)); return `${formatValue(p.value, 2)} s (${shortDate(p.date)})`; })() }] : []),
        ...(jumps.length ? [{ label: "Highest vertical jump", value: (() => { const p = jumps.reduce((a, b) => (b.value > a.value ? b : a)); return `${formatValue(round(p.value, 1), 1)} ${metaFor(metric("vertical_jump"), d).unit} (${shortDate(p.date)})`; })() }] : []),
      ];
      return {
        question,
        answer: measurements.length ? "Here are your bests from your logs, most recent lifts first." : "You haven't logged anything I can rank yet.",
        measurements,
        chart: null,
        interpretation: null,
        limitations: lifts.length ? ["Lift records rank by estimated 1RM (Epley, sets of 10 reps or fewer), so a heavy triple can beat a lighter single."] : [],
        nextStep: null,
        followUps: ["Am I getting stronger?", "Have my sprint times improved?"],
      };
    }
    case "next": {
      const last = (id: string) => metric(id).series(d).at(-1);
      const days = (p: Point | undefined) => (p ? Math.round((periodEnd(d.today) - DAY - p.t) / DAY) : null);
      const s = days(last("sprint_20m"));
      const j = days(last("vertical_jump"));
      const due = [
        { name: "20 m sprint", days: s },
        { name: "vertical jump", days: j },
      ].sort((a, b) => (b.days ?? 1e9) - (a.days ?? 1e9))[0]!;
      return {
        question,
        answer:
          due.days === null
            ? `Start with a ${due.name} test: you haven't logged one yet, and it gives the explorer something to compare against.`
            : `Your ${due.name} is the most overdue: your last test was ${due.days} days ago. Retest it, measured the same way as before.`,
        measurements: [
          { label: "Last 20 m sprint", value: s === null ? "Never" : `${s} days ago` },
          { label: "Last vertical jump", value: j === null ? "Never" : `${j} days ago` },
        ],
        chart: null,
        interpretation: "Testing every 3–4 weeks, the same way each time, gives enough points to see a trend without testing so often that day-to-day noise dominates.",
        limitations: [],
        nextStep: null,
        followUps: ["Is my gym training translating into better performance?"],
      };
    }
    default:
      return {
        question,
        answer:
          "I can only answer questions I can calculate from your logs so far: strength, sprints, jumps, conditioning, records, and how your training lines up with your tests.",
        measurements: [],
        chart: null,
        interpretation: null,
        limitations: [],
        nextStep: null,
        followUps: [...SUGGESTED_QUESTIONS.slice(0, 3)],
      };
  }
}
