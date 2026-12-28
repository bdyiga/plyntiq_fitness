import { ATHLETE_HEADER } from "@plyntiq/shared";
import type {
  ApiError,
  AssessmentDefinitionDto,
  AssessmentResultDto,
  CameraFramesDto,
  ConsentInput,
  ConditioningSessionDto,
  CreateAssessmentInput,
  CreateConditioningInput,
  CreatedShareLinkDto,
  CreateExerciseInput,
  CreateShareLinkInput,
  CreateWorkoutInput,
  ExerciseDto,
  MeDto,
  Page,
  SharedViewDto,
  ShareLinkDto,
  SportTestsDto,
  UpdateAssessmentInput,
  UpdateConditioningInput,
  UpdateShareLinkInput,
  UpdateWorkoutInput,
  UpsertProfileInput,
  WorkoutDto,
} from "@plyntiq/shared";

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly body: ApiError | null,
  ) {
    super(body?.error.message ?? `Request failed (${status})`);
  }

  /** Field-level issues keyed by path (e.g. "sets.0.reps"). */
  get issues(): Record<string, string> {
    return Object.fromEntries((this.body?.error.issues ?? []).map((i) => [i.path, i.message]));
  }
}

/** No answer came back: no signal, a timeout, or a Wi-Fi sign-in page in the way. */
export class UnreachableError extends Error {
  constructor(options?: ErrorOptions) {
    super("Plyntiq can't be reached. Check your signal and try again.", options);
  }
}

/** True when the last answer kept on the phone should stand in: no answer, or the server is in trouble. */
export const canFallBack = (err: unknown) => err instanceof UnreachableError || (err instanceof ApiRequestError && err.status >= 500);

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      credentials: "same-origin",
      headers: { ...(init.body ? { "content-type": "application/json" } : {}), ...init.headers },
    });
  } catch (cause) {
    throw new UnreachableError({ cause });
  }
  // The API only ever answers in JSON, so a page here came from something in between.
  if (res.ok && res.status !== 204 && !(res.headers.get("content-type") ?? "").includes("json")) throw new UnreachableError();
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as ApiError | null;
    throw new ApiRequestError(res.status, body);
  }
  if (res.status === 204) return undefined as T;
  try {
    return (await res.json()) as T;
  } catch (cause) {
    throw new UnreachableError({ cause }); // cut off partway
  }
}

const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

/** Gives up after `ms`: on a weak signal a request can otherwise hang for minutes. */
const within = (ms: number): RequestInit => ({ signal: AbortSignal.timeout(ms) });
const SEND_MS = 15_000;

function pageQuery(params: Record<string, string | number | undefined>) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined) q.set(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : "";
}

export interface PageParams {
  limit?: number;
  cursor?: string | undefined;
}

