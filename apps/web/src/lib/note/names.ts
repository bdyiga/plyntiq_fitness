import type { ExerciseDto } from "@plyntiq/shared";

/** What athletes write for the exercises in the catalog, by exercise ID, without plurals or hyphens. */
const SHORT_NAMES: Record<string, string> = {
  back_squat: "squat, sq, bs, bk squat, barbell squat, bb squat, high bar squat, low bar squat",
  barbell_row: "row, bb row, bent over row, bentover row, bent row, bo row, bor, pendlay row",
  bench_press: "bench, bp, flat bench, bb bench, barbell bench, barbell bench press, flat bench press",
  broad_jump: "standing long jump",
  bulgarian_split_squat: "bss, bulgarian, bulgarian squat, bulgarian split, rfess, split squat",
  calf_raise: "calf, calves, standing calf raise",
  chin_up: "chin, chinup",
  countermovement_jump: "cmj, vertical jump",
  deadlift: "dl, dead, conventional deadlift",
  dip: "bar dip",
  dumbbell_row: "db row, one arm row, single arm row, sa db row, single arm db row",
  farmers_carry: "farmer carry, farmer walk",
  front_squat: "fs, f squat",
  goblet_squat: "goblet",
  hang_clean: "hc",
  hip_thrust: "thrust, hip thruster, barbell hip thrust",
  incline_bench_press: "incline bench, incline",
  inverted_row: "bodyweight row",
  kettlebell_swing: "kb swing, swing",
  nordic_curl: "nordic, nordic curl",
  overhead_press: "ohp, oh press, press, military press, strict press, shoulder press, standing press",
  power_clean: "pc",
  pull_up: "pullup, pu",
  push_press: "pp",
  push_up: "pushup, press up, pressup",
  reverse_lunge: "rev lunge",
  romanian_deadlift: "rdl, romanian",
  safety_bar_squat: "ssb, ssb squat, safety squat",
  sled_push: "sled, prowler, prowler push",
  step_up: "stepup",
  sumo_deadlift: "sumo",
  trap_bar_deadlift: "trap bar, tbdl, trap bar dl, hex bar deadlift, hex bar",
  walking_lunge: "lunge",
};

/** Done with body weight unless the note says otherwise. */
export const BODY_WEIGHT = new Set(["box_jump", "broad_jump", "chin_up", "countermovement_jump", "depth_jump", "dip", "inverted_row", "nordic_curl", "plank", "pull_up", "push_up"]);

/** Usually held in the hands, where "30s" means a pair of 30s and not 30 seconds. */
export const HAND_HELD = new Set(["bulgarian_split_squat", "dumbbell_row", "farmers_carry", "goblet_squat", "kettlebell_swing", "reverse_lunge", "step_up", "walking_lunge"]);

const LONGEST_NAME = 5;

const singular = (word: string) => word.replace(/['’]s?$/, "").replace(/([^su])s$/, "$1");

/** "Pull-Ups" and "pull up" both become "pull up". */
export const plain = (text: string) =>
  text.toLowerCase().replace(/[-‐–]/g, " ").split(/\s+/).filter(Boolean).map(singular).join(" ");

/** Letters to add, drop, change or swap to get from one to the other; 9 when they are far apart. */
function typos(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 9;
  let beforeLast: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      let cost = Math.min(last[j]! + 1, row[j - 1]! + 1, last[j - 1]! + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cost = Math.min(cost, beforeLast[j - 2]! + 1);
      row.push(cost);
    }
    beforeLast = last;
    last = row;
  }
  return last[b.length]!;
}

/** A typo may change a long word, never a short one: "db bench" is not a misspelt "bb bench". */
function misspelt(text: string, name: string): boolean {
  if (text.length < 5 || name.length < 5 || typos(text, name) > (text.length > 8 ? 2 : 1)) return false;
  const a = text.split(" ");
  const b = name.split(" ");
  return a.length !== b.length || a.every((word, i) => word === b[i] || (word.length > 4 && b[i]!.length > 3));
}

export interface Word {
  text: string;
  start: number;
  end: number;
}

export const wordsIn = (text: string): Word[] =>
  [...text.matchAll(/[a-z][a-z'’-]*/gi)].map((m) => ({ text: m[0], start: m.index, end: m.index + m[0].length }));

export interface Found {
  exercise: ExerciseDto;
  start: number;
  end: number;
}

export interface ExerciseNames {
  /** The exercises named in a line, in order. */
  find: (text: string) => Found[];
  /** Up to 3 exercises that share a word with a name we don't know. */
  near: (heard: string) => ExerciseDto[];
}

/** Knows the catalog's names and short names, and the athlete's own exercises, whose names win. */
export function exerciseNames(exercises: readonly ExerciseDto[]): ExerciseNames {
  const known = new Map<string, ExerciseDto>();
  for (const e of [...exercises].sort((a, b) => Number(a.isCustom) - Number(b.isCustom)))
    for (const name of [e.name, ...(e.isCustom ? [] : (SHORT_NAMES[e.id]?.split(", ") ?? []))]) known.set(plain(name), e);

  function match(text: string): ExerciseDto | undefined {
    const name = plain(text.replace(/[^a-z'’\- ]/gi, " "));
    const exact = known.get(name);
    if (exact) return exact;
    for (const [other, e] of known) if (misspelt(name, other)) return e;
    return undefined;
  }

  function find(text: string): Found[] {
    const words = wordsIn(text);
    const out: Found[] = [];
    for (let i = 0; i < words.length; ) {
      const { start } = words[i]!;
      let step = 1;
      // The longest name wins: "front squat" before "squat".
      for (let n = Math.min(LONGEST_NAME, words.length - i); n > 0; n--) {
        const { end } = words[i + n - 1]!;
        const span = text.slice(start, end);
        const exercise = /\d/.test(span) ? undefined : match(span);
        if (!exercise) continue;
        out.push({ exercise, start, end });
        step = n;
        break;
      }
      i += step;
    }
    return out;
  }

  function near(heard: string): ExerciseDto[] {
    // "Leg press" shares a word with every other press and is like none of them.
    if (/^leg\b/i.test(heard)) return [];
    const words = new Set(plain(heard).split(" "));
    return exercises
      .map((e) => {
        const shared = plain(e.name).split(" ").filter((w) => words.has(w)).length;
        return { e, score: shared * 3 - typos(plain(e.name), plain(heard)) / 9 };
      })
      .filter((x) => x.score >= 1.5)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map((x) => x.e);
  }

  return { find, near };
}
