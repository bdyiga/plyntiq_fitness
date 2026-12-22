import { api } from "./api";
import { fetchAllPages } from "./use-training-data";

/**
 * Builds the personal data export in the browser: the account part from
 * /api/me/export, then every page of workouts, conditioning and test results.
 * Splitting it keeps each request small on the server (Workers Free CPU limit).
 */
export async function buildExport(): Promise<Blob> {
  const [base, workouts, conditioning, assessmentResults] = await Promise.all([
    api.exportBase(),
    fetchAllPages(api.workouts),
    fetchAllPages(api.conditioningList),
    fetchAllPages(api.assessments),
  ]);
  // Camera-timed results: their frames, one request each (lists leave them out to stay small).
  const cameraTimings = [];
  for (const r of assessmentResults) {
    if (r.camera) cameraTimings.push({ assessmentId: r.id, ...(await api.cameraFrames(r.id)) });
  }
  const { pagedSections: _paged, ...rest } = base;
  const byDate = <T,>(key: keyof T) => (a: T, b: T) => String(a[key]).localeCompare(String(b[key]));
  const file = {
    ...rest,
    workouts: [...workouts].sort(byDate("workoutDate")),
    conditioning: [...conditioning].sort(byDate("sessionDate")),
    assessmentResults: [...assessmentResults].sort(byDate("assessedOn")),
    cameraTimings,
  };
  return new Blob([JSON.stringify(file, null, 2)], { type: "application/json" });
}

/** Saves the export as plyntiq-export-YYYY-MM-DD.json. */
export async function downloadExport() {
  const blob = await buildExport();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `plyntiq-export-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
