import type {
  AssessmentDefinitionId,
  AssessmentFootwear,
  AssessmentMethod,
  AssessmentSurface,
  AssessmentUnit,
  AthleteStatus,
  AthleticGoalId,
  BenchmarkSex,
  CompetitionLevel,
  ConditioningType,
  DistanceUnit,
  ExerciseCategory,
  ShareScope,
  SportId,
  SportPositionId,
  WeightUnit,
} from "./catalog";

/** Error envelope returned by every non-auth API route. */
export interface ApiError {
  error: {
    code: string;
    message: string;
    issues?: { path: string; message: string }[];
  };
}

export interface AthleteProfileDto {
  primarySportId: SportId;
  primaryGoalId: AthleticGoalId;
  preferredWeightUnit: WeightUnit;
  preferredDistanceUnit: DistanceUnit;
  positionId: SportPositionId | null;
  athleteStatus: AthleteStatus | null;
  competitionLevel: CompetitionLevel | null;
  /** Which published benchmarks readiness compares with; null until chosen. */
  benchmarkSex: BenchmarkSex | null;
  onboardingCompletedAt: string;
  updatedAt: string;
}

export interface MeDto {
  user: {
    id: string;
    name: string;
    email: string;
    emailVerified: boolean;
    createdAt: string;
    /** True until the athlete confirms they are 18+ and accepts the current privacy notice. */
    consentRequired: boolean;
  };
  profile: AthleteProfileDto | null;
}

export interface ExerciseDto {
  id: string;
  name: string;
  category: ExerciseCategory;
  isLowerBody: boolean;
  /** True for the athlete's own exercises; false for the global catalog. */
  isCustom: boolean;
}

export interface WorkoutSetDto {
  id: string;
  exerciseId: string;
  exerciseName: string;
  setIndex: number;
  reps: number;
  loadValue: number;
  loadUnit: WeightUnit;
  /** Canonical load computed by the server; analytics read only this. */
  loadKg: number;
  rpe: number | null;
}

export interface WorkoutDto {
  id: string;
  workoutDate: string;
  notes: string | null;
  sets: WorkoutSetDto[];
  createdAt: string;
  updatedAt: string;
}

/** List responses: pass `nextCursor` back as `?cursor=` until it is null. */
export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface ConditioningSessionDto {
  id: string;
  sessionDate: string;
  type: ConditioningType;
  durationS: number;
  distanceValue: number | null;
  distanceUnit: DistanceUnit | null;
  /** Canonical distance computed by the server. */
  distanceM: number | null;
  sessionRpe: number;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AssessmentDefinitionDto {
  id: AssessmentDefinitionId;
  name: string;
  quality: string;
  canonicalUnit: string;
  units: string[];
  betterDirection: "lower" | "higher";
  allowedMethods: AssessmentMethod[];
}

export interface AssessmentResultDto {
  id: string;
  definitionId: AssessmentDefinitionId;
  assessedOn: string;
  value: number;
  unit: AssessmentUnit;
  /** Canonical value (s or cm) computed by the server. */
  valueCanonical: number;
  method: AssessmentMethod;
  surface: AssessmentSurface | null;
  footwear: AssessmentFootwear | null;
  conditionsNote: string | null;
  notes: string | null;
  /** Set when the result was timed with Plyntiq's camera timing; the frames are at /api/assessments/:id/camera. */
  camera: CameraTimingSummary | null;
  createdAt: string;
  updatedAt: string;
}

export interface CameraTimingSummary {
  fps: number;
  slowMotion: number;
  startS: number;
  finishS: number;
  /** About one real frame, in seconds. */
  precisionS: number;
  videoSha256: string;
}

/** The two frames a camera time was read from (JPEG data URLs). */
export interface CameraFramesDto extends CameraTimingSummary {
  startFrame: string;
  finishFrame: string;
}

/** A sport's test set, positions and any reviewed benchmarks. */
export interface SportTestsDto {
  sportId: SportId;
  assessments: AssessmentDefinitionId[];
  positions: { id: SportPositionId; name: string; group: string }[];
  /** Only reviewed, sourced benchmarks are returned; empty until some are curated. */
  benchmarks: PositionBenchmarkDto[];
}

export interface PositionBenchmarkDto {
  id: string;
  definitionId: AssessmentDefinitionId;
  /** Null when the benchmark covers every position in the sport. */
  positionId: SportPositionId | null;
  positionGroup: string | null;
  competitionLevel: CompetitionLevel | null;
  /** Null when the study doesn't say; such rows are kept for reference and not scored. */
  sex: BenchmarkSex | null;
  statistic: string;
  valueCanonical: number;
  sourceTitle: string;
  sourceUrl: string | null;
  sourceDoi: string | null;
  /** Who was tested, how, and how many. */
  sampleDescription: string | null;
}

/** An athlete's view of one of their coach share links. The token is shown only once, at creation. */
export interface ShareLinkDto {
  id: string;
  label: string;
  scopes: ShareScope[];
  createdAt: string;
  expiresAt: string;
  lastViewedAt: string | null;
  viewCount: number;
}

export interface CreatedShareLinkDto {
  share: ShareLinkDto;
  /** Path of the read-only page, `/share/<token>`. Returned once; only a hash is stored. */
  path: string;
}

/** What a coach sees. Free-text notes and record IDs are never included. */
export interface SharedViewDto {
  athleteName: string;
  label: string;
  scopes: ShareScope[];
  expiresAt: string;
  profile: {
    primarySportId: SportId;
    primaryGoalId: AthleticGoalId;
    positionId: SportPositionId | null;
    athleteStatus: AthleteStatus | null;
    competitionLevel: CompetitionLevel | null;
    benchmarkSex: BenchmarkSex | null;
  } | null;
  workouts:
    | {
        workoutDate: string;
        sets: { exerciseName: string; reps: number; loadValue: number; loadUnit: WeightUnit; loadKg: number; rpe: number | null }[];
      }[]
    | null;
  conditioning:
    | {
        sessionDate: string;
        type: ConditioningType;
        durationS: number;
        distanceValue: number | null;
        distanceUnit: DistanceUnit | null;
        sessionRpe: number;
      }[]
    | null;
  assessments:
    | {
        definitionId: AssessmentDefinitionId;
        assessedOn: string;
        value: number;
        unit: AssessmentUnit;
        valueCanonical: number;
        method: AssessmentMethod;
        surface: AssessmentSurface | null;
        footwear: AssessmentFootwear | null;
        /** Set for camera-timed results. */
        camera: { fps: number; slowMotion: number; precisionS: number } | null;
      }[]
    | null;
  /** The latest camera-timed sprints with the frames they were read from, newest first (scope camera_proof). */
  cameraProof: SharedCameraProof[] | null;
}

export interface SharedCameraProof {
  assessedOn: string;
  value: number;
  fps: number;
  slowMotion: number;
  precisionS: number;
  startS: number;
  finishS: number;
  startFrame: string;
  finishFrame: string;
}
