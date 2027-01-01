import { describe, expect, it, vi } from "vitest";
import { LINES, RULES_FIRST_TRY } from "../ai-test/lines";
import { EXAMPLES, MODELS } from "../ai-test/models";
import { beatsRules, estimate, headline, MOST_NEURONS, outcomeOfRules, report, run, tally } from "../ai-test/run";
import { fromShorthand, score, type Reading } from "../ai-test/score";
import { GYM_LOGS, NOTES } from "./gym-notes";

const [gemma, clairic, gptOss] = MODELS as [(typeof MODELS)[0], (typeof MODELS)[0], (typeof MODELS)[0]];
const want = (note: string) => fromShorthand(LINES.find((l) => l.note === note)!.want)[0]!;

/** What a model would say if it read a line as `r`. */
const chatReply = (r: Reading) => ({
  choices: [{ message: { content: `Here it is:\n\`\`\`json\n${JSON.stringify({ exercise: r.exercise, unit: r.unit, sets: r.sets.map((s) => ({ count: r.counted ? 1 : null, reps: s.reps, weight: s.load })) })}\n\`\`\`` } }],
  usage: { prompt_tokens: 700, completion_tokens: 80 },
});
const fieldReply = (r: Reading, name: string) => ({
  success: true,
  result: {
    answers: {
      exercise: { type: "text", value: name },
      unit: { type: "text", value: r.unit },
      sets: { type: "number", value: r.counted ? r.sets.length : null },
      ...Object.fromEntries(r.sets.flatMap((s, i) => [[`set_${i + 1}_reps`, { value: s.reps }], [`set_${i + 1}_weight`, { value: s.load }]])),
    },
    usage: { input_tokens: 1300, output_tokens: 0 },
  },
});

type Sent = { model: string; state?: string; messages?: { content: string }[]; chat_template_kwargs?: object };
const noteOf = (b: Sent) => b.state ?? b.messages!.at(-1)!.content;
const reading = (b: Sent, r = want(noteOf(b))) => (b.state ? fieldReply(r, r.exercise ?? "something else") : chatReply(r));
const answers = (respond: (b: Sent) => unknown, status: (b: Sent) => number = () => 200) =>
  vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    const b = JSON.parse(init!.body as string) as Sent;
    return new Response(JSON.stringify(respond(b)), { status: status(b) });
  });
const options = (fetch: ReturnType<typeof answers>) => ({ account: "acc", token: "secret-key", fetch: fetch as unknown as typeof globalThis.fetch, log: vi.fn(), pause: 0 });

describe("scoring the AI test", () => {
  it("uses the 80 lines the rules had never seen, and none of them in the prompt", () => {
    expect(LINES).toHaveLength(80);
    for (const start of Object.keys(RULES_FIRST_TRY)) expect(LINES.filter((l) => l.note.startsWith(start)), start).toHaveLength(1);
    const known = new Set([...GYM_LOGS, ...NOTES].map(([note]) => note.toLowerCase()));
    for (const [note] of EXAMPLES) expect(known.has(note.toLowerCase()), note).toBe(false);
  });

  it("holds the models to what the rules got on their first try", () => {
    const rules = tally(LINES.map((l) => outcomeOfRules(l.note, l.want)));
    expect(rules.right).toBe(54);
    expect(rules).toMatchInlineSnapshot(`
      {
        "asks": 10,
        "right": 54,
        "wrong": 16,
      }
    `);
  });

  it("tells a wrong number from a missing one", () => {
    const one = (text: string) => fromShorthand(text)[0]!;
    const squat = one("Back squat 3x5@100 1x3@110");
    expect(score([one("back squat 3x5@100 1x3@110")], squat)).toBe("right");
    expect(score([one("Back squat 3x5@100 1x3@?")], squat)).toBe("asks");
    expect(score([one("Back squat ?x5@?")], squat)).toBe("asks");
    expect(score([one("[squatz] 3x5@100 1x3@110")], squat)).toBe("asks");
    expect(score([], squat)).toBe("asks");
    expect(score([one("Back squat 4x5@100")], squat)).toBe("wrong");
    expect(score([one("Back squat 3x5@100")], squat)).toBe("wrong");
    expect(score([one("Front squat 3x5@100 1x3@110")], squat)).toBe("wrong");
    expect(score([one("Back squat 3x5@100 1x3@110 lb")], squat)).toBe("wrong");
    // Filling in what the note leaves open is wrong too.
    expect(score([one("Overhead press 3x10@40")], one("Overhead press 3x10@?"))).toBe("wrong");
    expect(score([one("Overhead press 3x10@?")], one("Overhead press 3x10@?"))).toBe("right");
  });
});

