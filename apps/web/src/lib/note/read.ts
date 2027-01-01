import { toKg, type ExerciseDto, type WeightUnit, type WorkoutDto } from "@plyntiq/shared";
import { BODY_WEIGHT, exerciseNames, HAND_HELD, plain, wordsIn, type ExerciseNames, type Found, type Word } from "./names";
import { NUMBER_WORDS, readSets, UNIT_WORDS, withoutRest, type Order, type ReadSet, type ReadSets } from "./sets";

/**
 * Turns a quick note into exercises and sets with fixed rules, on the phone:
 * nothing is sent anywhere, and it works with no signal (docs/quick-notes.md).
 *
 * It never fills in a number the note doesn't have. What's missing or unclear
 * comes back as a question (`nextQuestion`), and what it can't use comes back
 * in `left`, so nothing the athlete wrote disappears quietly.
 */
export interface NoteRead {
  exercises: NoteExercise[];
  left: LeftLine[];
  /** Words that aren't sets, for the workout's own note. */
  remarks: string;
  yesterday: boolean;
}

export interface NoteExercise {
  /** null while we don't know the name. */
  exercise: ExerciseDto | null;
  /** The name as written, when it isn't one we know. */
  heard: string;
  near: ExerciseDto[];
  /** The athlete's own words. */
  line: string;
  sets: ReadSet[];
  unit: WeightUnit;
  /** Whether the note says kg or lb, the athlete told us since, or it is their usual unit. */
  unitFrom: "note" | "answer" | null;
  counted: boolean;
  order: Order | null;
  percent: boolean;
  /** Something that was written, but looks wrong next to last time. */
  doubt: "unit" | "load" | null;
}

export interface LeftLine {
  line: string;
  why: "cardio" | "timed" | "warm-up" | "no exercise" | "mixed units";
}

export interface NoteContext {
  exercises: readonly ExerciseDto[];
  /** Newest first. */
  recent: readonly WorkoutDto[];
  unit: WeightUnit;
}

/* ---------- lines ---------- */

/** Words that can stand next to an exercise without making it a different one. */
const FILLER = new Set(
  ("a and any at between break did do easy finally finished for from got heavy hit light my new next of off on or plus pause paused pb pr rest rested same some started strict superset then the to today tonight top total " +
    "also bb day each ea felt first gym it kg last lb lift lift per rep s session set ss thi up w was with work worked working workout wu x yesterday").split(" "),
);
const NOT_A_NAME = /^(?:x|bwx?|bar(?:bell)?|bodyweight|body|weight|rpe|rir|kgs?|lbs?|amrap|max|failure|by|reps?|sets?)$/i;

const WARM_UP = /^\s*(?:w\/?u|warm\s?-?up)\b|\bwarm\s?-?ups?\b/i;
const DISTANCE = /(?<![\d.])\d+(?:\.\d+)?\s?(?:km|k|m|mi|miles?|metres?|meters?|yds?|yards?|cals?)\b/i;
const CLOCK = /\b\d+:\d\d\b/;
const CARDIO_WORD = /\b(?:jog|run|ran|bike|erg|row|rowing|sprints?|intervals?|swim|conditioning|shuttles?)\b/i;
const MINUTES = /\b\d+\s?(?:mins?|minutes?|hrs?|hours?)\b/i;
const TIMED = /(?<![\d.])\d+\s?(?:s|secs?|seconds?|mins?|minutes?)\b/i;
const LOOKS_LIKE_SETS = new RegExp(`\\d\\s*[x×*]\\s*[\\d?abm]|\\bsets?\\b|\\breps?\\b|\\d\\s*${UNIT_WORDS}(?![a-z])`, "i");
const JOINT = /(,\s*|\s+and\s+|\s+\+\s+|\s\/\s)/i;
const JOINT_AT_END = new RegExp(`${JOINT.source}$`, "i");
const SOME_SETS = /\d\s*(?:x|sets?(?:\s*(?:of|x))?)\s*\d/i;
const LIST_MARK = /^\s*(?:[a-d]\d?[.):]|[a-d]\d|\d{1,2}[.)]|[-•*])\s+/i; // "A1.", "2)", "-"
const GOES_ON = /^\s*(?:bw|x\s?\d|kgs?\b|lbs?\b|rpe|each|reps?\b|sets?\b)/i;

