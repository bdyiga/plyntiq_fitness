import { LINES, rulesFirstTry } from "./lines";
import { MODELS, type Call, type Model } from "./models";
import { fromShorthand, inShorthand, score, type Outcome, type Reading } from "./score";

/**
 * Neurons one run may use. Workers AI gives every account 10,000 a day for
 * free, so this leaves room. On the Workers Free plan anything over that is
 * refused, not charged.
 */
export const MOST_NEURONS = 8000;
const FREE_NEURONS = 10_000;
const AT_ONCE = 4;
const TRIES = 3;

interface Tally {
  right: number;
  asks: number;
  wrong: number;
}

interface LineResult {
  note: string;
  want: string;
  got: string;
  outcome: Outcome;
  /** The rules had this one right on their first try. */
  rulesHadIt: boolean;
}

export interface Result {
  model: string;
  lines: LineResult[];
  neurons: number;
  /** Why it didn't get to the end. */
  stopped: string | null;
}

export interface Options {
  account: string;
  token: string;
  fetch: typeof fetch;
  log: (line: string) => void;
  /** Milliseconds, so that a test doesn't have to wait. */
  pause?: number;
}

const wanted = (want: string) => fromShorthand(want)[0]!;
const tokensIn = (text: string) => Math.ceil(text.length / 3.2);

export const outcomeOfRules = (note: string, want: string) => score(fromShorthand(rulesFirstTry(note, want)), wanted(want));

export function tally(outcomes: readonly Outcome[]): Tally {
  const count = (o: Outcome) => outcomes.filter((x) => x === o).length;
  return { right: count("right"), asks: count("asks"), wrong: count("wrong") };
}

/** What a run should use, on the high side. */
export const estimate = (model: Model) =>
  LINES.reduce((sum, { note }) => sum + (tokensIn(JSON.stringify(model.call(note).body)) * model.neurons.in + model.reply * model.neurons.out) / 1e6, 0);

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;

/** Neurons for one call, from the tokens the reply says it used, or from its length when it doesn't. */
function used(model: Model, call: Call, reply: unknown) {
  const r = isObject(reply) && isObject(reply.result) ? reply.result : reply;
  const usage = isObject(r) && isObject(r.usage) ? r.usage : {};
  const number = (...keys: string[]) => keys.map((k) => usage[k]).find((v): v is number => typeof v === "number");
  const tokens = {
    in: number("prompt_tokens", "input_tokens") ?? tokensIn(JSON.stringify(call.body)),
    out: number("completion_tokens", "output_tokens") ?? tokensIn(JSON.stringify(reply)),
  };
  return (tokens.in * model.neurons.in + tokens.out * model.neurons.out) / 1e6;
}

/** A failure that will be the same for every line, so the model stops. */
class Stop extends Error {}

/** Cloudflare's own words for what went wrong. */
const reason = (status: number, reply: unknown) => {
  const errors = isObject(reply) && Array.isArray(reply.errors) ? reply.errors : isObject(reply) && isObject(reply.error) ? [reply.error] : [];
  const text = errors.filter(isObject).map((e) => String(e.message ?? "")).join("; ").replace(/\s+/g, " ");
  return `HTTP ${status}${text ? `: ${text.slice(0, 200)}` : ""}`;
};

async function ask(call: Call, { account, token, fetch, pause = 2000 }: Options): Promise<unknown> {
  let extras = call.extras;
  for (let turn = 1; ; turn++) {
    let status = 0;
    let reply: unknown = null;
    try {
      const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/${call.path}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ ...call.body, ...extras }),
        signal: AbortSignal.timeout(60_000),
      });
      status = response.status;
      reply = await response.json().catch(() => null);
      if (response.ok) return reply;
    } catch {
      // No answer at all: try again below.
    }
    if (status === 401 || status === 403) throw new Stop(`the Cloudflare key isn't allowed to use Workers AI (${reason(status, reply)}). Add the permissions in docs/quick-notes.md`);
    if (/neurons|daily free allocation/i.test(reason(status, reply))) throw new Stop(`today's free allowance is used up (${reason(status, reply)}). It starts again at 00:00 UTC`);
    if (status === 400 && extras) {
      extras = undefined;
      continue;
    }
    if (status >= 400 && status < 500 && status !== 408 && status !== 429) throw new Stop(reason(status, reply));
    if (turn >= TRIES) throw new Error(status ? reason(status, reply) : "no answer");
    await new Promise((done) => setTimeout(done, pause * turn));
  }
}

