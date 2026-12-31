import { EXERCISES as CATALOG, type ExerciseDto } from "@plyntiq/shared";
import { BODY_WEIGHT } from "../src/lib/note/names";
import { check, onlyWrittenNumbers, readNote, type NoteContext, type NoteExercise } from "../src/lib/note/read";
import { MOST_SETS } from "../src/lib/note/sets";
import { REPS_MAX } from "../src/lib/workout-draft";
import type { Reading } from "./score";

const EXERCISES: ExerciseDto[] = CATALOG.map((e) => ({ ...e, isCustom: false }));
const CONTEXT: NoteContext = { exercises: EXERCISES, recent: [], unit: "kg" };

export interface Call {
  /** After /accounts/{id}/ai/. */
  path: string;
  body: Record<string, unknown>;
  /** Settings a model may not take. Dropped after a 400, and the call is made once more. */
  extras?: Record<string, unknown>;
}

export interface Model {
  name: string;
  /** Neurons per million tokens, from Cloudflare's pricing page on 2026-12-31. */
  neurons: { in: number; out: number };
  /** Tokens a reply may take, for the estimate. */
  reply: number;
  call(note: string): Call;
  /** null when the reply can't be read. */
  read(note: string, reply: unknown): Reading | null;
}

/* ---------- models that write text ---------- */

const RULES = `You read one line from a strength training log. Reply with JSON only, no other words:
{"exercise": string or null, "sets": [{"count": number or null, "reps": number or null, "weight": number or null}], "unit": "kg" or "lb" or null}

- "exercise" is the name from the list below that means the same movement. Use null if the list doesn't have it. A variation that the list doesn't name is not the same movement.
- "sets" are in the order they were done. Join sets in a row that are the same.
- In a×b with no weight near it, a is sets and b is reps. In a×b×c with the weight first, it is weight×reps×sets.
- "weight" is the weight written for those sets. Use 0 for body weight, and the added weight when some was added to it.
- Never guess. If a number isn't in the line, use null.
- RPE, percentages, rest, plans and comments are not sets.

Exercises: ${CATALOG.map((e) => e.name).join("; ")}`;

/** Made up for the prompt. None of the test lines may be here. */
export const EXAMPLES: [note: string, reply: string][] = [
  ["Front squats 90x3x4, 95x2 felt slow", '{"exercise":"Front squat","sets":[{"count":4,"reps":3,"weight":90},{"count":1,"reps":2,"weight":95}],"unit":null}'],
  ["cable crunch 3x15", '{"exercise":null,"sets":[{"count":3,"reps":15,"weight":null}],"unit":null}'],
  ["dips 10, 9, 9", '{"exercise":"Dip","sets":[{"count":1,"reps":10,"weight":0},{"count":2,"reps":9,"weight":0}],"unit":null}'],
  ["hip thrust 225lbs", '{"exercise":"Hip thrust","sets":[{"count":null,"reps":null,"weight":225}],"unit":"lb"}'],
];

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/** The text of a chat reply, in either of the shapes Workers AI answers with. */
function textOf(reply: unknown): string | null {
  const r = isObject(reply) && isObject(reply.result) ? reply.result : reply;
  if (!isObject(r)) return null;
  const choice: unknown = Array.isArray(r.choices) ? r.choices[0] : null;
  const text = isObject(choice) && isObject(choice.message) ? choice.message.content : r.response;
  return typeof text === "string" ? text : isObject(text) ? JSON.stringify(text) : null;
}

/** The last {...} in a reply that may think out loud or wrap it in a code block. */
function jsonIn(text: string): Record<string, unknown> | null {
  const answer = text.replace(/<(think|thought)>[\s\S]*?<\/\1>/g, "");
  const end = answer.lastIndexOf("}");
  for (let start = answer.indexOf("{"); start >= 0 && start < end; start = answer.indexOf("{", start + 1)) {
    try {
      const found: unknown = JSON.parse(answer.slice(start, end + 1));
      return isObject(found) && "sets" in found ? found : null;
    } catch {
      // Not the start of the object: try the next brace.
    }
  }
  return null;
}

const numberOf = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : null);
const wholeUpTo = (x: unknown, most: number) => (typeof x === "number" && Number.isInteger(x) && x >= 1 && x <= most ? x : null);

function readChat(note: string, reply: unknown): Reading | null {
  const said = jsonIn(textOf(reply) ?? "");
  if (!said || !Array.isArray(said.sets)) return null;
  const exercise = EXERCISES.find((e) => typeof said.exercise === "string" && e.name.toLowerCase() === said.exercise.trim().toLowerCase()) ?? null;
  const groups = said.sets.filter(isObject).map((g) => ({ count: wholeUpTo(g.count, MOST_SETS), reps: wholeUpTo(g.reps, REPS_MAX), load: numberOf(g.weight) }));
  return guarded(note, {
    exercise,
    unit: said.unit === "lb" || said.unit === "kg" ? said.unit : null,
    counted: groups.length > 0 && groups.every((g) => g.count !== null),
    sets: groups.flatMap(({ count, reps, load }) => Array.from({ length: count ?? 1 }, () => ({ reps, load }))),
  });
}

