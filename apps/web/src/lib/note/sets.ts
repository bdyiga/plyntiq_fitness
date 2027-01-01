import type { WeightUnit } from "@plyntiq/shared";

/**
 * Reads the numbers of one line of a gym note: "4x5 100", "100x5x3",
 * "3 sets of 8 at 80kg", "bw 8,8,6". Fixed rules, so the same line always
 * reads the same way. What the line doesn't say stays null; nothing is guessed.
 */
export interface ReadSet {
  reps: number | null;
  load: number | null;
  rpe: number | null;
}

export interface ReadSets {
  sets: ReadSet[];
  /** null when the line doesn't say. */
  unit: WeightUnit | null;
  /** kg and lb in the same line, which we don't untangle. */
  mixedUnits: boolean;
  /** "15x5" or "10x5x3": it could be read both ways. */
  order: Order | null;
  /** False when the number of sets wasn't written. */
  counted: boolean;
  /** Written as a percentage, so there is no weight to log. */
  percent: boolean;
  /** Parts kept as words: "75%", "rest 2 min", "2 RIR". */
  aside: string[];
  /** Whether there were any numbers to read. */
  any: boolean;
}

export interface Order {
  a: number;
  b: number;
  /** Only with three numbers. */
  c?: number;
}

export const MOST_SETS = 30;
const MOST_REPS = 100;
/** Up to here the first number of "a x b" is a number of sets; above it, a weight. */
const SETS_NOT_WEIGHT = 20;

export const UNIT_WORDS = "(?:kgs?|kilos?|lbs?|pounds?|#)";
export const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20 };
const NUMBER_WORD = Object.keys(NUMBER_WORDS).join("|");
const SPAN = "\\d+(?:\\s*-\\s*\\d+)?\\s*(?:s|secs?|seconds?|mins?|minutes?)";
const REST = `(?:(?:rest(?:ed|ing)?|w/|with)?\\s*(?<![\\d.])${SPAN}\\s*(?:rest|between|break)\\b|\\brest(?:ed|ing)?\\s*:?\\s*\\d+(?:\\s*-\\s*\\d+)?\\s*(?:s|secs?|seconds?|mins?|minutes?)?\\b)`;
/** "3 min rest", which is a time but not a timed set. */
export const withoutRest = (text: string) => text.replace(new RegExp(REST, "gi"), " ");

/**
 * Different ways of writing the same thing, turned into one. The result uses
 * K, L and W after a weight (kg, lb, unit not written), "4S5" for 4 sets of 5,
 * "R8" for 8 reps, and "?" for a number of reps the line leaves open.
 */
