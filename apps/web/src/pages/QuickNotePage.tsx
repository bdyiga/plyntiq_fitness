import type { ExerciseDto, WeightUnit } from "@plyntiq/shared";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { CustomExerciseForm } from "../components/CustomExerciseForm";
import { ExerciseList } from "../components/ExerciseList";
import { ScreenHeader } from "../components/ScreenHeader";
import { Button, inputClass, Segmented } from "../components/ui";
import { readDevice, updateDevice, useDevice } from "../lib/device-store";
import { draftFromNote } from "../lib/note/draft";
import { answer, lastTime, openQuestions, readNote, type Answer, type Asked, type NoteContext, type NoteRead } from "../lib/note/read";
import { MOST_SETS } from "../lib/note/sets";
import { useExercises, useRecentWorkouts } from "../lib/use-log-data";
import { useMe } from "../lib/use-me";
import { countDone, countSets, parseLoad, REPS_MAX } from "../lib/workout-draft";

const NOTE_MAX = 2000;

/**
 * A workout typed the way an athlete would jot it down. Fixed rules read it on
 * the phone (lib/note), gaps are asked about one at a time, and the result
 * opens on the tick list to check. Nothing is saved from here.
 */
export function QuickNotePage() {
  const { data: me } = useMe();
  if (!me?.profile) return null;
  return <QuickNote key={me.user.id} userId={me.user.id} unit={me.profile.preferredWeightUnit} />;
}

function QuickNote({ userId, unit }: { userId: string; unit: WeightUnit }) {
  const navigate = useNavigate();
  const { note } = useDevice(userId);
  const exercises = useExercises(userId);
  const recent = useRecentWorkouts(userId);
  const [read, setRead] = useState<NoteRead | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const context: NoteContext = { exercises: exercises.data ?? [], recent: recent.data ?? [], unit };
  const question = read ? openQuestions(read)[0] : undefined;
  const loading = exercises.isPending || recent.isPending;

  function type(text: string) {
    setProblem(null);
    updateDevice(userId, () => ({ note: text }));
  }

  /** On to the next question, or to the tick list when nothing is left to ask. */
  function goOn(next: NoteRead) {
    setRead(next);
    if (!next.exercises.length || openQuestions(next).length) return;
    const { draft } = readDevice(userId);
    const done = draft ? countDone(draft) : 0;
    if (done > 0 && !window.confirm(`Replace your unfinished workout? You ticked ${done} of ${countSets(draft!)} sets.`)) return;
    updateDevice(userId, () => ({ draft: draftFromNote(next, note, context.exercises), note: "" }));
    navigate("/workouts/new", { replace: true });
  }

  function start() {
    if (!note.trim()) setProblem("Type your workout first");
    else if (!exercises.data) setProblem("We couldn't load the exercises. Check your signal.");
    else goOn(readNote(note, context));
  }

  return (
    <div className="paper-grid min-h-dvh bg-bg">
      <ScreenHeader title="Quick note" back={read ? "Back to your note" : "Back to Log"} onBack={() => (read ? setRead(null) : navigate("/log"))} />
      <main className="mx-auto max-w-xl space-y-3 px-4 pb-10 pt-4">
        {!read ? (
          <>
            <textarea
              aria-label="Your workout"
              aria-describedby="note-hint"
              rows={6}
              maxLength={NOTE_MAX}
              autoFocus
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder={"squat 4x5 100\nrdl 3x8 80\npull ups 8,8,6"}
              value={note}
              onChange={(e) => type(e.target.value)}
              className={`${inputClass} resize-none !rounded-[22px] !p-4 !text-[19px] font-semibold leading-relaxed`}
            />
            <p id="note-hint" className="text-center text-sm font-semibold text-ink-2">Weights are in {unit} unless you write {unit === "kg" ? "lb" : "kg"}.</p>
            {problem && <p role="alert" className="text-center text-sm font-bold text-danger">{problem}</p>}
            {/* Under the box and not at the foot of the screen, where the keyboard would cover it. */}
            <Button size="lg" onClick={start} disabled={loading}>{loading ? "Loading…" : "Read my note"}</Button>
          </>
        ) : question ? (
          <Question key={`${question.at} ${question.asked} ${read.exercises[question.at]!.line}`} read={read} {...question} count={openQuestions(read).length} context={context} failed={exercises.isError} onAnswer={(a) => goOn(answer(read, question.at, a, context))} />
        ) : read.exercises.length ? (
          <Panel title="Your note is ready to check">
            <p className="pb-2 text-ink-2">Nothing is saved yet.</p>
            <Button onClick={() => goOn(read)}>Check it</Button>
          </Panel>
        ) : (
          <Panel title="No lifts found">
            <Quote>{note}</Quote>
            <p className="pb-2 text-ink-2">{nothingFound(read)}</p>
            <Button onClick={() => setRead(null)}>Change my note</Button>
          </Panel>
        )}
      </main>
    </div>
  );
}

