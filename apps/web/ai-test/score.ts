/** One line as somebody read it. null is "not known", which the app would ask about. */
export interface Reading {
  /** The exercise in our list, or null when the name isn't in it. */
  exercise: string | null;
  sets: { reps: number | null; load: number | null }[];
  /** Whether the number of sets is known. */
  counted: boolean;
  unit: "kg" | "lb";
}

export type Outcome = "right" | "asks" | "wrong";

/** Reads the shorthand of test/gym-notes.ts, one exercise at a time. */
export function fromShorthand(text: string): Reading[] {
  return text.split(" | ").filter((part) => part && !part.startsWith("-")).map((part) => {
    const groups = [...part.matchAll(/(?<=\s)(\d+|\?)x(\d+|\?)@([\d.]+|\?)/g)];
    const name = part.slice(0, groups[0]?.index).trim();
    const number = (s: string) => (s === "?" ? null : Number(s));
    return {
      exercise: name.startsWith("[") ? null : name,
      counted: groups.every((g) => g[1] !== "?"),
      sets: groups.flatMap((g) => Array.from({ length: number(g[1]!) ?? 1 }, () => ({ reps: number(g[2]!), load: number(g[3]!) }))),
      unit: / lb$/.test(part) ? "lb" : "kg",
    };
  });
}

/**
 * right: the same reading, or the same thing left open.
 * wrong: it filled in something that isn't so. Nobody would be asked about it.
 * asks:  nothing false, but something is missing that the note does say.
 */
export function score(got: readonly Reading[], want: Reading): Outcome {
  const [first, ...more] = got;
  if (!first || !first.sets.length) return "asks";
  // The test lines have one exercise each. A second one is wrong, unless its name would be asked for.
  if (more.some((r) => r.exercise !== null)) return "wrong";
  if (first.exercise !== null && first.exercise.toLowerCase() !== want.exercise?.toLowerCase()) return "wrong";
  const weighed = first.sets.some((s) => s.load);
  if (weighed && first.unit !== want.unit) return "wrong";
  if (first.counted && (!want.counted || first.sets.length !== want.sets.length)) return "wrong";
  // Without a number of sets, each one can only be held against the sets the note has.
  const fits = (s: Reading["sets"][number], w: Reading["sets"][number] | undefined) => w !== undefined && (s.reps === null || s.reps === w.reps) && (s.load === null || s.load === w.load);
  if (!first.sets.every((s, i) => (first.counted ? fits(s, want.sets[i]) : want.sets.some((w) => fits(s, w))))) return "wrong";
  const same = first.exercise?.toLowerCase() === want.exercise?.toLowerCase() && first.counted === want.counted && first.sets.every((s, i) => s.reps === want.sets[i]?.reps && s.load === want.sets[i]?.load);
  return same && !more.length ? "right" : "asks";
}

/** A reading back in shorthand, to print. */
export function inShorthand({ exercise, sets, counted, unit }: Reading): string {
  const groups: { text: string; n: number }[] = [];
  for (const s of sets) {
    const text = `${s.reps ?? "?"}@${s.load ?? "?"}`;
    if (groups.at(-1)?.text === text) groups.at(-1)!.n++;
    else groups.push({ text, n: 1 });
  }
  return `${exercise ?? "[not in the list]"} ${groups.map((g) => `${counted ? g.n : "?"}x${g.text}`).join(" ")}${unit === "lb" ? " lb" : ""}`;
}
