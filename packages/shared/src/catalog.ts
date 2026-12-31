/**
 * Reference data shared by the API (seed migration + validation) and the web
 * app (onboarding). IDs are stable slugs; never rename an ID once shipped —
 * add a new one and deactivate the old one instead.
 */

export const SPORTS = [
  { id: "rugby_union", name: "Rugby union" },
  { id: "rugby_league", name: "Rugby league" },
  { id: "rugby_sevens", name: "Rugby sevens" },
  // For athletes whose sport isn't listed yet; analytics are goal-driven, so it works the same way.
  { id: "other", name: "Other / general athlete" },
  // For people who only want to train and track it, with no sport to compare against.
  { id: "training", name: "No sport, just training" },
] as const;

export type SportId = (typeof SPORTS)[number]["id"];

/**
 * The "no sport" choice: Plyntiq as a plain training log. These profiles have
 * no position, team status, level or benchmarks, and the app hides selection
 * readiness and other sport-only parts for them.
 */
export const TRAINING_ONLY_SPORT_ID = "training" satisfies SportId;

/** True when the athlete chose "No sport, just training". */
export const isTrainingOnly = (sportId: string | null | undefined): boolean => sportId === TRAINING_ONLY_SPORT_ID;

/**
 * Goals are sport-independent: a rugby player and a basketball player who both
 * pick "acceleration" use the same analytics.
 */
export const ATHLETIC_GOALS = [
  { id: "acceleration", name: "Improve acceleration", quality: "speed" },
  { id: "max_strength", name: "Build maximal strength", quality: "strength" },
  { id: "lower_body_power", name: "Increase lower-body power", quality: "power" },
  { id: "conditioning", name: "Improve conditioning", quality: "conditioning" },
] as const;

export type AthleticGoalId = (typeof ATHLETIC_GOALS)[number]["id"];

export const WEIGHT_UNITS = ["kg", "lb"] as const;
export type WeightUnit = (typeof WEIGHT_UNITS)[number];

export const DISTANCE_UNITS = ["m", "km", "mi"] as const;
export type DistanceUnit = (typeof DISTANCE_UNITS)[number];

export const EXERCISE_CATEGORIES = ["squat", "hinge", "lunge", "push", "pull", "jump", "carry", "other"] as const;
export type ExerciseCategory = (typeof EXERCISE_CATEGORIES)[number];

/**
 * Global exercise catalog, seeded by migration (enforced by test). `isLowerBody`
 * feeds the M3 translation engine: lower-body strength and power are what
 * carry over to sprint and jump results.
 */
export const EXERCISES = [
  { id: "back_squat", name: "Back squat", category: "squat", isLowerBody: true },
  { id: "front_squat", name: "Front squat", category: "squat", isLowerBody: true },
  { id: "goblet_squat", name: "Goblet squat", category: "squat", isLowerBody: true },
  { id: "box_squat", name: "Box squat", category: "squat", isLowerBody: true },
  { id: "safety_bar_squat", name: "Safety bar squat", category: "squat", isLowerBody: true },
  { id: "deadlift", name: "Deadlift", category: "hinge", isLowerBody: true },
  { id: "sumo_deadlift", name: "Sumo deadlift", category: "hinge", isLowerBody: true },
  { id: "trap_bar_deadlift", name: "Trap bar deadlift", category: "hinge", isLowerBody: true },
  { id: "romanian_deadlift", name: "Romanian deadlift", category: "hinge", isLowerBody: true },
  { id: "hip_thrust", name: "Hip thrust", category: "hinge", isLowerBody: true },
  { id: "power_clean", name: "Power clean", category: "hinge", isLowerBody: true },
  { id: "hang_clean", name: "Hang clean", category: "hinge", isLowerBody: true },
  { id: "kettlebell_swing", name: "Kettlebell swing", category: "hinge", isLowerBody: true },
  { id: "nordic_curl", name: "Nordic hamstring curl", category: "hinge", isLowerBody: true },
  { id: "walking_lunge", name: "Walking lunge", category: "lunge", isLowerBody: true },
  { id: "reverse_lunge", name: "Reverse lunge", category: "lunge", isLowerBody: true },
  { id: "bulgarian_split_squat", name: "Bulgarian split squat", category: "lunge", isLowerBody: true },
  { id: "step_up", name: "Step-up", category: "lunge", isLowerBody: true },
  { id: "bench_press", name: "Bench press", category: "push", isLowerBody: false },
  { id: "incline_bench_press", name: "Incline bench press", category: "push", isLowerBody: false },
  { id: "overhead_press", name: "Overhead press", category: "push", isLowerBody: false },
  { id: "push_press", name: "Push press", category: "push", isLowerBody: false },
  { id: "dip", name: "Dip", category: "push", isLowerBody: false },
  { id: "push_up", name: "Push-up", category: "push", isLowerBody: false },
  { id: "pull_up", name: "Pull-up", category: "pull", isLowerBody: false },
  { id: "chin_up", name: "Chin-up", category: "pull", isLowerBody: false },
  { id: "barbell_row", name: "Barbell row", category: "pull", isLowerBody: false },
  { id: "dumbbell_row", name: "Dumbbell row", category: "pull", isLowerBody: false },
  { id: "inverted_row", name: "Inverted row", category: "pull", isLowerBody: false },
  { id: "box_jump", name: "Box jump", category: "jump", isLowerBody: true },
  { id: "broad_jump", name: "Broad jump", category: "jump", isLowerBody: true },
  { id: "countermovement_jump", name: "Countermovement jump", category: "jump", isLowerBody: true },
  { id: "depth_jump", name: "Depth jump", category: "jump", isLowerBody: true },
  { id: "farmers_carry", name: "Farmer's carry", category: "carry", isLowerBody: false },
  { id: "sled_push", name: "Sled push", category: "carry", isLowerBody: true },
  { id: "calf_raise", name: "Calf raise", category: "other", isLowerBody: true },
  { id: "plank", name: "Plank", category: "other", isLowerBody: false },
] as const satisfies readonly { id: string; name: string; category: ExerciseCategory; isLowerBody: boolean }[];