function nothingFound({ left }: NoteRead) {
  const why = left[0]?.why;
  if (why === "cardio") return "That looks like cardio. Quick notes only reads lifting for now, so log it from the Log screen.";
  if (why === "timed") return "Timed holds can't be logged yet.";
  if (why === "warm-up") return "Warm-ups are left out.";
  if (why === "no exercise") return "There are numbers, but which exercise were they?";
  if (why === "mixed units") return "It mixes kg and lb in one line. Give each weight its own line.";
  return "There's no exercise in this note, so there's nothing to log.";
}

const Panel = ({ title, children }: { title: string; children: ReactNode }) => (
  <section role="status" className="space-y-2 rounded-[22px] border border-line bg-surface p-5">
    <h2 className="text-2xl font-extrabold tracking-[-0.03em]">{title}</h2>
    {children}
  </section>
);

const Quote = ({ children }: { children: string }) => <p className="line-clamp-2 break-words text-[15px] font-semibold text-ink-2">“{children}”</p>;

const count = (n: number, thing: string) => `${n} ${thing}${n === 1 ? "" : "s"}`;
const inSentence = (name: string) => name[0]!.toLowerCase() + name.slice(1);

interface QuestionProps {
  read: NoteRead;
  at: number;
  asked: Asked;
  /** Questions left, with this one. */
  count: number;
  context: NoteContext;
  failed: boolean;
  onAnswer: (a: Answer) => void;
}