function tidy(line: string, dumbbells: boolean) {
  let s = ` ${line.toLowerCase()} `;
  let rpe = null as number | null;
  let percent = false;
  const aside: string[] = [];
  /** Takes a remark out of the line and keeps its words. */
  const lift = (pattern: RegExp, onFound?: () => void) => {
    s = s.replace(pattern, (found: string) => {
      onFound?.();
      const words = found.replace(/^[\s\-*(]+|[\s)]+$/g, "");
      if (words) aside.push(words);
      return " ";
    });
  };
  const change = (pattern: RegExp, to: string) => {
    s = s.replace(pattern, to);
  };

  // 102,5 is a weight; 8,8,5 is three sets.
  change(/(\d\d),(5|25|75)(?=\s|k|l|$)(?!\s*,)/g, "$1.$2");
  change(/[×✕]/g, "x");
  change(/(\d)\s*\*\s*(?=\d)/g, "$1x");

  lift(/\*\s*[a-z].*$/);
  lift(new RegExp(REST, "g"));
  lift(new RegExp(`\\b(?:last|first|final|next)\\s+(?:\\d+|${NUMBER_WORD})?\\s*(?:sets?|reps?|ones?)\\b.*$`));
  lift(/\btempo\s*(?:\d(?:[-:/][\dx]){2,3}|\d{3,4}|\d{2}x\d)(?![\d.x])/g); // tempo 3-1-0
  lift(/\b5\/3\/1\b|\b531\b/, () => (percent = true));

  change(/\bbody\s?weight\b|\bbw\b/g, " bw ");
  change(/\b(?:the |empty )?bar(?:bell)?\b(?=\s*(?:x|for|$|,|\())/g, " bar ");
  s = s.replace(new RegExp(`(\\d)\\s*(${UNIT_WORDS})(?![a-wyz])`, "g"), (_, digit: string, unit: string) => `${digit}${unit.startsWith("k") ? "K" : "L"} `);

  s = s.replace(/@?\s*\brpe\s*(?:of\s*)?@?\s*(\d+(?:\.5)?)(?:\s*-\s*\d+(?:\.5)?)?|@\s*(\d+(?:\.5)?)\s*rpe/g, (_, after?: string, before?: string) => {
    rpe = asRpe(Number(after ?? before)) ?? rpe;
    return " ";
  });
  lift(/(?<![\d.])\d+(?:\.5)?\s*plates?\b/g); // "2 plates" isn't a number of kg
  lift(/(?<![\d.])\d+(?:\.\d+)?[a-wyz]\d+(?:\.\d+)?/g); // 1o0 is a slip of the thumb
  lift(/\b\d+\s*(?:-\s*\d+\s*)?rir\b|\brir\s*\d+/g);
  lift(/@?\s*\d+(?:\.\d+)?\s*%/g, () => (percent = true));

  // "db row 3x10 30s": a pair of 30s.
  if (dumbbells) change(/(\d)['’]?s\b/g, "$1");
  change(/\d+(?:st|nd|rd|th)\b/g, " ");
  s = s.replace(new RegExp(`\\b(?:${NUMBER_WORD})\\b`, "g"), (word) => String(NUMBER_WORDS[word]));

  change(/(?<![\d.])(\d+)\s*sets?\s*(?:of|x)?\s*(\d+)(?![\d.]*[KL])\s*(?:reps?)?/g, "$1S$2 ");
  change(/(\d+)\s*sets?\b/g, "$1S? ");
  change(/(?<![\d.])(\d+)\s*reps?\b/g, "R$1 ");

  // A range or "max" isn't a number of reps: 3x8-10, 3xAMRAP, 3x 80kg.
  s = s.replace(/(\d+)\s*x\s*(\d+)-(\d+)(?!\s*-)(?![\d.]*\s*[KL])/g, (same, sets: string, low: string, high: string) => (Number(high) > Number(low) && Number(high) <= 30 ? `${sets}x? ` : same));
  change(/(\d+)\s*x\s*(?:amrap|max|failure|f)\b/g, "$1x? ");
  change(/(?<!x\s*)\b(\d+)\s*x\s+(?=\d[\d.]*[KL](?!\s*x))/g, "$1x? ");

  // 315x2+2+1 is three goes at the same weight.
  s = s.replace(/(x\s*\d+)((?:\s*\+\s+\d+|\+\d+)+)(?![\d.]*[KLx])/g, (_, first: string, more: string) => first + more.replace(/\s*\+\s*/g, ","));
  s = s.replace(/\bbw\s*\+\s*(\d+(?:\.\d+)?)([KL])?/g, (_, added: string, unit?: string) => added + (unit ?? "W"));
  change(/\s\+(\d+(?:\.\d+)?)(?![\d.KLx])/g, " $1W"); // pull ups 3x8 +10
  s = s.replace(/\bbw\s*x?\d+(?:\s+x\d+)+/g, (m) => `bwx${m.match(/\d+/g)!.join(",")}`);

  change(/(?<=\dx\d+@[\d.]+[KLW]?.*)\sx(\d+)(?=@)/g, " 1x$1"); // 3x5@100 x3@110
  change(/(\d)\s*(?:x|by)\s*(?=[\d?])/g, "$1x");
  change(/([KLW])\s*(?:x|for)\s*(?=[\d?])/g, "$1x");
  change(/\b(bw|bar)\s*(?:x|for)\s*(?=\d)/g, "$1x");
  change(/(\d)\s+-+\s*(?=\d)/g, "$1 ");
  change(/(\d)\s*(?:\/|-)\s*(?=\d)/g, "$1,");
  change(/(\d[\d.]*[KLW]?)\s+for\s+(\d+)\b/g, "$1x$2");
  change(/(^|\s)x\s*(\d+)(?![\d.])/g, "$1R$2");
  change(/\b(?:each|per|ea|a)\s*(?:side|leg|arm)?\b|\/\s*(?:leg|side|arm)\b/g, " ");
  return { s, rpe, percent, aside };
}

const asRpe = (n: number) => (n >= 1 && n <= 10 && Number.isInteger(n * 2) ? n : null);

/** One "4x5" or "100x5x3" as written. */
interface Group {
  sets: number | null;
  reps: number | null;
  /** undefined: not written next to these reps, so look around it. */
  load: number | null | undefined;
  /** The weight came first, so numbers after a comma are more reps at that weight. */
  loadFirst: boolean;
  /** Reps set by set: 3x5,5,4. */
  list?: number[];
  /** Closed by "@ weight": what follows belongs to the next group. */
  closed?: boolean;
  /** 11 to 20 before the x: a number of sets, or a light weight? */
  unsure?: boolean;
  rpe?: number;
}

/** A number on its own. */
interface Loose {
  value: number;
  /** How many groups came before it. */
  after: number;
  /** It had a unit, so it is a weight. */
  heavy?: boolean;
  /** It came after "@". */
  at?: boolean;
  /** It came after a comma. */
  comma?: boolean;
  bodyWeight?: boolean;
  /** Written as "8 reps". */
  isReps?: boolean;
}

const NUM = "\\d+(?:\\.\\d+)?[KLW]?";
const TOKEN = new RegExp(
  `(?<count>\\d+)S(?<countReps>\\d+|\\?)|(?<a>bw|bar|${NUM})x(?<b>${NUM}|\\?)(?:x(?<c>${NUM}|\\?))?|\\bbw\\b|R(?<reps>\\d+)|@\\s*(?<at>${NUM})|\\+?(?<num>${NUM})|,|[a-z?!.;:&+]+`,
  "g",
);
const hasUnit = (t: string) => /[KLW]$/.test(t);
const couldBeReps = (l: Loose, most = SETS_NOT_WEIGHT + 10) => !l.heavy && !l.at && !l.bodyWeight && l.value <= most && Number.isInteger(l.value);

export function readSets(line: string, { dumbbells = false } = {}): ReadSets {
  const { s, rpe: rpeAlone, percent, aside } = tidy(line, dumbbells);
  let rpe = rpeAlone;
  let unit = null as WeightUnit | null;
  let mixedUnits = false;
  let order = null as Order | null;
  const groups: Group[] = [];
  let loose: Loose[] = [];
  let comma = false;

  const read = (t: string): number | null => {
    if (t === "?" || t === "bar") return null;
    if (t === "bw") return 0;
    const said = t.endsWith("K") ? "kg" : t.endsWith("L") ? "lb" : null;
    if (said) {
      mixedUnits ||= unit !== null && unit !== said;
      unit = said;
    }
    return parseFloat(t);
  };

  function twoOrThree(a: string, b: string, c: string | undefined): Group {
    const [x, y, z] = [read(a), read(b), c === undefined ? undefined : read(c)];
    const loadFirst = /^b/.test(a) || hasUnit(a) || x! > SETS_NOT_WEIGHT || !Number.isInteger(x);
    if (z !== undefined) {
      if (/[KL]$/.test(b)) return { sets: z, reps: x, load: y, loadFirst: true }; // 25 x 200kg x 4
      if (loadFirst) return { sets: z, reps: y, load: x, loadFirst: true }; // 100x5x3
      if (hasUnit(c!) || z! > SETS_NOT_WEIGHT) return { sets: x, reps: y, load: z, loadFirst: false }; // 5x5x100
      if (x !== null && y !== null && z !== null) order = { a: x, b: y, c: z };
      return { sets: x, reps: y, load: null, loadFirst: false };
    }
    if (hasUnit(b)) return { sets: x, reps: null, load: y, loadFirst: false }; // 3x80kg
    if (loadFirst) return { sets: 1, reps: y, load: x, loadFirst: true }; // 100x5
    const last = groups.at(-1);
    if (comma && last?.loadFirst) return { sets: y, reps: x, load: last.load, loadFirst: true }; // 160x5x3,4x2
    return { sets: x, reps: y, load: undefined, loadFirst: false, unsure: x! > 10 }; // 4x5
  }

  function single(token: string, at: boolean) {
    const value = read(token)!;
    const heavy = hasUnit(token);
    const last = groups.at(-1);
    // "@8" with no unit is how hard it was, not how heavy.
    if (at && !heavy && value <= 10) {
      const hard = asRpe(value);
      if (hard === null) return;
      if (last && last.load !== undefined) last.rpe = hard;
      else rpe ??= hard;
      return;
    }
    if (at) {
      // "8, 8, 7 @ 70": the reps came first.
      const reps = loose.filter((l) => l.after === groups.length && couldBeReps(l, MOST_REPS));
      const fillsLast = last !== undefined && last.load === undefined && last.reps === null && last.sets === reps.length;
      if (reps.length && (!last || last.load !== undefined || fillsLast)) {
        loose = loose.filter((l) => !reps.includes(l));
        if (fillsLast) groups.pop();
        const list = reps.map((l) => l.value);
        groups.push({ sets: 1, reps: list[0]!, list, load: value, loadFirst: true, closed: true });
        return;
      }
    }
    // "100x5,5,4" and "3x5,5,4" go on with reps; "3x5 100,105,110" gives a weight for each set.
    const goesOn = comma && !heavy && !at && loose.at(-1)?.after !== groups.length && value <= SETS_NOT_WEIGHT && Number.isInteger(value);
    if (goesOn && last && !last.closed && last.reps !== null && (last.loadFirst || last.load === undefined)) (last.list ??= [last.reps]).push(value);
    else loose.push({ value, after: groups.length, heavy, at, comma });
  }

  for (const m of s.matchAll(TOKEN)) {
    const { count, countReps, a, b, c, reps, at, num } = m.groups!;
    const token = m[0];
    const last = groups.at(-1);
    if (token === ",") {
      comma = true;
      continue;
    }
    if (count) groups.push({ sets: Number(count), reps: read(countReps!), load: undefined, loadFirst: false });
    else if (a) groups.push(twoOrThree(a, b!, c));
    else if (token === "bw") {
      if (last && last.load === undefined) last.load = 0;
      else loose.push({ value: 0, after: groups.length, bodyWeight: true });
    } else if (reps) {
      if (last?.reps === null) last.reps = Number(reps);
      else if (last && last.load === undefined && !loose.length) aside.push(`${reps} reps`);
      else loose.push({ value: Number(reps), after: groups.length, isReps: true });
    } else if (at || num) single((at ?? num)!, at !== undefined);
    // Punctuation leaves a comma standing; a word ends the list.
    else if (!/^[a-z]+$/.test(token) || token === "x") continue;
    comma = false;
  }

  // "5@100, 5, 4": more sets at the same weight.
  const last = groups.at(-1);
  if (last?.closed) {
    const more = loose.filter((l) => l.after === groups.length && couldBeReps(l));
    last.list!.push(...more.map((l) => l.value));
    loose = loose.filter((l) => !more.includes(l));
  }

  const sets: ReadSet[] = [];
  let counted = true;
  const add = (n: number | null, reps: number | null, load: number | null | undefined, hard?: number) => {
    const ok = n !== null && n >= 1 && n <= MOST_SETS;
    if (!ok && (n !== null || groups.length === 1)) counted = false;
    sets.push(...Array.from({ length: ok ? n : 1 }, () => ({ reps, load: load ?? null, rpe: hard ?? null })));
  };

  const justReps = loose.filter((l) => l.isReps);
  // "100kg 5 reps 3 sets"
  if (groups.length === 1 && groups[0]!.reps === null && justReps.length === 1) groups[0]!.reps = justReps[0]!.value;
  const loads = loose.filter((l) => !l.isReps);

  if (groups.length) {
    const only = groups.length === 1 ? groups[0]! : null;
    const loadPerSet = only && !only.loadFirst && only.load === undefined && loads.length > 1 && loads.length === only.sets;
    if (only?.unsure && !loads.length && !percent && only.sets !== null && only.reps !== null) order = { a: only.sets, b: only.reps };
    groups.forEach((g, i) => {
      if (loadPerSet) {
        loads.forEach((l) => add(1, g.reps, l.value));
        return;
      }
      const after = loads.filter((l) => l.after === i + 1);
      // The weight after the reps, else the one before them, else the only one in the line.
      const load =
        g.load !== undefined
          ? g.load
          : after.length > 1
            ? null // 3x5 100-110: which?
            : (after[0] ?? loads.find((l) => l.after === i) ?? (groups.length > 1 && loads.length === 1 ? loads[0] : undefined))?.value;
      if (!g.list) add(g.sets, g.reps, load, g.rpe);
      else if (g.loadFirst) g.list.forEach((reps, k) => add(k === 0 ? g.sets : 1, reps, load, g.rpe));
      else if (g.list.length === g.sets) g.list.forEach((reps) => add(1, reps, load));
      else add(g.sets, null, load); // 3x5,4 doesn't add up: ask
    });
  } else if (loads.length === 1 && justReps.length === 1) add(1, justReps[0]!.value, loads[0]!.value);
  else if (loads.length > 1 && loads.every((l) => couldBeReps(l))) loads.forEach((l) => add(1, l.value, null)); // 8,8,6
  else if (loads.length > 2 && (loads[0]!.heavy || loads[0]!.value > SETS_NOT_WEIGHT) && loads.slice(1).every((l, i) => couldBeReps(l) && (i === 0 || l.comma))) loads.slice(1).forEach((l) => add(1, l.value, loads[0]!.value)); // 70: 8,8,6
  else if (loads.length || justReps.length) {
    const load = loads.find((l) => l.heavy || l.at) ?? loads.reduce<Loose | undefined>((most, l) => (most && most.value >= l.value ? most : l), undefined);
    add(1, load ? null : justReps[0]!.value, load?.value);
    counted = false;
  }

  if (rpe !== null) for (const set of sets) set.rpe ??= rpe;
  for (const set of sets) if (set.reps !== null && (set.reps < 1 || set.reps > MOST_REPS)) set.reps = null;
  return { sets, unit, mixedUnits, order, counted, percent, aside, any: groups.length + loose.length > 0 };
}
