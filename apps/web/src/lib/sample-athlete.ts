import type { AssessmentResultDto, ConditioningSessionDto, WorkoutDto } from "@plyntiq/shared";
import type { TrainingData } from "./metrics";

/**
 * A fictional athlete for the public landing-page preview. Nothing here is a
 * real person's data, and it never touches the API or the database.
 */
const TODAY = "2026-12-14";
/** A date `weeksAgo` weeks plus `daysEarlier` days before TODAY. */
const day = (weeksAgo: number, daysEarlier = 0) =>
  new Date(Date.parse(`${TODAY}T00:00:00Z`) - (weeksAgo * 7 + daysEarlier) * 86_400_000).toISOString().slice(0, 10);

const set = (i: number, exerciseId: string, exerciseName: string, reps: number, kg: number) => ({
  id: `s${i}`, exerciseId, exerciseName, setIndex: i, reps, loadValue: kg, loadUnit: "kg" as const, loadKg: kg, rpe: null,
});

// Twelve weeks of two lower-body sessions, with a steady squat build and a deload in week 7.
const squatKg = [92.5, 95, 95, 97.5, 100, 100, 92.5, 100, 102.5, 105, 105, 107.5];
const workouts: WorkoutDto[] = squatKg.flatMap((kg, i) => {
  const w = 11 - i;
  return [
    { id: `sw${i}a`, workoutDate: day(w, 1), notes: null, createdAt: "", updatedAt: "",
      sets: [set(0, "back_squat", "Back squat", 5, kg), set(1, "back_squat", "Back squat", 5, kg), set(2, "romanian_deadlift", "Romanian deadlift", 8, 70 + i)] },
    { id: `sw${i}b`, workoutDate: day(w, 4), notes: null, createdAt: "", updatedAt: "",
      sets: [set(0, "front_squat", "Front squat", 4, kg * 0.8), set(1, "walking_lunge", "Walking lunge", 10, 30), set(2, "box_jump", "Box jump", 5, 0)] },
  ];
});

const sprints: [number, number, AssessmentResultDto["method"]][] = [
  [11, 3.27, "timing_gates"], [8, 3.24, "timing_gates"], [5, 3.2, "timing_gates"], [3, 3.18, "hand_timed"], [0, 3.14, "timing_gates"],
];
const jumps: [number, number][] = [[11, 54], [7, 55.5], [3, 56], [0, 57.5]];

const assessments: AssessmentResultDto[] = [
  ...sprints.map(([w, s, method], i) => ({
    id: `sa${i}`, definitionId: "sprint_20m" as const, assessedOn: day(w, 2), value: s, unit: "s" as const, valueCanonical: s, method,
    surface: "grass" as const, footwear: "boots" as const, conditionsNote: null, notes: null, camera: null, createdAt: "", updatedAt: "",
  })),
  ...jumps.map(([w, cm], i) => ({
    id: `ja${i}`, definitionId: "vertical_jump" as const, assessedOn: day(w, 2), value: cm, unit: "cm" as const, valueCanonical: cm, method: "jump_mat" as const,
    surface: null, footwear: null, conditionsNote: null, notes: null, camera: null, createdAt: "", updatedAt: "",
  })),
];

const conditioning: ConditioningSessionDto[] = Array.from({ length: 12 }, (_, i) => ({
  id: `sc${i}`, sessionDate: day(11 - i, 5), type: (i % 2 ? "intervals" : "run") as ConditioningSessionDto["type"],
  durationS: (24 + i) * 60, distanceValue: null, distanceUnit: null, distanceM: null, sessionRpe: i % 2 ? 7 : 5,
  notes: null, createdAt: "", updatedAt: "",
}));

export const SAMPLE_ATHLETE: TrainingData = { workouts, assessments, conditioning, exercises: [], weightUnit: "kg", today: TODAY };
export const SAMPLE_ATHLETE_NAME = "Sample athlete (fictional)";