export const api = {
  /** `ms` is the longest to wait, when there is a kept answer to use instead. */
  me: (ms?: number) => request<MeDto>("/api/me", ms ? within(ms) : {}),
  confirmConsent: (input: ConsentInput) => request<{ consentRequired: false }>("/api/me/consent", json("POST", input)),
  exportBase: () => request<Record<string, unknown>>("/api/me/export"),
  saveProfile: (input: UpsertProfileInput) =>
    request<{ profile: MeDto["profile"] }>("/api/me/profile", json("PUT", input)),

  exercises: (ms?: number) => request<{ exercises: ExerciseDto[] }>("/api/exercises", ms ? within(ms) : {}).then((r) => r.exercises),
  createExercise: (input: CreateExerciseInput) =>
    request<{ exercise: ExerciseDto }>("/api/exercises", json("POST", input)).then((r) => r.exercise),

  workouts: (p: PageParams = {}, ms?: number) => request<Page<WorkoutDto>>(`/api/workouts${pageQuery({ ...p })}`, ms ? within(ms) : {}),
  workout: (id: string) =>
    request<{ workout: WorkoutDto }>(`/api/workouts/${encodeURIComponent(id)}`).then((r) => r.workout),
  createWorkout: (input: CreateWorkoutInput) =>
    request<{ workout: WorkoutDto }>("/api/workouts", json("POST", input)).then((r) => r.workout),
  /** Sends a workout finished on this phone. Safe to repeat: the ID makes the second one find the first. */
  sendWorkout: (athleteId: string, input: CreateWorkoutInput & { id: string }) =>
    request<{ workout: WorkoutDto }>("/api/workouts", { ...json("POST", input), ...within(SEND_MS), headers: { [ATHLETE_HEADER]: athleteId } }),
  sendRemoval: (athleteId: string, id: string) =>
    request<void>(`/api/workouts/${encodeURIComponent(id)}`, { method: "DELETE", ...within(SEND_MS), headers: { [ATHLETE_HEADER]: athleteId } }),
  updateWorkout: (id: string, input: UpdateWorkoutInput) =>
    request<{ workout: WorkoutDto }>(`/api/workouts/${encodeURIComponent(id)}`, json("PATCH", input)).then(
      (r) => r.workout,
    ),
  deleteWorkout: (id: string) => request<void>(`/api/workouts/${encodeURIComponent(id)}`, { method: "DELETE" }),

  conditioningList: (p: PageParams = {}) =>
    request<Page<ConditioningSessionDto>>(`/api/conditioning${pageQuery({ ...p })}`),
  conditioning: (id: string) =>
    request<{ session: ConditioningSessionDto }>(`/api/conditioning/${encodeURIComponent(id)}`).then(
      (r) => r.session,
    ),
  createConditioning: (input: CreateConditioningInput) =>
    request<{ session: ConditioningSessionDto }>("/api/conditioning", json("POST", input)).then((r) => r.session),
  updateConditioning: (id: string, input: UpdateConditioningInput) =>
    request<{ session: ConditioningSessionDto }>(
      `/api/conditioning/${encodeURIComponent(id)}`,
      json("PATCH", input),
    ).then((r) => r.session),
  deleteConditioning: (id: string) =>
    request<void>(`/api/conditioning/${encodeURIComponent(id)}`, { method: "DELETE" }),

  assessmentDefinitions: () =>
    request<{ definitions: AssessmentDefinitionDto[] }>("/api/assessments/definitions").then((r) => r.definitions),
  assessments: (p: PageParams & { definitionId?: string } = {}) =>
    request<Page<AssessmentResultDto>>(`/api/assessments${pageQuery({ ...p })}`),
  assessment: (id: string) =>
    request<{ result: AssessmentResultDto }>(`/api/assessments/${encodeURIComponent(id)}`).then((r) => r.result),
  createAssessment: (input: CreateAssessmentInput) =>
    request<{ result: AssessmentResultDto }>("/api/assessments", json("POST", input)).then((r) => r.result),
  updateAssessment: (id: string, input: UpdateAssessmentInput) =>
    request<{ result: AssessmentResultDto }>(`/api/assessments/${encodeURIComponent(id)}`, json("PATCH", input)).then(
      (r) => r.result,
    ),
  /** The two frames a camera-timed result was read from. */
  cameraFrames: (id: string) =>
    request<{ camera: CameraFramesDto }>(`/api/assessments/${encodeURIComponent(id)}/camera`).then((r) => r.camera),
  deleteAssessment: (id: string) =>
    request<void>(`/api/assessments/${encodeURIComponent(id)}`, { method: "DELETE" }),

  sportTests: (sportId: string) => request<SportTestsDto>(`/api/catalog/sports/${encodeURIComponent(sportId)}/tests`),

  shareLinks: () => request<{ shares: ShareLinkDto[] }>("/api/me/shares").then((r) => r.shares),
  createShareLink: (input: CreateShareLinkInput) => request<CreatedShareLinkDto>("/api/me/shares", json("POST", input)),
  updateShareLink: (id: string, input: UpdateShareLinkInput) =>
    request<{ share: ShareLinkDto }>(`/api/me/shares/${encodeURIComponent(id)}`, json("PATCH", input)).then(
      (r) => r.share,
    ),
  deleteShareLink: (id: string) => request<void>(`/api/me/shares/${encodeURIComponent(id)}`, { method: "DELETE" }),
  /** The read-only coach view; no session needed. */
  sharedView: (token: string) => request<SharedViewDto>(`/api/share/${encodeURIComponent(token)}`),
};

export const queryKeys = {
  me: ["me"] as const,
  exercises: ["exercises"] as const,
  workouts: ["workouts"] as const,
  workout: (id: string) => ["workouts", id] as const,
  conditioning: ["conditioning"] as const,
  conditioningSession: (id: string) => ["conditioning", id] as const,
  assessmentDefinitions: ["assessment-definitions"] as const,
  assessments: ["assessments"] as const,
  assessment: (id: string) => ["assessments", id] as const,
  sportTests: (sportId: string) => ["sport-tests", sportId] as const,
  shareLinks: ["share-links"] as const,
  sharedView: (token: string) => ["shared-view", token] as const,
};
