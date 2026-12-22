import {
  cameraPrecision,
  createAssessmentSchema,
  toAssessmentCanonical,
  type CameraFramesDto,
  type CameraTimingSummary,
  type AssessmentDefinitionDto,
  type AssessmentResultDto,
  type CreateAssessmentInput,
  type Page,
  type UpdateAssessmentInput,
} from "@plyntiq/shared";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { Database } from "../../db/client";
import { assessmentDefinitions, assessmentResults, cameraTimings } from "../../db/schema";
import { ValidationError } from "../../lib/http";
import { splitPage, type PageQuery } from "../../lib/pagination";

/** Ownership-scoped like the workout repository: foreign IDs behave as missing. */

type Row = typeof assessmentResults.$inferSelect;

/** The camera timing columns lists need; the frames stay out (they're fetched one result at a time). */
const cameraSummary = {
  fps: cameraTimings.fps,
  slowMotion: cameraTimings.slowMotion,
  startS: cameraTimings.startS,
  finishS: cameraTimings.finishS,
  videoSha256: cameraTimings.videoSha256,
};
type CameraRow = { fps: number; slowMotion: number; startS: number; finishS: number; videoSha256: string } | null;

/** Fields a camera-timed result keeps: they came from the marked frames. */
const CAMERA_LOCKED = ["value", "unit", "method", "assessedOn"] as const;

function owned(userId: string, id: string) {
  return and(eq(assessmentResults.id, id), eq(assessmentResults.userId, userId));
}

export async function listDefinitions(db: Database): Promise<AssessmentDefinitionDto[]> {
  const rows = await db
    .select()
    .from(assessmentDefinitions)
    .where(eq(assessmentDefinitions.isActive, true))
    .orderBy(asc(assessmentDefinitions.name));
  return rows.map((d) => ({
    id: d.id as AssessmentDefinitionDto["id"],
    name: d.name,
    quality: d.quality,
    canonicalUnit: d.canonicalUnit,
    units: d.units,
    betterDirection: d.betterDirection as AssessmentDefinitionDto["betterDirection"],
    allowedMethods: d.allowedMethods as AssessmentDefinitionDto["allowedMethods"],
  }));
}