function Question({ read, at, asked, count: left, context, failed, onAnswer }: QuestionProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const e = read.exercises[at]!;
  const name = e.exercise ? inSentence(e.exercise.name) : "";
  const { unit } = e;
  const before = e.exercise ? lastTime(e.exercise.id, context.recent) : [];
  const last = before[0];
  const top = Math.max(0, ...e.sets.map((s) => s.load ?? 0));
  const heaviest = before.reduce<typeof last>((most, s) => (most && most.loadKg >= s.loadKg ? most : s), undefined);
  const lastWeight = heaviest?.loadValue ? `Last time was ${heaviest.loadValue} ${heaviest.loadUnit}.` : null;
  const same = "same as last time";

  let title: string;
  let why: string | null = null;
  let body: ReactNode;
  if (asked === "exercise") {
    title = `What's “${e.heard}”?`;
    why = "It isn't in your exercise list.";
    body = <WhichExercise heard={e.heard} near={e.near} context={context} failed={failed} onPick={(exercise) => onAnswer({ exercise })} />;
  } else if (asked === "order") {
    const { a, b, c } = e.order!;
    title = `How did you mean ${[a, b, c].filter((n) => n !== undefined).join("x")}?`;
    body =
      c === undefined ? (
        <Options>
          <Option onClick={() => onAnswer({ sets: a, reps: b })}>{count(a, "set")} of {b}</Option>
          <Option onClick={() => onAnswer({ sets: 1, reps: b, load: a })}>1 set of {b} at {a} {unit}</Option>
        </Options>
      ) : (
        <Options>
          <Option onClick={() => onAnswer({ sets: a, reps: b, load: c })}>{count(a, "set")} of {b} at {c} {unit}</Option>
          <Option onClick={() => onAnswer({ sets: c, reps: b, load: a })}>{count(c, "set")} of {b} at {a} {unit}</Option>
        </Options>
      );
  } else if (asked === "sets") {
    title = `How many sets and reps of ${name}?`;
    const even = last && before.every((s) => s.reps === last.reps) && before.length <= MOST_SETS;
    body = (
      <>
        {even && <Options><Option detail={same} onClick={() => onAnswer({ sets: before.length, reps: last.reps })}>{before.length} × {last.reps}</Option></Options>}
        <Numbers labels={["Sets", "Reps"]} problem={`Sets go from 1 to ${MOST_SETS}, and reps from 1 to ${REPS_MAX}.`} onUse={([sets, reps]) => whole(sets, MOST_SETS) && whole(reps, REPS_MAX) && (onAnswer({ sets: Number(sets), reps: Number(reps) }), true)} />
      </>
    );
  } else if (asked === "reps") {
    const missing = e.sets.filter((s) => s.reps === null).length;
    title = missing < e.sets.length ? `How many reps in the other ${count(missing, "set")} of ${name}?` : missing > 1 ? `How many reps in each set of ${name}?` : `How many reps of ${name}?`;
    body = (
      <>
        {last && <Options><Option detail={same} onClick={() => onAnswer({ reps: last.reps })}>{count(last.reps, "rep")}</Option></Options>}
        <Numbers labels={["Reps"]} problem={`Reps go from 1 to ${REPS_MAX}.`} onUse={([reps]) => whole(reps, REPS_MAX) && (onAnswer({ reps: Number(reps) }), true)} />
      </>
    );
  } else if (asked === "load") {
    const missing = e.sets.filter((s) => s.load === null).length;
    const some = missing < e.sets.length;
    title = some ? `${missing} of your ${e.sets.length} sets of ${name} ${missing === 1 ? "has" : "have"} no weight. How heavy?` : `How heavy was the ${name}?`;
    body = (
      <>
        <Options>
          {last && last.loadValue > 0 && (!some || last.loadUnit === unit) && <Option detail={same} onClick={() => onAnswer({ load: last.loadValue, unit: last.loadUnit })}>{last.loadValue} {last.loadUnit}</Option>}
          <Option onClick={() => onAnswer({ load: 0, unit })}>Body weight</Option>
        </Options>
        <Weight unit={unit} fixed={some} onUse={(load, u) => onAnswer({ load, unit: u })} />
      </>
    );
  } else if (asked === "unit") {
    title = `Is ${name} ${top} in kg or lb?`;
    why = lastWeight ?? "Your note uses both.";
    body = (
      <Options>
        {(unit === "kg" ? (["lb", "kg"] as const) : (["kg", "lb"] as const)).map((u) => <Option key={u} onClick={() => onAnswer({ unit: u })}>{top} {u}</Option>)}
      </Options>
    );
  } else {
    title = `Is ${top} ${unit} right for ${name}?`;
    why = lastWeight;
    body = (
      <>
        <Options><Option onClick={() => onAnswer("load is right")}>Yes, {top} {unit}</Option></Options>
        <Weight unit={unit} label="No, every set was" onUse={(load, u) => onAnswer({ load, unit: u, every: true })} />
      </>
    );
  }

  return (
    <section aria-label="Question" className="space-y-4 rounded-[22px] border border-line bg-surface p-5">
      <p className="text-sm font-bold text-ink-2">{left === 1 ? "Last question" : `${left} questions left`}</p>
      <div className="space-y-1.5">
        <h2 ref={heading} tabIndex={-1} className="break-words text-[22px] font-extrabold leading-tight tracking-tight focus:outline-none">{title}</h2>
        {why && <p className="font-semibold text-ink-2">{why}</p>}
      </div>
      <Quote>{e.line}</Quote>
      {body}
      <button type="button" onClick={() => onAnswer("leave out")} className="min-h-11 rounded-lg text-[15px] font-bold text-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">Leave this exercise out</button>
    </section>
  );
}