describe("the AI test", () => {
  it("gives a model that reads every line right 80 out of 80, in either kind of reply", async () => {
    const results = await run(options(answers((b) => reading(b))));
    for (const r of results) {
      expect(r.lines.filter((l) => l.outcome !== "right"), r.model).toEqual([]);
      expect(r.lines).toHaveLength(80);
      expect(beatsRules(r)).toBe(true);
    }
    expect(results[0]!.neurons).toBeCloseTo((80 * (700 * 9091 + 80 * 27273)) / 1e6);
    expect(headline(results)).toContain("AI did better");
    expect(report(results)).toContain("26 of 26 right");
  });

  it("takes out a number that isn't in the note, as the app would", () => {
    const say = (note: string, r: Reading) => gemma.read(note, chatReply(r));
    expect(say("Press 3x10", { exercise: "Overhead press", counted: true, unit: "kg", sets: Array.from({ length: 3 }, () => ({ reps: 10, load: 40 })) })!.sets[0]).toEqual({ reps: 10, load: null });
    expect(say("Leg raise: 5x12", { exercise: null, counted: true, unit: "lb", sets: [{ reps: 12, load: 0 }] })).toMatchObject({ unit: "kg", sets: [{ reps: 12, load: null }] });
    expect(say("Pullups 8", { exercise: "Pull-up", counted: true, unit: "kg", sets: [{ reps: 8, load: null }] })!.sets).toEqual([{ reps: 8, load: 0 }]);
    expect(say("Squat 5", { exercise: "Moon squat", counted: true, unit: "kg", sets: [{ reps: 5, load: null }] })!.exercise).toBeNull();
  });

  it("survives replies that make no sense", () => {
    for (const reply of [null, "no", {}, { choices: [] }, { choices: [{ message: { content: "Sure!" } }] }, { choices: [{ message: { content: '{"sets": 3}' } }] }, { result: { answers: null } }]) {
      expect(gemma.read("Squat 3x5", reply)).toBeNull();
      expect(clairic.read("Squat 3x5", reply)).toBeNull();
    }
    expect(gemma.read("Squat 3x5", { result: { response: '<think>{"a":1}</think>{"exercise":"Back squat","sets":[{"count":"3","reps":-5,"weight":"x"}, 7]}' } })).toEqual({ exercise: "Back squat", counted: false, unit: "kg", sets: [{ reps: null, load: null }] });
    expect(clairic.read("Squat 3x5", { result: { answers: {} } })).toEqual({ exercise: null, counted: false, unit: "kg", sets: [{ reps: null, load: null }] });
  });

  it("stops after one call when the key has no Workers AI permission, and never prints the key", async () => {
    const fetch = answers(() => ({ success: false, errors: [{ code: 10000, message: "Authentication error" }] }), () => 403);
    const o = options(fetch);
    const results = await run(o, [gemma]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(results[0]).toMatchObject({ lines: [], neurons: 0, stopped: expect.stringContaining("isn't allowed to use Workers AI") });
    expect(headline(results)).toMatch(/^No model finished/);
    expect(JSON.stringify([o.log.mock.calls, report(results)])).not.toContain("secret-key");
  });

  it("drops a setting a model doesn't take, and tries again when Cloudflare is busy", async () => {
    let busy = 1;
    const fetch = answers((b) => (b.chat_template_kwargs || busy > 0 ? { errors: [{ message: "nope" }] } : reading(b)), (b) => (b.chat_template_kwargs ? 400 : busy-- > 0 ? 429 : 200));
    const [r] = await run(options(fetch), [gemma]);
    expect(r).toMatchObject({ stopped: null });
    expect(tally(r!.lines.map((l) => l.outcome)).right).toBe(80);
  });

  it("stays inside the free daily allowance", async () => {
    expect(MODELS.reduce((sum, m) => sum + estimate(m), 0)).toBeLessThan(MOST_NEURONS * 0.8);
    const greedy = answers((b) => ({ ...reading(b), usage: { prompt_tokens: 700, completion_tokens: 60_000 } }));
    const results = await run(options(greedy), [gemma, gptOss]);
    expect(results[0]!.stopped).toContain("limit");
    expect(results.reduce((sum, r) => sum + r.neurons, 0)).toBeLessThan(MOST_NEURONS + 4 * 1700);
    expect(headline(results)).toMatch(/^No model finished/);
  });

  it("gives up on a model whose replies can't be used", async () => {
    const fetch = answers(() => ({ choices: [{ message: { content: "I'm not sure" } }] }));
    const [r] = await run(options(fetch), [gemma]);
    expect(r!.stopped).toContain("first ten");
    expect(fetch.mock.calls.length).toBeLessThan(15);
  });
});