export async function createAssessment(
  db: Database,
  userId: string,
  input: CreateAssessmentInput,
): Promise<AssessmentResultDto> {
  const now = new Date();
  const id = crypto.randomUUID();
  const { camera, ...fields } = input;
  const insertResult = db
    .insert(assessmentResults)
    .values({
      id,
      userId,
      ...fields,
      valueCanonical: toAssessmentCanonical(fields.value, fields.unit as "s" | "cm" | "in"),
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  if (!camera) {
    const [row] = await insertResult;
    return toDto(row!, null);
  }
  // One batch, so a result is never saved without its frames.
  const [[row]] = await db.batch([insertResult, db.insert(cameraTimings).values({ assessmentId: id, userId, ...camera, createdAt: now })]);
  return toDto(row!, camera);
}

/** The latest camera-timed results with their frames, newest first (for a coach link). */
export async function listCameraProof(db: Database, userId: string, limit: number) {
  const rows = await db
    .select({ r: assessmentResults, c: cameraTimings })
    .from(cameraTimings)
    .innerJoin(assessmentResults, eq(assessmentResults.id, cameraTimings.assessmentId))
    .where(eq(cameraTimings.userId, userId))
    .orderBy(desc(assessmentResults.assessedOn), desc(assessmentResults.createdAt))
    .limit(limit);
  return rows.map(({ r, c }) => ({
    assessedOn: r.assessedOn,
    value: r.value,
    fps: c.fps,
    slowMotion: c.slowMotion,
    precisionS: cameraPrecision(c.fps, c.slowMotion),
    startS: c.startS,
    finishS: c.finishS,
    startFrame: c.startFrame,
    finishFrame: c.finishFrame,
  }));
}

/** The frames and timing details of one camera-timed result. */
export async function getCameraFrames(db: Database, userId: string, id: string): Promise<CameraFramesDto | null> {
  const row = await db.query.cameraTimings.findFirst({
    where: and(eq(cameraTimings.assessmentId, id), eq(cameraTimings.userId, userId)),
  });
  if (!row) return null;
  return { ...summary(row)!, startFrame: row.startFrame, finishFrame: row.finishFrame };
}

export async function getAssessment(db: Database, userId: string, id: string) {
  const [found] = await db
    .select({ r: assessmentResults, c: cameraSummary })
    .from(assessmentResults)
    .leftJoin(cameraTimings, eq(cameraTimings.assessmentId, assessmentResults.id))
    .where(owned(userId, id));
  return found ? toDto(found.r, found.c) : null;
}

/** Newest first, optionally for one definition. */
export async function listAssessments(
  db: Database,
  userId: string,
  page: PageQuery,
  definitionId?: string,
): Promise<Page<AssessmentResultDto>> {
  const t = assessmentResults;
  const after = page.after
    ? sql`(${t.assessedOn}, ${t.createdAt}, ${t.id}) < (${page.after[0]}, ${page.after[1]}, ${page.after[2]})`
    : undefined;
  const rows = await db
    .select({ r: t, c: cameraSummary })
    .from(t)
    .leftJoin(cameraTimings, eq(cameraTimings.assessmentId, t.id))
    .where(and(eq(t.userId, userId), definitionId ? eq(t.definitionId, definitionId) : undefined, after))
    .orderBy(desc(t.assessedOn), desc(t.createdAt), desc(t.id))
    .limit(page.limit + 1);
  const { pageRows, nextCursor } = splitPage(rows, page.limit, ({ r }) => [r.assessedOn, r.createdAt.getTime(), r.id]);
  return { items: pageRows.map(({ r, c }) => toDto(r, c)), nextCursor };
}

/**
 * Merges the patch into the stored result and re-validates the whole record,
 * so unit, method and range rules apply against the result's definition.
 */
export async function updateAssessment(
  db: Database,
  userId: string,
  id: string,
  patch: UpdateAssessmentInput,
): Promise<AssessmentResultDto | null> {
  const existing = await db.query.assessmentResults.findFirst({ where: owned(userId, id) });
  if (!existing) return null;
  const camera = await db.query.cameraTimings.findFirst({ where: eq(cameraTimings.assessmentId, id) });
  if (camera) {
    const locked = CAMERA_LOCKED.filter((k) => k in patch && patch[k] !== existing[k]);
    if (locked.length) {
      throw new ValidationError(
        locked.map((k) => ({ path: k, message: "Camera-timed results keep their time and date. Delete it and time the video again." })),
      );
    }
  }

  const merged = createAssessmentSchema.safeParse({
    definitionId: existing.definitionId,
    assessedOn: existing.assessedOn,
    value: existing.value,
    unit: existing.unit,
    method: existing.method,
    surface: existing.surface,
    footwear: existing.footwear,
    conditionsNote: existing.conditionsNote,
    notes: existing.notes,
    ...patch,
    ...(camera ? { camera: summaryInput(camera) } : {}),
  });
  if (!merged.success) {
    throw new ValidationError(merged.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
  }
  const { definitionId: _unchanged, camera: _frames, ...fields } = merged.data;
  const [row] = await db
    .update(assessmentResults)
    .set({
      ...fields,
      valueCanonical: toAssessmentCanonical(fields.value, fields.unit as "s" | "cm" | "in"),
      updatedAt: new Date(),
    })
    .where(owned(userId, id))
    .returning();
  return row ? toDto(row, camera ? summaryRow(camera) : null) : null;
}

export async function deleteAssessment(db: Database, userId: string, id: string): Promise<boolean> {
  const deleted = await db.delete(assessmentResults).where(owned(userId, id)).returning({ id: assessmentResults.id });
  return deleted.length > 0;
}

function summaryRow(c: { fps: number; slowMotion: number; startS: number; finishS: number; videoSha256: string }) {
  return { fps: c.fps, slowMotion: c.slowMotion, startS: c.startS, finishS: c.finishS, videoSha256: c.videoSha256 };
}

/** Re-validation of a camera-timed result needs its stored frames in the input shape. */
function summaryInput(c: typeof cameraTimings.$inferSelect) {
  return { ...summaryRow(c), startFrame: c.startFrame, finishFrame: c.finishFrame };
}

function summary(c: CameraRow): CameraTimingSummary | null {
  return c ? { ...summaryRow(c), precisionS: cameraPrecision(c.fps, c.slowMotion) } : null;
}

function toDto(row: Row, camera: CameraRow): AssessmentResultDto {
  return {
    id: row.id,
    definitionId: row.definitionId as AssessmentResultDto["definitionId"],
    assessedOn: row.assessedOn,
    value: row.value,
    unit: row.unit as AssessmentResultDto["unit"],
    valueCanonical: row.valueCanonical,
    method: row.method as AssessmentResultDto["method"],
    surface: row.surface as AssessmentResultDto["surface"],
    footwear: row.footwear as AssessmentResultDto["footwear"],
    conditionsNote: row.conditionsNote,
    notes: row.notes,
    camera: summary(camera),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