const whole = (text: string | undefined, most: number) => /^\s*\d+\s*$/.test(text ?? "") && Number(text) >= 1 && Number(text) <= most;

const Options = ({ children }: { children: ReactNode }) => <div className="grid gap-2">{children}</div>;

const Option = ({ detail, onClick, children }: { detail?: string; onClick: () => void; children: ReactNode }) => (
  <button type="button" onClick={onClick} className="min-h-[52px] rounded-2xl border-[1.5px] border-line-strong px-4 py-2 text-left font-bold active:bg-surface-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">
    {children}
    {detail && <> <span className="ml-1 text-sm font-semibold text-ink-2">{detail}</span></>}
  </button>
);

/** One or two numbers to type. `onUse` answers false when they can't be right. */
function Numbers({ labels, problem, onUse, children }: { labels: string[]; problem: string; onUse: (texts: string[]) => boolean; children?: ReactNode }) {
  const [texts, setTexts] = useState(labels.map(() => ""));
  const [wrong, setWrong] = useState(false);
  function submit(ev: FormEvent) {
    ev.preventDefault();
    setWrong(!onUse(texts));
  }
  return (
    <form onSubmit={submit} noValidate className="space-y-2">
      <div className="flex items-end gap-2.5">
        {labels.map((label, i) => (
          <label key={label} className="min-w-0 flex-1 space-y-1.5 text-sm font-bold text-ink-2">
            <span className="block">{label}</span>
            <input
              inputMode="decimal"
              autoComplete="off"
              aria-invalid={wrong || undefined}
              value={texts[i]}
              onChange={(ev) => {
                setWrong(false);
                setTexts(texts.map((t, j) => (j === i ? ev.target.value : t)));
              }}
              className={`${inputClass} tabular !text-xl font-extrabold`}
            />
          </label>
        ))}
        {children}
        <Button type="submit" variant="secondary" wide={false} className="!min-h-12">Use</Button>
      </div>
      {wrong && <p role="alert" className="text-sm font-bold text-danger">{problem}</p>}
    </form>
  );
}

function Weight({ unit, fixed = false, label = "Weight", onUse }: { unit: WeightUnit; fixed?: boolean; label?: string; onUse: (load: number, unit: WeightUnit) => void }) {
  const [chosen, setChosen] = useState(unit);
  return (
    <Numbers
      labels={[fixed ? `${label}, ${unit}` : label]}
      problem="Use a number up to 2000."
      onUse={([text]) => {
        const load = parseLoad(text ?? "");
        if (load === null || load === undefined) return false;
        onUse(load, chosen);
        return true;
      }}
    >
      {!fixed && <Segmented<WeightUnit> label="Unit" options={[{ id: "kg", label: "kg" }, { id: "lb", label: "lb" }]} value={chosen} onChange={setChosen} />}
    </Numbers>
  );
}

/** A name we don't know: the closest ones, the whole list, or a new exercise of their own. */
function WhichExercise({ heard, near, context, failed, onPick }: { heard: string; near: ExerciseDto[]; context: NoteContext; failed: boolean; onPick: (x: ExerciseDto) => void }) {
  const [all, setAll] = useState(near.length === 0);
  return (
    <>
      <Options>
        {near.map((x) => <Option key={x.id} onClick={() => onPick(x)}>{x.name}</Option>)}
        {!all && <Option onClick={() => setAll(true)}>Search all exercises</Option>}
      </Options>
      {all && <ExerciseList exercises={[...context.exercises]} failed={failed} recent={context.recent} onPick={onPick} />}
      <CustomExerciseForm startName={heard[0]!.toUpperCase() + heard.slice(1)} onCreated={onPick} />
    </>
  );
}
