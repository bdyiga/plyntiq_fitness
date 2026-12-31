import type { ExerciseDto } from "@plyntiq/shared";
import { localToday } from "../format";
import { blankDraft, nameOf, type DraftExercise, type WorkoutDraft } from "../workout-draft";
import type { NoteRead } from "./read";

const dayBefore = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/**
 * A note with no open questions, as a workout on the tick list. Every set is
 * ticked, because the note says it was done; the athlete checks it there, and
 * it is saved only when they tap Save.
 */
export function draftFromNote(read: NoteRead, text: string, catalog: readonly ExerciseDto[]): WorkoutDraft {
  const today = localToday();
  const exercises: DraftExercise[] = [];
  for (const e of read.exercises) {
    if (!e.exercise) continue;
    const sets = e.sets.flatMap((s) => (s.reps === null || s.load === null ? [] : [{ reps: s.reps, load: s.load, unit: e.unit, rpe: s.rpe, done: true }]));
    // The tick list has one card per exercise, however many lines it took.
    const same = exercises.find((x) => x.exerciseId === e.exercise!.id);
    if (same) {
      same.sets.push(...sets);
      same.said += `, ${e.line}`;
    } else exercises.push({ exerciseId: e.exercise.id, name: e.exercise.name, sets, said: e.line });
  }
  return {
    ...blankDraft(),
    name: nameOf(exercises, catalog),
    exercises,
    note: read.remarks.slice(0, 2000),
    date: read.yesterday ? dayBefore(today) : null,
    tickedOn: today,
    typed: { text, left: read.left },
  };
}