/** "at 12:30" says when, not how far or how long. */
const isTimeOfDay = (line: string) => CLOCK.test(line) && !DISTANCE.test(line) && !CARDIO_WORD.test(line) && !/\bplank/i.test(line);
const hasDigit = (s: string) => /\d/.test(s);
/** "(95x3)" is sets; "(new shoes)" and "(8@6, 8@7)" are remarks. */
const isSets = (inBrackets: string) => /\d\s*x\s*\d/i.test(inBrackets) && !/@|[a-wyz]{3}/i.test(inBrackets.replace(/kgs?|lbs?|reps?/gi, ""));

/** Takes "(…)", " - felt heavy" and "!!!" off a line. "3(105x5)" is written out as 105x5x3. */
function liftRemarks(line: string, remarks: string[]): string {
  const keep = (words: string) => {
    if (words.trim()) remarks.push(words.trim());
  };
  return line
    .replace(/(\d+)\s*\(\s*([\d.]+\s*(?:kg|lbs?)?\s*x\s*\d+)\s*\)/gi, "$2x$1")
    .replace(/\(([^)]*)\)/g, (_, inside: string) => {
      if (isSets(inside)) return ` ${inside} `;
      keep(inside);
      return "";
    })
    .replace(/(\d.*?)(\s-+\s+(?!bar|bw|body)[a-z].*|\*+\s*[a-z].*|!{2,}.*)$/i, (all, before: string, after: string) => {
      if (/\dx?\s*x\s*\d/i.test(after)) return all;
      keep(after.replace(/^[\s*!-]+/, ""));
      return before;
    });
}

/** A comma or "and" starts a new exercise when a name follows it, not when more numbers do. */
function splitAtJoints(line: string, names: ExerciseNames): string[] {
  const out: string[] = [];
  let part = "";
  line.split(JOINT).forEach((piece, i) => {
    const isJoint = i % 2 === 1;
    const startsNew =
      !isJoint &&
      part !== "" &&
      ((hasDigit(part) && !GOES_ON.test(piece) && /^\s*[a-z]/i.test(piece)) || (/^\s*\d/.test(piece) && names.find(piece).length > 0 && names.find(part).length > 0));
    if (startsNew) {
      out.push(part.replace(JOINT_AT_END, ""));
      part = piece;
    } else part += piece;
  });
  return [...out, part];
}

/** "bench 3x5 70 rdl 3x8 80" is two exercises, and so is "3x5 squat 3x8 bench". */
function splitAtNames(line: string, names: ExerciseNames): string[] {
  const found = names.find(line);
  if (found.length < 2) return [line];
  const between = found.slice(1).map((f, i) => hasDigit(line.slice(found[i]!.end, f.start)));
  const namesComeLast = hasDigit(line.slice(0, found[0]!.start)) && between.every(Boolean);
  const cuts = found.slice(1).flatMap((f, i) => (between[i] ? [namesComeLast ? found[i]!.end : f.start] : []));
  return [0, ...cuts].map((c, i) => line.slice(c, cuts[i]));
}

/** "leg extensions 3x15 45 leg curls 3x15 40": other words between two lots of sets start a new exercise. */
function splitAtWords(line: string): string[] {
  const nameComesLast = /^\s*\d/.test(line);
  const words = tellingWords(line);
  const cuts = words.flatMap((w, i) => {
    const cut = nameComesLast ? w.end : w.start;
    const next = words[nameComesLast ? i + 1 : i - 1];
    const between = next && line.slice(Math.min(w.end, next.end), Math.max(w.start, next.start));
    // Only at the edge of a name, not inside it.
    if (between !== undefined && !hasDigit(between)) return [];
    return SOME_SETS.test(line.slice(0, cut)) && SOME_SETS.test(line.slice(cut)) ? [cut] : [];
  });
  return [0, ...cuts].map((c, i) => line.slice(c, cuts[i]));
}

function splitNote(text: string, names: ExerciseNames, remarks: string[]): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => liftRemarks(line.replace(LIST_MARK, ""), remarks))
    .flatMap((line) => line.split(/;|\.\s+(?=[A-Za-z])|\bthen\b|\bsuper\s?set(?:ted)?\b|\bss\b/i))
    .flatMap((line) => splitAtJoints(line, names))
    .flatMap((line) => splitAtNames(line, names))
    .flatMap(splitAtWords)
    .map((line) =>
      line
        .trim()
        .replace(LIST_MARK, "")
        .replace(/^(?:today|yesterday|tonight)\s*[:,-]?\s*/i, "")
        .replace(/[,\s]+$/, ""),
    )
    .map((line) => {
      // "Leg day: squat 3x5"
      const m = /^([^\d:]+):\s*(.*)$/.exec(line);
      if (!m || names.find(m[1]!).length || !names.find(m[2]!).length) return line;
      remarks.push(m[1]!.trim());
      return m[2]!;
    })
    .map((line) => (isTimeOfDay(line) && names.find(line).length ? line.replace(/(?:\bat\s+)?\b\d+:\d\d\s*(?:am|pm)?\b/gi, "").trim() : line))
    .filter((line) => /[a-z0-9]/i.test(line));
}

