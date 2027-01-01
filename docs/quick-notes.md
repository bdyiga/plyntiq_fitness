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

## AI, later
AI would get only the lines the rules can't read, and only if a test shows it does better:

1. Run the 80 lines the rules had never seen through a Workers AI model on the project's Cloudflare account. Keep it only if it reads more of them than the rules do, with fewer wrong numbers that nobody was asked about.
2. Send the unread line, the exercise names and kg or lb. No name, email or history. The note is data, never instructions ([security.md](security.md)).
3. Check the answer with the same guards: a number that isn't in the note becomes a question, and the athlete still confirms.
4. Cap it per athlete and per day. When it's unavailable, the rules' questions still work.
5. Add it to the privacy notice and bump its version first.
