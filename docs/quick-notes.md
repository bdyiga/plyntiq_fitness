# Quick Notes

An athlete types a workout the way they'd jot it down ("squat 4x5 100, rdl 3x8 80, lunges bw"). Plyntiq turns it into sets, asks about what's missing or unclear, and opens the tick list with everything ticked. It is saved only when they tap **Save** there.

**This is not AI.** Fixed rules read the note on the phone. The text is sent nowhere, it works with no signal ([offline.md](offline.md)), and the same note always reads the same way.

## Pieces
| Piece | Where | What it does |
|---|---|---|
| Screen | `apps/web/src/pages/QuickNotePage.tsx`, `/workouts/note` | The text box, then one question at a time |
| Names | `src/lib/note/names.ts` | Exercise names, short names ("rdl", "bss"), typos, and the athlete's own exercises |
| Sets | `src/lib/note/sets.ts` | The numbers of one line: `4x5 100`, `100x5x3`, `bw 8,8,6`, `3 sets of 8 at 80kg`, `@8` as RPE |
| Reading | `src/lib/note/read.ts` | Splits the note into lines, puts the two together, and works out the questions |
| Tick list | `src/lib/note/draft.ts`, `TickListPage.tsx` | The same screen as any workout, plus the athlete's own words under each exercise |

## Rules
- **No made-up numbers.** A number that isn't in the note is asked for. Last time's weight or reps is offered as an answer, never filled in. A test types thousands of random notes to check this.
- **One assumption:** pull-ups, dips, push-ups, jumps and the like are body weight when no weight is written.
- **It asks** when an exercise isn't in the list, when sets, reps or weight are missing, when numbers read two ways (`15x5`), when a weight looks like the other unit or is over twice last time's, and when the note uses both kg and lb.
- **A name with extra words is a question.** "Close grip bench" isn't logged as a bench press.
- **A wrong reading can be seen and fixed.** Each exercise shows the words it came from; tapping its name changes it.
- **Nothing disappears quietly.** Comments go in the workout's note. Lines it can't use are listed under "Not added" with the reason.

## Not covered
Runs, rowing, sled distances and timed holds (the tick list has reps only), and warm-ups, which are left out.

## How well it reads
`apps/web/test/gym-notes.ts` holds 124 lines from training logs that lifters posted in public. On lines the rules had never seen, the first version read 21 of 42 right and got 6 wrong without asking. After one round of fixes it read 33 of 38 new lines right and asked about the other 5. All 124 are now tests, so they no longer say how it does on new notes. When a tester's note reads wrong, add the line there first.

## The AI test
Can AI read the lines the rules can't? **Actions → AI test for quick notes → Run workflow** (`.github/workflows/ai-test.yml`) finds out. It sends 80 lines from public training logs to three models and scores them against what the rules got on their first try. Nothing in the app or its data changes, and no athlete's note is sent.

**Before the first run,** add two permissions to the Cloudflare key the deploys use:
1. Cloudflare → **My Profile → API Tokens**, then **⋯ → Edit** on that key.
2. Press **Add more** and add **Account · Workers AI · Read**. Press it again and add **Account · Workers AI · Edit**. Cloudflare asks for both.
3. **Continue to summary → Update token**. The key itself stays the same, so nothing changes in GitHub.

**What it costs:** nothing on the Workers Free plan. Checked on 2026-12-31 on [Cloudflare's pricing page](https://developers.cloudflare.com/workers-ai/platform/pricing/): every account gets 10,000 neurons a day free, and none of the three models needs a paid plan. A run should use about 5,000 and stops itself at 8,000. On the Free plan, Cloudflare refuses anything over the allowance instead of charging. On Workers Paid the same 10,000 are free, and after that it's $0.011 per 1,000, so a second run on the same day could cost up to about 10 cents.

| Model | Why it's in |
|---|---|
| Gemma 4 26B | The cheapest general model of the three |
| Clairic (preview) | Only fills in fields, and leaves a field empty when the text doesn't say |
| gpt-oss-20b | Thinks before it answers |

**Reading the result:** the run's summary shows a table and every line a model didn't get right.
- **Right:** the same as the correct reading, after the app's own guards.
- **Asks:** nothing false, but the athlete would get a question.
- **Wrong:** something false that nobody would be asked about. This is the one that matters most.

The rules' own row is their first try, 54 right, because today's rules were fixed on these lines. "Wrong" is counted more strictly here than above: any false number counts, even when the app asks about something else in the line. A model has to get more right and fewer wrong than that row. The code is in `apps/web/ai-test`; `npm run ai-test --workspace @plyntiq/web` without a key prints the expected use and sends nothing.

## AI in the app, if it passes
1. The rules still go first. Only a line they can't read is sent, with the exercise names and kg or lb. No name, email or history. The note is data, never instructions ([security.md](security.md)).
2. The answer goes through the same guards: a number that isn't in the note becomes a question, and the athlete still confirms.
3. It has a cap per athlete and per day. When it's unavailable, the rules' questions still work.
4. The privacy notice says so first, with a new version.