export const CONDITIONING_TYPES = ["run", "sprint", "intervals", "other"] as const;
export type ConditioningType = (typeof CONDITIONING_TYPES)[number];

/**
 * How a result was measured. Results from different methods are not directly
 * comparable (hand timing reads faster than gates), so M3 flags comparisons
 * across methods instead of hiding them.
 */
export const ASSESSMENT_METHODS = {
  hand_timed: "Hand timing",
  timing_gates: "Timing gates",
  video_app: "Video app",
  /** Timed in Plyntiq from a phone video, with the start and finish frames kept as proof. */
  plyntiq_camera: "Plyntiq camera timing",
  jump_mat: "Jump mat",
  force_plate: "Force plate",
  wall_reach: "Wall / Vertec reach",
  other: "Other",
} as const;
export type AssessmentMethod = keyof typeof ASSESSMENT_METHODS;

export const ASSESSMENT_SURFACES = {
  grass: "Grass",
  artificial_turf: "Artificial turf",
  track: "Track",
  indoor: "Indoor / court",
  other: "Other",
} as const;
export type AssessmentSurface = keyof typeof ASSESSMENT_SURFACES;

export const ASSESSMENT_FOOTWEAR = {
  boots: "Boots / cleats",
  spikes: "Spikes",
  trainers: "Trainers",
  barefoot: "Barefoot",
  other: "Other",
} as const;
export type AssessmentFootwear = keyof typeof ASSESSMENT_FOOTWEAR;

/**
 * Seeded by migration (enforced by test). `units[0]` is the canonical unit;
 * `min`/`max` bound plausible canonical values to catch typos (e.g. 31 s for
 * 3.1 s), not to judge performance.
 */
export const ASSESSMENT_DEFINITIONS = [
  {
    id: "sprint_20m",
    name: "20 m sprint",
    quality: "speed",
    units: ["s"],
    betterDirection: "lower",
    min: 2,
    max: 10,
    methods: ["hand_timed", "timing_gates", "video_app", "plyntiq_camera", "other"],
  },
  {
    id: "vertical_jump",
    name: "Vertical jump",
    quality: "power",
    units: ["cm", "in"],
    betterDirection: "higher",
    min: 5,
    max: 150,
    methods: ["jump_mat", "force_plate", "video_app", "wall_reach", "other"],
  },
] as const satisfies readonly {
  id: string;
  name: string;
  quality: string;
  units: readonly [string, ...string[]];
  betterDirection: "lower" | "higher";
  min: number;
  max: number;
  methods: readonly AssessmentMethod[];
}[];

export type AssessmentDefinitionId = (typeof ASSESSMENT_DEFINITIONS)[number]["id"];
export type AssessmentUnit = (typeof ASSESSMENT_DEFINITIONS)[number]["units"][number];

/**
 * Dec 21 decision: v1 users are college athletes, 18+, either on a team or
 * training toward tryouts. Both fields are optional in the profile.
 */
export const ATHLETE_STATUSES = {
  on_team: "On a team",
  tryouts: "Training for tryouts",
} as const;
export type AthleteStatus = keyof typeof ATHLETE_STATUSES;

