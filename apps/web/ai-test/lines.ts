import { GYM_LOGS } from "../test/gym-notes";

/** The 80 real log lines the rules had never seen when they first read them. One exercise each. */
export const LINES = GYM_LOGS.slice(44).map(([note, want]) => ({ note, want }));

/**
 * What the rules read on that first try, for the 26 lines they didn't get right,
 * by how the line starts. They have been fixed since and read all 80, so this,
 * and not today's rules, is the fair comparison for a model that sees the lines
 * for the first time.
 */
export const RULES_FIRST_TRY: Record<string, string> = {
  "Squat bar x 10": "[squat bar] 1x10@2",
  "Squat 155 x 5 x 3": "Back squat 3x5@155 lb",
  "Squat 275 x 2": "Back squat 1x2@275 | [i'm not even sure i] ?x?@2",
  "Pull-ups BW x 3 x 3": "Pull-up 2x3@0",
  "Deadlift 315 x 2 + 2": "Deadlift 1x2@315",
  "Chins BW+45x10x2": "Chin-up 10x2@45 7x?@45",
  "Chins BW+45x13x5": "Chin-up 13x5@45",
  "Press 160x5x3,4x2": "Overhead press 3x5@160 4x2@?",
  "Pendlay Row: 44x8": "Barbell row 1x8@44 1x8@45 1x3@45 2x8@46.5 3x8@8",
  "Deadlift: 100x5 @6.5": "Deadlift 1x5@100 1x5@101.5 1x3@101.5 2x5@105 3x5@8",
  "Barbell curl: 58reps": "-timed",
  "Standing calf raise: 15": "Calf raise ?x?@135 lb",
  "Cable side raise": "[cable side raise] ?x?@3.75",
  "Pin squats: 82.5x4": "[pin squats] 1x4@82.5 3x4@85",
  "Squat beltless": "[squat beltless] 1x6@82.5 1x6@84 3x6@86.5 2x6@9",
  "Calf raise: 15 @80kg": "Calf raise ?x?@80",
  "Rope tricep pushdown": "[rope tricep pushdown] ?x?@20",
  "Squat\n2x5 - Bar": "Back squat ?x?@? | [bar] 2x5@? 6x?@?",
  "Press\n1x5 - 65 lbs": "Overhead press 6x?@?",
  "Deadlift 1x5 (work set)": "Deadlift 1x?@?",
  "Squat 3x5 (work sets)": "Back squat 3x?@0",
  "Back Squat\nBar x 10": "Back squat 1x10@? 1x7@50 1x5@70 1x2@90 | [ws] 2x5@120 2x5@125",
  "Pullups\n8": "Pull-up ?x?@8 ?x?@6",
  "Press\nbar x5": "Overhead press 1x5@? 1x5@30 1x5@40 | [ws] 1x5@67.2 1x4@67.2 1x3@67.2",
  "5x5 paused squats": "[paused squats] 5x5@130",
  "leg presses 25 x 200kg": "[leg presses] 1x?@25 1x4@200",
};

export const rulesFirstTry = (note: string, want: string) => Object.entries(RULES_FIRST_TRY).find(([start]) => note.startsWith(start))?.[1] ?? want;