async function testModel(model: Model, budget: number, options: Options): Promise<Result> {
  const result: Result = { model: model.name, lines: [], neurons: 0, stopped: null };
  const queue = LINES.map((line, at) => ({ ...line, at }));
  const done: (LineResult | undefined)[] = [];
  let failures = 0;

  async function next(): Promise<void> {
    const line = queue.shift();
    if (!line || result.stopped) return;
    const { note, want, at } = line;
    const call = model.call(note);
    let reading: Reading | null = null;
    let got = "[no answer]";
    try {
      const reply = await ask(call, options);
      result.neurons += used(model, call, reply);
      reading = model.read(note, reply);
      got = reading ? inShorthand(reading) : "[couldn't be read]";
      if (!reading && failures++ === 0) options.log(`  First reply that couldn't be read: ${JSON.stringify(reply)?.slice(0, 600)}`);
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      if (e instanceof Stop) {
        result.stopped ??= why;
        return;
      }
      if (failures++ === 0) options.log(`  First failure: ${why}`);
    }
    done[at] = { note, want, got, outcome: reading ? score([reading], wanted(want)) : "asks", rulesHadIt: outcomeOfRules(note, want) === "right" };
    if (failures >= 10 && done.filter((d) => d && !d.got.startsWith("[no") && !d.got.startsWith("[could")).length === 0) result.stopped ??= "its first ten replies couldn't be used";
    if (result.neurons > budget) result.stopped ??= `it reached this run's limit of ${MOST_NEURONS} neurons`;
    return next();
  }

  // One line first, so a missing permission costs one call and not four.
  const rest = queue.splice(1);
  await next();
  queue.push(...rest);
  await Promise.all(Array.from({ length: AT_ONCE }, next));
  result.lines = done.filter((d) => d !== undefined);
  return result;
}

/** Runs every model over the 80 lines, one model after the other, within MOST_NEURONS. */
export async function run(options: Options, models: readonly Model[] = MODELS): Promise<Result[]> {
  const expected = models.reduce((sum, m) => sum + estimate(m), 0);
  options.log(`Expected use: about ${Math.round(expected)} of the ${FREE_NEURONS} free neurons a day. This run stops at ${MOST_NEURONS}.`);
  const results: Result[] = [];
  for (const model of models) {
    options.log(`${model.name}…`);
    const result = await testModel(model, MOST_NEURONS - results.reduce((sum, r) => sum + r.neurons, 0), options);
    options.log(result.stopped ? `  Stopped: ${result.stopped}.` : `  ${sentence(result.lines)}`);
    results.push(result);
  }
  return results;
}

/* ---------- the report ---------- */

const sentence = (lines: readonly { outcome: Outcome }[]) => {
  const t = tally(lines.map((l) => l.outcome));
  return `${t.right} right, ${t.asks} left for a question, ${t.wrong} wrong without asking`;
};

const RULES = tally(LINES.map(({ note, want }) => outcomeOfRules(note, want)));

/** Better than the rules were on the same unseen lines: more right, and fewer wrong that nobody was asked about. */
export const beatsRules = ({ lines, stopped }: Result) => {
  const t = tally(lines.map((l) => l.outcome));
  return !stopped && lines.length === LINES.length && t.right > RULES.right && t.wrong < RULES.wrong;
};

export function headline(results: readonly Result[]): string {
  const winners = results.filter(beatsRules).sort((a, b) => tally(b.lines.map((l) => l.outcome)).right - tally(a.lines.map((l) => l.outcome)).right);
  if (winners.length) return `AI did better than the rules did: ${winners.map((w) => `${w.model} (${sentence(w.lines)})`).join("; ")}. Rules, first try: ${RULES.right} right, ${RULES.wrong} wrong without asking.`;
  if (results.every((r) => r.stopped)) return `No model finished: ${results[0]?.stopped ?? "none ran"}.`;
  return `No model did better than the rules did on their first try (${RULES.right} right, ${RULES.wrong} wrong without asking).${results.some((r) => r.stopped) ? " Not every model finished." : ""}`;
}

const cell = (text: string) => `\`${text.replace(/\n/g, " / ").replace(/[`|]/g, "'")}\``;

export function report(results: readonly Result[]): string {
  const missed = (r: Result) => r.lines.filter((l) => !l.rulesHadIt);
  const row = (name: string, t: Tally, hard: string, neurons: string) => `| ${name} | ${t.right} | ${t.asks} | ${t.wrong} | ${hard} | ${neurons} |`;
  const notRight = (r: Result) => r.lines.filter((l) => l.outcome !== "right");
  return [
    "## Can AI read quick notes better than the rules?",
    "",
    `**${headline(results)}**`,
    "",
    `The same ${LINES.length} lines from public training logs for everyone, each seen for the first time. "Asks" means the athlete would get a question. "Wrong" means something false that nobody would be asked about.`,
    "",
    "| Reader | Right | Asks | Wrong | Of the lines the rules missed | Neurons |",
    "|---|---|---|---|---|---|",
    row("Fixed rules, first try", RULES, "", "0"),
    ...results.map((r) => row(r.model + (r.stopped ? " (stopped)" : ""), tally(r.lines.map((l) => l.outcome)), `${missed(r).filter((l) => l.outcome === "right").length} of ${missed(r).length} right`, String(Math.round(r.neurons)))),
    "",
    `Neurons used: about ${Math.round(results.reduce((sum, r) => sum + r.neurons, 0))} of the ${FREE_NEURONS} that are free each day.`,
    ...results.flatMap((r) => [
      "",
      `### ${r.model}`,
      ...(r.stopped ? ["", `Stopped: ${r.stopped}.`] : []),
      ...(notRight(r).length ? ["", "| Line | Should be | It read | |", "|---|---|---|---|", ...notRight(r).map((l) => `| ${cell(l.note)} | ${cell(l.want)} | ${cell(l.got)} | ${l.outcome} |`)] : []),
    ]),
    "",
  ].join("\n");
}