/** Same length as the text, so positions still match. */
const blank = (text: string, pattern: RegExp) => text.replace(pattern, (m) => " ".repeat(m.length));

/** Words that are neither numbers, units nor filler, so they may be part of a name. */
function tellingWords(text: string): Word[] {
  const bare = blank(blank(blank(text, /\bback[\s-]?offs?\b/gi), new RegExp(`(?<=\\d)\\s*${UNIT_WORDS}(?![a-wyz])`, "gi")), /(?<=\d)['’]?s\b/g);
  return wordsIn(bare).filter((w) => {
    const eachSide = /^(?:legs?|arm|sides?)$/i.test(w.text) && /(?:each|per|a|ea|\/)\s*$/i.test(text.slice(0, w.start));
    return !eachSide && !FILLER.has(plain(w.text)) && !NOT_A_NAME.test(w.text) && !(w.text.toLowerCase() in NUMBER_WORDS);
  });
}

/* ---------- the whole note ---------- */

export function readNote(text: string, context: NoteContext): NoteRead {
  const names = exerciseNames(context.exercises);
  const remarks: string[] = [];
  const left: LeftLine[] = [];
  const exercises: NoteExercise[] = [];
  const lines = splitNote(text, names, remarks);
  /** The last exercise, and what it can still take from lines that hold only numbers. */
  let open: { exercise: NoteExercise; takes: "sets" | "reps" | "more" } | null = null;

  for (const line of lines) {
    const hit = names.find(line)[0];
    // One space where the name was: words after it sit at `hit.start` and later.
    let around = hit ? `${line.slice(0, hit.start)} ${line.slice(hit.end)}` : line;
    // "squat 3x5 100k" is kg; "rowed 5k" isn't.
    if (hit && SOME_SETS.test(around)) around = around.replace(/(?<![\d.])((?:[2-9]\d|\d{3})(?:\.\d+)?)\s?k\b/gi, "$1kg");
    const dumbbells = /\b(?:dbs?|dumbbells?|dumbells?|kbs?)\b/i.test(line) || (hit !== undefined && HAND_HELD.has(hit.exercise.id));
    const looksLikeSets = LOOKS_LIKE_SETS.test(around);
    const read = readSets(around, { dumbbells });

    const why = unusable(line, around, hit, { dumbbells, looksLikeSets, read });
    if (why === "remark") remarks.push(line);
    else if (why) left.push({ line, why });
    if (why) continue;

    const others = tellingWords(around);
    const firstNumber = line.search(/\d/);
    const leading = others.filter((w) => w.start < firstNumber);

    if (!hit && read.any && !leading.length && !(others.length && looksLikeSets)) {
      // Only numbers: more sets for the exercise above.
      if (!open || !read.sets.length) left.push({ line, why: "no exercise" });
      else if (read.unit && open.exercise.unitFrom && read.unit !== open.exercise.unit) left.push({ line, why: "mixed units" });
      else open.takes = goOn(open.exercise, open.takes, line, read);
      continue;
    }

    const extra = hit ? partOfName(around, hit, others) : [];
    const isSentence = others.length > 4 && !looksLikeSets;
    if (hit && !isSentence && (read.any || lines.length > 1 || line.length < 40)) {
      // "Close grip bench" may not be a bench press, so ask.
      const heard = extra.length ? nameWith(line, hit, extra) : "";
      const near = heard ? [...new Set([hit.exercise, ...names.near(heard)])].slice(0, 3) : [];
      const exercise = newExercise(heard ? null : hit.exercise, heard, near, line, read, context.unit);
      exercises.push(exercise);
      open = { exercise, takes: read.any ? "more" : "sets" };
      if (!heard) remarks.push(...tail(withoutRest(line.slice(hit.end))));
      remarks.push(...read.aside);
    } else if (looksLikeSets && read.sets.length && others.length) {
      const name = leading.length ? leading : others;
      const start = name[0]!.start;
      const heard = (/\b(?:barbell|bb)\s*$/i.exec(line.slice(0, start))?.[0] ?? "") + line.slice(start, name.at(-1)!.end);
      const exercise = newExercise(null, heard, names.near(heard), line, read, context.unit);
      exercises.push(exercise);
      open = { exercise, takes: "more" };
      remarks.push(...read.aside);
    } else remarks.push(line);
  }

  onlyWrittenNumbers(text, exercises);
  return {
    exercises: exercises.map((e) => check(e, exercises, context)),
    left,
    remarks: [...new Set(remarks)].join(". "),
    yesterday: /\byesterday\b/i.test(text),
  };
}

/** Why a line can't become sets, or null when it may. */
function unusable(line: string, around: string, hit: Found | undefined, { dumbbells, looksLikeSets, read }: { dumbbells: boolean; looksLikeSets: boolean; read: ReadSets }): LeftLine["why"] | "remark" | null {
  if (WARM_UP.test(line) && (hasDigit(line) || !hit)) return "warm-up";
  if (/\bplank/i.test(line) && CLOCK.test(line)) return "timed";
  if (DISTANCE.test(around) || CLOCK.test(around)) return isTimeOfDay(line) ? "remark" : "cardio";
  if (!hit && !looksLikeSets && hasDigit(line) && (CARDIO_WORD.test(line) || MINUTES.test(line))) return "cardio";
  if (read.mixedUnits) return "mixed units";
  if ((!dumbbells || hit?.exercise.id === "plank") && TIMED.test(withoutRest(around))) return "timed";
  return null;
}

/** The words that touch the name with no number in between: "close grip" bench, incline "db press". */
function partOfName(around: string, hit: Found, others: Word[]): Word[] {
  const touching = others.filter((w) =>
    w.start < hit.start ? !hasDigit(around.slice(w.start, hit.start)) : !/[\d,:.]/.test(around.slice(hit.start, w.end)) && hasDigit(around.slice(w.end)),
  );
  return touching.length < 4 ? touching : [];
}

function nameWith(line: string, hit: Found, extra: Word[]): string {
  const last = extra.at(-1)!;
  const end = last.start < hit.start ? hit.end : line.toLowerCase().indexOf(last.text.toLowerCase(), hit.end) + last.text.length;
  return line.slice(Math.min(hit.start, extra[0]!.start), end).trim();
}

/** Words at the end of a line, like "felt heavy". */
const tail = (text: string) => {
  const words = /[a-z’' ,]{6,}$/i.exec(text)?.[0].trim();
  return words && tellingWords(words).length ? [words] : [];
};

function newExercise(exercise: ExerciseDto | null, heard: string, near: ExerciseDto[], line: string, read: ReadSets, unit: WeightUnit): NoteExercise {
  const { sets, counted, order, percent } = read;
  return {
    exercise, heard, near, line, percent, order,
    sets: sets.length ? sets : [{ reps: null, load: null, rpe: null }],
    counted: counted && sets.length > 0,
    unit: read.unit ?? unit,
    unitFrom: read.unit && "note",
    doubt: null,
  };
}

/** Adds a line of numbers to the exercise above it. A bare number is reps when no weight was given. */
function goOn(e: NoteExercise, takes: "sets" | "reps" | "more", line: string, read: ReadSets): "reps" | "more" {
  const bare = takes !== "more" && /^\s*\d{1,2}\s*$/.test(line);
  const sets = bare ? [{ reps: Number(line), load: null, rpe: null }] : read.sets;
  if (takes === "sets") {
    e.sets = [];
    e.counted = bare || read.counted;
    e.order = read.order;
  }
  e.sets = [...e.sets, ...sets];
  e.line += `, ${line}`;
  if (read.unit) {
    e.unit = read.unit;
    e.unitFrom = "note";
  }
  return bare ? "reps" : "more";
}

/** A last guard on the rules above: a number that isn't in the note becomes a question. */
export function onlyWrittenNumbers(text: string, exercises: NoteExercise[]) {
  const written = new Set([...text.matchAll(/\d+(?:[.,]\d+)?/g)].flatMap(([n]) => [n.replace(",", "."), ...n.split(/[.,]/)]).map(Number));
  // "100x5,5": 5,5 is two numbers as well as one with a comma.
  for (const [word, n] of Object.entries(NUMBER_WORDS)) if (new RegExp(`\\b${word}\\b`, "i").test(text)) written.add(n);
  for (const set of exercises.flatMap((e) => e.sets)) {
    if (set.load && !written.has(set.load)) set.load = null;
    if (set.reps && !written.has(set.reps)) set.reps = null;
  }
}

/* ---------- doubts and questions ---------- */

/** The sets of the last workout that had this exercise. */
export const lastTime = (exerciseId: string, recent: readonly WorkoutDto[]) =>
  recent.find((w) => w.sets.some((s) => s.exerciseId === exerciseId))?.sets.filter((s) => s.exerciseId === exerciseId) ?? [];

/** Body weight for moves that use it, and a doubt about a weight that is far from last time's. */
export function check(e: NoteExercise, all: readonly NoteExercise[], { recent, unit }: NoteContext): NoteExercise {
  if (!e.exercise) return { ...e, doubt: null };
  const sets = BODY_WEIGHT.has(e.exercise.id) && !e.percent ? e.sets.map((s) => ({ ...s, load: s.load ?? 0 })) : e.sets;
  const top = Math.max(0, ...sets.map((s) => s.load ?? 0));
  const before = Math.max(0, ...lastTime(e.exercise.id, recent).map((s) => toKg(s.loadValue, s.loadUnit)));
  let doubt: NoteExercise["doubt"] = null;
  if (top > 0) {
    const other = unit === "kg" ? "lb" : "kg";
    const [asWritten, swapped] = [toKg(top, e.unit), toKg(top, other)];
    const farOff = unit === "kg" ? asWritten > before * 1.6 : asWritten < before / 1.6;
    if (!e.unitFrom && (all.some((o) => o.unitFrom === "note" && o.unit === other) || (before > 0 && farOff && swapped > before * 0.6 && swapped < before * 1.5))) doubt = "unit";
    else if (before > 0 && asWritten > before * 2) doubt = "load";
  }
  return { ...e, sets, doubt };
}

export type Asked = "exercise" | "order" | "sets" | "reps" | "load" | "unit" | "check load";

/** The one thing still unclear about an exercise. */
export function unclear(e: NoteExercise): Asked | null {
  if (!e.exercise) return "exercise";
  if (e.order) return "order";
  if (!e.counted) return "sets";
  if (e.sets.some((s) => s.reps === null)) return "reps";
  if (e.sets.some((s) => s.load === null)) return "load";
  return e.doubt && (e.doubt === "unit" ? "unit" : "check load");
}

export const openQuestions = (read: NoteRead) => read.exercises.flatMap((e, at) => (unclear(e) ? [{ at, asked: unclear(e)! }] : []));

export type Answer =
  | { exercise: ExerciseDto }
  /** Which way round "15x5" was meant. */
  | { sets: number; reps: number; load?: number | null }
  | { reps: number }
  | { load: number; unit: WeightUnit; every?: boolean }
  | { unit: WeightUnit }
  | "load is right"
  | "leave out";

/** The note with one question answered. Whatever that makes unclear next is asked next. */
export function answer(read: NoteRead, at: number, said: Answer, context: NoteContext): NoteRead {
  const change = (part: (e: NoteExercise) => Partial<NoteExercise>, only = (i: number) => i === at): NoteRead => {
    const next = read.exercises.map((e, i) => (only(i) ? { ...e, ...part(e) } : e));
    return { ...read, exercises: next.map((e, i) => (only(i) ? check(e, next, context) : e)) };
  };
  if (said === "leave out") return { ...read, exercises: read.exercises.filter((_, i) => i !== at) };
  if (said === "load is right") return { ...read, exercises: read.exercises.map((e, i) => (i === at ? { ...e, doubt: null } : e)) };
  if ("exercise" in said) return change(() => ({ exercise: said.exercise }));
  if ("sets" in said)
    return change((e) => {
      const { load, rpe } = e.sets[0]!;
      return { order: null, counted: true, unitFrom: said.load == null ? e.unitFrom : (e.unitFrom ?? "answer"), sets: Array.from({ length: said.sets }, () => ({ reps: said.reps, load: said.load === undefined ? load : said.load, rpe })) };
    });
  if ("reps" in said) return change((e) => ({ sets: e.sets.map((s) => ({ ...s, reps: s.reps ?? said.reps })) }));
  // The answer to "kg or lb?" holds for every weight in the note that had no unit.
  if (!("load" in said)) return change(() => ({ unit: said.unit, unitFrom: "answer" as const }), (i) => read.exercises[i]!.doubt === "unit");
  const typed = change((e) => ({ percent: false, unit: said.unit, unitFrom: "answer" as const, sets: e.sets.map((s) => ({ ...s, load: said.every ? said.load : (s.load ?? said.load) })) }));
  // They just told us the weight, so it isn't questioned again.
  return { ...typed, exercises: typed.exercises.map((e, i) => (i === at ? { ...e, doubt: null } : e)) };
}