/**
 * Which published benchmarks an athlete's tests are compared with. Studies
 * report men and women separately, and mixing them would make the readiness
 * score wrong, so a sex-specific benchmark is only used when the athlete has
 * chosen it. Optional; it isn't used for anything else.
 */
export const BENCHMARK_SEXES = {
  male: "Men's benchmarks",
  female: "Women's benchmarks",
} as const;
export type BenchmarkSex = keyof typeof BENCHMARK_SEXES;

export const COMPETITION_LEVELS = {
  varsity: "Varsity",
  club: "Club",
  other: "Other",
} as const;
export type CompetitionLevel = keyof typeof COMPETITION_LEVELS;

/**
 * Positions per sport, seeded by migration (enforced by test). IDs are
 * `<sport>.<position>` so the same name can exist in two sports. `group` is
 * the coarse split benchmarks can use when a position has too little data.
 * A new sport (e.g. football) is new rows here and in SPORT_ASSESSMENTS,
 * not new code.
 */
export const SPORT_POSITIONS = [
  { id: "rugby_union.prop", sportId: "rugby_union", name: "Prop", group: "forward" },
  { id: "rugby_union.hooker", sportId: "rugby_union", name: "Hooker", group: "forward" },
  { id: "rugby_union.lock", sportId: "rugby_union", name: "Lock", group: "forward" },
  { id: "rugby_union.back_row", sportId: "rugby_union", name: "Back row (flanker, number 8)", group: "forward" },
  { id: "rugby_union.scrum_half", sportId: "rugby_union", name: "Scrum-half", group: "back" },
  { id: "rugby_union.fly_half", sportId: "rugby_union", name: "Fly-half", group: "back" },
  { id: "rugby_union.centre", sportId: "rugby_union", name: "Centre", group: "back" },
  { id: "rugby_union.back_three", sportId: "rugby_union", name: "Wing or fullback", group: "back" },
  { id: "rugby_league.prop", sportId: "rugby_league", name: "Prop", group: "forward" },
  { id: "rugby_league.hooker", sportId: "rugby_league", name: "Hooker", group: "forward" },
  { id: "rugby_league.second_row", sportId: "rugby_league", name: "Second row", group: "forward" },
  { id: "rugby_league.loose_forward", sportId: "rugby_league", name: "Loose forward", group: "forward" },
  { id: "rugby_league.halves", sportId: "rugby_league", name: "Halfback or five-eighth", group: "back" },
  { id: "rugby_league.centre", sportId: "rugby_league", name: "Centre", group: "back" },
  { id: "rugby_league.back_three", sportId: "rugby_league", name: "Wing or fullback", group: "back" },
  { id: "rugby_sevens.forward", sportId: "rugby_sevens", name: "Forward", group: "forward" },
  { id: "rugby_sevens.back", sportId: "rugby_sevens", name: "Back", group: "back" },
] as const satisfies readonly { id: string; sportId: SportId; name: string; group: string }[];

export type SportPositionId = (typeof SPORT_POSITIONS)[number]["id"];

/**
 * The test set for each sport, in display order (seeded, enforced by test).
 * The assessment definitions themselves are sport-independent.
 */
export const SPORT_ASSESSMENTS = {
  rugby_union: ["sprint_20m", "vertical_jump"],
  rugby_league: ["sprint_20m", "vertical_jump"],
  rugby_sevens: ["sprint_20m", "vertical_jump"],
  other: ["sprint_20m", "vertical_jump"],
  // No benchmarks or readiness, but sprint and jump tests can still be logged and tracked.
  training: ["sprint_20m", "vertical_jump"],
} as const satisfies Record<SportId, readonly AssessmentDefinitionId[]>;

/** What an athlete can choose to show through a coach share link. */
export const SHARE_SCOPES = {
  profile: "Sport, position, goal and benchmark group",
  workouts: "Strength workouts",
  conditioning: "Conditioning sessions",
  assessments: "Sprint and jump results",
  camera_proof: "Video frames of camera-timed sprints",
} as const;
export type ShareScope = keyof typeof SHARE_SCOPES;

/** How long a coach share link lasts. Links always expire; the athlete can turn one off sooner. */
export const SHARE_LINK_DAYS = [30, 90, 180, 365] as const;
export const MAX_ACTIVE_SHARE_LINKS = 5;

/** v2 team plan roles. Stored now so the team plan needs no schema rebuild. */
export const TEAM_ROLES = ["owner", "coach", "athlete"] as const;
export type TeamRole = (typeof TEAM_ROLES)[number];

export const POSITIONS_BY_ID: Record<string, (typeof SPORT_POSITIONS)[number]> = Object.fromEntries(
  SPORT_POSITIONS.map((p) => [p.id, p]),
);