const chat = (name: string, neurons: Model["neurons"], reply: number, extras: Record<string, unknown>): Model => ({
  name,
  neurons,
  reply,
  call: (note) => ({
    path: "v1/chat/completions",
    body: {
      model: name,
      messages: [
        { role: "system", content: RULES },
        ...EXAMPLES.flatMap(([said, answer]) => [{ role: "user", content: said }, { role: "assistant", content: answer }]),
        { role: "user", content: note },
      ],
      temperature: 0,
      max_completion_tokens: 1200,
    },
    extras,
  }),
  read: readChat,
});

/* ---------- Clairic, which only fills in fields ---------- */

const SLOTS = 12;
const slots = Array.from({ length: SLOTS }, (_, i) => i + 1);

const FIELDS = {
  exercise: { type: "text", instructions: "The name of the exercise, as written, without numbers or comments." },
  unit: { type: "text", instructions: "The unit written after a weight: kg, kgs, lb or lbs." },
  sets: { type: "number", decimals: 0, instructions: "How many sets were done in total. '5x5 100' is 5 sets. '100x5x3' is 3 sets. '60x5, 80x5' is 2 sets. RPE, percentages and comments are not sets." },
  ...Object.fromEntries(
    slots.flatMap((n) => [
      [`set_${n}_reps`, { type: "number", decimals: 0, instructions: `Reps done in set number ${n}. No value if there were fewer sets or it isn't written.` }],
      [`set_${n}_weight`, { type: "number", decimals: 2, instructions: `Weight used in set number ${n}, 0 for body weight. No value if there were fewer sets or it isn't written.` }],
    ]),
  ),
};

function readFields(note: string, reply: unknown): Reading | null {
  const r = isObject(reply) && isObject(reply.result) ? reply.result : reply;
  if (!isObject(r) || !isObject(r.answers)) return null;
  const answers = r.answers;
  const value = (field: string) => {
    const a = answers[field];
    return isObject(a) ? a.value : undefined;
  };
  // The name comes back as written, so the rules look it up.
  const name = value("exercise");
  const exercise = typeof name === "string" ? (readNote(`${name} 1x1`, CONTEXT).exercises[0]?.exercise ?? null) : null;
  const unit = value("unit");
  const total = wholeUpTo(value("sets"), SLOTS);
  const all = slots.map((n) => ({ reps: wholeUpTo(value(`set_${n}_reps`), REPS_MAX), load: numberOf(value(`set_${n}_weight`)) }));
  const filled = all.findLastIndex((s) => s.reps !== null) + 1;
  return guarded(note, {
    exercise,
    unit: typeof unit !== "string" ? null : /^\s*(?:lb|pound|#)/i.test(unit) ? "lb" : /^\s*k/i.test(unit) ? "kg" : null,
    // A number of sets that its own list doesn't bear out isn't known.
    counted: total !== null && filled <= total,
    sets: all.slice(0, total ?? Math.max(1, filled)),
  });
}

const clairic: Model = {
  name: "@cf/cloudflare/clairic",
  neurons: { in: 21818, out: 0 },
  reply: 0,
  call: (note) => ({ path: "run/@cf/cloudflare/clairic", body: { model: "@cf/cloudflare/clairic", state: note, fields: FIELDS } }),
  read: readFields,
};

/* ---------- the app's own guards ---------- */

interface Said {
  exercise: ExerciseDto | null;
  unit: "kg" | "lb" | null;
  counted: boolean;
  sets: { reps: number | null; load: number | null }[];
}

/** What the app would make of an answer: a number or unit that isn't in the note is taken out and asked for. */
function guarded(note: string, { exercise, unit, counted, sets }: Said): Reading {
  const said = { kg: /\d\s*k(?:g|ilo)?s?\b/i, lb: /\d\s*(?:lbs?|pounds?|#)/i };
  const written = unit && said[unit].test(note) ? unit : null;
  const noLoad = /\bbw\b|body\s?weight/i.test(note) || (exercise !== null && BODY_WEIGHT.has(exercise.id));
  const read: NoteExercise = {
    exercise,
    heard: exercise ? "" : note,
    near: [],
    line: note,
    sets: (sets.length ? sets : [{ reps: null, load: null }]).slice(0, MOST_SETS).map((s) => ({ reps: s.reps, load: s.load === 0 && !noLoad ? null : s.load, rpe: null })),
    unit: written ?? CONTEXT.unit,
    unitFrom: written && "note",
    counted: counted && sets.length > 0 && sets.length <= MOST_SETS,
    order: null,
    percent: false,
    doubt: null,
  };
  onlyWrittenNumbers(note, [read]);
  const checked = check(read, [read], CONTEXT);
  return { exercise: checked.exercise?.name ?? null, sets: checked.sets.map(({ reps, load }) => ({ reps, load })), counted: checked.counted, unit: checked.unit };
}

/** On the free daily allowance on 2026-12-31: none is on Cloudflare's list of models that need a paid plan. */
export const MODELS: Model[] = [
  chat("@cf/google/gemma-4-26b-a4b-it", { in: 9091, out: 27273 }, 120, { chat_template_kwargs: { enable_thinking: false } }),
  clairic,
  chat("@cf/openai/gpt-oss-20b", { in: 18182, out: 27273 }, 350, { reasoning_effort: "low" }),
];
